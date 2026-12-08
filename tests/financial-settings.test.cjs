const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'Africa/Cairo';
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const stateSource = read('js/state.js');
const settingsSource = read('js/settings.js');
const supabaseSource = read('js/supabase.js');
const renderSource = read('js/render.js');
const crudSource = read('js/crud.js');
const accessSource = read('js/access.js');
const html = read('index.html');
const css = read('css/style.css');
const migration = read('supabase/migrations/20261104034317_building_payment_subscription_settings.sql');

const fixedNow = new Date('2026-11-04T12:00:00+02:00');
class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow.getTime(); }
}

function loadStateHelpers(now = fixedNow) {
    class TestDate extends Date {
        constructor(...args) { super(...(args.length ? args : [now])); }
        static now() { return new Date(now).getTime(); }
    }
    return vm.runInNewContext(
        stateSource + '\n({ state, normalizePaymentSettings, applyNewBuildingPaymentDefaults, populatePaymentMethodOptions, getSubscriptionDueDeadline, isSubscriptionMonthOverdue, calculateIncomeAllocationPreview, calculateCumulativeDebt })',
        { Date: TestDate },
        { filename: 'js/state.js' }
    );
}

test('payment settings normalize every method and keep defaults backward compatible', () => {
    const app = loadStateHelpers();
    const defaults = app.normalizePaymentSettings({});
    assert.deepEqual(JSON.parse(JSON.stringify(defaults)), {
        cash: { enabled: true },
        wallet: { enabled: true, provider: '', accountName: '', number: '' },
        instapay: { enabled: true, accountName: '', address: '' },
        bank_transfer: { enabled: true, bankName: '', accountName: '', accountNumber: '', iban: '' }
    });

    const normalized = app.normalizePaymentSettings({
        cash: { enabled: false },
        wallet: { enabled: true, provider: 'Vodafone Cash', number: '01012345678', accountName: 'Owner' },
        instapay: { enabled: false, address: 'owner@instapay' },
        bank_transfer: { enabled: true, bankName: 'Bank', accountNumber: '123456', iban: 'EG123' }
    });
    assert.equal(normalized.cash.enabled, false);
    assert.equal(normalized.wallet.provider, 'Vodafone Cash');
    assert.equal(normalized.wallet.number, '01012345678');
    assert.equal(normalized.instapay.enabled, false);
    assert.equal(normalized.bank_transfer.bankName, 'Bank');
    assert.equal(normalized.wallet.provider.length <= 60, true);
});

test('collection payment selector exposes only enabled methods', () => {
    const app = loadStateHelpers();
    app.state.paymentSettings = app.normalizePaymentSettings({
        cash: { enabled: true },
        wallet: { enabled: false },
        instapay: { enabled: true },
        bank_transfer: { enabled: false }
    });
    const select = { innerHTML: '', value: '' };
    app.populatePaymentMethodOptions(select);
    assert.match(select.innerHTML, /value="cash"/);
    assert.match(select.innerHTML, /value="instapay"/);
    assert.doesNotMatch(select.innerHTML, /value="wallet"/);
    assert.doesNotMatch(select.innerHTML, /value="bank_transfer"/);
});

test('an existing disabled method remains selectable only while editing its old payment', () => {
    const app = loadStateHelpers();
    app.state.paymentSettings = app.normalizePaymentSettings({
        cash: { enabled: true },
        wallet: { enabled: false },
        instapay: { enabled: true },
        bank_transfer: { enabled: false }
    });
    const select = { innerHTML: '', value: '' };
    app.populatePaymentMethodOptions(select, 'wallet', true);
    assert.match(select.innerHTML, /wallet/);
    assert.match(select.innerHTML, /غير مفعّل حاليًا/);
    assert.equal(select.value, 'wallet');
    assert.doesNotMatch(select.innerHTML, /value="bank_transfer"/);
});

