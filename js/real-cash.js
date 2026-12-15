// @ts-check
/* ===== كارت «الفلوس الفعلية» في الرئيسية =====
   صورة الفلوس اللي دخلت الخزنة فعلًا: كل صندوق لوحده والمجمع، اللي دخل واللي
   اتصرف والباقي. الأساس تاريخ الحركة الفعلي (تاريخ الدفع/الصرف/التحويل) مش شهر
   الاستحقاق، ومفيش أي مستحقات هنا: الأرقام من الحركات المسجّلة بس.
   التحويل بين الصناديق نقل: بيغيّر رصيد صندوقين، ومش دخل ولا مصروف.
   العرض شهري (الشهر الحالي افتراضي) أو «كل الشهور» للإجمالي. في العرض الشهري
   «الباقي» رصيد تراكمي آخر الشهر، مش دخل الشهر ناقص مصروفه. */

const REAL_CASH_FUND_CODES = Object.freeze(['main', 'development', 'emergency']);
const REAL_CASH_ALL_MONTHS = 'all';
const REAL_CASH_MOVEMENT_FORMS = Object.freeze({ zero: 'مفيش حركات', one: 'حركة واحدة', two: 'حركتين', few: 'حركات', many: 'حركة' });

/** مبلغ بأي شكل (نص فيه فاصلة أو عربي) → قروش صحيحة. */
function realCashCents(value) {
    const amount = Number(String(value ?? '').trim().replace(/[٬,]/g, '').replace(/٫/g, '.'));
    return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

/** صندوق الحركة؛ أي كود مش معروف (أو فاضي) بيروح للخزنة الرئيسية زي باقي التقارير. */
function realCashFundCode(item) {
    const code = String(item?.cashAccountCode || item?.cash_account_code || '').trim();
    return REAL_CASH_FUND_CODES.includes(code) ? code : 'main';
}

function realCashFundLabel(code) {
    return typeof getCashAccountLabel === 'function' ? String(getCashAccountLabel(code)) : code;
}

/** شهر الحركة (YYYY-MM) من تاريخها الفعلي، أو '' لو التاريخ مش مقروء. */
function realCashMonthKeyOf(dateValue) {
    const raw = String(dateValue ?? '').trim();
    const prefix = raw.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(prefix)) return prefix.slice(0, 7);
    const time = Date.parse(raw);
    if (!Number.isFinite(time)) return '';
    const date = new Date(time);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function realCashMonthLabel(key) {
    let label = '';
    if (typeof getStatementMonthLabel === 'function') label = getStatementMonthLabel(key);
    if (!label) label = String(key || '');
    // أرقام الشهور عربي-هندي على الشاشة زي باقي التطبيق («نوفمبر ٢٠٢٦» مش «نوفمبر 2026»).
    return typeof displayMonth === 'function' ? displayMonth(label) : label;
}

/** الشهر الحالي (YYYY-MM) زي ما التطبيق بيحسبه. */
function realCashCurrentMonthKey() {
    if (typeof getCurrentMonth === 'function' && typeof monthLabelToKey === 'function') {
        const key = String(monthLabelToKey(getCurrentMonth()) || '').slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(key)) return key;
    }
    return realCashMonthKeyOf(new Date().toISOString());
}

/** شهور الحركة (الأحدث الأول) + الشهر الحالي دايمًا، حتى لو مفيهوش حركة. */
function realCashMonthOptions() {
    const keys = new Set();
    (Array.isArray(state.income) ? state.income : []).forEach(item => {
        const key = realCashMonthKeyOf(item.date);
        if (key) keys.add(key);
    });
    (Array.isArray(state.expenses) ? state.expenses : []).forEach(item => {
        const key = realCashMonthKeyOf(item.date);
        if (key) keys.add(key);
    });
    (Array.isArray(state.cashTransfers) ? state.cashTransfers : []).forEach(item => {
        const key = realCashMonthKeyOf(item.transferredAt);
        if (key) keys.add(key);
    });
    const current = realCashCurrentMonthKey();
    if (current) keys.add(current);
    return Array.from(keys).sort().reverse().map(key => ({ key, label: realCashMonthLabel(key) }));
}

/** رصيد الصندوق اللي الخادم بيحسبه (نفس اللي الخزنة والتقرير بيعرضوه)، أو null لو مش متاح. */
function realCashServerBalanceCents(code) {
    const balances = state.cashAccountBalances;
    if (!balances || typeof balances !== 'object' || Array.isArray(balances)) return null;
    if (!Object.prototype.hasOwnProperty.call(balances, code)) return null;
    const value = Number(balances[code]);
    return Number.isFinite(value) ? Math.round(value * 100) : null;
}

