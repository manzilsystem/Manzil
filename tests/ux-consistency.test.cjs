const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const state = read('js/state.js');
const crud = read('js/crud.js');
const notices = read('js/notices.js');
const render = read('js/render.js');
const access = read('js/access.js');

test('record deletions share one explicit Arabic confirmation helper', () => {
    assert.match(state, /function confirmRecordDeletion\(label\)/);
    assert.match(state, /نهائيًا من السجلات والتقارير/);
    assert.match(state, /لا يمكن التراجع عن هذا الإجراء/);
    for (const source of [crud, notices]) {
        assert.doesNotMatch(source, /confirm\('حذف /);
    }
    assert.match(crud, /confirmRecordDeletion\(`شقة \$\{r\.name\}/);
    // التحصيل والمصروف بقوا بيسألوا عن سبب الحذف ويسجلوه في التدقيق (تدقيق F8).
    assert.match(crud, /promptRecordDeletionReason\('هذا التحصيل'\)/);
    assert.match(crud, /promptRecordDeletionReason\('هذا المصروف'\)/);
    assert.match(crud, /· السبب: ' \+ deleteReason/);
    assert.match(notices, /confirmRecordDeletion\('هذا الإعلان'\)/);
});

test('deletion confirmations are reachable in the vm sandbox used by tests', async () => {
    // النافذة بترجّع Promise: بيتحل بـtrue من زر التأكيد وبـfalse لو اتقفلت.
    const nodes = new Map();
    const stub = () => ({ textContent: '', value: '', classList: { add() {}, remove() {}, contains: () => false, toggle() {} }, focus() {}, removeAttribute() {}, setAttribute() {} });
    const sandbox = {
        document: { getElementById: id => { if (!nodes.has(id)) nodes.set(id, stub()); return nodes.get(id); } },
        toast: () => {},
        Promise,
        requestAnimationFrame: fn => fn()
    };
    const api = vm.runInNewContext(
        `${state}\n({ confirmRecordDeletion, appConfirmAccept, appConfirmModalClosed })`,
        sandbox,
        { filename: 'state-ux-test.js' }
    );
    const confirmed = api.confirmRecordDeletion('هذا التحصيل');
    api.appConfirmAccept();
    assert.equal(await confirmed, true);
    const dismissed = api.confirmRecordDeletion('هذا التحصيل');
    api.appConfirmModalClosed();
    assert.equal(await dismissed, false);
});

test('financial list delete buttons expose accessible names', () => {
    assert.match(render, /action: 'deleteExpense', args: \[String\(e\.id\)\][\s\S]{0,160}?ariaLabel: `حذف المصروف/);
    assert.match(render, /action: 'deleteExpense', args: \[String\(e\.id\)\][\s\S]{0,160}?ariaLabel: `حذف المصروف \$\{e\.title\}`/);
    assert.match(render, /data-action="deleteNotice" data-args='\$\{esc\(JSON\.stringify\(\[String\(n\.id\)\]\)\)\}'[^>]*aria-label="حذف الإعلان"/);
    assert.match(render, /action: 'deleteIncome', args: \[String\(i\.id\)\][\s\S]{0,160}?ariaLabel: `حذف التحصيل/);
    // Deleting an apartment is a deliberate step inside its own file, with a labelled button.
    const crudSource = fs.readFileSync('js/crud.js', 'utf8');
    assert.match(crudSource, /data-action="deleteResident" data-args='\[\$\{residentArg\}\]' aria-label="حذف الشقة/);
});

test('owner portal notification actions keep a usable touch target', () => {
    assert.match(access, /markOwnerNotificationRead[\s\S]*?min-h-11/);
    assert.match(access, /markAllOwnerNotificationsRead[\s\S]*?min-h-11/);
});
