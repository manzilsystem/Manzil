// @ts-check
const CASH_ACCOUNTS = Object.freeze({
    main: { label: 'الخزنة الرئيسية', shortLabel: 'الرئيسية' },
    development: { label: 'صندوق التطوير', shortLabel: 'صندوق التطوير' },
    emergency: { label: 'صندوق الصيانة الطارئة', shortLabel: 'الطوارئ' }
});

let cashTransferSaving = false;
let cashTransferPendingRequestId = null;
let cashTransferPendingPayload = null;
let cashTransferPendingBuildingId = null;
let persistedCashTotals = null;

// Reload the building the user is in without ever opening the building chooser (supabase.js).
function reloadCashboxBuildingState() {
    return typeof reloadCurrentBuildingState === 'function' ? reloadCurrentBuildingState() : loadState();
}

function cashTransferPendingStorageKey(buildingId) {
    return 'manzil:cash-transfer-pending:' + buildingId;
}

function clearCashTransferPending(buildingId) {
    try { sessionStorage.removeItem(cashTransferPendingStorageKey(buildingId)); } catch { /* Storage unavailable. */ }
    if (cashTransferPendingBuildingId === buildingId) {
        cashTransferPendingRequestId = null;
        cashTransferPendingPayload = null;
        cashTransferPendingBuildingId = null;
    }
}

function clearCashTransferPendingMemory(buildingId) {
    if (cashTransferPendingBuildingId === buildingId) {
        cashTransferPendingRequestId = null;
        cashTransferPendingPayload = null;
        cashTransferPendingBuildingId = null;
    }
}

function getCashAccountLabel(code) {
    return CASH_ACCOUNTS[code]?.label || CASH_ACCOUNTS.main.label;
}

function getCashAccountBalance(code) {
    const value = Number(state.cashAccountBalances?.[code]);
    return Number.isFinite(value) ? value : 0;
}

function hasValidCashboxBalances(balances) {
    if (!balances || typeof balances !== 'object' || Array.isArray(balances)) return false;
    const accountCodes = Object.keys(CASH_ACCOUNTS);
    const balanceCodes = Object.keys(balances);
    return balanceCodes.length === accountCodes.length &&
        accountCodes.every(code =>
            Object.prototype.hasOwnProperty.call(balances, code) &&
            typeof balances[code] === 'number' &&
            Number.isFinite(balances[code]) &&
            (code === 'main' || balances[code] >= 0)
        );
}

function normalizeCashboxSummary(summary) {
    const invalid = () => { throw new Error('Invalid cashbox summary from server'); };
    if (!summary || typeof summary !== 'object' || Array.isArray(summary) ||
        !hasValidCashboxBalances(summary.balances) || !Array.isArray(summary.transfers)) {
        return invalid();
    }

    const transferIds = new Set();
    const transfers = summary.transfers.map(transfer => {
        if (!transfer || typeof transfer !== 'object' || Array.isArray(transfer) ||
            typeof transfer.id !== 'string' || !transfer.id.trim() || transferIds.has(transfer.id) ||
            !CASH_ACCOUNTS[transfer.from_account_code] ||
            !CASH_ACCOUNTS[transfer.to_account_code] ||
            transfer.from_account_code === transfer.to_account_code ||
            (typeof transfer.amount !== 'number' &&
                !(typeof transfer.amount === 'string' && transfer.amount.trim() !== '')) ||
            !Number.isFinite(Number(transfer.amount)) || Number(transfer.amount) <= 0 ||
            typeof transfer.transferred_at !== 'string' ||
            !transfer.transferred_at.trim() ||
            !Number.isFinite(Date.parse(transfer.transferred_at)) ||
            (transfer.notes !== undefined && transfer.notes !== null && typeof transfer.notes !== 'string')) {
            return invalid();
        }
        transferIds.add(transfer.id);
        return { ...transfer, amount: Number(transfer.amount) };
    });

    return {
        balances: {
            main: summary.balances.main,
            development: summary.balances.development,
            emergency: summary.balances.emergency
        },
        transfers
    };
}

function parseCashboxVersion(value) {
    if (typeof value !== 'number' &&
        !(typeof value === 'string' && value.trim() !== '')) return null;
    const version = Number(value);
    return Number.isSafeInteger(version) && version >= 1 ? version : null;
}

function calculateCashboxAccountingTotals() {
    const cents = value => {
        const amount = Number(value);
        return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
    };
    const byAccount = () => Object.keys(CASH_ACCOUNTS).reduce((totals, code) => {
        totals[code] = 0;
        return totals;
    }, {});
    const totals = {
        startingBalance: cents(state.startingBalance),
        income: byAccount(),
        expenses: byAccount()
    };
    const addToAccount = (buckets, row) => {
        const code = CASH_ACCOUNTS[row.cashAccountCode] ? row.cashAccountCode : 'main';
        buckets[code] += cents(row.amount);
    };
    state.income.forEach(income => addToAccount(totals.income, income));
    state.expenses.forEach(expense => addToAccount(totals.expenses, expense));
    return totals;
}

