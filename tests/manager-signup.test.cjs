const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const source = read('js/manager-signup.js');

function el(value = '') {
    const classes = new Set(['hidden']);
    return { value, textContent: '', innerHTML: '', disabled: false, focus() {},
        classList: { add: c => classes.add(c), remove: c => classes.delete(c), toggle: (c, on) => { (on === undefined ? !classes.has(c) : on) ? classes.add(c) : classes.delete(c); }, contains: c => classes.has(c) },
        setAttribute() {} };
}

function setup({ rpc = {}, signUp, profile, role = 'manager' } = {}) {
    const els = {};
    const get = id => (els[id] ||= el());
    const calls = { inserts: [], rpcs: [], signOuts: 0, toasts: [], signUps: [] };
    const from = name => ({
        select: () => ({
            eq: () => ({
                maybeSingle: async () => (name === 'profiles' ? (profile ?? { data: null, error: null }) : { data: null, error: null })
            })
        }),
        insert: async row => { calls.inserts.push({ name, row }); return { error: null }; }
    });
    const sandbox = {
        document: { getElementById: get },
        supabaseClient: {
            from,
            rpc: async (name, args) => {
                calls.rpcs.push({ name, args });
                if (name === 'pending_manager_activations') return rpc.pending ?? { data: [], error: null };
                return rpc.respond ?? { data: { ok: true, status: 'active' }, error: null };
            },
            auth: {
                signUp: async opts => { calls.signUps.push(opts); return (signUp || (async o => ({ data: { user: { id: 'u1', identities: [{}] }, session: { access_token: 'x' } }, error: null })))(opts); },
                signOut: async () => { calls.signOuts += 1; }
            }
        },
        activeSession: { user: { id: 'u1', email: 'a@b.co' } },
        currentUserRole: role,
        analyzePhone: v => ({ e164: /^(\+\d{8,15}|01\d{9})$/.test(v) ? v : null }),
        esc: v => String(v), openModal() {}, requireManager: () => true,
        toast: (m, t) => calls.toasts.push([m, t]), confirm: () => true, setTimeout
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(source + '\nthis.api = { submitManagerSignup, resolveMemberlessSignupMessage, refreshSignupAdminEntry, decideSignupRequest, loadSignupRequests };', ctx);
    return { api: ctx.api, els, get, calls };
}

function fillForm(t, overrides = {}) {
    const v = { signupFullName: 'محمد', signupEmail: 'A@B.co', signupPhone: '01012345678', signupPassword: 'password12345', signupPasswordConfirm: 'password12345', ...overrides };
    for (const [k, val] of Object.entries(v)) t.get(k).value = val;
}

test('no network request is made before login, and the entry button stays hidden for non-managers', async () => {
    const t = setup({ role: 'owner' });
    assert.equal(await t.api.resolveMemberlessSignupMessage({ user: { id: '' } }), '');
    await t.api.refreshSignupAdminEntry();
    assert.equal(t.get('signupAdminBtn').classList.contains('hidden'), true);
    assert.equal(t.calls.inserts.length, 0);
    assert.equal(t.calls.rpcs.length, 0);
});

test('signup never touches the retired manager_signup_requests table', () => {
    assert.doesNotMatch(source, /manager_signup_requests|activate_manager_signup|reject_manager_signup|is_super_admin/);
});

test('signup validates fields, then signs up without inserting anything', async () => {
    const t = setup();
    fillForm(t, { signupPhone: '123' });
    await t.api.submitManagerSignup({ preventDefault() {} });
    assert.match(t.get('managerSignupMessage').textContent, /رقم الجوال غير صحيح/);
    assert.equal(t.calls.signUps.length, 0);
    fillForm(t);
    await t.api.submitManagerSignup({ preventDefault() {} });
    assert.equal(t.calls.signUps.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(t.calls.signUps[0])), {
        email: 'a@b.co', password: 'password12345', options: { data: { full_name: 'محمد', phone: '01012345678' } }
    });
    assert.equal(t.calls.inserts.length, 0);
    assert.equal(t.calls.signOuts, 1);
    assert.match(t.get('managerSignupMessage').textContent, /بانتظار التفعيل/);
});

