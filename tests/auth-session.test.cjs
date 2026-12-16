const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const supabaseSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'supabase.js'), 'utf8');

function makeClassList() {
    const values = new Set();
    return {
        add: (...tokens) => tokens.forEach(token => values.add(token)),
        remove: (...tokens) => tokens.forEach(token => values.delete(token)),
        toggle(token, force) {
            const shouldAdd = force === undefined ? !values.has(token) : force;
            if (shouldAdd) values.add(token);
            else values.delete(token);
            return shouldAdd;
        },
        contains: token => values.has(token),
    };
}

function makeHarness() {
    const queuedTimers = [];
    const elements = new Map();
    const makeElement = () => ({
        classList: makeClassList(),
        value: '',
        textContent: '',
        disabled: false,
        attributes: {},
        dataset: {},
        validityMessage: '',
        listeners: {},
        setAttribute(name, value) { this.attributes[name] = value; },
        addEventListener(type, callback) { (this.listeners[type] = this.listeners[type] || []).push(callback); },
        dispatch(type) { (this.listeners[type] || []).forEach(callback => callback({ type, target: this })); },
        setCustomValidity(message) { this.validityMessage = message; },
        focus() {},
    });
    for (const id of [
        'pinLockModal', 'pinErrorMsg', 'authIdentifier', 'authPassword', 'accessSwitchBtn',
        'ownerPortal', 'ownerPinChangeModal', 'ownerTempPinModal', 'ownerTempPinValue', 'passwordRecoveryModal', 'passwordRecoveryError', 'recoveryNewPassword', 'recoveryConfirmPassword', 'passwordRecoverySubmit',
        'currentOwnerPin', 'newOwnerPin', 'confirmOwnerPin', 'syncStatus',
    ]) elements.set(id, makeElement());
    elements.get('passwordRecoveryModal').classList.add('hidden');

    const button = makeElement();
    let authListener = null;
    let storageListener = null;
    const client = {
        auth: {
            signInWithPassword: async () => ({ data: { session: { user: { id: 'user-1' } } }, error: null }),
            setSession: async tokens => ({ data: { session: { user: { id: 'user-1' }, ...tokens } }, error: null }),
            signOut: async () => ({ error: null }),
            updateUser: async () => ({ error: null }),
            getSession: async () => ({ data: { session: null }, error: null }),
            onAuthStateChange: callback => { authListener = callback; return { data: { subscription: { unsubscribe() {} } } }; },
        },
        functions: {
            invoke: async () => ({ data: { session: { access_token: 'access-token', refresh_token: 'refresh-token' } }, error: null }),
        },
    };
    const sandbox = {
        window: { supabase: { createClient: () => client }, addEventListener(type, callback) { if (type === 'storage') storageListener = callback; } },
        localStorage: (() => {
            const values = new Map();
            return {
                getItem(key) { return values.has(key) ? values.get(key) : null; },
                setItem(key, value) { values.set(key, String(value)); },
                removeItem(key) { values.delete(key); },
            };
        })(),
        document: {
            body: { classList: makeClassList(), attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } },
            getElementById: id => elements.get(id) || null,
            querySelector: () => ({ setAttribute() {} }),
        },
        setTimeout: callback => { queuedTimers.push(callback); return queuedTimers.length; },
        console: { error() {} },
        setModalVisibility(modal, visible) {
            // Mirrors the visibility part of js/app.js setModalVisibility(); inert and focus are covered by the e2e suite.
            if (!modal) return;
            modal.classList.toggle('hidden', !visible);
            modal.classList.toggle('flex', visible);
            modal.setAttribute('aria-hidden', String(!visible));
        },
        clearOwnerPortal() { this.ownerPortalCleared = true; },
        renderAll() { this.renderCount = (this.renderCount || 0) + 1; },
        ownerPortalCleared: false,
        renderCount: 0,
        state: {
            buildingName: '', managerName: '', managerPhone: '', defaultSubscription: 0, startingBalance: 0,
            currentTheme: 'dark', residents: [], income: [], expenses: [], notices: [], auditLogs: [], lastUpdated: 0,
        },
        currentUserRole: null,
        currentResidentId: null,
    };
    const app = vm.runInNewContext(
        `${supabaseSource}\n({\n` +
        'submitSupabaseLogin, submitPasswordRecovery, cancelPasswordRecovery, setLoginMode, lockCurrentSession, initSupabaseApp, ' +
        'setLoadState(fn) { loadState = fn; }, ' +
        'setOpenAuthenticatedApp(fn) { openAuthenticatedApp = fn; }, ' +
        'getSnapshot() { return { activeSession, activeBuildingId, supabaseStateLoaded, authLoading, ownerMustChangePin, state, currentUserRole, currentResidentId }; }, ' +
        'setSnapshot(values) { ' +
        'if ("activeSession" in values) activeSession = values.activeSession; ' +
        'if ("activeBuildingId" in values) activeBuildingId = values.activeBuildingId; ' +
        'if ("supabaseStateLoaded" in values) supabaseStateLoaded = values.supabaseStateLoaded; ' +
        'if ("state" in values) state = values.state; ' +
        'if ("currentUserRole" in values) currentUserRole = values.currentUserRole; ' +
        'if ("currentResidentId" in values) currentResidentId = values.currentResidentId; }, ' +
        'getClient() { return supabaseClient; }' +
        '})',
        sandbox,
        { filename: 'js/supabase.js' }
    );

    return {
        app, sandbox, client, button, elements, queuedTimers,
        localStorage: sandbox.localStorage,
        getStorageListener: () => storageListener,
        makeSubmitEvent() {
            return {
                preventDefault() {},
                submitter: button,
                target: { querySelector: () => button },
            };
        },
        async flushTimers() {
            while (queuedTimers.length) {
                const callbacks = queuedTimers.splice(0);
                for (const callback of callbacks) await callback();
            }
        },
        getAuthListener: () => authListener,
    };
}