function initializeCashboxAccountingSnapshot() {
    persistedCashTotals = calculateCashboxAccountingTotals();
}

function syncCashboxBalancesAfterSnapshot() {
    const next = calculateCashboxAccountingTotals();
    if (!persistedCashTotals) {
        persistedCashTotals = next;
        return false;
    }

    const previous = persistedCashTotals;
    const balances = state.cashAccountBalances || { main: 0, development: 0, emergency: 0 };
    for (const code of Object.keys(CASH_ACCOUNTS)) {
        const startingDelta = code === 'main' ? next.startingBalance - previous.startingBalance : 0;
        balances[code] = (Math.round((Number(balances[code]) || 0) * 100)
            + startingDelta
            + next.income[code] - previous.income[code]
            - next.expenses[code] + previous.expenses[code]) / 100;
    }
    state.cashAccountBalances = balances;
    persistedCashTotals = next;
    return true;
}

/** Month label of a moment as it was in Cairo, whatever the device timezone is. */
function cashMonthLabelFromIso(value) {
    const instant = new Date(value).getTime();
    if (!Number.isFinite(instant)) return '';
    const cairo = appNow(instant);
    return `${monthsNames[cairo.getMonth()]} ${cairo.getFullYear()}`;
}

function getCashboxSummaryMonth() {
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('cashboxSummaryMonth'));
    return select?.value || getCurrentMonth();
}

function calculateFundMovement(month) {
    const totals = Object.keys(CASH_ACCOUNTS).reduce((result, code) => {
        result[code] = { income: 0, expenses: 0, transfersIn: 0, transfersOut: 0 };
        return result;
    }, /** @type {Record<string, { income: number, expenses: number, transfersIn: number, transfersOut: number }>} */ ({}));
    const add = (code, kind, amount) => {
        const bucket = totals[CASH_ACCOUNTS[code] ? code : 'main'];
        const value = Number(amount);
        if (Number.isFinite(value) && value > 0) bucket[kind] += Math.round(value * 100);
    };
    // Cash moves on the day it is received, not for the month it pays: an advance paid in October
    // for November belongs to October (the month-close report counts paid_at the same way).
    state.income.forEach(item => {
        if ((cashMonthLabelFromIso(item.date) || item.month) === month) add(item.cashAccountCode, 'income', item.amount);
    });
    // Expense money leaves on the day it is paid (spent_at), matching the month close.
    state.expenses.forEach(item => {
        if ((cashMonthLabelFromIso(item.date) || item.month) === month) add(item.cashAccountCode, 'expenses', item.amount);
    });
    (Array.isArray(state.cashTransfers) ? state.cashTransfers : []).forEach(item => {
        if (cashMonthLabelFromIso(item.transferredAt) !== month) return;
        add(item.fromAccountCode, 'transfersOut', item.amount);
        add(item.toAccountCode, 'transfersIn', item.amount);
    });
    return totals;
}

/** Sortable number for a month label ("نوفمبر 2026"); NaN when it cannot be read. */
function cashMonthKey(label) {
    const text = typeof normalizeMonthLabel === 'function' ? normalizeMonthLabel(label) : String(label ?? '').trim();
    const [name, year, ...rest] = text.split(/\s+/);
    const index = monthsNames.indexOf(name);
    if (index < 0 || rest.length || !/^\d{4}$/.test(year || '')) return NaN;
    return Number(year) * 12 + index;
}

/**
 * Opening balance of each fund on day one of `month`: the starting balance plus everything recorded before it, on the same
 * basis as the month movement (cash by the day it was received, expenses by their month, transfers
 * by the day they moved). Amounts in piasters.
 */
function calculateFundOpening(month) {
    const limit = cashMonthKey(month);
    const opening = Object.keys(CASH_ACCOUNTS).reduce((result, code) => { result[code] = 0; return result; }, /** @type {Record<string, number>} */ ({}));
    if (!Number.isFinite(limit)) return opening;
    // The starting balance entered in settings sits in the main fund before any record.
    const starting = Number(state.startingBalance);
    if (Number.isFinite(starting) && 'main' in opening) opening.main += Math.round(starting * 100);
    const add = (code, sign, amount) => {
        const value = Number(amount);
        if (Number.isFinite(value) && value > 0) opening[CASH_ACCOUNTS[code] ? code : 'main'] += sign * Math.round(value * 100);
    };
    state.income.forEach(item => {
        if (cashMonthKey(cashMonthLabelFromIso(item.date) || item.month) < limit) add(item.cashAccountCode, 1, item.amount);
    });
    state.expenses.forEach(item => {
        if (cashMonthKey(cashMonthLabelFromIso(item.date) || item.month) < limit) add(item.cashAccountCode, -1, item.amount);
    });
    (Array.isArray(state.cashTransfers) ? state.cashTransfers : []).forEach(item => {
        if (!(cashMonthKey(cashMonthLabelFromIso(item.transferredAt)) < limit)) return;
        add(item.fromAccountCode, -1, item.amount);
        add(item.toAccountCode, 1, item.amount);
    });
    return opening;
}