test('signup rejects mismatched password confirmation', async () => {
    const t = setup();
    fillForm(t, { signupPasswordConfirm: 'different12345' });
    await t.api.submitManagerSignup({ preventDefault() {} });
    assert.equal(t.calls.signUps.length, 0);
    assert.match(t.get('managerSignupMessage').textContent, /مش متطابقتين/);
});

test('signup with email confirmation on tells the user to check email', async () => {
    const t = setup({ signUp: async () => ({ data: { user: { id: 'u2', identities: [{}] }, session: null }, error: null }) });
    fillForm(t);
    await t.api.submitManagerSignup({ preventDefault() {} });
    assert.equal(t.calls.signOuts, 0);
    assert.match(t.get('managerSignupMessage').textContent, /تأكد من إيميلك/);
});

test('memberless login reads the profile status: frozen pending, rejected rejected, otherwise the original error stays', async () => {
    const frozen = setup({ profile: { data: { status: 'frozen' }, error: null } });
    assert.equal(await frozen.api.resolveMemberlessSignupMessage({ user: { id: 'u1' } }), 'حسابك بانتظار التفعيل. مدير المبنى هو اللي هيفعّله، وهتقدر تدخل أول ما يوافق.');
    const rejected = setup({ profile: { data: { status: 'rejected' }, error: null } });
    assert.match(await rejected.api.resolveMemberlessSignupMessage({ user: { id: 'u1' } }), /اترفض/);
    const active = setup({ profile: { data: { status: 'active' }, error: null } });
    assert.equal(await active.api.resolveMemberlessSignupMessage({ user: { id: 'u1' } }), '');
    const failed = setup({ profile: { data: null, error: { code: '42501' } } });
    assert.equal(await failed.api.resolveMemberlessSignupMessage({ user: { id: 'u1' } }), '');
});

test('a manager sees the requests button and decisions call respond_manager_activation', async () => {
    const manager = setup({ role: 'manager' });
    await manager.api.refreshSignupAdminEntry();
    assert.equal(manager.get('signupAdminBtn').classList.contains('hidden'), false);
    const owner = setup({ role: 'owner' });
    await owner.api.refreshSignupAdminEntry();
    assert.equal(owner.get('signupAdminBtn').classList.contains('hidden'), true);
    await manager.api.decideSignupRequest('req-1', 'activate');
    await manager.api.decideSignupRequest('req-2', 'reject');
    assert.deepEqual(manager.calls.rpcs.map(c => c.name), ['respond_manager_activation', 'pending_manager_activations', 'respond_manager_activation', 'pending_manager_activations']);
    assert.deepEqual(JSON.parse(JSON.stringify(manager.calls.rpcs.filter(c => c.name === 'respond_manager_activation').map(c => c.args))), [
        { target_user: 'req-1', approve: true },
        { target_user: 'req-2', approve: false }
    ]);
});

test('a refused decision toasts the known reason and reloads the list', async () => {
    const t = setup({ rpc: { respond: { data: { ok: false, error: 'no_pending_request' }, error: null } } });
    await t.api.decideSignupRequest('req-1', 'activate');
    assert.match(t.calls.toasts[0][0], /اتحسم قبل كده/);
    assert.equal(t.calls.rpcs.filter(c => c.name === 'pending_manager_activations').length, 1);
});

test('pending list loads through the RPC and renders rows', async () => {
    const t = setup({ rpc: { pending: { data: [{ id: 'r1', full_name: 'مدير جديد', phone: '01012345678', requested_at: '2026-11-30T00:00:00Z' }], error: null } } });
    await t.api.loadSignupRequests();
    assert.deepEqual(t.calls.rpcs.map(c => c.name), ['pending_manager_activations']);
    assert.match(t.get('signupRequestsList').innerHTML, /مدير جديد/);
    assert.match(t.get('signupRequestsList').innerHTML, /data-action="decideSignupRequest" data-args='[^']*r1[^']*activate[^']*'/);
});