test('a rejected login request restores the button and displays a recoverable connection message', async () => {
    const h = makeHarness();
    h.elements.get('authIdentifier').value = 'manager@example.com';
    h.elements.get('authPassword').value = 'secret';
    h.client.functions.invoke = async () => { throw new Error('network unavailable'); };

    await assert.doesNotReject(h.app.submitSupabaseLogin(h.makeSubmitEvent()));

    assert.equal(h.button.disabled, false);
    assert.equal(h.app.getSnapshot().authLoading, false);
    assert.match(h.elements.get('pinErrorMsg').textContent, /تعذر الاتصال بخدمة المصادقة/);
    assert.equal(h.app.getSnapshot().activeSession, null);
});

test('manager mode rejects a phone number before contacting Supabase', async () => {
    const h = makeHarness();
    h.elements.get('authIdentifier').value = '01012345678';
    h.elements.get('authPassword').value = '123456';
    let called = false;
    h.client.auth.signInWithPassword = async () => { called = true; return { data: {}, error: null }; };

    await h.app.submitSupabaseLogin(h.makeSubmitEvent());

    assert.equal(called, false);
    assert.match(h.elements.get('pinErrorMsg').textContent, /دخول المدير يحتاج البريد الإلكتروني/);
});

test('owner mode rejects an email before contacting Supabase', async () => {
    const h = makeHarness();
    h.app.setLoginMode('owner');
    h.elements.get('authIdentifier').value = 'owner@example.com';
    h.elements.get('authPassword').value = '123';
    let called = false;
    h.client.auth.signInWithPassword = async () => { called = true; return { data: {}, error: null }; };

    await h.app.submitSupabaseLogin(h.makeSubmitEvent());

    assert.equal(called, false);
    assert.match(h.elements.get('pinErrorMsg').textContent, /رقم الجوال المسجل/);
});

test('owner mode rejects a PIN shorter than six digits before contacting Supabase', async () => {
    const h = makeHarness();
    h.app.setLoginMode('owner');
    h.elements.get('authIdentifier').value = '01012345678';
    h.elements.get('authPassword').value = '123';
    let called = false;
    h.client.auth.signInWithPassword = async () => { called = true; return { data: {}, error: null }; };

    await h.app.submitSupabaseLogin(h.makeSubmitEvent());

    assert.equal(called, false);
    assert.match(h.elements.get('pinErrorMsg').textContent, /PIN المالك يجب أن يتكون من 6 أرقام أو 8 أرقام للرمز المؤقت/);
});

test('owner mode routes an eight-digit temporary PIN through the rate-limited login function', async () => {
    const h = makeHarness();
    h.app.setLoginMode('owner');
    h.elements.get('authIdentifier').value = '01012345678';
    h.elements.get('authPassword').value = '12345678';
    h.app.setLoadState(async () => false);
    let invocation;
    let sessionTokens;
    h.client.functions.invoke = async (name, options) => {
        invocation = { name, body: options.body };
        return { data: { session: { access_token: 'access-token', refresh_token: 'refresh-token' } }, error: null };
    };
    h.client.auth.setSession = async tokens => {
        sessionTokens = tokens;
        return { data: { session: { user: { id: 'user-1' } } }, error: null };
    };
    h.client.auth.signInWithPassword = async () => {
        throw new Error('owner PIN must not bypass rate limiter');
    };

    await h.app.submitSupabaseLogin(h.makeSubmitEvent());

    assert.equal(invocation?.name, 'owner-login');
    assert.equal(invocation?.body.phone, '+201012345678');
    assert.equal(invocation?.body.pin, '12345678');
    assert.equal(sessionTokens?.access_token, 'access-token');
    assert.equal(sessionTokens?.refresh_token, 'refresh-token');
});