/** مبلغ بصيغة موحّدة: بدون كسور للأرقام الصحيحة، وخانتان عشريتان عند وجود كسر (250.50 وليس 250.5). */
function fmtCashMoney(value) {
    const amount = Number(value) || 0;
    // بنقرّب لخانتين الأول وبعدين نسأل: صحيح ولا لأ. قبل كده كان بيسأل
    // Math.round(amount*100)%100، فأي كسر أصغر من نصف قرش (0.004) كان بيتحسب
    // «صحيح» ويعدّي على فرع من غير كسور، وبعدين التقريب يطلّع ٣ خانات («٠٫٠٠٤»).
    const rounded = Math.round(amount * 100) / 100;
    const whole = Number.isInteger(rounded);
    // على الورق (withRawDigits) الفواصل لاتينية كمان، مش بس الأرقام.
    if (typeof rawDigitsDepth !== 'undefined' && rawDigitsDepth > 0) {
        return rounded.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
    }
    return whole ? fmtNum(rounded) : toArabicDigits(rounded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })).replace(/,/g, '٬').replace(/\./g, '٫');
}

function renderCashboxMovementSummary() {
    const container = document.getElementById('cashboxSummaryRows');
    if (!container) return;
    const month = getCashboxSummaryMonth();
    const totals = calculateFundMovement(month);
    const opening = calculateFundOpening(month);
    container.innerHTML = Object.keys(CASH_ACCOUNTS).map(code => {
        const bucket = totals[code];
        const transfers = bucket.transfersIn - bucket.transfersOut;
        const net = bucket.income + transfers - bucket.expenses;
        // ألوان المبلغ من توكنز الـDS بدل كلاسات الحالة الجاهزة (نفس قيم الألوان بالظبط)
        const netClass = net > 0 ? 'ds-amount--income' : net < 0 ? 'ds-amount--expense' : 'ds-amount--muted';
        // One governing colour for the boxes; only the main cashbox carries the gold
        // meaning. The hue no longer separates the four boxes - the label and icon do.
        const tone = code === 'main' ? 'cashbox-tone-gold' : 'cashbox-tone-indigo';
        // الصفر كان بيتلوّن بدرجة فاتحة جدًا (300/400) فيبان باهت؛ دلوقتي بياخد لون النص
        // المهدّى المقروء، والقيمة الموجبة/السلبية بس هي اللي بتاخد لون الدلالة.
        const zeroCls = value => (Number(value) === 0 ? ' is-zero' : '');
        return `
            <article class="cashbox-fund cashbox-fund-movement">
                <div class="cashbox-fund-head">
                    <strong class="cashbox-fund-name"><span class="cashbox-fund-dot ${tone}" aria-hidden="true"></span>${esc(getCashAccountLabel(code))}<span class="cashbox-fund-chip">حركة الشهر</span></strong>
                    <strong class="cashbox-fund-net ds-amount ${netClass}${zeroCls(net)}">${fmtCashMoney(net / 100)} <span class="ds-amount__currency">ج.م</span></strong>
                </div>
                <p class="cashbox-fund-opening"><span>رصيد أول الشهر</span><strong>${fmtCashMoney(opening[code] / 100)} ج.م</strong></p>
                <div class="cashbox-metrics">
                    <div class="cashbox-metric"><span class="cashbox-metric-value text-emerald-400${zeroCls(bucket.income)}">${fmtCashMoney(bucket.income / 100)}</span><span class="cashbox-metric-label">تحصيلات</span></div>
                    <div class="cashbox-metric"><span class="cashbox-metric-value text-rose-400${zeroCls(bucket.expenses)}">${fmtCashMoney(bucket.expenses / 100)}</span><span class="cashbox-metric-label">مصروفات</span></div>
                    <div class="cashbox-metric"><span class="cashbox-metric-value ${transfers >= 0 ? 'text-indigo-300' : 'text-amber-300'}${zeroCls(transfers)}">${fmtCashMoney(Math.abs(transfers) / 100)}</span><span class="cashbox-metric-label">${transfers >= 0 ? 'صافي وارد' : 'صافي صادر'}</span></div>
                </div>
                <p class="cashbox-fund-transfers">تحويلات داخلة: <span class="font-bold text-indigo-300${zeroCls(bucket.transfersIn)}">${fmtCashMoney(bucket.transfersIn / 100)}</span> ج.م · تحويلات خارجة: <span class="font-bold text-amber-300${zeroCls(bucket.transfersOut)}">${fmtCashMoney(bucket.transfersOut / 100)}</span> ج.م</p>
            </article>
        `;
    }).join('') + `
        <p class="cashbox-metric-gloss cashbox-gloss-shared">أساس نقدي (تاريخ الصرف). «صافي وارد» يعني تحويلات دخلت الصندوق أكتر من اللي خرج منه، و«صافي صادر» العكس.</p>`;
}

