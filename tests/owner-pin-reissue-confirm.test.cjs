const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const crudSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'crud.js'), 'utf8');

// إعادة إصدار PIN بتلغي رمز المالك الحالي، فلازم تأكيد قبلها. الاختبارات دي بتثبت إن
// الإلغاء = مفيش نداء للـEdge Function، وإن أول إنشاء لحساب مش محتاج تأكيد.
function createHarness({ residents = [], confirmed = true } = {}) {
    const invokes = [];
    const confirms = [];
    const toasts = [];
    const sandbox = {
        console: { error() {} },
        requireManager: () => true,
        state: { residents, buildingName: 'برج الهدى' },
        supabaseClient: {
            functions: {
                invoke: async (name, options) => {
                    invokes.push({ name, body: options?.body });
                    return { data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send request to Edge Function' } };
                },
            },
        },
        appConfirmRecord: async options => {
            confirms.push(options);
            return confirmed;
        },
        formatApartmentLabelArabic: value => `شقة ${value}`,
        toast: (message, kind) => toasts.push({ message, kind }),
    };
    const app = vm.runInNewContext(
        `${crudSource}\n({ provisionOwnerAccess })`,
        sandbox,
        { filename: 'js/crud.js' }
    );
    return { app, invokes, confirms, toasts };
}

const linked = [{ id: 'resident-1', name: 'أحمد', apartmentNumber: '5', phone: '01012345678', userId: 'user-1' }];
const unlinked = [{ id: 'resident-2', name: 'منى', apartmentNumber: '7', phone: '01098765432' }];

test('cancelling the re-issue confirmation sends nothing to the Edge Function', async () => {
    const { app, invokes, confirms } = createHarness({ residents: linked, confirmed: false });

    await app.provisionOwnerAccess('resident-1');

    assert.equal(confirms.length, 1);
    assert.equal(invokes.length, 0);
    assert.match(confirms[0].message, /هيتلغي رمز دخول المالك الحالي/);
});

test('confirming the re-issue keeps the same request shape as before', async () => {
    const { app, invokes, confirms } = createHarness({ residents: linked, confirmed: true });

    await app.provisionOwnerAccess('resident-1');

    assert.equal(confirms.length, 1);
    assert.equal(JSON.stringify(invokes), JSON.stringify([{ name: 'manage-owner-access', body: { resident_id: 'resident-1' } }]));
});

test('creating a first owner account asks for its own confirmation, not the re-issue one', async () => {
    const { app, invokes, confirms } = createHarness({ residents: unlinked, confirmed: true });

    await app.provisionOwnerAccess('resident-2');

    assert.equal(confirms.length, 1);
    assert.match(confirms[0].message, /هنعمل حساب دخول جديد لمالك/);
    assert.equal(confirms[0].acceptLabel, 'إنشاء حساب المالك');
    assert.equal(JSON.stringify(invokes), JSON.stringify([{ name: 'manage-owner-access', body: { resident_id: 'resident-2' } }]));
});

test('cancelling the create-account confirmation sends nothing to the Edge Function', async () => {
    const { app, invokes, confirms } = createHarness({ residents: unlinked, confirmed: false });

    await app.provisionOwnerAccess('resident-2');

    assert.equal(confirms.length, 1);
    assert.equal(invokes.length, 0);
});