test('owner mode continues to accept existing six-digit permanent PINs through the rate-limited login function', async () => {
    const h = makeHarness();
    h.app.setLoginMode('owner');
    h.elements.get('authIdentifier').value = '01012345678';
    h.elements.get('authPassword').value = '123456';
    h.app.setLoadState(async () => false);
    let body;
    h.client.functions.invoke = async (name, options) => {
        assert.equal(name, 'owner-login');
        body = options.body;
        return { data: { session: { access_token: 'access-token', refresh_token: 'refresh-token' } }, error: null };
    };
    h.client.auth.setSession = async () => ({ data: { session: { user: { id: 'user-1' } } }, error: null });
    h.client.auth.signInWithPassword = async () => {
        throw new Error('owner PIN must not bypass rate limiter');
    };

    await h.app.submitSupabaseLogin(h.makeSubmitEvent());

    assert.equal(body?.pin, '123456');
});

test('owner login rate-limit response is shown as a temporary lockout without creating a session', async () => {
    const h = makeHarness();
    h.app.setLoginMode('owner');
    h.elements.get('authIdentifier').value = '01012345678';
    h.elements.get('authPassword').value = '123456';
    let setSessionCalled = false;
    h.client.functions.invoke = async () => ({
        data: null,
        error: {
            context: {
                clone: () => ({ json: async () => ({ error: 'rate_limited', retry_after_seconds: 901 }) }),
            },
        },
    });
    h.client.auth.setSession = async () => {
        setSessionCalled = true;
        return { data: { session: null }, error: null };
    };

    await h.app.submitSupabaseLogin(h.makeSubmitEvent());

    assert.equal(setSessionCalled, false);
    assert.match(h.elements.get('pinErrorMsg').textContent, /حاول بعد 16 دقيقة/);
});

test('a failed local sign-out does not prevent locking the interface or clearing prior account data', async () => {
    const h = makeHarness();
    h.app.setSnapshot({
        activeSession: { user: { id: 'previous-user' } },
        activeBuildingId: 'building-1',
        supabaseStateLoaded: true,
        currentUserRole: 'owner',
        currentResidentId: 'resident-1',
        state: {
            buildingName: 'بيانات سابقة', managerName: 'مدير', managerPhone: '', defaultSubscription: 100,
            startingBalance: 0, currentTheme: 'dark', residents: [{ id: 'resident-1', name: 'مالك' }],
            income: [{ id: 'income-1', amount: 100 }], expenses: [], notices: [], auditLogs: [], lastUpdated: Date.now(),
        },
    });
    h.elements.get('authIdentifier').value = 'owner@example.test';
    h.elements.get('authPassword').value = 'secret';
    h.elements.get('currentOwnerPin').value = '123456';
    h.elements.get('newOwnerPin').value = '654321';
    h.client.auth.signOut = async options => {
        assert.deepEqual(JSON.parse(JSON.stringify(options)), { scope: 'global' });
        throw new Error('offline');
    };

    await assert.doesNotReject(h.app.lockCurrentSession());

    const snapshot = h.app.getSnapshot();
    assert.equal(snapshot.activeSession, null);
    assert.equal(snapshot.activeBuildingId, null);
    assert.equal(snapshot.supabaseStateLoaded, false);
    assert.equal(snapshot.currentUserRole, null);
    assert.equal(snapshot.currentResidentId, null);
    assert.deepEqual(Array.from(snapshot.state.residents), []);
    assert.deepEqual(Array.from(snapshot.state.income), []);
    assert.equal(snapshot.state.buildingName, '');
    assert.equal(h.sandbox.document.body.classList.contains('session-locked'), true);
    assert.match(h.elements.get('pinErrorMsg').textContent, /تم قفل الواجهة/);
    assert.equal(h.elements.get('authIdentifier').value, '');
    assert.equal(h.elements.get('ownerTempPinValue').value, '');
    assert.equal(h.elements.get('authPassword').value, '');
    assert.equal(h.elements.get('currentOwnerPin').value, '');
    assert.equal(h.elements.get('newOwnerPin').value, '');
});

