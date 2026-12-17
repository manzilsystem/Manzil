const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const crudSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'crud.js'), 'utf8');

function createHarness(result) {
    const toasts = [];
    const shown = [];
    const sandbox = {
        console: { error() {} },
        requireManager: () => true,
        supabaseClient: { functions: { invoke: async () => result } },
        toast: message => toasts.push(message),
        // أي محاولة لعرض الرمز بتتسجل، عشان الفشل يثبت إن مفيش رمز ظهر خالص.
        setModalVisibility: (modal, visible) => shown.push(visible),
    };
    const app = vm.runInNewContext(
        `${crudSource}\n({ getOwnerProvisioningErrorCode, provisionOwnerAccess })`,
        sandbox,
        { filename: 'js/crud.js' }
    );
    return { app, toasts, shown };
}

test('a Supabase 409 response shows the specific account-conflict reason, not a connection error', async () => {
    const response = new Response(JSON.stringify({ error: 'phone_already_linked' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
    });
    const { app, toasts, shown } = createHarness({
        data: null,
        error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: response },
    });

    await app.provisionOwnerAccess('resident-id');

    assert.deepEqual(toasts, ['رقم الجوال مربوط بحساب مالك آخر.']);
    assert.deepEqual(shown, [], 'a rejected call must never open the PIN modal');
});

test('a real fetch/network failure keeps the connection message', async () => {
    const { app, toasts, shown } = createHarness({
        data: null,
        error: { name: 'FunctionsFetchError', message: 'Failed to send request to Edge Function' },
    });

    await app.provisionOwnerAccess('resident-id');

    assert.deepEqual(toasts, ['تعذر الاتصال بـ Supabase. تحقق من الإنترنت ثم أعد المحاولة.']);
    assert.deepEqual(shown, [], 'a failed call must never open the PIN modal');
});



test('the PIN shown is the one the function returned, and it appears before the state refresh', async () => {
    const toasts = [];
    const shown = [];
    let rendered = false;
    const node = () => ({ textContent: '', dataset: {}, value: '', classList: { add() {}, remove() {} } });
    const pinNode = node();
    const sandbox = {
        console: { error() {} },
        requireManager: () => true,
        supabaseClient: { functions: { invoke: async () => ({
            data: { temporary_pin: '12345678', phone: '201012345678' },
            error: null,
        }) } },
        // التحديث بعد الرمز بيفشل: الرمز يظهر برضه لأنه جه من رد الدالة نفسه،
        // والمستخدم بيوصله تحذير إن الشاشة ما اتحدثتش.
        refreshResidentAfterOwnerAccess: async () => false,
        loadState: async () => false,
        renderAll: () => { rendered = true; },
        toast: message => toasts.push(message),
        state: { residents: [], buildingName: 'برج الاختبار' },
        document: {
            getElementById: id => (id === 'ownerTempPinValue' ? pinNode : node()),
            querySelectorAll: () => [],
        },
        setModalVisibility: (modal, visible) => shown.push(visible),
    };
    const app = vm.runInNewContext(
        `${crudSource}\n({ provisionOwnerAccess })`,
        sandbox,
        { filename: 'js/crud.js' }
    );

    await app.provisionOwnerAccess('resident-id');
    await new Promise(resolve => setTimeout(resolve, 0));

    assert.equal(pinNode.value, '12345678', 'the modal carries the response PIN, never a cached one');
    assert.deepEqual(shown, [true], 'the PIN is shown before the refresh settles');
    assert.equal(rendered, false, 'a failed refresh must not re-render with half-updated state');
    assert.deepEqual(toasts, [
        'تم إصدار الرمز، لكن تعذر تحديث الشقة في الشاشة. أعد تحميل الصفحة قبل إعادة الإصدار.'
    ]);
});
