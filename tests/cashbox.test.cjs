const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const migration = read('supabase/migrations/20261103105908_cashbox_funds_and_transfers.sql');
const cashbox = read('js/cashbox.js');
const supabase = read('js/supabase.js');
const state = read('js/state.js');
const crud = read('js/crud.js');
const render = read('js/render.js');
const app = read('js/app.js');
const html = read('index.html');

test('cash accounts use the existing financial source of truth', () => {
    assert.match(migration, /cash_account_code text NOT NULL DEFAULT 'main'/);
    assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.cash_transfers/);
    assert.match(migration, /UNIQUE \(building_id, request_id\)/);
    assert.match(migration, /private\.get_cashbox_summary/);
    assert.match(migration, /public\.get_cashbox_summary/);
    assert.match(migration, /private\.transfer_cash_between_accounts/);
    assert.match(migration, /public\.transfer_cash_between_accounts/);
    assert.match(migration, /cash_account_code = EXCLUDED\.cash_account_code/);
    assert.match(migration, /insufficient_fund_balance/);
    assert.match(migration, /state_version = state_version \+ 1/);
    assert.match(migration, /INSERT INTO public\.audit_logs/);
});

test('cash transfers are manager-only, read-only to clients, and idempotent', () => {
    assert.match(migration, /ALTER TABLE public\.cash_transfers ENABLE ROW LEVEL SECURITY/);
    assert.match(migration, /REVOKE ALL ON public\.cash_transfers FROM PUBLIC, anon, authenticated/);
    assert.match(migration, /GRANT SELECT ON public\.cash_transfers TO authenticated/);
    assert.match(migration, /cash_transfers_manager_read[\s\S]*?member\.role = 'manager'/);
    assert.match(migration, /transfer\.request_id = p_request_id/);
    assert.match(migration, /v_version <> p_expected_version/);
    assert.match(cashbox, /p_expected_version: activeBuildingVersion/);
    assert.match(cashbox, /if \(data\?\.conflict\)[\s\S]*?await reloadCashboxBuildingState\(\)/);
    assert.match(cashbox, /if \(data\.duplicate\)[\s\S]*?await reloadCashboxBuildingState\(\)/);
    assert.match(migration, /FOR UPDATE/);
    assert.match(migration, /insufficient_balance/);
    assert.match(migration, /REVOKE ALL ON FUNCTION public\.transfer_cash_between_accounts/);
    assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.transfer_cash_between_accounts[\s\S]*TO authenticated/);
    assert.doesNotMatch(migration, /GRANT (?:ALL|INSERT|UPDATE|DELETE) ON public\.cash_transfers TO authenticated/);
});