test('a Supabase SIGNED_OUT event clears account data and returns to the login modal', async () => {
    const h = makeHarness();
    await h.app.initSupabaseApp();
    h.app.setSnapshot({
        activeSession: { user: { id: 'previous-user' } },
        activeBuildingId: 'building-1',
        supabaseStateLoaded: true,
        currentUserRole: 'manager',
        state: {
            buildingName: 'بيانات سابقة', managerName: '', managerPhone: '', defaultSubscription: 0,
            startingBalance: 0, currentTheme: 'dark', residents: [{ id: 'resident-1' }],
            income: [{ id: 'income-1' }], expenses: [], notices: [], auditLogs: [], lastUpdated: Date.now(),
        },
    });

    h.getAuthListener()('SIGNED_OUT', null);
    await h.flushTimers();

    const snapshot = h.app.getSnapshot();
    assert.equal(snapshot.activeSession, null);
    assert.equal(snapshot.supabaseStateLoaded, false);
    assert.deepEqual(Array.from(snapshot.state.residents), []);
    assert.deepEqual(Array.from(snapshot.state.income), []);
    assert.equal(snapshot.state.buildingName, '');
    assert.equal(h.elements.get('pinLockModal').classList.contains('hidden'), false);
    assert.equal(h.sandbox.document.body.classList.contains('session-locked'), true);
});

test('a sign-out during loadState prevents stale data from reopening the authenticated app', async () => {
    const h = makeHarness();
    let finishLoad;
    let markLoadStarted;
    const loadStarted = new Promise(resolve => { markLoadStarted = resolve; });
    const pendingLoad = new Promise(resolve => { finishLoad = resolve; });
    let openCount = 0;
    h.client.auth.getSession = async () => ({
        data: { session: { user: { id: 'user-1' } } }, error: null,
    });
    h.app.setLoadState(async () => {
        markLoadStarted();
        await pendingLoad;
        h.app.setSnapshot({
            state: {
                buildingName: 'بيانات الجلسة القديمة', managerName: 'مدير سابق', managerPhone: '',
                defaultSubscription: 100, startingBalance: 0, currentTheme: 'dark',
                residents: [{ id: 'stale-resident' }], income: [], expenses: [], notices: [], auditLogs: [], lastUpdated: 1,
            },
        });
        return true;
    });
    h.app.setOpenAuthenticatedApp(async () => { openCount += 1; });

    const initialization = h.app.initSupabaseApp();
    await loadStarted;
    h.getAuthListener()('SIGNED_OUT', null);
    finishLoad();
    await initialization;
    await h.flushTimers();

    const snapshot = h.app.getSnapshot();
    assert.equal(snapshot.activeSession, null);
    assert.equal(snapshot.supabaseStateLoaded, false);
    assert.equal(snapshot.state.buildingName, '');
    assert.deepEqual(Array.from(snapshot.state.residents), []);
    assert.equal(openCount, 0);
    assert.equal(h.elements.get('pinLockModal').classList.contains('hidden'), false);
});

test('a cross-tab sign-in for a different user clears old data and loads the new account', async () => {
    const h = makeHarness();
    let loadCount = 0;
    let openCount = 0;
    h.app.setLoadState(async () => {
        loadCount += 1;
        h.app.setSnapshot({
            activeBuildingId: 'new-building',
            supabaseStateLoaded: true,
            currentUserRole: 'manager',
            state: {
                buildingName: 'المبنى الجديد', managerName: '', managerPhone: '', defaultSubscription: 0,
                startingBalance: 0, currentTheme: 'dark', residents: [{ id: 'new-resident' }],
                income: [], expenses: [], notices: [], auditLogs: [], lastUpdated: Date.now(),
            },
        });
        return true;
    });
    h.app.setOpenAuthenticatedApp(async () => { openCount += 1; });

    await h.app.initSupabaseApp();
    h.app.setSnapshot({
        activeSession: { user: { id: 'old-user' } },
        activeBuildingId: 'old-building',
        supabaseStateLoaded: true,
        currentUserRole: 'manager',
        state: {
            buildingName: 'المبنى القديم', managerName: '', managerPhone: '', defaultSubscription: 0,
            startingBalance: 0, currentTheme: 'dark', residents: [{ id: 'old-resident' }],
            income: [{ id: 'old-income' }], expenses: [], notices: [], auditLogs: [], lastUpdated: Date.now(),
        },
    });

    h.getAuthListener()('SIGNED_IN', { user: { id: 'new-user' } });
    assert.equal(h.sandbox.document.body.classList.contains('session-locked'), true);
    await h.flushTimers();

    const snapshot = h.app.getSnapshot();
    assert.equal(loadCount, 1);
    assert.equal(openCount, 1);
    assert.equal(snapshot.activeSession.user.id, 'new-user');
    assert.equal(snapshot.activeBuildingId, 'new-building');
    assert.equal(snapshot.state.buildingName, 'المبنى الجديد');
    assert.deepEqual(Array.from(snapshot.state.residents), [{ id: 'new-resident' }]);
    assert.deepEqual(Array.from(snapshot.state.income), []);
});