function buildCashboxMovements() {
    const movements = [];
    const accountOf = code => (CASH_ACCOUNTS[code] ? code : 'main');
    // الملاحظة الداخلية «دفعة موزعة <كود> (١/٣)» بتتخزن للمجموعة؛ الخزنة بتعرض ملاحظة المدير بس.
    const displayNote = typeof stripIncomeBatchNote === 'function'
        ? stripIncomeBatchNote
        : notes => String(notes || '');
    (Array.isArray(state.income) ? state.income : []).forEach(item => {
        movements.push({
            id: `income:${item.id}`,
            accountCode: accountOf(item.cashAccountCode),
            kind: 'income',
            label: 'تحصيل',
            amount: Number(item.amount) || 0,
            direction: 1,
            at: item.date,
            notes: displayNote(item.notes)
        });
    });
    (Array.isArray(state.expenses) ? state.expenses : []).forEach(item => {
        movements.push({
            id: `expense:${item.id}`,
            accountCode: accountOf(item.cashAccountCode),
            kind: 'expense',
            label: 'مصروف',
            amount: Number(item.amount) || 0,
            direction: -1,
            at: item.date,
            notes: item.notes || item.title || ''
        });
    });
    (Array.isArray(state.cashTransfers) ? state.cashTransfers : []).forEach(item => {
        const amount = Number(item.amount) || 0;
        if (CASH_ACCOUNTS[item.fromAccountCode]) {
            movements.push({
                id: `transfer-out:${item.id}`,
                accountCode: item.fromAccountCode,
                kind: 'transfer-out',
                label: 'تحويل صادر',
                amount,
                direction: -1,
                at: item.transferredAt,
                notes: item.notes || ''
            });
        }
        if (CASH_ACCOUNTS[item.toAccountCode]) {
            movements.push({
                id: `transfer-in:${item.id}`,
                accountCode: item.toAccountCode,
                kind: 'transfer-in',
                label: 'تحويل وارد',
                amount,
                direction: 1,
                at: item.transferredAt,
                notes: item.notes || ''
            });
        }
    });
    return movements.sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime());
}

function getCashboxMovementsAccountFilter() {
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('cashboxMovementsAccount'));
    return select?.value || 'all';
}

const CASHBOX_COLLAPSED_ROWS = 3;

/** يُظهر أول 3 صفوف فقط، وزر صغير يعرض الباقي. الحالة تبقى عبر إعادة الرسم. */
function syncCashboxMore(listId, buttonId) {
    const list = document.getElementById(listId);
    const button = document.getElementById(buttonId);
    if (!list || !button) return;
    const count = list.querySelectorAll('.cashbox-row').length;
    const expanded = !list.classList.contains('is-collapsed');
    button.classList.toggle('hidden', count <= CASHBOX_COLLAPSED_ROWS);
    button.setAttribute('aria-expanded', String(expanded));
    button.textContent = expanded ? 'عرض أقل' : `عرض الكل (${toArabicDigits(count)})`;
}

function toggleCashboxMore(listId, buttonId) {
    document.getElementById(listId)?.classList.toggle('is-collapsed');
    syncCashboxMore(listId, buttonId);
}

function renderCashboxRecentMovements() {
    const container = document.getElementById('cashboxRecentMovements');
    if (!container) return;
    const account = getCashboxMovementsAccountFilter();
    const movements = buildCashboxMovements()
        .filter(item => account === 'all' || item.accountCode === account)
        .slice(0, 10);
    if (!movements.length) {
        container.innerHTML = '<div class="ds-state ds-state--inline"><p class="ds-state__text">لا توجد حركات مسجلة حتى الآن.</p></div>';
        syncCashboxMore('cashboxRecentMovements', 'cashboxRecentMore');
        return;
    }
    container.innerHTML = movements.map(item => {
        const positive = item.direction > 0;
        const kindTone = item.kind === 'income' ? 'cashbox-tone-emerald'
            : item.kind === 'expense' ? 'cashbox-tone-rose'
                : 'cashbox-tone-indigo';
        const kindIcon = item.kind === 'income' ? 'fa-circle-arrow-down'
            : item.kind === 'expense' ? 'fa-circle-arrow-up'
                : item.kind === 'transfer-in' ? 'fa-arrow-down-long'
                    : 'fa-arrow-up-long';
        const amountTone = positive ? 'text-emerald-400' : 'text-rose-400';
        return `
            <article class="cashbox-row">
                <span class="cashbox-row-icon ${kindTone}" aria-hidden="true"><i class="fa-solid ${kindIcon}"></i></span>
                <div class="cashbox-row-main">
                    <p class="cashbox-row-title">${esc(item.label)} · <span class="cashbox-nowrap">${esc(getCashAccountLabel(item.accountCode))}</span></p>
                    <p class="cashbox-row-sub">${formatDate(item.at)}${item.notes ? ` · ${esc(item.notes)}` : ''}</p>
                </div>
                <strong class="cashbox-row-amount ${amountTone}">${positive ? '+' : '−'}${fmtCashMoney(item.amount)} ج.م</strong>
            </article>
        `;
    }).join('');
    syncCashboxMore('cashboxRecentMovements', 'cashboxRecentMore');
}

