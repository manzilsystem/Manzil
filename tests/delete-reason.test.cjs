const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const state = fs.readFileSync('js/state.js', 'utf8');
const crud = fs.readFileSync('js/crud.js', 'utf8');

function load(promptAnswer, toasts) {
    const start = state.indexOf('/* حذف تحصيل أو مصروف');
    const end = state.indexOf('function formatDate(iso)');
    assert.ok(start > 0 && end > start);
    return vm.runInNewContext(
        `${state.slice(start, end)}\n({ promptRecordDeletionReason })`,
        { prompt: () => promptAnswer, toast: (m, t) => toasts.push([m, t]) },
        { filename: 'state-delete-reason-test.js' }
    );
}

test('deleting a payment or expense asks for a written reason', () => {
    const toasts = [];
    assert.equal(load('فاتورة مكررة', toasts).promptRecordDeletionReason('هذا المصروف'), 'فاتورة مكررة');
    assert.equal(toasts.length, 0);
});

test('cancelling the reason prompt leaves the record in place', () => {
    const toasts = [];
    assert.equal(load(null, toasts).promptRecordDeletionReason('هذا التحصيل'), null);
    assert.equal(toasts.length, 0);
});

test('a blank or too-short reason is refused with an explanation', () => {
    const toasts = [];
    assert.equal(load('   ', toasts).promptRecordDeletionReason('هذا المصروف'), null);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0][1], 'error');
    assert.match(toasts[0][0], /سبب الحذف/);
});

test('the audit entry carries the deletion reason for payments and expenses', () => {
    assert.match(crud, /promptRecordDeletionReason\('هذا التحصيل'\)/);
    assert.match(crud, /promptRecordDeletionReason\('هذا المصروف'\)/);
    assert.match(crud, /logAction\('حذف تحصيل', assistantRequestId \? crudAssistantAuditDetails\(details\) : details\)/);
    assert.match(crud, /logAction\('حذف مصروف', assistantRequestId \? crudAssistantAuditDetails\(details\) : details\)/);
});