/**
 * موديل الكارت: صف لكل صندوق + صف مجمع.
 * options.month: 'YYYY-MM' لعرض شهر، أو 'all' للإجمالي (الافتراضي).
 * في الشهر: inCents/outCents حركة الشهر، وbalanceCents رصيد تراكمي آخر الشهر
 * (رصيد البداية + كل الحركات لحد آخر الشهر، مش دخل الشهر ناقص مصروفه).
 * في «كل الشهور»: balanceCents رصيد الخادم لما يكون متاح، وإلا الحساب من الحركات.
 * differenceCents = الفرق بين الحسابين؛ لازم يبقى صفر، وبيتعرض في التقرير مش بيتخفي.
 */
function buildRealCashModel(options = {}) {
    const month = String(options.month || REAL_CASH_ALL_MONTHS);
    const isAll = month === REAL_CASH_ALL_MONTHS;
    const income = Array.isArray(state.income) ? state.income : [];
    const expenses = Array.isArray(state.expenses) ? state.expenses : [];
    const transfers = Array.isArray(state.cashTransfers) ? state.cashTransfers : [];
    const rows = REAL_CASH_FUND_CODES.map(code => ({
        code,
        label: realCashFundLabel(code),
        inCents: 0,
        outCents: 0,
        transfersInCents: 0,
        transfersOutCents: 0,
        openingCents: 0,
        cumulativeInCents: 0,
        cumulativeOutCents: 0,
        cumulativeTransfersInCents: 0,
        cumulativeTransfersOutCents: 0,
        derivedCents: 0,
        balanceCents: 0,
        serverCents: /** @type {number|null} */ (null),
        differenceCents: 0,
        movementCount: 0
    }));
    const byCode = new Map(rows.map(row => [row.code, row]));
    let undatedInCents = 0;
    let undatedOutCents = 0;
    let undatedCount = 0;

    const add = (row, amount, kind, key) => {
        const inScope = isAll || (key !== '' && key === month);
        const upToMonth = isAll || (key !== '' && key <= month);
        if (kind === 'in') {
            if (inScope) row.inCents += amount;
            if (upToMonth) row.cumulativeInCents += amount;
        } else if (kind === 'out') {
            if (inScope) row.outCents += amount;
            if (upToMonth) row.cumulativeOutCents += amount;
        } else if (kind === 'transferIn') {
            if (inScope) row.transfersInCents += amount;
            if (upToMonth) row.cumulativeTransfersInCents += amount;
        } else {
            if (inScope) row.transfersOutCents += amount;
            if (upToMonth) row.cumulativeTransfersOutCents += amount;
        }
        if (inScope) row.movementCount += 1;
    };

    income.forEach(item => {
        const row = byCode.get(realCashFundCode(item));
        if (!row) return;
        const key = realCashMonthKeyOf(item.date);
        const amount = realCashCents(item.amount);
        if (!key) { undatedInCents += amount; undatedCount += 1; }
        add(row, amount, 'in', key);
    });
    expenses.forEach(item => {
        const row = byCode.get(realCashFundCode(item));
        if (!row) return;
        const key = realCashMonthKeyOf(item.date);
        const amount = realCashCents(item.amount);
        if (!key) { undatedOutCents += amount; undatedCount += 1; }
        add(row, amount, 'out', key);
    });
    transfers.forEach(item => {
        const from = byCode.get(String(item?.fromAccountCode || item?.from_account_code || '').trim());
        const to = byCode.get(String(item?.toAccountCode || item?.to_account_code || '').trim());
        const amount = realCashCents(item?.amount);
        if (from && to && from === to) return;
        const key = realCashMonthKeyOf(item?.transferredAt);
        if (!key) undatedCount += 1;
        if (from) add(from, amount, 'transferOut', key);
        if (to) add(to, amount, 'transferIn', key);
    });

    const startingCents = realCashCents(state.startingBalance);
    // أرصدة الخادم بتوصل بعد التحميل؛ الافتراضي في الحالة أصفار. بنستخدمها بس لما
    // تكون اتحمّلت فعلًا (فيه رصيد مش صفر)، وإلا الحساب من الحركات — عشان الكارت
    // ما يعرضش صفر مكان فلوس موجودة قبل ما البيانات توصل.
    const serverBalances = REAL_CASH_FUND_CODES.map(realCashServerBalanceCents);
    const serverLoaded = serverBalances.some(cents => cents !== null && cents !== 0);
    rows.forEach(row => {
        if (row.code === 'main') row.openingCents = startingCents;
        row.derivedCents = row.openingCents + row.cumulativeInCents - row.cumulativeOutCents
            + row.cumulativeTransfersInCents - row.cumulativeTransfersOutCents;
        row.serverCents = realCashServerBalanceCents(row.code);
        const useServer = isAll && serverLoaded && row.serverCents !== null;
        row.balanceCents = useServer ? /** @type {number} */ (row.serverCents) : row.derivedCents;
        row.differenceCents = useServer ? row.derivedCents - /** @type {number} */ (row.serverCents) : 0;
    });

    const totals = rows.reduce((sum, row) => ({
        inCents: sum.inCents + row.inCents,
        outCents: sum.outCents + row.outCents,
        transfersInCents: sum.transfersInCents + row.transfersInCents,
        transfersOutCents: sum.transfersOutCents + row.transfersOutCents,
        openingCents: sum.openingCents + row.openingCents,
        derivedCents: sum.derivedCents + row.derivedCents,
        balanceCents: sum.balanceCents + row.balanceCents,
        movementCount: sum.movementCount + row.movementCount
    }), {
        inCents: 0, outCents: 0, transfersInCents: 0, transfersOutCents: 0,
        openingCents: 0, derivedCents: 0, balanceCents: 0, movementCount: 0
    });
    return {
        month,
        isAll,
        monthLabel: isAll ? '' : realCashMonthLabel(month),
        rows,
        totals,
        // فرق الرصيد بين اللي الحركات بتقوله واللي الخادم بيقوله. صفر = مطابق.
        differenceCents: totals.derivedCents - totals.balanceCents,
        // التحويلات بتتقفل على بعضها: الوارد = الصادر دايمًا.
        transfersBalanced: totals.transfersInCents === totals.transfersOutCents,
        undatedInCents,
        undatedOutCents,
        undatedCount
    };
}