test('a same-tab login that changes accounts reloads once without a competing auth-listener load', async () => {
    const h = makeHarness();
    let loadCount = 0;
    let openCount = 0;
    h.client.auth.getSession = async () => ({ data: { session: null }, error: null });
    await h.app.initSupabaseApp();
    h.app.setSnapshot({
        activeSession: { user: { id: 'old-user' } },
        activeBuildingId: 'old-building',
        supabaseStateLoaded: true,
        currentUserRole: 'manager',
        state: {
            buildingName: 'المبنى القديم', managerName: '', managerPhone: '', defaultSubscription: 0,
            startingBalance: 0, currentTheme: 'dark', residents: [{ id: 'old-resident' }],
            income: [], expenses: [], notices: [], auditLogs: [], lastUpdated: Date.now(),
        },
    });
    h.elements.get('authIdentifier').value = 'new-manager@example.test';
    h.elements.get('authPassword').value = 'secret';
    h.client.functions.invoke = async () => ({ data: { session: { access_token: 'access-token', refresh_token: 'refresh-token' } }, error: null });
    h.client.auth.setSession = async () => {
        const session = { user: { id: 'new-user' } };
        h.getAuthListener()('SIGNED_IN', session);
        return { data: { session }, error: null };
    };
    h.app.setLoadState(async () => {
        loadCount += 1;
        h.app.setSnapshot({
            activeBuildingId: 'new-building',
            supabaseStateLoaded: true,
            currentUserRole: 'manager',
            state: {
                buildingName: 'المبنى الجديد', managerName: '', managerPhone: '', defaultSubscription: 0,
                startingBalance: 0, currentTheme: 'dark', residents: [{ id: 'new-resident' }],
                income: [], expenses: [], notices: [], auditLogs: [], lastUpdated: Date.now(),
            },
        });
        return true;
    });
    h.app.setOpenAuthenticatedApp(async () => { openCount += 1; });

    await h.app.submitSupabaseLogin(h.makeSubmitEvent());
    await h.flushTimers();

    const snapshot = h.app.getSnapshot();
    assert.equal(loadCount, 1);
    assert.equal(openCount, 1);
    assert.equal(snapshot.activeSession.user.id, 'new-user');
    assert.equal(snapshot.activeBuildingId, 'new-building');
    assert.equal(snapshot.state.buildingName, 'المبنى الجديد');
    assert.deepEqual(Array.from(snapshot.state.income), []);
});

test('a temporary getSession failure still leaves the auth listener available for later sign-out events', async () => {
    const h = makeHarness();
    h.client.auth.getSession = async () => { throw new Error('network unavailable'); };

    await assert.doesNotReject(h.app.initSupabaseApp());

    assert.equal(typeof h.getAuthListener(), 'function');
    assert.match(h.elements.get('pinErrorMsg').textContent, /تعذر الاتصال بخدمة المصادقة/);
    h.app.setSnapshot({
        activeSession: { user: { id: 'previous-user' } },
        state: {
            buildingName: 'بيانات سابقة', managerName: '', managerPhone: '', defaultSubscription: 0,
            startingBalance: 0, currentTheme: 'dark', residents: [{ id: 'resident-1' }],
            income: [], expenses: [], notices: [], auditLogs: [], lastUpdated: Date.now(),
        },
    });

    h.getAuthListener()('SIGNED_OUT', null);
    await h.flushTimers();

    assert.equal(h.app.getSnapshot().activeSession, null);
    assert.deepEqual(Array.from(h.app.getSnapshot().state.residents), []);
});


test('PASSWORD_RECOVERY opens the password form without loading manager data', async () => {
    const h = makeHarness();
    let loadCount = 0;
    h.client.auth.getSession = async () => ({ data: { session: null }, error: null });
    h.app.setLoadState(async () => { loadCount += 1; return true; });
    await h.app.initSupabaseApp();

    const session = { user: { id: 'manager-1' } };
    h.getAuthListener()('PASSWORD_RECOVERY', session);
    await h.flushTimers();

    assert.equal(h.app.getSnapshot().activeSession.user.id, 'manager-1');
    assert.equal(loadCount, 0);
    assert.equal(h.elements.get('passwordRecoveryModal').classList.contains('hidden'), false);
    assert.equal(h.elements.get('passwordRecoveryModal').attributes['aria-hidden'], 'false');
    assert.equal(h.sandbox.document.body.classList.contains('session-locked'), true);
    assert.notEqual(h.localStorage.getItem('manzil.passwordRecoveryPending'), null);
});