/* «٠» في مقاس رقم الصندوق الكبير بيطلع نقطة صغيرة مش صفر مقروء؛ بنلفّه في span أوضح
   (نفس .fig-zero بتاع الشاشة). أي رقم تاني بيتكتب زي الأول. */
function setCashboxBalanceFigure(element, value) {
    const text = fmtCashMoney(value);
    // العملة جوه span بنمط الـDS: أصغر من الرقم وبلون أهدى، ونفس النص بالحرف
    const currency = '<span class="ds-amount__currency">ج.م</span>';
    if (text === '٠') element.innerHTML = `<span class="fig-zero">٠</span> ${currency}`;
    else element.innerHTML = `${text} ${currency}`;
}

// Excel export of the cashbox screen: the chosen month's fund movement plus that month's internal transfers.
// Numbers stay Latin in a spreadsheet (data, not paper), matching every other report export.
function exportCashboxExcel() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const month = getCashboxSummaryMonth();
    const opening = calculateFundOpening(month);
    const movement = calculateFundMovement(month);
    const pounds = cents => Math.round(Number(cents) || 0) / 100;
    /** @type {(string | number)[][]} */
    const rows = [['الصندوق', 'رصيد أول الشهر', 'التحصيلات', 'المصروفات', 'تحويلات واردة', 'تحويلات صادرة', 'صافي الحركة', 'رصيد آخر الشهر']];
    const totals = [0, 0, 0, 0, 0, 0];
    Object.keys(CASH_ACCOUNTS).forEach(function (code) {
        const bucket = movement[code] || { income: 0, expenses: 0, transfersIn: 0, transfersOut: 0 };
        const net = bucket.income + bucket.transfersIn - bucket.expenses - bucket.transfersOut;
        const start = opening[code] || 0;
        rows.push([
            getCashAccountLabel(code), pounds(start), pounds(bucket.income), pounds(bucket.expenses),
            pounds(bucket.transfersIn), pounds(bucket.transfersOut), pounds(net), pounds(start + net)
        ]);
        totals[0] += start;
        totals[1] += bucket.income;
        totals[2] += bucket.expenses;
        totals[3] += bucket.transfersIn;
        totals[4] += bucket.transfersOut;
        totals[5] += net;
    });
    rows.push(['الإجمالي', pounds(totals[0]), pounds(totals[1]), pounds(totals[2]), pounds(totals[3]), pounds(totals[4]), pounds(totals[5]), pounds(totals[0] + totals[5])]);

    /** @type {(string | number)[][]} */
    const transferRows = [['التاريخ', 'من صندوق', 'إلى صندوق', 'المبلغ', 'السبب']];
    (Array.isArray(state.cashTransfers) ? state.cashTransfers : []).forEach(function (transfer) {
        if (cashMonthLabelFromIso(transfer.transferredAt) !== month) return;
        transferRows.push([
            String(transfer.transferredAt || '').slice(0, 10),
            getCashAccountLabel(transfer.fromAccountCode), getCashAccountLabel(transfer.toAccountCode),
            pounds(Math.round((Number(transfer.amount) || 0) * 100)), transfer.notes || ''
        ]);
    });

    const key = cashMonthKey(month);
    const stamp = Number.isFinite(key) ? `${Math.floor(key / 12)}-${String(key % 12 + 1).padStart(2, '0')}` : 'current';
    exportReportExcel('manzil_cashbox_' + stamp, [
        { name: 'أرصدة الصناديق', rows: rows, options: { autoFilter: true, freezeHeader: true, columnWidths: [22, 16, 16, 16, 16, 16, 16, 18] } },
        { name: 'التحويلات الداخلية', rows: transferRows, options: { autoFilter: true, freezeHeader: true, columnWidths: [14, 20, 20, 14, 40] } }
    ]);
    toast('تم تصدير تقرير الخزنة كـ Excel.', 'success');
}

