const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const state = fs.readFileSync('js/state.js', 'utf8');
const crud = fs.readFileSync('js/crud.js', 'utf8');
const notices = fs.readFileSync('js/notices.js', 'utf8');
const index = fs.readFileSync('index.html', 'utf8');

// نافذة التأكيد بقت مودال في الصفحة بدل confirm()/prompt() بتاعة المتصفح.
// الاختبار بيشغّل نفس الكود على DOM وهمي وبيتحكم في الأزرار زي المستخدم.
function node() {
    const classes = new Set();
    return {
        textContent: '',
        value: '',
        focused: false,
        classList: {
            add: name => classes.add(name),
            remove: name => classes.delete(name),
            contains: name => classes.has(name),
            toggle: (name, on) => (on === false ? classes.delete(name) : classes.add(name))
        },
        focus() { this.focused = true; },
        removeAttribute() {},
        setAttribute() {}
    };
}

function load(toasts) {
    const start = state.indexOf('/* نافذة تأكيد واحدة للتطبيق');
    const end = state.indexOf('function formatDate(iso)');
    assert.ok(start > 0 && end > start);
    const nodes = new Map();
    const document = { getElementById: id => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); } };
    const api = vm.runInNewContext(
        `${state.slice(start, end)}\n({ appConfirmRecord, appConfirmAccept, appConfirmIsOpen, appConfirmModalClosed, confirmRecordDeletion, promptRecordDeletionReason })`,
        { document, toast: (m, t) => toasts.push([m, t]), Promise, requestAnimationFrame: fn => fn() },
        { filename: 'state-delete-reason-test.js' }
    );
    return { api, element: id => document.getElementById(id) };
}

test('deleting a payment or expense asks for a written reason', async () => {
    const toasts = [];
    const { api, element } = load(toasts);
    const pending = api.promptRecordDeletionReason('هذا المصروف');
    assert.equal(api.appConfirmIsOpen(), true);
    assert.match(element('appConfirmMessage').textContent, /سبب حذف هذا المصروف/);
    assert.equal(element('appConfirmReasonWrap').classList.contains('hidden'), false);
    element('appConfirmReason').value = '  فاتورة مكررة  ';
    api.appConfirmAccept();
    assert.equal(await pending, 'فاتورة مكررة');
    assert.equal(toasts.length, 0);
    assert.equal(api.appConfirmIsOpen(), false);
});

test('cancelling the reason prompt leaves the record in place', async () => {
    const toasts = [];
    const { api } = load(toasts);
    const pending = api.promptRecordDeletionReason('هذا التحصيل');
    api.appConfirmModalClosed();
    assert.equal(await pending, null);
    assert.equal(toasts.length, 0);
    assert.equal(api.appConfirmIsOpen(), false);
});

test('a blank or too-short reason is refused with an explanation and the window stays open', async () => {
    const toasts = [];
    const { api, element } = load(toasts);
    const pending = api.promptRecordDeletionReason('هذا المصروف');
    element('appConfirmReason').value = '   ';
    api.appConfirmAccept();
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0][1], 'error');
    assert.match(toasts[0][0], /سبب الحذف/);
    assert.equal(api.appConfirmIsOpen(), true, 'النافذة بتفضل مفتوحة لحد ما السبب يبقى صحيح');
    element('appConfirmReason').value = 'صرف بالغلط';
    api.appConfirmAccept();
    assert.equal(await pending, 'صرف بالغلط');
});

test('plain deletions confirm through the same window and cancel means no', async () => {
    const toasts = [];
    const { api, element } = load(toasts);
    const accepted = api.confirmRecordDeletion('شقة أحمد (رقم ٣)');
    assert.match(element('appConfirmMessage').textContent, /شقة أحمد \(رقم ٣\)/);
    assert.match(element('appConfirmMessage').textContent, /نهائيًا من السجلات والتقارير/);
    assert.match(element('appConfirmMessage').textContent, /لا يمكن التراجع عن هذا الإجراء/);
    assert.equal(element('appConfirmReasonWrap').classList.contains('hidden'), true);
    api.appConfirmAccept();
    assert.equal(await accepted, true);

    const cancelled = api.confirmRecordDeletion('هذا الإعلان');
    api.appConfirmModalClosed();
    assert.equal(await cancelled, false);
    assert.equal(toasts.length, 0);
});