test('expense submissions preserve the selected cash account and preview its balance', () => {
    assert.match(html, /id="expenseCashAccount"/);
    assert.match(crud, /cashAccountCode = (?:\/\*\* @type \{any\} \*\/ \()?document\.getElementById\('expenseCashAccount'\)/);
    assert.match(crud, /getCashAccountBalance\(cashAccountCode\)/);
    assert.match(crud, /cashAccountCode, date: new Date\(\)\.toISOString\(\)/);
    assert.match(supabase, /cash_account_code: e\.cashAccountCode \|\| 'main'/);
    assert.match(supabase, /cashAccountCode: row\.cash_account_code \|\| 'main'/);
});

test('cashbox screens and summaries are manager-only in the application', () => {
    assert.match(state, /cashAccountBalances: \{ main: 0, development: 0, emergency: 0 \}/);
    assert.match(state, /cashTransfers: \[\]/);
    assert.match(supabase, /currentUserRole === 'manager'[\s\S]*?get_cashbox_summary/);
    assert.match(supabase, /initializeCashboxAccountingSnapshot\(\)/);
    assert.match(cashbox, /if \(currentUserRole !== 'manager'\) return/);
    assert.match(render, /renderCashbox\(\)/);
    assert.match(app, /'dashboard','income','expenses','cashbox','residents','reports'/);
    assert.match(html, /id="tab-cashbox"/);
    assert.match(html, /id="cashTransfersList"/);
    assert.match(html, /id="cashBalance-total"/);
    assert.match(cashbox, /reduce\(\(sum, code\) => sum \+ getCashAccountBalance\(code\), 0\)/);
    assert.match(html, /src="js\/cashbox\.js\?v=/);
});

test('cashbox exposes per-fund monthly income, expenses and net transfers', () => {
    assert.match(html, /id="cashboxSummaryMonth"/);
    assert.match(html, /id="cashboxSummaryRows"/);
    assert.match(render, /'cashboxSummaryMonth'/);
    assert.match(cashbox, /function calculateFundMovement\(month\)/);
    assert.match(cashbox, /function renderCashboxMovementSummary\(\)/);
    assert.match(cashbox, /transfersIn/);
    assert.match(cashbox, /transfersOut/);
    assert.match(cashbox, /cashMonthLabelFromIso\(item\.transferredAt\) !== month/);
    assert.match(cashbox, /renderCashboxMovementSummary\(\);/);
});

test('income form shows the selected resident outstanding balance before saving', () => {
    assert.match(html, /id="incomeOutstandingHint"/);
    assert.match(crud, /getMonthOutstanding\(resident, month\)/);
    assert.match(crud, /calculateCumulativeDebt\(resident\.id\)/);
    assert.match(crud, /متأخرات حالية/);
});

test('hasValidCashboxBalances validates all required cash accounts', () => {
    const sandbox = { module: { exports: {} } };
    const src = cashbox.replace('// @ts-check', '');
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    const fn = vm.runInContext('hasValidCashboxBalances', sandbox);

    assert.equal(fn(null), false);
    assert.equal(fn({}), false);
    assert.equal(fn({ main: 0 }), false);
    assert.equal(fn({ main: 0, development: 0, emergency: 0 }), true);
    assert.equal(fn({ main: -100, development: 0, emergency: 0 }), true);
    assert.equal(fn({ main: 0, development: -50, emergency: 0 }), false);
    assert.equal(fn({ main: 0, development: 0, emergency: -1 }), false);
    assert.equal(fn({ main: 0, development: '100', emergency: 0 }), false);
    assert.equal(fn({ main: 0, development: NaN, emergency: 0 }), false);
    assert.equal(fn({ main: 0, development: 0, emergency: 0, extra: 100 }), false);
});

test('normalizeCashboxSummary validates structure and converts amounts', () => {
    const sandbox = { module: { exports: {} } };
    const src = cashbox.replace('// @ts-check', '');
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    const fn = vm.runInContext('normalizeCashboxSummary', sandbox);

    const valid = {
        balances: { main: 1000, development: 200, emergency: 50 },
        transfers: [{
            id: 't1', from_account_code: 'main', to_account_code: 'development',
            amount: '150.50', transferred_at: '2026-11-01T10:00:00Z', notes: null
        }]
    };
    const result = fn(valid);
    assert.equal(result.balances.main, 1000);
    assert.equal(result.transfers[0].amount, 150.5);

    assert.throws(() => fn(null), /Invalid cashbox summary/);
    assert.throws(() => fn({ balances: { main: 0, development: 0, emergency: 0 }, transfers: 'not-array' }), /Invalid cashbox summary/);
    assert.throws(() => fn({ balances: { main: 0, development: -1, emergency: 0 }, transfers: [] }), /Invalid cashbox summary/);
});

test('collections route into the cash account chosen at collection time', () => {
    const incomeMigration = read('supabase/migrations/20261105090000_income_cash_account_allocation.sql');
    assert.match(incomeMigration, /ALTER TABLE public\.income\s+ADD COLUMN IF NOT EXISTS cash_account_code text NOT NULL DEFAULT 'main'/);
    assert.match(incomeMigration, /income_cash_account_code_check/);
    assert.match(incomeMigration, /CREATE OR REPLACE FUNCTION private\.get_cashbox_summary/);
    assert.match(incomeMigration, /COALESCE\(NULLIF\(payment\.cash_account_code, ''\), 'main'\) = 'main'/);
    assert.match(incomeMigration, /AND payment\.cash_account_code = 'development'/);
    assert.match(incomeMigration, /AND payment\.cash_account_code = 'emergency'/);
    assert.match(incomeMigration, /CREATE OR REPLACE FUNCTION private\.get_monthly_cashbox_close/);
    assert.match(incomeMigration, /SELECT COALESCE\(NULLIF\(payment\.cash_account_code, ''\), 'main'\)::text, 'income'::text/);
    assert.match(incomeMigration, /CREATE OR REPLACE FUNCTION private\.persist_building_snapshot/);
    assert.match(incomeMigration, /RAISE EXCEPTION 'invalid_income_cash_account_code'/);
    assert.match(incomeMigration, /UPDATE public\.income allocated_income/);
    assert.match(incomeMigration, /-- Fund accounts may only spend money explicitly transferred or collected into them\./);
});

test('income forms, snapshots and accounting carry the destination cash account', () => {
    assert.match(html, /id="incomeCashAccount"/);
    assert.match(html, /id="incomeEditCashAccount"/);
    assert.match(crud, /cashAccountCode = (?:\/\*\* @type \{any\} \*\/ \()?document\.getElementById\('incomeCashAccount'\)/);
    assert.match(crud, /cashAccountSelect = \/\*\* @type \{HTMLSelectElement\} \*\/ \(document\.getElementById\('incomeEditCashAccount'\)\)/);
    assert.match(crud, /cashAccountCode = cashAccountSelect\?\.value \|\| 'main'/);
    assert.match(crud, /appendRow\(item\.amount, item\.month, 'subscription', options\.cashAccountCode\)/);
    assert.match(supabase, /cash_account_code: i\.cashAccountCode \|\| 'main'/);
    assert.match(supabase, /id,resident_id,amount,month,notes,payment_method,cash_account_code,purpose_code,settlement_adjustment_id,paid_at/);
    assert.match(cashbox, /income: byAccount\(\)/);
    assert.match(cashbox, /next\.income\[code\] - previous\.income\[code\]/);
    assert.match(render, /renderCashAccountLabel\(i\.cashAccountCode\)/);
});

test('main balance still sums income and expenses while fund balances follow their own rows', () => {
    assert.match(migration, /'main',[\s\S]*?SUM\(payment\.amount\)/);
    assert.match(migration, /'development',[\s\S]*?to_account_code = 'development'/);
    assert.match(migration, /'emergency',[\s\S]*?to_account_code = 'emergency'/);
});

test('all client-side JavaScript modules parse without syntax errors', () => {
    const jsDirectory = path.join(root, 'js');
    for (const file of fs.readdirSync(jsDirectory).filter(name => name.endsWith('.js'))) {
        assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.join(jsDirectory, file), 'utf8'), { filename: file }), file);
    }
});