function renderCashbox() {
    if (currentUserRole !== 'manager') return;

    for (const code of Object.keys(CASH_ACCOUNTS)) {
        const element = document.getElementById(`cashBalance-${code}`);
        if (element) setCashboxBalanceFigure(element, getCashAccountBalance(code));
    }

    const totalBalance = Object.keys(CASH_ACCOUNTS)
        .reduce((sum, code) => sum + getCashAccountBalance(code), 0);
    const totalElement = document.getElementById('cashBalance-total');
    if (totalElement) setCashboxBalanceFigure(totalElement, totalBalance);

    renderCashboxMovementSummary();
    renderCashboxRecentMovements();

    const list = document.getElementById('cashTransfersList');
    if (!list) return;
    const transfers = Array.isArray(state.cashTransfers) ? state.cashTransfers : [];
    if (!transfers.length) {
        list.innerHTML = '<div class="ds-state ds-state--inline"><p class="ds-state__text">لا توجد تحويلات مسجلة حتى الآن.</p></div>';
        syncCashboxMore('cashTransfersList', 'cashTransfersMore');
        return;
    }

    list.innerHTML = transfers.map(transfer => {
        const fromLabel = getCashAccountLabel(transfer.fromAccountCode);
        const toLabel = getCashAccountLabel(transfer.toAccountCode);
        return `
            <article class="cashbox-row">
                <span class="cashbox-row-icon cashbox-tone-indigo" aria-hidden="true"><i class="fa-solid fa-arrow-left-long"></i></span>
                <div class="cashbox-row-main">
                    <p class="cashbox-row-title"><span class="cashbox-nowrap">${esc(fromLabel)}</span> <i class="fa-solid fa-arrow-left-long mx-1 text-indigo-400" aria-hidden="true"></i> <span class="cashbox-nowrap">${esc(toLabel)}</span></p>
                    <p class="cashbox-row-sub">${formatDate(transfer.transferredAt)}${transfer.notes ? ` · ${esc(transfer.notes)}` : ''}</p>
                </div>
                <strong class="cashbox-row-amount text-indigo-300">${fmtCashMoney(transfer.amount)} ج.م</strong>
            </article>
        `;
    }).join('');
    syncCashboxMore('cashTransfersList', 'cashTransfersMore');
}

function previewCashTransfer() {
    const preview = document.getElementById('cashTransferPreview');
    const summary = document.getElementById('cashTransferPreviewText');
    const submit = /** @type {HTMLButtonElement} */ (document.getElementById('cashTransferSubmitButton'));
    const from = /** @type {HTMLSelectElement} */ (document.getElementById('cashTransferFrom'))?.value || '';
    const to = /** @type {HTMLSelectElement} */ (document.getElementById('cashTransferTo'))?.value || '';
    const amount = Number(/** @type {HTMLInputElement} */ (document.getElementById('cashTransferAmount'))?.value);
    const notes = /** @type {HTMLTextAreaElement} */ (document.getElementById('cashTransferNotes'))?.value.trim() || '';
    const validAmount = Number.isFinite(amount) && amount > 0;
    const validAccounts = Boolean(CASH_ACCOUNTS[from] && CASH_ACCOUNTS[to] && from !== to);
    const validReason = notes.length > 0;
    const available = getCashAccountBalance(from);
    const sufficient = amount <= available + 0.000001;
    const valid = validAmount && validAccounts && sufficient && validReason;

    if (submit) submit.disabled = !valid || cashTransferSaving;
    if (!preview || !summary) return;

    if (!validAmount && !validAccounts) {
        preview.classList.add('hidden');
        return;
    }

    preview.classList.remove('hidden');
    if (!validAccounts) {
        summary.textContent = 'اختر صندوقين مختلفين لإتمام التحويل.';
        summary.className = 'text-xs font-bold text-amber-400';
        return;
    }
    if (!validAmount) {
        summary.textContent = 'أدخل مبلغًا أكبر من صفر.';
        summary.className = 'text-xs font-bold text-amber-400';
        return;
    }

    if (!sufficient) {
        summary.textContent = `الرصيد المتاح في ${getCashAccountLabel(from)} هو ${fmtCashMoney(available)} ج.م فقط.`;
        summary.className = 'text-xs font-bold text-rose-400';
        return;
    }
    if (!validReason) {
        summary.textContent = 'أدخل سبب التحويل لإتمام العملية.';
        summary.className = 'text-xs font-bold text-amber-400';
        return;
    }

    summary.textContent = `تحويل ${fmtCashMoney(amount)} ج.م من ${getCashAccountLabel(from)} إلى ${getCashAccountLabel(to)}. الرصيد بعد التحويل: ${fmtCashMoney(available - amount)} ج.م.`;
    summary.className = 'text-xs font-bold text-emerald-400';
}