test('wiring: login falls back safely, script is loaded, and the migration ships in the migrations path', () => {
    assert.match(read('js/supabase.js'), /resolveMemberlessSignupMessage\(session\)/);
    assert.match(read('index.html'), /<script[^>]*src="js\/manager-signup\.js/);
    for (const id of ['managerSignupModal', 'managerSignupLink', 'signupAdminBtn', 'signupRequestsModal']) assert.ok(read('index.html').includes(`id="${id}"`), id);
    const migrations = fs.readdirSync(path.join(root, 'supabase/migrations')).join('\n');
    assert.match(migrations, /manager_self_registration_activation/);
    assert.match(read('supabase/functions/manage-owner-access/index.ts'), /status: 'active'/);
});

test('the pending-activation message is informational and says the manager activates it', async () => {
    const frozen = setup({ profile: { data: { status: 'frozen' }, error: null } });
    const message = await frozen.api.resolveMemberlessSignupMessage({ user: { id: 'u1' } });
    assert.match(message, /مدير المبنى/);
    assert.match(message, /هتقدر تدخل أول ما يوافق/);
    const supabaseSource = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'js', 'supabase.js'), 'utf8');
    assert.match(supabaseSource, /classList\.toggle\('text-rose-400', !informational\)/);
});

test('co-manager removal: migration guards and UI wiring', () => {
    const migration = read('supabase/migrations/20261130130000_primary_manager_and_remove_member.sql');
    for (const code of ['not_a_manager', 'not_a_member', 'target_not_a_manager', 'cannot_remove_primary', 'cannot_remove_last_manager']) {
        assert.ok(migration.includes(`'${code}'`), code);
    }
    assert.match(migration, /drop policy if exists members_manager_delete/);
    assert.match(migration, /foreign key \(id, primary_manager_id, primary_manager_role\)/);
    assert.match(read('supabase/seed.sql'), /primary_manager_id/);
    assert.match(source, /rpc\('remove_building_member'/);
    assert.match(source, /row\.is_primary \? ''/, 'no remove control for the primary manager');
    assert.match(source, /مدير أساسي/);
    assert.match(source, /مدير مساعد/);
    for (const code of ['cannot_remove_primary', 'cannot_remove_last_manager', 'target_not_a_manager', 'not_a_member', 'not_a_manager']) {
        assert.ok(source.includes(code), `toast mapping for ${code}`);
    }
});

test('manager rows never show a dash: profile, then building contact for the primary, then a plain label', () => {
    assert.match(source, /function managerDisplay\(row\)/);
    assert.match(source, /row\.is_primary \? realName\(building\.managerName\)/);
    assert.match(source, /'مدير العمارة'/);
    const block = source.slice(source.indexOf('function renderBuildingManagers'), source.indexOf('async function loadBuildingManagers'));
    assert.doesNotMatch(block, /'—'/);
});

test('the manager list never shows the default building name as a person', () => {
    const start = source.indexOf('function managerDisplay(row)');
    const end = source.indexOf('function renderBuildingManagers', start);
    const sandbox = { state: { managerName: 'مدير النظام', managerPhone: '' }, String, storableManagerName: v => (['مدير النظام', 'مدير العمارة'].includes(String(v || '').trim()) ? '' : String(v || '').trim()) };
    const fn = vm.runInNewContext(source.slice(start, end) + '\nmanagerDisplay', sandbox);
    assert.equal(fn({ is_primary: true, full_name: '' }).name, 'مدير العمارة');
    assert.equal(fn({ is_primary: true, full_name: 'مدير النظام' }).name, 'مدير العمارة');
    sandbox.state.managerName = 'محمد عادل';
    assert.equal(fn({ is_primary: true, full_name: '' }).name, 'محمد عادل');
    assert.equal(fn({ is_primary: false, full_name: '' }).name, 'مدير العمارة');
    assert.equal(fn({ is_primary: false, full_name: 'سمير' }).name, 'سمير');
});
