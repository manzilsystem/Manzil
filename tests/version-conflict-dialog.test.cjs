const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const supabaseSource = fs.readFileSync(path.join(root, 'js', 'supabase.js'), 'utf8');
const cashboxSource = fs.readFileSync(path.join(root, 'js', 'cashbox.js'), 'utf8');
const modals = fs.readFileSync(path.join(root, 'src', 'partials', 'modals.html'), 'utf8');

function el() {
    const classes = new Set();
    return { textContent: '', disabled: false, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), has: c => classes.has(c) } };
}

function load(overrides = {}) {
    const nodes = {
        versionConflictBody: el(), versionConflictKeep: el(), versionConflictStatus: el(),
        versionConflictRefresh: el(), versionConflictCancel: el()
    };
    const calls = [];
    const sandbox = {
        window: { supabase: { createClient: () => ({}) } },
        document: { getElementById: id => nodes[id] || null },
        openModal: id => calls.push('open:' + id),
        closeModal: id => calls.push('close:' + id),
        toast: (message, type) => calls.push('toast:' + type),
        renderAll: () => calls.push('renderAll'),
        // الهيكل العظمي حوالين إعادة التحميل (Design System): بيتسجل هنا عشان
        // ترتيب النداءات يفضل مرئي في الاختبار.
        showBootSkeletons: () => calls.push('skeleton:on'),
        clearBootSkeletons: () => calls.push('skeleton:off'),
        console,
        state: { marker: 'A' }, currentUserRole: 'manager', getOpenModals: () => [],
        ...overrides
    };
    const api = vm.runInNewContext(
        `${supabaseSource}\n({ showVersionConflictDialog, refreshAfterVersionConflict, dismissVersionConflict, set loadState(fn) { loadState = fn; }, set building(id) { activeBuildingId = id; }, get building() { return activeBuildingId; }, get state() { return state; }, set role(r) { currentUserRole = r; }, reloadCurrentBuildingState, chooseBuildingMembership })`,
        sandbox, { filename: 'js/supabase.js' });
    return { api, nodes, calls };
}