test('due day and grace period classify the current monthly balance without rewriting arrears', () => {
    const app = loadStateHelpers();
    app.state.subscriptionDueDay = 5;
    app.state.subscriptionGraceDays = 3;
    const beforeGraceEnds = new Date('2026-11-08T23:59:59+02:00');
    const afterGraceEnds = new Date('2026-11-09T00:00:00+02:00');
    assert.equal(app.isSubscriptionMonthOverdue('نوفمبر 2026', beforeGraceEnds), false);
    assert.equal(app.isSubscriptionMonthOverdue('نوفمبر 2026', afterGraceEnds), true);
    assert.equal(app.isSubscriptionMonthOverdue('invalid-month', afterGraceEnds), false);
});

test('current-month dues are excluded from arrears until the grace period ends', () => {
    const beforeGrace = loadStateHelpers('2026-11-08T23:59:59+02:00');
    beforeGrace.state.subscriptionDueDay = 5;
    beforeGrace.state.subscriptionGraceDays = 3;
    beforeGrace.state.residents = [{
        id: 'resident-1',
        createdAt: '2026-11-01T00:00:00+02:00',
        monthlyAmount: 100
    }];
    const before = beforeGrace.calculateCumulativeDebt('resident-1');
    assert.equal(before.totalDebt, 0);
    assert.deepEqual(JSON.parse(JSON.stringify(before.unpaidMonths)), []);

    const afterGrace = loadStateHelpers('2026-11-09T00:00:00+02:00');
    afterGrace.state.subscriptionDueDay = 5;
    afterGrace.state.subscriptionGraceDays = 3;
    afterGrace.state.residents = [{
        id: 'resident-1',
        createdAt: '2026-10-01T00:00:00+02:00',
        monthlyAmount: 100
    }];
    const after = afterGrace.calculateCumulativeDebt('resident-1');
    assert.equal(after.totalDebt, 200);
    assert.deepEqual(JSON.parse(JSON.stringify(after.unpaidMonths)), ['أكتوبر 2026', 'نوفمبر 2026']);

    const beforeWithPreviousArrears = loadStateHelpers('2026-11-08T23:59:59+02:00');
    beforeWithPreviousArrears.state.subscriptionDueDay = 5;
    beforeWithPreviousArrears.state.subscriptionGraceDays = 3;
    beforeWithPreviousArrears.state.residents = [{
        id: 'resident-1',
        createdAt: '2026-10-01T00:00:00+02:00',
        monthlyAmount: 100
    }];
    const previousOnly = beforeWithPreviousArrears.calculateCumulativeDebt('resident-1');
    assert.equal(previousOnly.totalDebt, 100);
    assert.deepEqual(JSON.parse(JSON.stringify(previousOnly.unpaidMonths)), ['أكتوبر 2026']);
});

test('oldest-first remains the default allocation order and selected-month-first is configurable', () => {
    const app = loadStateHelpers();
    app.state.residents = [{
        id: 'resident-1',
        createdAt: '2024-01-01T00:00:00.000Z',
        monthlyAmount: 100
    }];
    app.state.income = [];
    app.state.paymentAllocationPolicy = 'oldest_first';
    const oldestFirst = app.calculateIncomeAllocationPreview('resident-1', 150, 'مارس 2024');
    assert.deepEqual(JSON.parse(JSON.stringify(oldestFirst.allocations)), [
        { month: 'يناير 2024', amount: 100, amountCents: 10000 },
        { month: 'فبراير 2024', amount: 50, amountCents: 5000 }
    ]);

    app.state.paymentAllocationPolicy = 'selected_month_first';
    const selectedFirst = app.calculateIncomeAllocationPreview('resident-1', 150, 'مارس 2024');
    assert.deepEqual(JSON.parse(JSON.stringify(selectedFirst.allocations)), [
        { month: 'مارس 2024', amount: 100, amountCents: 10000 },
        { month: 'يناير 2024', amount: 50, amountCents: 5000 }
    ]);
});

