// مفيش أي قراءة لبيانات المبنى قبل وجود جلسة حقيقية عند العميل (14 ديسمبر 2026).
//
// الحادثة: loadState() كانت بتقرر «فيه جلسة» من activeSession، والطلبات بيمشيها
// supabaseClient بالتوكن اللي شايله هو. لما العميل يبقى بلا توكن صالح، الطلبات
// بتروح بالـanon — و«permission denied for table audit_logs» ظهرت على شاشة الدخول.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'supabase.js'), 'utf8');

function makeClassList() {
    const values = new Set();
    return {
        add: (...t) => t.forEach(v => values.add(v)),
        remove: (...t) => t.forEach(v => values.delete(v)),
        toggle(v, force) { const on = force === undefined ? !values.has(v) : force; if (on) values.add(v); else values.delete(v); return on; },
        contains: v => values.has(v),
    };
}

function makeHarness(sessions) {
    const elements = new Map();
    const makeElement = () => ({
        classList: makeClassList(), value: '', textContent: '', disabled: false, attributes: {}, dataset: {}, listeners: {},
        setAttribute(n, v) { this.attributes[n] = v; },
        addEventListener(t, cb) { (this.listeners[t] = this.listeners[t] || []).push(cb); },
        setCustomValidity() {}, focus() {},
    });
    for (const id of ['pinLockModal', 'pinErrorMsg', 'authIdentifier', 'authPassword', 'accessSwitchBtn',
        'ownerPortal', 'ownerPinChangeModal', 'ownerTempPinModal', 'ownerTempPinValue', 'passwordRecoveryModal',
        'passwordRecoveryError', 'recoveryNewPassword', 'recoveryConfirmPassword', 'passwordRecoverySubmit',
        'currentOwnerPin', 'newOwnerPin', 'confirmOwnerPin', 'syncStatus']) elements.set(id, makeElement());
    elements.get('passwordRecoveryModal').classList.add('hidden');

    const fromCalls = [];
    const chain = () => {
        const node = {
            select() { return node; }, eq() { return node; }, order() { return node; }, is() { return node; },
            limit() { return node; }, range() { return node; }, in() { return node; }, maybeSingle: async () => ({ data: null, error: null }),
            single: async () => ({ data: null, error: null }),
            then(resolve) { return Promise.resolve({ data: [], error: null }).then(resolve); },
        };
        return node;
    };
    let sessionIndex = 0;
    let refreshCalls = 0;
    let fromBehaviour = null; // (callIndex, table) => {data,error} | null
    const client = {
        from(table) {
            fromCalls.push(table);
            const override = typeof fromBehaviour === 'function' ? fromBehaviour(fromCalls.length, table) : null;
            if (override) {
                const node = { select() { return node; }, eq() { return node; }, order() { return node; }, is() { return node; },
                    limit() { return node; }, range() { return node; }, in() { return node; },
                    maybeSingle: async () => override, single: async () => override,
                    then(resolve) { return Promise.resolve(override).then(resolve); } };
                return node;
            }
            return chain();
        },
        rpc: async () => ({ data: null, error: null }),
        auth: {
            getSession: async () => {
                const next = sessions[Math.min(sessionIndex, sessions.length - 1)];
                sessionIndex += 1;
                return { data: { session: next }, error: null };
            },
            setSession: async tokens => ({ data: { session: { user: { id: 'user-1' }, ...tokens } }, error: null }),
            refreshSession: async () => {
                refreshCalls += 1;
                const next = sessions[Math.min(sessionIndex, sessions.length - 1)];
                sessionIndex += 1;
                return next ? { data: { session: next }, error: null } : { data: { session: null }, error: { message: 'refresh failed' } };
            },
            signInWithPassword: async () => ({ data: { session: null }, error: null }),
            signOut: async () => ({ error: null }),
            updateUser: async () => ({ error: null }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        },
        functions: { invoke: async () => ({ data: {}, error: null }) },
    };
    const sandbox = {
        window: { supabase: { createClient: () => client }, addEventListener() {} },
        localStorage: (() => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; })(),
        document: {
            body: { classList: makeClassList(), attributes: {}, setAttribute(n, v) { this.attributes[n] = v; } },
            getElementById: id => elements.get(id) || null,
            querySelector: () => ({ setAttribute() {} }),
            addEventListener() {},
        },
        setTimeout: cb => { cb(); return 0; },
        console: { error() {}, warn() {}, log() {} },
        setModalVisibility(modal, visible) { if (modal) modal.classList.toggle('hidden', !visible); },
        clearOwnerPortal() {}, renderAll() {},
        state: { buildingName: '', residents: [], income: [], expenses: [], notices: [], auditLogs: [], lastUpdated: 0 },
        currentUserRole: null, currentResidentId: null,
    };
    const app = vm.runInNewContext(
        `${source}\n({\n` +
        'loadState, initSupabaseApp,\n' +
        'setActiveSession(s) { activeSession = s; },\n' +
        'getFlags() { return { lastLoadSkippedNoSession }; },\n' +
        'getBuilding() { return activeBuildingId; }\n' +
        '})',
        sandbox,
        { filename: 'js/supabase.js' }
    );
    return {
        app, elements, fromCalls,
        setFromBehaviour(fn) { fromBehaviour = fn; },
        refreshCalls: () => refreshCalls,
    };
}