test('cashbox UI applies starting balance, collection and expense deltas in cents', () => {
    const sandbox = {
        state: {
            startingBalance: 1000,
            income: [{ amount: 100.10 }, { amount: 40.05, cashAccountCode: 'development' }],
            expenses: [
                { amount: 50.05, cashAccountCode: 'main' },
                { amount: 20.10, cashAccountCode: 'development' },
                { amount: 10.05, cashAccountCode: 'emergency' }
            ],
            cashAccountBalances: { main: 500, development: 200, emergency: 300 }
        }
    };
    const accounting = vm.runInNewContext(
        `${cashbox}\n({ calculateCashboxAccountingTotals, initializeCashboxAccountingSnapshot, syncCashboxBalancesAfterSnapshot, getState: () => state })`,
        sandbox,
        { filename: 'js/cashbox.js' }
    );

    accounting.initializeCashboxAccountingSnapshot();
    sandbox.state.startingBalance += 25.25;
    sandbox.state.income.push({ amount: 30.30 }, { amount: 12.12, cashAccountCode: 'emergency' });
    sandbox.state.expenses.push(
        { amount: 5.05, cashAccountCode: 'main' },
        { amount: 4.04, cashAccountCode: 'development' },
        { amount: 3.03, cashAccountCode: 'emergency' }
    );

    assert.deepEqual(
        JSON.parse(JSON.stringify(accounting.calculateCashboxAccountingTotals())),
        {
            startingBalance: 102525,
            income: { main: 13040, development: 4005, emergency: 1212 },
            expenses: { main: 5510, development: 2414, emergency: 1308 }
        }
    );
    assert.equal(accounting.syncCashboxBalancesAfterSnapshot(), true);
    assert.deepEqual(
        JSON.parse(JSON.stringify(accounting.getState().cashAccountBalances)),
        { main: 550.50, development: 195.96, emergency: 309.09 }
    );
    assert.equal(accounting.syncCashboxBalancesAfterSnapshot(), true);
    assert.deepEqual(
        JSON.parse(JSON.stringify(accounting.getState().cashAccountBalances)),
        { main: 550.50, development: 195.96, emergency: 309.09 }
    );
});