test('the confirm window is a real modal with a close control, Escape and backdrop', () => {
    assert.match(index, /id="appConfirmModal" role="dialog" aria-modal="true"/);
    assert.match(index, /id="appConfirmModal"[\s\S]{0,900}data-action="closeModal"[\s\S]{0,80}appConfirmModal/);
    assert.match(index, /aria-label="إغلاق نافذة التأكيد"/);
    assert.match(index, /data-action="appConfirmAccept"/);
    assert.doesNotMatch(index, /id="appConfirmModal"[\s\S]{0,600}>\s*إلغاء\s*</, 'الإغلاق بالـX مش زرار «إلغاء»');
});

test('the audit entry carries the deletion reason for payments and expenses', () => {
    assert.match(crud, /await promptRecordDeletionReason\('هذا التحصيل'\)/);
    assert.match(crud, /await promptRecordDeletionReason\('هذا المصروف'\)/);
    assert.match(crud, /logAction\('حذف تحصيل', assistantRequestId \? crudAssistantAuditDetails\(details\) : details\)/);
    assert.match(crud, /logAction\('حذف مصروف', assistantRequestId \? crudAssistantAuditDetails\(details\) : details\)/);
    // كل عمليات الحذف بقت على نفس النافذة، مفيش confirm() بتاع المتصفح في مسار الحذف.
    assert.match(crud, /await confirmRecordDeletion\(`شقة \$\{r\.name\}/);
    assert.match(crud, /await confirmRecordDeletion\(`تسوية الرصيد السابق/);
    assert.match(notices, /await confirmRecordDeletion\('هذا الإعلان'\)/);
});

// الحماية الإجبارية: لو السبب مش نص صحيح، الحذف يقف. الحادثة الأصلية كانت Promise
// وصل لكود متزامن فاعتبره سببًا وكمّل الحذف.
test('a deletion reason that is not a real string stops the deletion', async () => {
    const toasts = [];
    const { api } = load(toasts);
    const sandbox = vm.runInNewContext(`${state.slice(state.indexOf('function isValidDeletionReason'), state.indexOf('function confirmRecordDeletion'))}\n({ isValidDeletionReason })`, {}, { filename: 'state-guard-test.js' });
    const isValid = sandbox.isValidDeletionReason;
    assert.equal(isValid('فاتورة مكررة'), true);
    assert.equal(isValid('  نص طويل  '), true);
    assert.equal(isValid(Promise.resolve('فاتورة مكررة')), false, 'Promise مش سبب');
    assert.equal(isValid(undefined), false);
    assert.equal(isValid(null), false);
    assert.equal(isValid({}), false);
    assert.equal(isValid(''), false);
    assert.equal(isValid('  '), false);
    assert.equal(isValid('اب'), false, 'أقل من ٣ حروف مش سبب');
    // النافذة نفسها بترفض السبب القصير وبتفضل مفتوحة.
    const pending = api.promptRecordDeletionReason('هذا المصروف');
    api.appConfirmAccept();
    assert.equal(api.appConfirmIsOpen(), true);
    assert.equal(toasts.length, 1);
    api.appConfirmModalClosed();
    assert.equal(await pending, null);
});

test('every deletion site awaits the confirmation and checks it strictly', () => {
    // ممنوع أي نداء من غير await أو مقارنة غير صريحة بـtrue.
    assert.doesNotMatch(crud, /!await confirmRecordDeletion\(/);
    assert.doesNotMatch(crud, /!confirmRecordDeletion\(/);
    assert.doesNotMatch(notices, /!await confirmRecordDeletion\(/);
    assert.equal((crud.match(/\(await confirmRecordDeletion\(/g) || []).length, 3, 'كل تأكيدات الحذف بتقارن بـtrue صريح');
    assert.match(crud, /isValidDeletionReason\(deleteReason\)/);
    assert.equal((crud.match(/isValidDeletionReason\(deleteReason\)/g) || []).length, 2, 'التحصيل والمصروف بيمروا على فحص السبب');
    assert.match(state, /function isValidDeletionReason\(value\)/);
});
