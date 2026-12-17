const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// كل نداء كتابة لازم يودّي المبنى النشط بالاسم، ومايبعتش null. من غير كده الشاشة تقدر تكتب
// في مبنى تاني (أو تفشل بصمت)، والحماية الوحيدة تبقى RLS على السيرفر.

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const supabaseSource = fs.readFileSync(path.join(root, 'js', 'supabase.js'), 'utf8');
const fixedNow = new Date('2024-05-15T12:00:00.000Z');
class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow.getTime(); }
}

function load() {
    const calls = [];
    const app = vm.runInNewContext(
        `${stateSource}\n${supabaseSource}\n({
            state,
            setTheme,
            setResidentBillingStatusRemote,
            __setBuilding: value => { activeBuildingId = value; },
            __setRole: value => { currentUserRole = value; },
            __setClient: value => { supabaseClient = value; }
        })`,
        {
            Date: FixedDate,
            console,
            document: {
                getElementById: () => ({
                    appendChild: () => {}, remove: () => {}, removeChild: () => {},
                    classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
                    setAttribute: () => {}, removeAttribute: () => {}, getAttribute: () => null,
                    querySelector: () => null, querySelectorAll: () => [],
                    style: { setProperty: () => {} }, textContent: '', innerHTML: '', dataset: {},
                    addEventListener: () => {}, focus: () => {}
                }), querySelector: () => null, querySelectorAll: () => [],
                addEventListener: () => {},
                createElement: () => ({ style: {}, classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }, setAttribute: () => {}, removeAttribute: () => {}, appendChild: () => {}, remove: () => {}, addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [], textContent: '', innerHTML: '', className: '' }),
                body: { classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }, setAttribute: () => {}, removeAttribute: () => {}, style: { setProperty: () => {} } },
                head: { appendChild: () => {} },
                documentElement: { style: { setProperty: () => {}, removeProperty: () => {} }, setAttribute: () => {}, removeAttribute: () => {}, getAttribute: () => null, dir: 'rtl', lang: 'ar' }
            },
            window: {},
            localStorage: { getItem: () => null, setItem: () => {} },
            sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
            HTMLSelectElement: class HTMLSelectElement {},
            getCashAccountLabel: () => 'الخزنة',
            requireManager: () => true,
            updateThemeSelection: () => {},
            toast: () => {},
            setTimeout: (fn) => { if (typeof fn === 'function') fn(); return 0; },
            clearTimeout: () => {},
            requestAnimationFrame: (fn) => { if (typeof fn === 'function') fn(); return 0; }
        },
        { filename: 'building-scope-write-calls.js' }
    );
    app.__setClient({
        rpc: async (name, args) => { calls.push({ name, args }); return { data: { ok: true, version: 2 }, error: null }; }
    });
    return { app, calls };
}

test('saving an apartment status sends the active building id, never null', async () => {
    const { app, calls } = load();
    app.__setBuilding('b-42');
    await app.setResidentBillingStatusRemote('r1', { status: 'suspended', sinceMonth: '2024-02-01', reviewMonth: null, reason: 'طلب المالك', note: '' });

    assert.equal(calls.length, 1, 'one write call');
    assert.equal(calls[0].name, 'set_resident_billing_status');
    assert.equal(calls[0].args.p_building_id, 'b-42', 'the building travels with the write');
    assert.notEqual(calls[0].args.p_building_id, null);
    assert.equal(calls[0].args.p_resident_id, 'r1');
    assert.equal(calls[0].args.p_status, 'suspended');
});

test('no active building means no write at all, and a clear error instead of a null building', async () => {
    const { app, calls } = load();
    app.__setBuilding(null);
    await assert.rejects(
        () => app.setResidentBillingStatusRemote('r1', null, { removePeriod: '2024-02-01' }),
        /no_active_building/
    );
    assert.equal(calls.length, 0, 'nothing is sent without a building');
});

test('the theme save sends the active building id with the chosen theme', async () => {
    const { app, calls } = load();
    app.__setBuilding('b-77');
    app.__setRole('manager');
    app.state.currentTheme = 'dark';
    await app.setTheme('light');

    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, 'set_building_theme');
    assert.equal(calls[0].args.p_building_id, 'b-77', 'the theme is saved against a real building');
    assert.equal(calls[0].args.p_theme, 'light');
});

test('the theme save never goes out with a null building', async () => {
    const { app, calls } = load();
    app.__setBuilding(null);
    app.__setRole('manager');
    app.state.currentTheme = 'dark';
    await app.setTheme('light');

    assert.equal(calls.length, 0, 'no call when the building is unknown');
});
