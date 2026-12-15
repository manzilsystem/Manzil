const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const modals = read('src/partials/modals.html');
const state = read('js/state.js');

function confirmBlock() {
    const start = modals.indexOf('id="appConfirmModal"');
    assert.ok(start > -1, 'the confirm dialog must exist');
    return modals.slice(start, modals.indexOf('<!-- Usage Guide Modal -->', start));
}

test('the confirm dialog is built from the design-system modal component', () => {
    const block = confirmBlock();
    for (const cls of ['ds-modal__panel', 'ds-modal__head', 'ds-modal__title', 'ds-modal__body', 'ds-modal__close', 'ds-confirm__message']) {
        assert.ok(block.includes(cls), `the confirm dialog must use .${cls}`);
    }
    // الماركب القديم مايفضلش شغال جنب المكوّن
    for (const legacy of ['app-confirm-card', 'app-confirm-head', 'app-confirm-close']) {
        assert.ok(!block.includes(legacy), `.${legacy} must be gone from the confirm dialog`);
    }
});

test('the confirm dialog keeps every id, text and the button order the app relies on', () => {
    const block = confirmBlock();
    for (const id of ['appConfirmTitle', 'appConfirmMessage', 'appConfirmReasonWrap', 'appConfirmReason', 'appConfirmSubmit']) {
        assert.ok(block.includes(`id="${id}"`), `#${id} must stay`);
    }
    assert.ok(block.includes('>تأكيد الحذف<'), 'the default title must not change');
    assert.ok(block.includes('>حذف نهائي<'), 'the default accept label must not change');
    assert.ok(block.includes('data-action="appConfirmAccept"'), 'the accept action must stay wired');
    assert.ok(block.includes('data-action="closeModal"') && block.includes('["appConfirmModal"]'), 'the X must still close the dialog');
    // الترتيب: X والعنوان، بعدهم الرسالة، بعدهم السبب، وبعدهم زر التنفيذ.
    const order = ['class="ds-modal__close', 'id="appConfirmTitle"', 'id="appConfirmMessage"', 'id="appConfirmReasonWrap"', 'id="appConfirmSubmit"']
        .map(token => block.indexOf(token));
    assert.deepEqual(order, [...order].sort((a, b) => a - b), 'the dialog order must not change');
});

test('a financial confirmation is neutral, defaults to cancel, and names its own reason', () => {
    assert.match(state, /opts\.tone !== 'neutral'/, 'the danger tone must be opt-out');
    assert.match(state, /classList\.toggle\('ds-btn--danger', !neutral\)/, 'a neutral confirmation must not use the danger button');
    assert.match(state, /classList\.toggle\('ds-btn--primary', neutral\)/);
    assert.match(state, /opts\.focusCancel === true/, 'financial confirmations must be able to default to cancel');
    assert.match(state, /modal\.querySelector\('\.ds-modal__close'\)/, 'the default focus target is the close button');
    assert.match(state, /opts\.reasonLabel/, 'the reason field label must follow the operation');
});

test('closing the confirmation is a cancel, never an approval', () => {
    const start = state.indexOf('function appConfirmModalClosed');
    assert.ok(start > -1);
    const body = state.slice(start, state.indexOf('function isValidDeletionReason', start));
    assert.match(body, /pending\.resolve\(pending\.needsReason \? null : false\)/, 'closing must resolve to cancel');
    // والحل بالإيجاب بيمشي على appConfirmAccept بس
    assert.match(state, /function appConfirmAccept\(\)[\s\S]{0,400}appConfirmResolve\(true\)/);
});

test('the confirm dialog still opens through the app modal plumbing', () => {
    const sandbox = {
        document: { getElementById: () => null },
        console,
        state: {}, currentUserRole: 'manager', activeSession: null, getOpenModals: () => [],
        window: { supabase: { createClient: () => ({}) } }
    };
    const api = vm.runInNewContext(
        `${state}\n({ appConfirmRecord })`,
        sandbox, { filename: 'js/state.js' });
    // من غير المودال في الصفحة، الحل لازم يبقى إلغاء مش موافقة.
    return api.appConfirmRecord({ message: 'x' }).then(result => assert.equal(result, false));
});