function createCashboxDomSandbox(overrides = {}) {
    const { state: stateOverrides = {}, currentUserRole = 'manager', ...elementOverrides } = overrides;
    const elements = new Map();
    const makeElement = (id, initial = {}) => {
        const element = {
            id,
            textContent: '',
            innerHTML: '',
            value: '',
            disabled: false,
            className: '',
            classes: new Set(),
            classList: {
                add(name) { element.classes.add(name); },
                remove(name) { element.classes.delete(name); },
                contains(name) { return element.classes.has(name); }
            },
            ...initial
        };
        elements.set(id, element);
        return element;
    };
    [
        'cashBalance-main', 'cashBalance-development', 'cashBalance-emergency',
        'cashBalance-total', 'cashTransfersList', 'cashTransferPreview',
        'cashTransferPreviewText', 'cashTransferSubmitButton',
        'cashTransferFrom', 'cashTransferTo', 'cashTransferAmount', 'cashTransferNotes',
        'cashboxRecentMovements', 'cashboxMovementsAccount'
    ].forEach(id => makeElement(id));
    Object.assign(elements.get('cashTransferFrom'), { value: 'main' });
    Object.assign(elements.get('cashTransferTo'), { value: 'development' });
    Object.assign(elements.get('cashTransferAmount'), { value: '10' });
    for (const [id, value] of Object.entries(elementOverrides)) {
        const element = elements.get(id);
        if (!element) throw new Error(`Unknown cashbox test element: ${id}`);
        Object.assign(element, value);
    }

    const sandbox = {
        state: {
            cashAccountBalances: { main: 100, development: 20, emergency: 30 },
            cashTransfers: [],
            ...stateOverrides
        },
        currentUserRole,
        document: { getElementById: id => elements.get(id) || null },
        ...digitHelpers, fmtNum: value => Number(value).toFixed(2),
        formatDate: value => String(value || ''),
        esc: value => String(value ?? '').replace(/[&<>"']/g, character => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[character]),
        console
    };
    const api = vm.runInNewContext(
        `${cashbox}\n({ renderCashbox, previewCashTransfer, getCashAccountBalance, buildCashboxMovements, renderCashboxRecentMovements })`,
        sandbox,
        { filename: 'js/cashbox.js' }
    );
    return { api, elements, sandbox };
}

test('cashbox renderer displays all three balances, total and safely escaped transfer history', () => {
    const { api, elements } = createCashboxDomSandbox({
        state: {
            cashAccountBalances: { main: 1120, development: 150, emergency: 175 },
            cashTransfers: [{
                fromAccountCode: 'main',
                toAccountCode: 'development',
                amount: 400,
                notes: '<img src=x onerror=alert(1)>',
                transferredAt: '2026-11-03'
            }]
        }
    });

    api.renderCashbox();

    const currency = ' <span class="ds-amount__currency">ج.م</span>';
    assert.equal(elements.get('cashBalance-main').innerHTML, '1120.00' + currency);
    assert.equal(elements.get('cashBalance-development').innerHTML, '150.00' + currency);
    assert.equal(elements.get('cashBalance-emergency').innerHTML, '175.00' + currency);
    assert.equal(elements.get('cashBalance-total').innerHTML, '1445.00' + currency);
    assert.ok(elements.get('cashTransfersList').innerHTML.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.doesNotMatch(elements.get('cashTransfersList').innerHTML, /<img/);
});

test('cashbox funds screen shows incoming/outgoing transfers and the last 10 movements', () => {
    assert.match(html, /id="cashboxRecentMovements"/);
    assert.match(html, /id="cashboxMovementsAccount"/);
    assert.match(html, /آخر ١٠ حركات/);
    assert.match(cashbox, /function buildCashboxMovements\(\)/);
    assert.match(cashbox, /function renderCashboxRecentMovements\(\)/);
    assert.match(cashbox, /renderCashboxRecentMovements\(\);/);
    assert.match(cashbox, /تحويلات داخلة:/);
    assert.match(cashbox, /تحويلات خارجة:/);
    assert.match(cashbox, /\.slice\(0, 10\)/);
});

test('cashbox recent movements merge collections, expenses and both transfer directions', () => {
    const { api, elements } = createCashboxDomSandbox({
        state: {
            cashAccountBalances: { main: 0, development: 0, emergency: 0 },
            income: [
                { id: 'i1', amount: 100, cashAccountCode: 'development', date: '2026-11-01T10:00:00Z', notes: 'اشتراك' },
                { id: 'i2', amount: 50, cashAccountCode: 'main', date: '2026-11-01T09:00:00Z' }
            ],
            expenses: [
                { id: 'e1', title: 'كهرباء', amount: 30, cashAccountCode: 'main', date: '2026-11-01T11:00:00Z' }
            ],
            cashTransfers: [
                { id: 't1', fromAccountCode: 'main', toAccountCode: 'development', amount: 20, notes: 'دعم', transferredAt: '2026-11-01T12:00:00Z' }
            ]
        }
    });

    const movements = JSON.parse(JSON.stringify(api.buildCashboxMovements()));
    assert.equal(movements.length, 5);
    assert.deepEqual(movements.map(m => m.kind), ['transfer-out', 'transfer-in', 'expense', 'income', 'income']);
    assert.equal(movements[0].direction, -1);
    assert.equal(movements[1].accountCode, 'development');
    assert.equal(movements.find(m => m.kind === 'expense').notes, 'كهرباء');

    api.renderCashbox();
    const list = elements.get('cashboxRecentMovements').innerHTML;
    assert.match(list, /تحويل صادر/);
    assert.match(list, /تحويل وارد/);
    assert.match(list, /كهرباء/);

    elements.get('cashboxMovementsAccount').value = 'main';
    api.renderCashboxRecentMovements();
    const onlyMain = elements.get('cashboxRecentMovements').innerHTML;
    assert.match(onlyMain, /تحويل صادر/);
    assert.doesNotMatch(onlyMain, /تحويل وارد/);
    assert.doesNotMatch(onlyMain, /اشتراك/);
});

test('cashbox recent movements are capped at ten entries', () => {
    const income = Array.from({ length: 12 }, (_, index) => ({
        id: `i${index}`, amount: 10, cashAccountCode: 'main',
        date: `2026-11-${String(index + 1).padStart(2, '0')}T10:00:00Z`
    }));
    const { api, elements } = createCashboxDomSandbox({
        state: { cashAccountBalances: { main: 0, development: 0, emergency: 0 }, income }
    });

    assert.equal(api.buildCashboxMovements().length, 12);
    api.renderCashboxRecentMovements();
    const html = elements.get('cashboxRecentMovements').innerHTML;
    assert.equal((html.match(/<article/g) || []).length, 10);
});

test('cashbox renderer does not expose manager balances in the owner role', () => {
    const { api, elements } = createCashboxDomSandbox({
        currentUserRole: 'owner',
        state: { cashAccountBalances: { main: 900, development: 0, emergency: 0 } }
    });

    api.renderCashbox();

    assert.equal(elements.get('cashBalance-main').textContent, '');
    assert.equal(elements.get('cashBalance-total').textContent, '');
});

test('cash transfer preview requires a reason and disables invalid or over-balance transfers', () => {
    const { api, elements } = createCashboxDomSandbox();

    elements.get('cashTransferAmount').value = '125';
    api.previewCashTransfer();
    assert.equal(elements.get('cashTransferSubmitButton').disabled, true);
    assert.match(elements.get('cashTransferPreviewText').textContent, /الرصيد المتاح/);

    elements.get('cashTransferTo').value = 'main';
    elements.get('cashTransferAmount').value = '10';
    api.previewCashTransfer();
    assert.equal(elements.get('cashTransferSubmitButton').disabled, true);
    assert.match(elements.get('cashTransferPreviewText').textContent, /صندوقين مختلفين/);

    elements.get('cashTransferTo').value = 'development';
    elements.get('cashTransferAmount').value = '25';
    api.previewCashTransfer();
    assert.equal(elements.get('cashTransferSubmitButton').disabled, true);
    assert.match(elements.get('cashTransferPreviewText').textContent, /سبب التحويل/);

    elements.get('cashTransferNotes').value = 'دعم صندوق التطوير';
    api.previewCashTransfer();
    assert.equal(elements.get('cashTransferSubmitButton').disabled, false);
    assert.match(elements.get('cashTransferPreviewText').textContent, /الرصيد بعد التحويل/);
});

test('cash transfer requires a non-empty reason in the form', () => {
    assert.match(html, /id="cashTransferNotes"[\s\S]*?required/);
    assert.match(html, /ds-field__label">سبب التحويل \(مطلوب\)</);
    assert.doesNotMatch(html, /سبب التحويل \(اختياري\)/);
    assert.match(cashbox, /const validReason = notes\.length > 0/);
    assert.match(cashbox, /const valid = validAmount && validAccounts && sufficient && validReason/);
    assert.match(cashbox, /if \(!notes\) \{\s*toast\('سبب التحويل مطلوب/);
    assert.match(cashbox, /أدخل سبب التحويل لإتمام العملية/);
});


test('cash transfer idempotency keys cannot be reused with a different payload', () => {
    const migration = read('supabase/migrations/20261103153941_cash_transfer_idempotency_payload.sql');
    const integration = read('tests/atomic-persistence.integration.sql');
    assert.match(migration, /transfer\.from_account_code, transfer\.to_account_code/);
    assert.match(migration, /v_existing_from_account_code IS DISTINCT FROM p_from_account_code/);
    assert.match(migration, /v_existing_to_account_code IS DISTINCT FROM p_to_account_code/);
    assert.match(migration, /v_existing_amount IS DISTINCT FROM p_amount/);
    assert.match(migration, /v_existing_notes IS DISTINCT FROM NULLIF\(btrim\(p_notes\), ''\)/);
    assert.match(migration, /cash_transfer_idempotency_key_reused/);
    assert.match(integration, /changed cash transfer payload reused an existing request id/);
    assert.match(integration, /cash_transfer_idempotency_key_reused/);
});

test('month movement counts an expense on the day it was paid, matching the month close', () => {
    const clockStart = state.indexOf('const APP_TIME_ZONE');
    const clockEnd = state.indexOf('/** Reads the server time');
    const fnStart = cashbox.indexOf('/** Month label of a moment as it was in Cairo');
    const fnEnd = cashbox.indexOf('function getCashboxSummaryMonth()');
    const movementStart = cashbox.indexOf('function calculateFundMovement(month)');
    const movementEnd = cashbox.indexOf('/** مبلغ بصيغة موحّدة');
    const monthsNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const run = (expenses, month) => vm.runInNewContext(
        `${state.slice(clockStart, clockEnd)}\n${cashbox.slice(fnStart, fnEnd)}\n${cashbox.slice(movementStart, movementEnd)}\ncalculateFundMovement(month)`,
        { state: { income: [], expenses, cashTransfers: [] }, CASH_ACCOUNTS: { main: {} }, monthsNames, month, fmtNum: String, document: undefined }
    );
    // فاتورة نوفمبر اتسددت في ٢ ديسمبر: تخص ديسمبر في تقرير الإقفال، وكذلك في ملخص الصندوق.
    const late = [{ id: 'x', amount: 100, month: 'نوفمبر 2026', date: '2026-12-02T10:00:00.000Z', cashAccountCode: 'main' }];
    assert.equal(run(late, 'ديسمبر 2026').main.expenses, 10000);
    assert.equal(run(late, 'نوفمبر 2026').main.expenses, 0);
    // مصروف بلا تاريخ صالح يفضل على شهر إدخاله.
    assert.equal(run([{ id: 'y', amount: 40, month: 'نوفمبر 2026', cashAccountCode: 'main' }], 'نوفمبر 2026').main.expenses, 4000);
});

test('month movement counts income on the day it was received in Cairo, not for the month it pays', () => {
    const clockStart = state.indexOf('const APP_TIME_ZONE');
    const clockEnd = state.indexOf('/** Reads the server time');
    const fnStart = cashbox.indexOf('/** Month label of a moment as it was in Cairo');
    const fnEnd = cashbox.indexOf('function getCashboxSummaryMonth()');
    const movementStart = cashbox.indexOf('function calculateFundMovement(month)');
    const movementEnd = cashbox.indexOf('/** مبلغ بصيغة موحّدة');
    assert.ok(clockStart > 0 && clockEnd > clockStart && fnStart > 0 && movementStart > fnEnd && movementEnd > movementStart);
    const monthsNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const run = (income, month) => vm.runInNewContext(
        `${state.slice(clockStart, clockEnd)}\n${cashbox.slice(fnStart, fnEnd)}\n${cashbox.slice(movementStart, movementEnd)}\ncalculateFundMovement(month)`,
        { state: { income, expenses: [], cashTransfers: [] }, CASH_ACCOUNTS: { main: {} }, monthsNames, month, fmtNum: String, document: undefined }
    );
    const pay = (id, amount, month, date) => ({ id, amount, month, date, cashAccountCode: 'main' });
    const october = run([pay('a', 140, 'نوفمبر 2026', '2026-10-20T09:00:00.000Z'), pay('b', 60, 'نوفمبر 2026', '2026-11-05T09:00:00.000Z')], 'أكتوبر 2026');
    const november = run([pay('a', 140, 'نوفمبر 2026', '2026-10-20T09:00:00.000Z'), pay('b', 60, 'نوفمبر 2026', '2026-11-05T09:00:00.000Z')], 'نوفمبر 2026');
    assert.equal(october.main.income, 14000);
    assert.equal(november.main.income, 6000);
    // 28 December paid for January belongs to December, in the following year's January it adds nothing.
    const advance = [pay('c', 200, 'يناير 2027', '2026-12-28T10:00:00.000Z')];
    assert.equal(run(advance, 'ديسمبر 2026').main.income, 20000);
    assert.equal(run(advance, 'يناير 2027').main.income, 0);
    // 31 Oct 22:30 UTC is already 1 Nov 00:30 in Cairo, whatever the device timezone is.
    const midnight = [pay('d', 75, 'أكتوبر 2026', '2026-10-31T22:30:00.000Z')];
    assert.equal(run(midnight, 'نوفمبر 2026').main.income, 7500);
    assert.equal(run(midnight, 'أكتوبر 2026').main.income, 0);
    // A payment without a usable date keeps the month it was entered for.
    assert.equal(run([pay('e', 50, 'نوفمبر 2026', '')], 'نوفمبر 2026').main.income, 5000);
    // Opening balance: everything before the month, same basis as the movement.
    const open = (income, expenses, transfers, month) => vm.runInNewContext(
        `${state.slice(clockStart, clockEnd)}\n${cashbox.slice(fnStart, fnEnd)}\n${cashbox.slice(movementStart, movementEnd)}\ncalculateFundOpening(month)`,
        { state: { income, expenses, cashTransfers: transfers, startingBalance: 0 }, CASH_ACCOUNTS: { main: {}, development: {} }, monthsNames, month, fmtNum: String, document: undefined }
    );
    const exp = (id, amount, month) => ({ id, amount, month, cashAccountCode: 'main' });
    const adv = [pay('a', 140, 'نوفمبر 2026', '2026-10-20T09:00:00.000Z'), pay('b', 60, 'نوفمبر 2026', '2026-11-05T09:00:00.000Z')];
    const tr = [{ amount: 30, fromAccountCode: 'main', toAccountCode: 'development', transferredAt: '2026-10-25T09:00:00.000Z' }];
    assert.equal(open(adv, [exp('x', 40, 'أكتوبر 2026'), exp('y', 500, 'نوفمبر 2026')], tr, 'نوفمبر 2026').main, 14000 - 4000 - 3000);
    assert.equal(open(adv, [], tr, 'نوفمبر 2026').development, 3000);
    assert.equal(open(adv, [], tr, 'أكتوبر 2026').main, 0);
    assert.equal(open(adv, [], tr, 'ديسمبر 2026').main, 14000 + 6000 - 3000);
    assert.equal(open(adv, [], tr, 'غير معروف').main, 0);
    assert.equal(vm.runInNewContext(`${state.slice(clockStart, clockEnd)}\n${cashbox.slice(fnStart, fnEnd)}\n${cashbox.slice(movementStart, movementEnd)}\ncalculateFundOpening(month)`, { state: { income: [], expenses: [], cashTransfers: [], startingBalance: 500.5 }, CASH_ACCOUNTS: { main: {}, development: {} }, monthsNames, month: 'نوفمبر 2026', fmtNum: String, document: undefined }).main, 50050);
});

test('a blank expense cash account counts as the main fund in both cashbox readers', () => {
    const fallback = read('supabase/migrations/20261208181600_cashbox_expense_account_fallback.sql');
    assert.match(fallback, /CREATE OR REPLACE FUNCTION private\.get_cashbox_summary/);
    for (const fund of ['main', 'development', 'emergency']) {
        assert.match(fallback, new RegExp(`AND COALESCE\\(NULLIF\\(expense\\.cash_account_code, ''\\), 'main'\\) = '${fund}'`));
    }
    assert.doesNotMatch(fallback, /AND expense\.cash_account_code = '(?:main|development|emergency)'/);
    assert.match(fallback, /CREATE OR REPLACE FUNCTION private\.get_monthly_cashbox_close/);
    assert.match(fallback, /SELECT COALESCE\(NULLIF\(expense\.cash_account_code, ''\), 'main'\), 'expense'::text/);
    assert.doesNotMatch(fallback, /COALESCE\(expense\.cash_account_code, 'main'\)/);
});
