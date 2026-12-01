const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const settings = fs.readFileSync(path.join(__dirname, '..', 'js', 'settings.js'), 'utf8');
const modals = fs.readFileSync(path.join(__dirname, '..', 'src', 'partials', 'modals.html'), 'utf8');

function load(residents) {
    const body = { innerHTML: '' };
    const card = { attrs: {}, setAttribute(key, value) { this.attrs[key] = value; } };
    const start = settings.indexOf('function getSubscriptionReviewLists');
    const end = settings.indexOf('function renderSubscriptionRulePreview');
    assert.ok(start > 0 && end > start);
    const sandbox = {
        state: { residents },
        document: { getElementById: id => (id === 'settingsSubscriptionReviewBody' ? body : id === 'settingsSubscriptionReviewCard' ? card : null) },
        esc: value => String(value),
        fmtNum: value => String(value),
        formatApartmentLabel: value => `شقة ${value}`,
        getCurrentSubscriptionAmount: resident => Number(resident.monthlyAmount) || 0,
        normalizeBillingStartMonth: value => (/^\d{4}-\d{2}(-01)?$/.test(String(value || '')) ? String(value) : null)
    };
    const api = vm.runInNewContext(`${settings.slice(start, end)}\n({ getSubscriptionReviewLists, renderSubscriptionReviewList })`, sandbox);
    return { api, body, card, sandbox };
}

test('subscription review lists zero-price apartments and apartments without an accounting start, and edits nothing', () => {
    const residents = [
        { id: '1', apartmentNumber: '1', monthlyAmount: 300, billingStartMonth: '2026-01-01' },
        { id: '2', apartmentNumber: '2', monthlyAmount: 0, billingStartMonth: '2026-01-01' },
        { id: '3', apartmentNumber: '10', monthlyAmount: 300 },
        { id: '4', apartmentNumber: '3', monthlyAmount: 0, billingStartMonth: '' }
    ];
    const before = JSON.stringify(residents);
    const { api, body, card } = load(residents);
    const lists = api.getSubscriptionReviewLists();
    assert.deepEqual(lists.zeroPrice, ['شقة 2', 'شقة 3']);
    assert.deepEqual(lists.noStart, ['شقة 3', 'شقة 10']);
    api.renderSubscriptionReviewList();
    assert.match(body.innerHTML, /اشتراك الشقة صفر \(2\)/);
    assert.match(body.innerHTML, /بدون تاريخ بدء محاسبة \(2\)/);
    assert.equal(card.attrs['data-needs-review'], 'true');
    assert.equal(JSON.stringify(residents), before, 'no data edited');
});

test('subscription review shows a clear all-good message when nothing needs review', () => {
    const { api, body, card } = load([{ id: '1', apartmentNumber: '1', monthlyAmount: 300, billingStartMonth: '2026-01-01' }]);
    api.renderSubscriptionReviewList();
    assert.match(body.innerHTML, /لا توجد شقق تحتاج مراجعة/);
    assert.equal(card.attrs['data-needs-review'], 'false');
});

test('settings subscriptions tab carries the review card and settings load renders it', () => {
    assert.match(modals, /id="settingsSubscriptionReviewCard"/);
    assert.match(modals, /id="settingsSubscriptionReviewBody"/);
    assert.match(settings, /renderSubscriptionRulePreview\(\);\s*renderSubscriptionReviewList\(\);/);
});

test('a suspended apartment is left out of the review lists, and comes back after its review month', () => {
    const state = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');
    const fnStart = state.indexOf('function isResidentBillingSuspendedNow');
    assert.ok(fnStart > 0);
    const residents = [
        { id: '1', apartmentNumber: '1', monthlyAmount: 0 },
        { id: '2', apartmentNumber: '2', monthlyAmount: 0, billingStatus: { status: 'suspended', sinceMonth: '2000-01-01', reviewMonth: '2999-01-01', reason: 'vacant' } },
        { id: '3', apartmentNumber: '3', monthlyAmount: 0, billingStatus: { status: 'suspended', sinceMonth: '2000-01-01', reviewMonth: '2001-01-01', reason: 'vacant' } }
    ];
    const { api, sandbox } = load(residents);
    // Use the real suspension rule from state.js with a fixed clock, so the review month is honored.
    sandbox.appNow = () => new Date(2026, 11, 1);
    vm.runInContext(state.slice(state.indexOf('const RESIDENT_SUSPEND_REASONS'), fnStart) + state.slice(fnStart, state.indexOf('\n}\n', fnStart) + 3), vm.createContext(sandbox));
    const lists = api.getSubscriptionReviewLists();
    assert.deepEqual(lists.zeroPrice, ['شقة 1', 'شقة 3']);
    assert.deepEqual(lists.noStart, ['شقة 1', 'شقة 3']);
});