test('password recovery validates confirmation, updates password, and requires a fresh login', async () => {
    const h = makeHarness();
    const session = { user: { id: 'manager-1' } };
    h.client.auth.getSession = async () => ({ data: { session: null }, error: null });
    await h.app.initSupabaseApp();
    h.getAuthListener()('PASSWORD_RECOVERY', session);
    h.elements.get('recoveryNewPassword').value = 'new-secure-password';
    h.elements.get('recoveryConfirmPassword').value = 'different-password';

    await h.app.submitPasswordRecovery({ preventDefault() {} });
    assert.match(h.elements.get('passwordRecoveryError').textContent, /غير متطابقتين/);

    h.elements.get('recoveryConfirmPassword').value = 'new-secure-password';
    let updatedPassword = null;
    let signOutScope = null;
    h.client.auth.updateUser = async ({ password }) => { updatedPassword = password; return { error: null }; };
    h.client.auth.signOut = async ({ scope }) => { signOutScope = scope; return { error: null }; };
    await h.app.submitPasswordRecovery({ preventDefault() {} });

    assert.equal(updatedPassword, 'new-secure-password');
    assert.equal(signOutScope, 'local');
    assert.equal(h.app.getSnapshot().activeSession, null);
    assert.equal(h.elements.get('passwordRecoveryModal').classList.contains('hidden'), true);
    assert.equal(h.localStorage.getItem('manzil.passwordRecoveryPending'), null);
    assert.match(h.elements.get('pinErrorMsg').textContent, /تم تغيير كلمة المرور بنجاح/);
});


test('password recovery fields carry the browser validation message the JS rule uses', async () => {
    const h = makeHarness();
    h.client.auth.getSession = async () => ({ data: { session: null }, error: null });
    await h.app.initSupabaseApp();
    h.getAuthListener()('PASSWORD_RECOVERY', { user: { id: 'manager-1' } });
    await h.flushTimers();

    for (const id of ['recoveryNewPassword', 'recoveryConfirmPassword']) {
        const input = h.elements.get(id);
        input.dispatch('invalid');
        assert.equal(input.validityMessage, 'يجب أن تتكون كلمة المرور من 12 حرفًا على الأقل.');
        input.dispatch('input');
        assert.equal(input.validityMessage, '');
    }
});

test('a recovery lock in another tab closes the active manager session before data remains visible', async () => {
    const h = makeHarness();
    const session = { user: { id: 'manager-1' } };
    let loadCount = 0;
    h.client.auth.getSession = async () => ({ data: { session }, error: null });
    h.app.setLoadState(async () => { loadCount += 1; return true; });
    h.app.setOpenAuthenticatedApp(async () => {});
    await h.app.initSupabaseApp();
    assert.equal(loadCount, 1);
    assert.equal(h.app.getSnapshot().activeSession.user.id, 'manager-1');

    const marker = String(Date.now());
    h.localStorage.setItem('manzil.passwordRecoveryPending', marker);
    h.getStorageListener()({
        key: 'manzil.passwordRecoveryPending',
        oldValue: null,
        newValue: marker,
    });

    assert.equal(loadCount, 1);
    assert.equal(h.app.getSnapshot().activeSession.user.id, 'manager-1');
    assert.equal(h.elements.get('passwordRecoveryModal').classList.contains('hidden'), false);
    assert.equal(h.sandbox.document.body.classList.contains('session-locked'), true);
});

test('password recovery mode survives a page reload and keeps manager data locked', async () => {
    const h = makeHarness();
    const session = { user: { id: 'manager-1' } };
    h.localStorage.setItem('manzil.passwordRecoveryPending', String(Date.now()));
    let loadCount = 0;
    h.client.auth.getSession = async () => ({ data: { session }, error: null });
    h.app.setLoadState(async () => { loadCount += 1; return true; });

    await h.app.initSupabaseApp();

    assert.equal(h.app.getSnapshot().activeSession.user.id, 'manager-1');
    assert.equal(loadCount, 0);
    assert.equal(h.elements.get('passwordRecoveryModal').classList.contains('hidden'), false);
    assert.equal(h.sandbox.document.body.classList.contains('session-locked'), true);
    assert.notEqual(h.localStorage.getItem('manzil.passwordRecoveryPending'), null);
});

test('expired recovery session clears the pending marker and keeps the app signed out', async () => {
    const h = makeHarness();
    h.localStorage.setItem('manzil.passwordRecoveryPending', '1');
    h.client.auth.getSession = async () => ({ data: { session: null }, error: null });

    await h.app.initSupabaseApp();

    assert.equal(h.app.getSnapshot().activeSession, null);
    assert.equal(h.localStorage.getItem('manzil.passwordRecoveryPending'), null);
    assert.equal(h.elements.get('passwordRecoveryModal').classList.contains('hidden'), true);
    assert.equal(h.sandbox.document.body.classList.contains('session-locked'), true);
});