function realCashEscape(text) {
    return String(text ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch] || ch));
}

/** الشهر المعروض: اللي المستخدم اختاره، وإلا الشهر الحالي، وإلا «كل الشهور». */
function realCashSelectedMonth(select) {
    const picked = select && select.value ? String(select.value) : '';
    if (picked) return picked;
    const current = realCashCurrentMonthKey();
    const hasCurrent = realCashMonthOptions().some(option => option.key === current);
    return hasCurrent ? current : REAL_CASH_ALL_MONTHS;
}

/** تغيير الشهر من القائمة: يعيد رسم الكارت بنفس الشهر المختار. */
function onRealCashMonthChange() {
    return renderRealCashCard();
}

/** رسم الكارت في الرئيسية. بيرجّع الموديل عشان الاختبارات تقدر تقارن الأرقام. */
function renderRealCashCard() {
    const rowsHost = typeof document !== 'undefined' ? document.getElementById('realCashRows') : null;
    if (!rowsHost) return null;
    const select = /** @type {HTMLSelectElement|null} */ (document.getElementById('realCashMonth'));
    const options = realCashMonthOptions();
    const month = select ? realCashSelectedMonth(select) : realCashSelectedMonth(null);
    if (select) {
        const wanted = options.some(option => option.key === month) ? month : REAL_CASH_ALL_MONTHS;
        select.innerHTML = options
            .map(option => `<option value="${realCashEscape(option.key)}">${realCashEscape(option.label)}</option>`)
            .join('') + `<option value="${REAL_CASH_ALL_MONTHS}">كل الشهور</option>`;
        select.value = wanted;
    }
    const model = buildRealCashModel({ month });
    const money = cents => (typeof fmtNum === 'function' ? fmtNum(cents / 100) : String(cents / 100));
    const cell = (cents, className) => `<td class="${className}">${money(cents)}</td>`;
    rowsHost.innerHTML = model.rows.map(row => `<tr>
                <th scope="row">${realCashEscape(row.label)}</th>
                ${cell(row.inCents, 'is-in')}
                ${cell(row.outCents, 'is-out')}
                ${cell(row.balanceCents, 'is-left')}
            </tr>`).join('') + `<tr class="dash-real-cash-total">
                <th scope="row">المجمع</th>
                ${cell(model.totals.inCents, 'is-in')}
                ${cell(model.totals.outCents, 'is-out')}
                ${cell(model.totals.balanceCents, 'is-left')}
            </tr>`;
    const totalEl = document.getElementById('realCashTotal');
    if (totalEl) {
        const text = typeof fmtNum === 'function' ? fmtNum(model.totals.balanceCents / 100) : String(model.totals.balanceCents / 100);
        totalEl.innerHTML = `<span class="fig-num">${text === '٠' ? '<span class="fig-zero">٠</span>' : text}</span><span class="fig-unit"> ج.م</span>`;
    }
    const figureLabel = document.getElementById('realCashFigureLabel');
    if (figureLabel) {
        figureLabel.textContent = model.isAll
            ? 'الباقي معاك في كل الصناديق'
            : `الباقي معاك آخر ${model.monthLabel}`;
    }
    const leftHead = document.getElementById('realCashLeftHead');
    if (leftHead) leftHead.textContent = model.isAll ? 'الباقي' : 'الباقي آخر الشهر';
    const noteEl = document.getElementById('realCashMoveNote');
    if (noteEl) {
        const count = model.totals.movementCount;
        const movements = typeof arabicCount === 'function'
            ? arabicCount(count, REAL_CASH_MOVEMENT_FORMS)
            : `${count} حركة`;
        noteEl.textContent = count
            ? `${movements} ${model.isAll ? 'مسجّلة' : 'في ' + model.monthLabel} · أساس نقدي (تاريخ الحركة)`
            : `مفيش حركات ${model.isAll ? 'لسه' : 'في ' + model.monthLabel} · أساس نقدي (تاريخ الحركة)`;
    }
    return model;
}