const futureExpiry = Math.floor(Date.now() / 1000) + 3600;
const userSession = { access_token: 'token-1', refresh_token: 'refresh-1', expires_at: futureExpiry, user: { id: 'user-1' } };
const expiredSession = { ...userSession, expires_at: Math.floor(Date.now() / 1000) - 60 };

test('من غير جلسة عند العميل: مفيش أي قراءة على جداول المبنى', async () => {
    const h = makeHarness([null]);
    h.app.setActiveSession(userSession); // التطبيق فاكر إن فيه جلسة
    const loaded = await h.app.loadState();
    assert.equal(loaded, false);
    assert.deepEqual(h.fromCalls, [], 'مفيش أي جدول اتقرا — ولا audit_logs ولا غيره');
    assert.equal(h.app.getFlags().lastLoadSkippedNoSession, true);
});

test('الإقلاع بجلسة محفوظة والعميل بلا توكن: شاشة الدخول من غير رسالة خطأ', async () => {
    // أول getSession بترجّع جلسة (الإقلاع بيفتكر إن فيه جلسة)، والتانية (بوابة loadState) بترجّع لا شيء.
    const h = makeHarness([userSession, null]);
    await h.app.initSupabaseApp();
    assert.deepEqual(h.fromCalls, [], 'مفيش قراءة على أي جدول');
    assert.equal(h.elements.get('pinLockModal').classList.contains('hidden'), false, 'شاشة الدخول ظاهرة');
    assert.equal(h.elements.get('pinErrorMsg').textContent, '', 'مفيش رسالة خطأ للمستخدم');
});

test('بجلسة حقيقية البوابة بتفتح والقراءة بتبدأ', async () => {
    const h = makeHarness([userSession]);
    h.app.setActiveSession(userSession);
    await assert.rejects(() => h.app.loadState(), /لا يوجد مبنى مرتبط/);
    assert.deepEqual(h.fromCalls.slice(0, 1), ['building_members'], 'أول قراءة هي العضوية، بعد البوابة');
    assert.equal(h.app.getFlags().lastLoadSkippedNoSession, false);
});

test('البوابة بتتأكد من توكن صالح ومن نفس المستخدم', () => {
    assert.match(source, /async function hasLiveClientSession\(expectedUserId\)/);
    assert.match(source, /if \(!session\?\.access_token \|\| !session\.user\?\.id\) return false;/);
    assert.match(source, /if \(expectedUserId && session\.user\.id !== expectedUserId\) return false;/);
    const gate = source.slice(source.indexOf('async function loadState()'), source.indexOf('const { data: memberships'));
    assert.match(gate, /hasLiveClientSession\(session\.user\.id\)/, 'البوابة قبل أول استعلام');
});

test('توكن منتهي ومفيش تجديد: مفيش أي قراءة، وشاشة دخول بدون رسالة', async () => {
    const h = makeHarness([expiredSession, null]); // getSession بيرجّع منتهي، والتجديد بيفشل
    h.app.setActiveSession(expiredSession);
    const loaded = await h.app.loadState();
    assert.equal(loaded, false);
    assert.deepEqual(h.fromCalls, [], 'مفيش أي استعلام بتوكن منتهي');
    assert.equal(h.app.getFlags().lastLoadSkippedNoSession, true);
    assert.equal(h.refreshCalls(), 1, 'حاول يجدد مرة واحدة');
});

test('توكن منتهي والتجديد نجح: التحميل بيكمل بالجلسة الجديدة', async () => {
    const h = makeHarness([expiredSession, userSession]);
    h.app.setActiveSession(expiredSession);
    await assert.rejects(() => h.app.loadState(), /لا يوجد مبنى مرتبط/);
    assert.equal(h.refreshCalls(), 1);
    assert.deepEqual(h.fromCalls.slice(0, 1), ['building_members']);
});

test('خطأ صلاحية في النص: بيجدد ويعيد التحميل مرة واحدة بدل عرض النص الخام', async () => {
    const h = makeHarness([userSession, userSession]);
    h.app.setActiveSession(userSession);
    h.setFromBehaviour((callIndex) => {
        if (callIndex === 1) return { data: null, error: { code: '42501', message: 'permission denied for table income' } };
        return null;
    });
    // المحاولة التانية بتوصل لخطأ «مفيش مبنى» الطبيعي — مش نص الصلاحية الخام
    await assert.rejects(() => h.app.loadState(), /لا يوجد مبنى مرتبط/);
    assert.equal(h.refreshCalls(), 1, 'جدد الجلسة مرة واحدة');
    assert.equal(h.fromCalls.filter(t => t === 'building_members').length, 2, 'أعاد التحميل من أوله');
});