test('clearing authenticated state resets the assistant before dropping the prior identity', async () => {
    const h = makeHarness();
    let resetCount = 0;
    h.sandbox.resetAssistantSessionForAuthChange = () => { resetCount += 1; };
    await h.app.initSupabaseApp();
    resetCount = 0;
    h.app.setSnapshot({ activeSession: { user: { id: 'prior-manager' } } });
    h.getAuthListener()('SIGNED_OUT', null);
    await h.flushTimers();

    assert.equal(resetCount, 1, 'sign-out executes the assistant reset hook');
    assert.equal(h.app.getSnapshot().activeSession, null);
    const body = supabaseSource.match(/function clearAuthenticatedState\(\) \{([\s\S]*?)\n\}/)?.[1] || '';
    const assistantResetIndex = body.indexOf('resetAssistantSessionForAuthChange()');
    const sessionClearIndex = body.indexOf('activeSession = null;');
    assert.ok(assistantResetIndex >= 0, 'auth cleanup calls the assistant session reset');
    assert.ok(assistantResetIndex < sessionClearIndex, 'the reset runs while the previous identity is still available');
});


test('canceling password recovery clears the shared lock and signs out locally', async () => {
    const h = makeHarness();
    const session = { user: { id: 'manager-1' } };
    h.client.auth.getSession = async () => ({ data: { session: null }, error: null });
    await h.app.initSupabaseApp();
    h.getAuthListener()('PASSWORD_RECOVERY', session);
    assert.notEqual(h.localStorage.getItem('manzil.passwordRecoveryPending'), null);

    let signOutScope = null;
    h.client.auth.signOut = async ({ scope }) => { signOutScope = scope; return { error: null }; };
    await h.app.cancelPasswordRecovery();

    assert.equal(signOutScope, 'local');
    assert.equal(h.localStorage.getItem('manzil.passwordRecoveryPending'), null);
    assert.equal(h.app.getSnapshot().activeSession, null);
    assert.equal(h.elements.get('passwordRecoveryModal').classList.contains('hidden'), true);
    assert.match(h.elements.get('pinErrorMsg').textContent, /تم إلغاء استعادة كلمة المرور/);
});

test('owner login still sends legacy invalid-looking stored numbers exactly as before', async () => {
    const legacy = { '01312345678': '+201312345678', '01912345678': '+201912345678', '+2001012345678': '+2001012345678', '+12345678': '+12345678', '٠١٣١٢٣٤٥٦٧٨': '+201312345678', '00201312345678': '+201312345678' };
    for (const [typed, sent] of Object.entries(legacy)) {
        const h = makeHarness();
        h.app.setLoginMode('owner');
        h.elements.get('authIdentifier').value = typed;
        h.elements.get('authPassword').value = '123456';
        h.app.setLoadState(async () => false);
        let invocation;
        h.client.functions.invoke = async (name, options) => {
            invocation = { name, body: options.body };
            return { data: { session: { access_token: 'a', refresh_token: 'r' } }, error: null };
        };
        h.client.auth.setSession = async () => ({ data: { session: { user: { id: 'user-1' } } }, error: null });
        await h.app.submitSupabaseLogin(h.makeSubmitEvent());
        assert.equal(invocation?.name, 'owner-login', typed);
        assert.equal(invocation?.body.phone, sent, typed);
    }
});

test('the login normalizer accepts a country-code number without "+" and keeps the old lenient rule as a fallback', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'js/supabase.js'), 'utf8');
    const fn = source.slice(source.indexOf('function normalizeOwnerPhone'), source.indexOf('function normalizePinDigits'));
    assert.match(fn, /analyzePhone\(typed\)/, 'the shared strict reader runs first');
    assert.match(fn, /else if \(\/\^1\\d\{9\}\$\/\.test\(value\)\) value = `\+20\$\{value\}`;/, 'legacy rule still underneath');
});