test('a save conflict opens a dialog instead of a toast that disappears', () => {
    assert.match(supabaseSource, /if \(data\?\.conflict\) \{\s*showVersionConflictDialog\(\);\s*return false;/);
    for (const id of ['versionConflictModal', 'versionConflictBody', 'versionConflictKeep', 'versionConflictRefresh', 'versionConflictCancel']) {
        assert.ok(modals.includes(`id="${id}"`), id);
    }
    assert.match(modals, /id="versionConflictModal" role="alertdialog"/);
});

test('the dialog says what happened, offers refresh and cancel, and tells the user what is kept', () => {
    const { api, nodes, calls } = load();
    api.showVersionConflictDialog();
    assert.deepEqual(calls, ['open:versionConflictModal']);
    assert.match(nodes.versionConflictBody.textContent, /حد تاني عدّل البيانات من جهاز آخر/);
    assert.match(nodes.versionConflictBody.textContent, /ما اتحفظش/);
    assert.match(nodes.versionConflictKeep.textContent, /اللي كتبته لسه قدامك/);
    assert.match(nodes.versionConflictKeep.textContent, /من غير نموذج/, 'non-form changes must be called out as not kept');
    assert.equal(nodes.versionConflictRefresh.classList.has('hidden'), false);
});

test('refresh reloads the latest data, closes the dialog and reports success', async () => {
    const { api, calls } = load();
    api.building = 'b1';
    api.loadState = async () => { calls.push('loadState'); return true; };
    await api.refreshAfterVersionConflict();
    assert.deepEqual(calls, ['skeleton:on', 'loadState', 'skeleton:off', 'renderAll', 'close:versionConflictModal', 'toast:success']);
});

test('a failed refresh keeps the dialog open with a retry message', async () => {
    const { api, nodes, calls } = load();
    api.building = 'b1';
    api.loadState = async () => { throw new Error('offline'); };
    const originalError = console.error;
    console.error = () => {};
    try { await api.refreshAfterVersionConflict(); } finally { console.error = originalError; }
    assert.ok(!calls.includes('close:versionConflictModal'));
    assert.match(nodes.versionConflictStatus.textContent, /التحديث ما نجحش/);
    assert.equal(nodes.versionConflictRefresh.disabled, false, 'the button must be usable again');
});

test('a cash transfer conflict uses the same dialog without a refresh button', () => {
    assert.match(cashboxSource, /showVersionConflictDialog\(\{ refreshed: true, what: 'التحويل' \}\)/);
    const { api, nodes } = load();
    api.showVersionConflictDialog({ refreshed: true, what: 'التحويل' });
    assert.match(nodes.versionConflictBody.textContent, /فالتحويل ما اتنفذش/);
    assert.equal(nodes.versionConflictRefresh.classList.has('hidden'), true);
    assert.equal(nodes.versionConflictCancel.textContent, 'حسنًا');
});

test('refresh after a conflict reloads the same building and never opens the building chooser', async () => {
    const memberships = [{ building_id: 'b1', role: 'manager' }, { building_id: 'b2', role: 'manager' }];
    const { api } = load({ supabaseClient: { from: () => { throw new Error('the chooser must not query buildings'); } } });
    api.building = 'b2';
    // While a reload is pending the chooser is bypassed and the current building wins.
    let seenDuringLoad = null;
    api.loadState = async () => {
        seenDuringLoad = await api.chooseBuildingMembership(memberships, {}, 0);
        return true;
    };
    assert.equal(await api.reloadCurrentBuildingState(), true);
    assert.equal(seenDuringLoad.building_id, 'b2');
    assert.equal(api.building, 'b2');
});

test('a reload that lands on another building, or loses the membership, reports failure', async () => {
    const memberships = [{ building_id: 'b1', role: 'manager' }];
    const { api } = load();
    api.building = 'b2';
    let chosen = 'unset';
    api.loadState = async () => { chosen = await api.chooseBuildingMembership(memberships, {}, 0); return false; };
    assert.equal(await api.reloadCurrentBuildingState(), false);
    assert.equal(chosen, null, 'a missing current building must not fall back to another one');
    api.loadState = async () => { api.building = 'b1'; return true; };
    assert.equal(await api.reloadCurrentBuildingState(), false, 'a changed active building is a failure');
});

test('outside a conflict reload the chooser is untouched, and both conflict paths use the same-building reload', async () => {
    assert.match(supabaseSource, /if \(preferredBuildingIdForReload\) \{/);
    assert.match(supabaseSource, /await reloadCurrentBuildingState\(\)\) throw new Error\('Could not reload the same building/);
    assert.equal((cashboxSource.match(/await reloadCashboxBuildingState\(\)/g) || []).length, 2);
    assert.match(cashboxSource, /typeof reloadCurrentBuildingState === 'function' \? reloadCurrentBuildingState\(\) : loadState\(\)/);
    assert.ok(!/await loadState\(\)/.test(cashboxSource), 'cashbox must not call the chooser-capable loadState directly');
});

test('the conflict dialog stays an alertdialog and is still counted as an open modal', () => {
    const appSource = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    assert.match(appSource, /role'\) !== 'alertdialog'\) modal\.setAttribute\('role', 'dialog'\)/);
    assert.match(appSource, /querySelectorAll\('\[role="dialog"\], \[role="alertdialog"\]'\)/);
    // An open dialog only holds the update back while it holds something the user
    // would lose: a form with a value in it. A conflict notice has no field, so it
    // can never pin the app to an old release.
    const swRegister = fs.readFileSync(path.join(root, 'js', 'sw-register.js'), 'utf8');
    assert.match(swRegister, /const appIsBusy = \(\) => hasUnsavedFieldValue\(\) \|\| writesInFlight > 0 \|\| openFormHasContent\(\);/);
    assert.match(swRegister, /querySelectorAll\('\[role="dialog"\], \[role="alertdialog"\]'\)/);
});

test('a blocking alertdialog is the topmost modal whatever the DOM order is', () => {
    const appSource = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const fn = appSource.slice(appSource.indexOf('function getTopmostOpenModal'), appSource.indexOf('function getModalFocusableElements'));
    const form = { id: 'residentModal', getAttribute: () => 'dialog' };
    const alert = { id: 'versionConflictModal', getAttribute: () => 'alertdialog' };
    const later = { id: 'incomeModal', getAttribute: () => 'dialog' };
    const pick = (list, order = []) => vm.runInNewContext(`${fn}; getTopmostOpenModal()`, { getOpenModals: () => list, modalOpenOrder: order });
    assert.equal(pick([alert, form, later]).id, 'versionConflictModal');
    assert.equal(pick([form, later]).id, 'incomeModal');
    assert.equal(pick([]), null);
    // Open order beats DOM order: Escape closes the dialog the user sees on top, even when
    // an earlier dialog in the markup opened after it (ملف الشقة over شيت الشقة).
    assert.equal(pick([form, later], ['incomeModal', 'residentModal']).id, 'residentModal');
    assert.equal(pick([alert, form, later], ['versionConflictModal', 'incomeModal', 'residentModal']).id, 'versionConflictModal');
    // Escape closes only the topmost, so the form stays while the dialog is the one to close.
    assert.match(appSource, /function handleModalKeyboard[\s\S]*closeModal\(modal\.id\)/);
});

test('a failed reload puts the original building and data back', async () => {
    const { api } = load();
    api.building = 'b2';
    api.loadState = async () => { api.building = 'b9'; return true; };
    assert.equal(await api.reloadCurrentBuildingState(), false);
    assert.equal(api.building, 'b2', 'the retry must stay on the building the form belongs to');
    assert.equal(api.state.marker, 'A');
    api.loadState = async () => { api.building = 'b9'; throw new Error('offline'); };
    await assert.rejects(() => api.reloadCurrentBuildingState());
    assert.equal(api.building, 'b2');
});

test('if the role is no longer manager after a refresh, open forms are closed', async () => {
    const closed = [];
    const { api } = load({ getOpenModals: () => [{ id: 'residentModal' }, { id: 'incomeModal' }], closeModal: id => closed.push(id) });
    api.building = 'b1';
    api.loadState = async () => { api.role = 'owner'; return true; };
    await api.refreshAfterVersionConflict();
    assert.deepEqual(closed, ['versionConflictModal', 'residentModal', 'incomeModal']);
});