async function submitCashTransfer(event) {
    if (!requireManager() || cashTransferSaving || !activeBuildingId) return;
    event.preventDefault();
    // Offline: refuse before anything is stored or sent. A pending request keeps its id and
    // payload so the same request is retried when the connection is back.
    if (typeof requireOnlineForWrite === 'function' && !requireOnlineForWrite()) return;

    const transferBuildingId = activeBuildingId;
    if (cashTransferPendingBuildingId && cashTransferPendingBuildingId !== transferBuildingId) {
        clearCashTransferPendingMemory(cashTransferPendingBuildingId);
    }
    if (!cashTransferPendingRequestId) {
        try {
            const saved = JSON.parse(sessionStorage.getItem(cashTransferPendingStorageKey(transferBuildingId)) || 'null');
            const payload = saved?.payload;
            if (typeof saved?.requestId === 'string' && saved.requestId.trim() &&
                payload && typeof payload === 'object' &&
                CASH_ACCOUNTS[payload.fromAccountCode] && CASH_ACCOUNTS[payload.toAccountCode] &&
                payload.fromAccountCode !== payload.toAccountCode &&
                typeof payload.amount === 'number' && Number.isFinite(payload.amount) && payload.amount > 0 &&
                typeof payload.notes === 'string' && payload.notes.length <= 500) {
                cashTransferPendingRequestId = saved.requestId;
                cashTransferPendingPayload = payload;
                cashTransferPendingBuildingId = transferBuildingId;
            } else if (saved) {
                sessionStorage.removeItem(cashTransferPendingStorageKey(transferBuildingId));
            }
        } catch { /* Fall back to the in-memory retry key if storage is unavailable. */ }
    }
    const fromAccountCode = /** @type {HTMLSelectElement} */ (document.getElementById('cashTransferFrom'))?.value || '';
    const toAccountCode = /** @type {HTMLSelectElement} */ (document.getElementById('cashTransferTo'))?.value || '';
    const amount = Number(/** @type {HTMLInputElement} */ (document.getElementById('cashTransferAmount'))?.value);
    const notes = /** @type {HTMLTextAreaElement} */ (document.getElementById('cashTransferNotes'))?.value.trim() || '';
    const available = getCashAccountBalance(fromAccountCode);

    const requestPayload = { fromAccountCode, toAccountCode, amount, notes };
    if (cashTransferPendingRequestId && JSON.stringify(requestPayload) !== JSON.stringify(cashTransferPendingPayload)) {
        const fromInput = /** @type {HTMLSelectElement} */ (document.getElementById('cashTransferFrom'));
        const toInput = /** @type {HTMLSelectElement} */ (document.getElementById('cashTransferTo'));
        const amountInput = /** @type {HTMLInputElement} */ (document.getElementById('cashTransferAmount'));
        const notesInput = /** @type {HTMLTextAreaElement} */ (document.getElementById('cashTransferNotes'));
        if (fromInput) fromInput.value = cashTransferPendingPayload.fromAccountCode;
        if (toInput) toInput.value = cashTransferPendingPayload.toAccountCode;
        if (amountInput) amountInput.value = String(cashTransferPendingPayload.amount);
        if (notesInput) notesInput.value = cashTransferPendingPayload.notes;
        previewCashTransfer();
        toast('تمت استعادة بيانات تحويل سابق غير مؤكد. راجعها ثم اضغط التنفيذ مرة أخرى للتحقق دون تكرار.', 'error');
        return;
    }
    if (!notes) {
        toast('سبب التحويل مطلوب قبل تنفيذ العملية.', 'error');
        return;
    }
    if (!CASH_ACCOUNTS[fromAccountCode] || !CASH_ACCOUNTS[toAccountCode] ||
        fromAccountCode === toAccountCode || !Number.isFinite(amount) || amount <= 0 ||
        notes.length > 500) {
        toast('راجع الصندوقين والمبلغ والملاحظات قبل التحويل.', 'error');
        return;
    }
    if (!cashTransferPendingRequestId && amount > available + 0.000001) {
        toast(`الرصيد المتاح في ${getCashAccountLabel(fromAccountCode)} غير كافٍ.`, 'error');
        return;
    }

    // تأكيد الحركة المالية بالأرقام مش بس «متأكد؟»: المبلغ، الصندوقين، والرصيد
    // بعد التحويل. بيتسأل مرة واحدة بس، والافتراضي في النافذة هو الإلغاء.
    if (!cashTransferPendingRequestId && typeof appConfirmRecord === 'function') {
        const fromLabel = getCashAccountLabel(fromAccountCode);
        const toLabel = getCashAccountLabel(toAccountCode);
        const confirmed = await appConfirmRecord({
            title: 'تأكيد التحويل',
            message: `تحويل ${fmtMoney(amount)} من ${fromLabel} إلى ${toLabel}. الرصيد المتاح في ${fromLabel} ${fmtMoney(available)}، وبعده ${fmtMoney(Math.max(0, available - amount))}.`,
            acceptLabel: 'نفّذ التحويل',
            tone: 'neutral',
            focusCancel: true
        });
        if (confirmed !== true) return;
    }

    cashTransferSaving = true;
    if (!cashTransferPendingRequestId) {
        cashTransferPendingRequestId = generateId();
        cashTransferPendingPayload = requestPayload;
        cashTransferPendingBuildingId = transferBuildingId;
        try {
            sessionStorage.setItem(cashTransferPendingStorageKey(transferBuildingId), JSON.stringify({
                requestId: cashTransferPendingRequestId,
                payload: requestPayload
            }));
        } catch { /* The in-memory retry key remains available if storage is unavailable. */ }
    }
    const submit = /** @type {HTMLButtonElement} */ (document.getElementById('cashTransferSubmitButton'));
    if (submit) {
        submit.disabled = true;
        submit.textContent = 'جارٍ تنفيذ التحويل...';
    }

    try {
        const { data, error } = await supabaseClient.rpc('transfer_cash_between_accounts', {
            p_building_id: transferBuildingId,
            p_request_id: cashTransferPendingRequestId,
            p_expected_version: activeBuildingVersion,
            p_from_account_code: fromAccountCode,
            p_to_account_code: toAccountCode,
            p_amount: amount,
            p_notes: notes
        });
        if (activeBuildingId !== transferBuildingId) {
            clearCashTransferPendingMemory(transferBuildingId);
            return;
        }
        if (error) throw error;

        if (data?.conflict) {
            clearCashTransferPending(transferBuildingId);
            if (!await reloadCashboxBuildingState()) throw new Error('Could not reload after a cashbox version conflict');
            renderAll();
            showVersionConflictDialog({ refreshed: true, what: 'التحويل' });
            return;
        }
        if (data?.insufficient_balance) {
            const availableBalance = (typeof data.available_balance === 'number' ||
                (typeof data.available_balance === 'string' && data.available_balance.trim() !== ''))
                ? Number(data.available_balance)
                : NaN;
            const responseVersion = parseCashboxVersion(data.version);
            if (!Number.isFinite(availableBalance) || responseVersion === null) {
                throw new Error('Invalid insufficient-balance response');
            }
            if (!await refreshCashboxSummary()) {
                throw new Error('Could not refresh cashbox summary after insufficient balance');
            }
            if (activeBuildingId !== transferBuildingId) return;
            activeBuildingVersion = responseVersion;
            clearCashTransferPending(transferBuildingId);
            renderAll();
            toast(`الرصيد الفعلي المتاح هو ${fmtMoney(availableBalance)}. تم إلغاء التحويل وتحديث أرصدة الصناديق.`, 'error');
            return;
        }
        const responseVersion = parseCashboxVersion(data?.version);
        if (!data?.ok || responseVersion === null ||
            (!data.duplicate && (!hasValidCashboxBalances(data.balances) ||
                typeof data.transfer_id !== 'string' || !data.transfer_id.trim() ||
                typeof data.audit_log_id !== 'string' || !data.audit_log_id.trim()))) {
            throw new Error('Invalid cash transfer response');
        }

        if (data.duplicate) {
            if (!await reloadCashboxBuildingState()) throw new Error('Could not reload after an idempotent cash transfer retry');
            clearCashTransferPending(transferBuildingId);
            /** @type {HTMLFormElement} */ (document.getElementById('cashTransferForm'))?.reset();
            document.getElementById('cashTransferPreview')?.classList.add('hidden');
            renderAll();
            toast('التحويل كان قد نُفذ مسبقًا. تم تحديث البيانات دون تكراره.', 'success');
            return;
        }

        activeBuildingVersion = responseVersion;
        if (data.balances) state.cashAccountBalances = data.balances;
        if (data.audit_log_id) {
            const details = `${getCashAccountLabel(fromAccountCode)} ← ${getCashAccountLabel(toAccountCode)} · ${fmtNumRaw(amount)} ج.م`;
            state.auditLogs.unshift({
                id: data.audit_log_id,
                action: 'تحويل بين الصناديق',
                details,
                date: new Date().toISOString()
            });
            persistedAuditLogIds.add(data.audit_log_id);
        }

        let summaryRefreshed = false;
        try {
            summaryRefreshed = await refreshCashboxSummary();
        } catch (refreshError) {
            console.warn('Cashbox summary refresh failed after a confirmed transfer:', refreshError);
        }
        if (activeBuildingId !== transferBuildingId) {
            clearCashTransferPending(transferBuildingId);
            return;
        }
        if (!summaryRefreshed) {
            const existingTransfers = Array.isArray(state.cashTransfers) ? state.cashTransfers : [];
            state.cashTransfers = [{
                id: data.transfer_id,
                fromAccountCode,
                toAccountCode,
                amount,
                notes,
                transferredAt: new Date().toISOString()
            }, ...existingTransfers.filter(transfer => transfer.id !== data.transfer_id)];
        }

        clearCashTransferPending(transferBuildingId);
        /** @type {HTMLFormElement} */ (document.getElementById('cashTransferForm'))?.reset();
        document.getElementById('cashTransferPreview')?.classList.add('hidden');
        renderAll();
        toast('تم التحويل بين الصناديق بنجاح.', 'success');
    } catch (error) {
        if (activeBuildingId !== transferBuildingId) {
            clearCashTransferPendingMemory(transferBuildingId);
            return;
        }
        console.error('Cash transfer failed:', error);
        toast('تعذر تأكيد التحويل. أعد المحاولة دون تغيير البيانات للتحقق من نفس الطلب.', 'error');
    } finally {
        cashTransferSaving = false;
        if (submit) {
            submit.textContent = 'تنفيذ التحويل';
            previewCashTransfer();
        }
    }
}