test('lock then direct login: the late SIGNED_OUT never wipes typed fields or resets a running login', async () => {
    const h = makeHarness();
    await h.app.initSupabaseApp();
    h.app.setSnapshot({ activeSession: { user: { id: 'user-1' } } });
    let releaseSignOut;
    h.client.auth.signOut = () => new Promise(resolve => { releaseSignOut = () => resolve({ error: null }); });
    let signInCalls = 0;
    h.client.functions.invoke = async () => { signInCalls += 1; return { data: { session: { access_token: 'access-token', refresh_token: 'refresh-token' } }, error: null }; };
    h.app.setLoadState(async () => true);
    h.app.setOpenAuthenticatedApp(async () => {});

    const locking = h.app.lockCurrentSession();
    // The user types straight away and submits while the logout request is still pending.
    h.elements.get('authIdentifier').value = 'manager@example.com';
    h.elements.get('authPassword').value = 'secret';
    const submitting = h.app.submitSupabaseLogin(h.makeSubmitEvent());
    assert.equal(h.button.disabled, true, 'button disabled while the attempt is pending');
    assert.equal(signInCalls, 0, 'login waits for the logout to finish');
    // A second press during the wait is ignored.
    await h.app.submitSupabaseLogin(h.makeSubmitEvent());
    // The SIGNED_OUT event lands late, after the fields were filled.
    h.getAuthListener()('SIGNED_OUT', null);
    await h.flushTimers();
    assert.equal(h.elements.get('authIdentifier').value, 'manager@example.com');
    assert.equal(h.app.getSnapshot().authLoading, true);
    releaseSignOut();
    await locking;
    await submitting;
    assert.equal(signInCalls, 1, 'exactly one sign-in request for one submit');
    assert.equal(h.button.disabled, false);
    assert.ok(h.app.getSnapshot().activeSession);
});

test('a second lock press while the first is running shares one logout request', async () => {
    const h = makeHarness();
    h.app.setSnapshot({ activeSession: { user: { id: 'user-1' } } });
    let signOutCalls = 0;
    h.client.auth.signOut = async () => { signOutCalls += 1; return { error: null }; };
    await Promise.all([h.app.lockCurrentSession(), h.app.lockCurrentSession()]);
    assert.equal(signOutCalls, 1);
});

test('a SIGNED_OUT caused by the lock never clears a login that finished before its timer ran', async () => {
    const h = makeHarness();
    await h.app.initSupabaseApp();
    h.app.setSnapshot({ activeSession: { user: { id: 'user-1' } } });
    // signOut emits SIGNED_OUT while the lock owns it, but the timer is throttled and runs much later.
    h.client.auth.signOut = async () => { h.getAuthListener()('SIGNED_OUT', null); return { error: null }; };
    h.app.setLoadState(async () => true);
    h.app.setOpenAuthenticatedApp(async () => {});
    h.elements.get('authIdentifier').value = 'manager@example.com';
    h.elements.get('authPassword').value = 'secret';
    await h.app.lockCurrentSession();
    h.elements.get('authIdentifier').value = 'manager@example.com';
    h.elements.get('authPassword').value = 'secret';
    await h.app.submitSupabaseLogin(h.makeSubmitEvent());
    assert.ok(h.app.getSnapshot().activeSession, 'new login is active');
    await h.flushTimers(); // the delayed SIGNED_OUT timer finally runs
    assert.ok(h.app.getSnapshot().activeSession, 'late SIGNED_OUT did not clear the new session');
    assert.equal(h.elements.get('authIdentifier').value, 'manager@example.com');
});

test('a stale auth event from the previous session does not cancel the first load of a new login', async () => {
    const h = makeHarness();
    let openCount = 0;
    // المتصفح كان شايل جلسة مستخدم قديم قبل الدخول الجديد — نفس الحالة اللي فشلت على اللايف.
    h.client.auth.getSession = async () => ({ data: { session: { user: { id: 'old-user' }, refresh_token: 'old-refresh' } }, error: null });
    await h.app.initSupabaseApp();
    h.app.setSnapshot({
        activeSession: { user: { id: 'old-user' }, refresh_token: 'old-refresh' },
        currentUserRole: 'manager',
    });
    h.elements.get('authIdentifier').value = 'new-manager@example.test';
    h.elements.get('authPassword').value = 'secret';
    h.client.functions.invoke = async () => ({ data: { session: { access_token: 'new-access', refresh_token: 'new-refresh' } }, error: null });
    h.client.auth.setSession = async () => {
        const session = { user: { id: 'new-user' }, refresh_token: 'new-refresh' };
        h.getAuthListener()('SIGNED_IN', session);
        return { data: { session }, error: null };
    };
    let loadCount = 0;
    h.app.setLoadState(async () => {
        loadCount += 1;
        // حدث متأخر من الجلسة القديمة بيوصل والتحميل شغال — متزامن، من غير أي timer.
        h.getAuthListener()('SIGNED_OUT', null);
        return true;
    });
    h.app.setOpenAuthenticatedApp(async () => { openCount += 1; });

    await h.app.submitSupabaseLogin(h.makeSubmitEvent());
    await h.flushTimers();

    assert.equal(openCount, 1, 'the new login must open the app despite the stale event');
    assert.equal(loadCount, 1, 'the stale event must not cancel the load and force a second one');
    assert.doesNotMatch(h.elements.get('pinErrorMsg').textContent || '', /تعذر تحميل بيانات المبنى/);
});
