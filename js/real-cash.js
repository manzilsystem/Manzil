// @ts-check
/* ===== كارت «الفلوس الفعلية» في الرئيسية =====
   صورة الفلوس اللي دخلت الخزنة فعلًا: كل صندوق لوحده والمجمع، اللي دخل واللي
   اتصرف والباقي. الأساس تاريخ الحركة الفعلي (تاريخ الدفع/الصرف/التحويل) مش شهر
   الاستحقاق، ومفيش أي مستحقات هنا: الأرقام من الحركات المسجّلة بس.
   التحويل بين الصناديق نقل: بيغيّر رصيد صندوقين، ومش دخل ولا مصروف. */

const REAL_CASH_FUND_CODES = Object.freeze(['main', 'development', 'emergency']);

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
 * derivedCents = رصيد البداية (الخزنة الرئيسية بس) + دخل − مصروف + صافي التحويلات.
 * balanceCents = رصيد الخادم لما يكون متاح، وإلا الحساب من الحركات.
 * differenceCents = الفرق بين الاتنين؛ لازم يبقى صفر، وأي فرق بيتعرض في التقرير مش بيتخفي.
 */
function buildRealCashModel() {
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
        derivedCents: 0,
        balanceCents: 0,
        serverCents: /** @type {number|null} */ (null),
        differenceCents: 0,
        movementCount: 0
    }));
    const byCode = new Map(rows.map(row => [row.code, row]));

    income.forEach(item => {
        const row = byCode.get(realCashFundCode(item));
        if (!row) return;
        row.inCents += realCashCents(item.amount);
        row.movementCount += 1;
    });
    expenses.forEach(item => {
        const row = byCode.get(realCashFundCode(item));
        if (!row) return;
        row.outCents += realCashCents(item.amount);
        row.movementCount += 1;
    });
    transfers.forEach(item => {
        const from = byCode.get(String(item?.fromAccountCode || item?.from_account_code || '').trim());
        const to = byCode.get(String(item?.toAccountCode || item?.to_account_code || '').trim());
        const amount = realCashCents(item?.amount);
        if (from && to && from === to) return;
        if (from) {
            from.transfersOutCents += amount;
            from.movementCount += 1;
        }
        if (to) {
            to.transfersInCents += amount;
            to.movementCount += 1;
        }
    });

    const startingCents = realCashCents(state.startingBalance);
    // أرصدة الخادم بتوصل بعد التحميل؛ الافتراضي في الحالة أصفار. بنستخدمها بس لما
    // تكون اتحمّلت فعلًا (فيه رصيد مش صفر)، وإلا الحساب من الحركات — عشان الكارت
    // ما يعرضش صفر مكان فلوس موجودة قبل ما البيانات توصل.
    const serverBalances = REAL_CASH_FUND_CODES.map(realCashServerBalanceCents);
    const serverLoaded = serverBalances.some(cents => cents !== null && cents !== 0);
    rows.forEach(row => {
        if (row.code === 'main') row.openingCents = startingCents;
        row.derivedCents = row.openingCents + row.inCents - row.outCents + row.transfersInCents - row.transfersOutCents;
        row.serverCents = realCashServerBalanceCents(row.code);
        const useServer = serverLoaded && row.serverCents !== null;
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
        rows,
        totals,
        // فرق الرصيد بين اللي الحركات بتقوله واللي الخادم بيقوله. صفر = مطابق.
        differenceCents: totals.derivedCents - totals.balanceCents,
        // التحويلات بتتقفل على بعضها: الوارد = الصادر دايمًا.
        transfersBalanced: totals.transfersInCents === totals.transfersOutCents
    };
}

function realCashEscape(text) {
    return String(text ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch] || ch));
}

/** رسم الكارت في الرئيسية. بيرجّع الموديل عشان الاختبارات تقدر تقارن الأرقام. */
function renderRealCashCard() {
    const rowsHost = typeof document !== 'undefined' ? document.getElementById('realCashRows') : null;
    if (!rowsHost) return null;
    const model = buildRealCashModel();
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
    const noteEl = document.getElementById('realCashMoveNote');
    if (noteEl) {
        const count = model.totals.movementCount;
        noteEl.textContent = count
            ? `${typeof fmtNum === 'function' ? fmtNum(count) : String(count)} حركة مسجّلة · أساس نقدي (تاريخ الحركة)`
            : 'مفيش حركات مسجّلة لسه · أساس نقدي (تاريخ الحركة)';
    }
    return model;
}