test('settings UI persists method details and monthly collection rules per building', () => {
    for (const id of [
        'settingsPaymentCashEnabled', 'settingsPaymentWalletEnabled', 'settingsWalletProvider',
        'settingsWalletAccountName', 'settingsWalletNumber', 'settingsPaymentInstapayEnabled',
        'settingsInstapayAccountName', 'settingsInstapayAddress', 'settingsPaymentBankEnabled',
        'settingsBankName', 'settingsBankAccountName', 'settingsBankAccountNumber', 'settingsBankIban',
        'settingsSubscriptionDueDay', 'settingsSubscriptionGraceDays', 'settingsPaymentAllocationPolicy'
    ]) {
        assert.ok(html.includes('id="' + id + '"'), 'missing settings control #' + id);
    }
    assert.match(settingsSource, /SETTINGS_TABS = \['building','payments','subscriptions'/);
    assert.match(settingsSource, /state\.paymentSettings = paymentSettings/);
    assert.match(settingsSource, /state\.subscriptionDueDay = subscriptionDueDay/);
    assert.match(settingsSource, /state\.subscriptionGraceDays = subscriptionGraceDays/);
    assert.match(settingsSource, /state\.paymentAllocationPolicy = paymentAllocationPolicy/);
    assert.match(supabaseSource, /payment_settings: getBuildingPaymentSettings\(state\.paymentSettings\)/);
    assert.match(supabaseSource, /subscription_due_day: Math\.min\(28/);
    assert.match(supabaseSource, /payment_allocation_policy: \['oldest_first', 'selected_month_first'\]/);
});

test('enabled payment details are rendered in the read-only owner portal', () => {
    assert.match(accessSource, /كيف أدفع؟/);
    assert.match(accessSource, /method === 'bank_transfer'/);
    assert.match(accessSource, /settings\.iban/);
    assert.match(accessSource, /آخر موعد للدفع \$\{lastPaymentDayLabel\}/);
    assert.match(accessSource, /esc\(item\)/);
});

test('collection submission rejects payment methods that the manager has disabled', () => {
    assert.match(renderSource, /populatePaymentMethodOptions\(paymentMethodSelect/);
    assert.match(crudSource, /typeof isIncomePaymentMethodEnabled === 'function'[\s\S]*?isIncomePaymentMethodEnabled\(paymentMethod\)/);
    assert.match(crudSource, /paymentMethodSelect, payment\.paymentMethod \|\| '', true/);
});

test('database stores settings with validated constraints and preserves them in the atomic snapshot', () => {
    assert.match(migration, /ADD COLUMN IF NOT EXISTS payment_settings jsonb NOT NULL/);
    assert.match(migration, /buildings_payment_settings_shape_check/);
    assert.match(migration, /buildings_subscription_due_day_check/);
    assert.match(migration, /buildings_subscription_grace_days_check/);
    assert.match(migration, /buildings_payment_allocation_policy_check/);
    assert.match(migration, /invalid_building_payment_settings/);
    assert.match(migration, /invalid_subscription_due_day/);
    assert.match(migration, /invalid_subscription_grace_days/);
    assert.match(migration, /invalid_payment_allocation_policy/);
    assert.match(migration, /payment_settings = CASE/);
    assert.match(migration, /subscription_due_day = CASE/);
    assert.match(migration, /subscription_grace_days = CASE/);
    assert.match(migration, /payment_allocation_policy = CASE/);
    assert.match(migration, /v_version <> p_expected_version/);
});

test('settings card layout and payment details adapt to mobile screens', () => {
    assert.match(css, /\.settings-card-grid \{\s*display: grid;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    assert.ok(html.includes('class="settings-payment-card"'));
    assert.ok(html.includes('class="settings-payment-card settings-payment-card-wide"'));
    assert.match(css, /@media \(max-width: 640px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\);/, 'payment details stack on phones');
    assert.match(css, /\.settings-card-grid \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/, 'mobile keeps a compact two-column grid');
});

test('a new building starts with only cash on, existing buildings keep their methods', () => {
    const app = loadStateHelpers();
    const dbDefault = { cash: { enabled: true }, wallet: { enabled: true, provider: '', accountName: '', number: '' }, instapay: { enabled: true, accountName: '', address: '' }, bank_transfer: { enabled: true, bankName: '', accountName: '', accountNumber: '', iban: '' } };
    const fresh = JSON.parse(JSON.stringify(app.applyNewBuildingPaymentDefaults(dbDefault, true)));
    assert.equal(fresh.cash.enabled, true);
    assert.equal(fresh.wallet.enabled, false);
    assert.equal(fresh.instapay.enabled, false);
    assert.equal(fresh.bank_transfer.enabled, false);
    const existing = JSON.parse(JSON.stringify(app.applyNewBuildingPaymentDefaults(dbDefault, false)));
    assert.equal(existing.wallet.enabled, false, 'untouched default settings show off even when the building already has data');
    assert.equal(existing.instapay.enabled, false);
    const partial = JSON.parse(JSON.stringify(app.applyNewBuildingPaymentDefaults({ wallet: { enabled: true }, instapay: { enabled: true, address: 'a@instapay' }, bank_transfer: { enabled: true } }, false)));
    assert.equal(partial.wallet.enabled, true, 'a configured existing building keeps its methods as saved');
    assert.equal(partial.instapay.enabled, true);
    const configured = JSON.parse(JSON.stringify(app.applyNewBuildingPaymentDefaults({ wallet: { enabled: true, number: '01012345678' } }, true)));
    assert.equal(configured.wallet.enabled, true, 'a method with real details is never switched off');
    assert.match(supabaseSource, /applyNewBuildingPaymentDefaults\(building\.payment_settings, !Number\(building\.floor_count\) && !Number\(building\.apartments_per_floor\) && residents\.length === 0 && income\.length === 0\)/);
});

test('save still blocks a method the user turned on and left empty', () => {
    const src = settingsSource.slice(settingsSource.indexOf('function getPaymentMethodSettingsError'), settingsSource.indexOf('function clearSettingsFieldErrors'));
    const check = vm.runInNewContext(src + '; getPaymentMethodSettingsError');
    const base = () => ({ cash: { enabled: true }, wallet: { enabled: false }, instapay: { enabled: false }, bank_transfer: { enabled: false } });
    assert.equal(check(base()), null);
    const wallet = base(); wallet.wallet = { enabled: true, number: '' };
    assert.equal(check(wallet).fieldId, 'settingsWalletNumber');
    wallet.wallet.number = '01012345678';
    assert.equal(check(wallet), null);
});

test('payment-methods counter uses correct Arabic number agreement', () => {
    const start = settingsSource.indexOf('function enabledMethodsLabel');
    const fn = settingsSource.slice(start, settingsSource.indexOf('\n}\n', start) + 3);
    const helperStart = stateSource.indexOf('function arabicCount');
    const helpers = stateSource.slice(helperStart, stateSource.indexOf('\n}\n', helperStart) + 3);
    const forms = stateSource.slice(stateSource.indexOf('const APARTMENT_FORMS'), stateSource.indexOf('\n', stateSource.indexOf('const FLOOR_FORMS')));
    const ctx = vm.runInNewContext(`function fmtNum(n){return (Number(n)||0).toLocaleString('en-US')}; ${helpers}; ${forms}; ${fn}; ({ enabledMethodsLabel, arabicCount, APARTMENT_FORMS, FLOOR_FORMS })`);
    const label = ctx.enabledMethodsLabel;
    assert.equal(ctx.arabicCount(0, ctx.APARTMENT_FORMS), 'لا توجد شقق');
    assert.equal(ctx.arabicCount(1, ctx.APARTMENT_FORMS), 'شقة واحدة');
    assert.equal(ctx.arabicCount(2, ctx.APARTMENT_FORMS), 'شقتان');
    assert.equal(ctx.arabicCount(6, ctx.APARTMENT_FORMS), '6 شقق');
    assert.equal(ctx.arabicCount(11, ctx.APARTMENT_FORMS), '11 شقة');
    assert.equal(ctx.arabicCount(4, ctx.FLOOR_FORMS), '4 أدوار');
    assert.equal(ctx.arabicCount(12, ctx.FLOOR_FORMS), '12 دورًا');
    assert.ok(!/<\/b> (دور|شقة)</.test(html), 'sidebar counts carry their own noun');
    assert.equal(label(0), 'لا توجد طرق مفعّلة');
    assert.equal(label(1), 'طريقة واحدة مفعّلة');
    assert.equal(label(2), 'طريقتان مفعّلتان');
    assert.equal(label(3), '3 طرق مفعّلة');
    assert.equal(label(4), '4 طرق مفعّلة');
    assert.ok(!/<\/b> طرق مفعّلة/.test(html), 'the static plural label must not follow the number');
});
