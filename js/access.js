function requireManager(message = 'هذه الصلاحية متاحة للمدير فقط') {
    if (currentUserRole === 'manager') return true;
    toast(message, 'error');
    return false;
}

function clearOwnerPortal() {
    const portal = document.getElementById('ownerPortal');
    if (!portal) return;
    portal.innerHTML = '';
    portal.classList.add('hidden');
    portal.setAttribute('aria-hidden', 'true');
    document.getElementById('ownerHeaderSettingsBtn')?.classList.add('hidden');
    document.getElementById('appSettingsBtn')?.classList.remove('hidden');
}


function groupOwnerPaymentsIntoReceipts(residentId) {
    const groups = new Map();
    (Array.isArray(state.income) ? state.income : [])
        .filter(payment => payment.residentId === residentId)
        .forEach(payment => {
            const match = String(payment.notes || '').match(/^دفعة موزعة\s+([A-Z0-9]+)\s+\(\d+\/\d+\)(?:\s*·[\s\S]*)?$/i);
            const reference = match?.[1]
                || String(payment.id || '').replace(/[^a-z0-9]/gi, '').slice(0, 12).toUpperCase();
            const key = match
                ? `${payment.date || ''}:${residentId}:${reference}`
                : `single:${payment.id}`;
            if (!groups.has(key)) {
                groups.set(key, {
                    id: key,
                    reference,
                    receiptNo: typeof receiptNumberFor === 'function' ? receiptNumberFor(match ? reference : payment.id) : null,
                    date: payment.date || '',
                    paymentMethod: payment.paymentMethod || '',
                    payments: []
                });
            }
            groups.get(key).payments.push(payment);
        });

    return Array.from(groups.values()).map(receipt => {
        /* F9: الإيصال اللي اتطبع له رقم، السيرفر بيحفظ نسخة من بياناته لحظة الإصدار.
           بنعرض النسخة المحفوظة لو موجودة، فلو الساكن غيّر اسمه أو اتحذفت دفعة بعد كده
           الإيصال القديم مايتغيّرش. الإيصالات اللي قبل الهجرة مالهاش نسخة، فبتكمل من البيانات الحالية. */
        const frozen = typeof receiptPayloadFor === 'function' ? receiptPayloadFor(receipt.id) : null;
        const frozenLines = frozen && Array.isArray(frozen.lines) ? frozen.lines : null;
        if (frozen && frozenLines && frozenLines.length) {
            const frozenPayments = frozenLines.map((line, index) => ({
                id: `${receipt.id}:frozen:${index}`,
                residentId,
                date: frozen.paid_at || receipt.date || '',
                month: line?.month || '',
                amount: Number(line?.amount) || 0,
                purposeCode: line?.purpose || '',
                cashAccountCode: line?.cash || 'main',
                paymentMethod: frozen.payment_method || receipt.paymentMethod || '',
                notes: '',
                frozen: true
            }));
            const frozenTotal = Number(frozen.amount);
            const frozenCashLabels = Array.from(new Set(frozenPayments.map(ownerPaymentCashLabel))).filter(Boolean);
            return {
                ...receipt,
                payments: frozenPayments,
                date: frozen.paid_at || receipt.date || '',
                paymentMethod: frozen.payment_method || receipt.paymentMethod || '',
                frozenName: frozen.resident_name || '',
                frozenApartment: frozen.apartment_number || '',
                frozen: true,
                totalAmount: Number.isFinite(frozenTotal) ? frozenTotal : frozenPayments.reduce((sum, item) => sum + item.amount, 0),
                purposeSummary: frozen.purpose || 'دفعة مختلطة',
                cashboxSummary: frozenCashLabels.join('، ')
            };
        }
        const payments = receipt.payments.slice().sort((a, b) => {
            const order = item => Number(String(item.notes || '').match(/\((\d+)\//)?.[1] || 0);
            return order(a) - order(b);
        });
        const totalCents = payments.reduce((sum, payment) => {
            const amount = Number(payment.amount);
            return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
        }, 0);
        const purposeLabels = Array.from(new Set(payments.map(ownerPaymentPurposeLabel)));
        const cashboxLabels = Array.from(new Set(payments.map(ownerPaymentCashLabel))).filter(Boolean);
        return {
            ...receipt,
            payments,
            totalAmount: totalCents / 100,
            purposeSummary: purposeLabels.length === 1 ? purposeLabels[0] : 'دفعة مختلطة',
            cashboxSummary: cashboxLabels.join('، ')
        };
    }).sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
}

// Stored number first (zero-padded), then the reference code that has always identified it.
/* الصفر العربي «٠» بيطلع نقطة صغيرة جوه مقاس الأرقام الكبيرة؛ بنلفّه في span أوضح على الشاشة
   (الورق والتصدير بيفضلوا أرقام عادية). */
function figureMoney(value) {
    const text = fmtNum(value);
    return text === '٠' ? '<span class="fig-zero">٠</span>' : text;
}

function receiptDisplayRef(receipt) {
    const number = Number(receipt?.receiptNo);
    // رقم الإيصال كود بيتراجع بالعين والسمع، فبيتعرض لاتيني زي باقي الأكواد.
    // المعرّف الداخلي (reference) مالوش لازمة على الشاشة ولا على الورق.
    return Number.isInteger(number) && number > 0 ? String(number).padStart(4, '0') : '';
}

// Months a receipt covers, shown on its closed summary line so the owner can
// see which month each payment went to without opening it.
function ownerReceiptMonthsLabel(receipt) {
    const months = Array.from(new Set((receipt.payments || []).map(payment => String(payment.month || '').trim()).filter(Boolean)));
    if (!months.length) return '—';
    const shown = months.slice(0, 3).map(displayMonth).join('، ');
    return (months.length > 1 ? 'عن شهور ' : 'عن شهر ') + shown + (months.length > 3 ? ` +${toArabicDigits(months.length - 3)}` : '');
}

// Arabic count agreement for owner-facing figures: one singular, two dual,
// 3–10 plural, 11 and up singular with tanwin.
function ownerCountLabel(count, forms) {
    const value = Math.max(0, Math.floor(Number(count) || 0));
    if (value === 0) return forms.zero || '';
    if (value === 1) return forms.one;
    if (value === 2) return forms.two;
    if (value <= 10) return `${fmtNum(value)} ${forms.few}`;
    return `${fmtNum(value)} ${forms.many}`;
}

function ownerPaymentPurposeLabel(payment) {
    if (typeof getIncomePurposeLabel === 'function') return getIncomePurposeLabel(payment?.purposeCode);
    return 'اشتراك شهري';
}

function ownerPaymentCashLabel(payment) {
    if (typeof getCashAccountLabel === 'function') return getCashAccountLabel(payment?.cashAccountCode || 'main');
    return '';
}

function receiptPaymentNotes(payment) {
    if (typeof stripIncomeBatchNote === 'function') return stripIncomeBatchNote(payment?.notes);
    const text = String(payment?.notes || '').trim();
    const match = text.match(/^دفعة موزعة\s+[A-Z0-9]+\s+\(\d+\/\d+\)(?:\s*·\s*([\s\S]*))?$/i);
    return match ? String(match[1] || '').trim() : text;
}

function receiptNotesForPayments(payments) {
    return Array.from(new Set((payments || []).map(receiptPaymentNotes).filter(Boolean)));
}

function receiptApartmentLabel(resident) {
    if (typeof formatApartmentLabel === 'function') return formatApartmentLabel(resident?.apartmentNumber);
    const raw = String(resident?.apartmentNumber ?? '').trim();
    if (!raw) return 'شقة —';
    return /^شقة(?:\s|$)/.test(raw) ? raw : `شقة ${raw}`;
}

/* إيصال اتطبع مرة لازم يفضل زي ما اتطبع: الاسم والشقة بناخدهم من نسخة الإصدار لو موجودة،
   وإلا من بيانات الساكن الحالية (إيصالات قديمة قبل تدقيق F9). */
function receiptResidentName(receipt, resident) {
    const frozen = String(receipt?.frozenName || '').trim();
    return frozen || String(resident?.name || '');
}

function receiptApartmentText(receipt, resident) {
    const frozen = String(receipt?.frozenApartment || '').trim();
    if (frozen) return typeof formatApartmentLabel === 'function' ? formatApartmentLabel(frozen) : `شقة ${frozen}`;
    return receiptApartmentLabel(resident);
}

/** Cash subscription cents already received for a month before this receipt. */
function receiptCashBeforeCents(receipt, resident, month) {
    const inReceipt = new Set((receipt.payments || []).map(payment => payment.id));
    const receiptTime = new Date(receipt.date || '').getTime();
    return (Array.isArray(state.income) ? state.income : []).reduce((sum, payment) => {
        if (inReceipt.has(payment.id) || payment.residentId !== resident.id || payment.month !== month || !isSubscriptionIncome(payment)) return sum;
        const time = new Date(payment.date || '').getTime();
        const amount = Number(payment.amount);
        const cents = Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0;
        return !Number.isFinite(time) || !Number.isFinite(receiptTime) || time < receiptTime ? sum + cents : sum;
    }, 0);
}

/**
 * Prior-balance (non-cash) lines for a receipt. The settlement shows once, on the first cash
 * receipt of its month; later receipts only count it as already paid. Returns [] while the flag is off.
 */
function receiptPriorBalanceRows(receipt, resident) {
    if (!resident || typeof getPriorBalanceAmountForMonth !== 'function' || typeof isSubscriptionIncome !== 'function'
        || typeof getMonthlyDueAmountForMonth !== 'function') return [];
    const months = Array.from(new Set((receipt.payments || []).filter(isSubscriptionIncome).map(payment => String(payment.month || '').trim()).filter(Boolean)));
    return months.flatMap(month => {
        const priorCents = Math.round((Number(getPriorBalanceAmountForMonth(resident.id, month)) || 0) * 100);
        if (priorCents <= 0) return [];
        const beforeCents = receiptCashBeforeCents(receipt, resident, month);
        if (beforeCents > 0) return [];
        const thisCents = (receipt.payments || []).filter(payment => isSubscriptionIncome(payment) && payment.month === month)
            .reduce((sum, payment) => sum + (Number(payment.amount) > 0 ? Math.round(Number(payment.amount) * 100) : 0), 0);
        const dueCents = Math.round((Number(getMonthlyDueAmountForMonth(resident, month)) || 0) * 100);
        const adjustment = typeof getPriorBalanceAdjustmentForMonth === 'function' ? getPriorBalanceAdjustmentForMonth(resident.id, month) : null;
        return [{
            month, amount: priorCents / 100, reason: String(adjustment?.reason || ''),
            due: dueCents / 100, cash: thisCents / 100,
            remaining: Math.max(0, dueCents - thisCents - priorCents) / 100
        }];
    });
}

/** One plain line per prior-balance month: due, cash, prior balance and what is left. */
function receiptPriorBalanceMonthLine(row) {
    return `إجمالي ${row.month}: المستحق ${fmtMoney(row.due)} · المستلم نقداً ${fmtMoney(row.cash)} · تسوية رصيد سابق ${fmtMoney(row.amount)} · المتبقي ${fmtMoney(row.remaining)}`;
}

function buildReceiptDocument(receipt, resident, source = 'owner') { return withRawDigits(() => buildReceiptDocumentBody(receipt, resident, source)); }
/** Per month on a receipt: what was already paid for that month before this receipt, and what is left after it.
    Months with a settlement agreement are left out; a prior balance counts as paid. */
function receiptMonthStatus(receipt, resident) {
    if (typeof getMonthlyDueAmountForMonth !== 'function' || typeof isSubscriptionIncome !== 'function' || !resident) return [];
    const inReceipt = new Set((receipt.payments || []).map(payment => payment.id));
    const receiptTime = new Date(receipt.date || '').getTime();
    const months = Array.from(new Set((receipt.payments || []).filter(isSubscriptionIncome).map(payment => String(payment.month || '').trim()).filter(Boolean)));
    const cents = value => { const amount = Number(value); return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0; };
    return months.flatMap(month => {
        if (typeof getSettlementAdjustmentForMonth === 'function' && getSettlementAdjustmentForMonth(resident.id, month)) return [];
        const thisCents = (receipt.payments || []).filter(payment => isSubscriptionIncome(payment) && payment.month === month).reduce((sum, payment) => sum + cents(payment.amount), 0);
        const beforeCents = (Array.isArray(state.income) ? state.income : []).reduce((sum, payment) => {
            if (inReceipt.has(payment.id) || payment.residentId !== resident.id || payment.month !== month || !isSubscriptionIncome(payment)) return sum;
            const time = new Date(payment.date || '').getTime();
            return !Number.isFinite(time) || !Number.isFinite(receiptTime) || time < receiptTime ? sum + cents(payment.amount) : sum;
        }, 0);
        const dueCents = Math.round((Number(getMonthlyDueAmountForMonth(resident, month)) || 0) * 100);
        // A prior balance counts as paid: already paid before a later receipt, shown as its own row on the first one.
        const priorCents = typeof getPriorBalanceAmountForMonth === 'function'
            ? Math.round((Number(getPriorBalanceAmountForMonth(resident.id, month)) || 0) * 100) : 0;
        const priorBeforeCents = beforeCents > 0 ? priorCents : 0;
        return [{ month, paidBefore: (beforeCents + priorBeforeCents) / 100, remaining: Math.max(0, dueCents - beforeCents - thisCents - priorCents) / 100 }];
    });
}

function buildReceiptDocumentBody(receipt, resident, source = 'owner') {
    const rows = receipt.payments.map(payment => `
        <tr>
            <td>${esc(ownerPaymentPurposeLabel(payment))}</td>
            <td>${esc(displayMonth(payment.month || '—'))}</td>
            <td>${esc(ownerPaymentCashLabel(payment) || '—')}</td>
            <td>${fmtMoney(payment.amount)}</td>
        </tr>`).join('');
    const priorRows = receiptPriorBalanceRows(receipt, resident);
    const priorRowsHtml = priorRows.map(row => `
        <tr class="prior">
            <td>تسوية رصيد سابق</td>
            <td>${esc(displayMonth(row.month))}</td>
            <td>غير نقدي</td>
            <td>${fmtMoney(row.amount)}</td>
        </tr>`).join('');
    // The extra rows would push an A5 receipt onto a second page, so print tighter. Only when they exist.
    const priorPrintStyle = priorRows.length
        ? '@media print { .grid { margin:12px 0; gap:8px; } .field { padding:7px; } th,td { padding:7px 8px; } tr.status td { padding:5px 8px; } tr.status-head td { padding-top:12px; } .total { margin-top:10px; padding:10px; } footer { margin-top:12px; padding-top:8px; } header { padding-bottom:10px; } .notes { margin-top:10px; padding:8px; } }\n    '
        : '';
    const priorTotalsHtml = priorRows.map(row => `<p class="prior-total" style="margin:10px 0 0;font-size:12px;color:var(--receipt-doc-muted)">${esc(receiptPriorBalanceMonthLine(row))}</p>`).join('');
    const monthStatus = receiptMonthStatus(receipt, resident);
    const statusCells = (cls, first, second, third) => `<tr class="status ${cls}"><td colspan="4"><div class="srow"><span>${first}</span><span>${second}</span><span>${third}</span></div></td></tr>`;
    const statusRows = monthStatus.length
        ? statusCells('status-head', 'الشهر', 'مدفوع مسبقاً لهذا الشهر', 'المتبقي بعد الدفعة')
            + monthStatus.map(row => statusCells('status-row', esc(displayMonth(row.month)), `${fmtMoney(row.paidBefore)}`, `${fmtMoney(row.remaining)}`)).join('')
        : '';
    const notes = receiptNotesForPayments(receipt.payments);
    const notesHtml = notes.length
        ? `<section class="notes"><div class="label">ملاحظات الدفع</div>${notes.map(note => `<p>${esc(note)}</p>`).join('')}</section>`
        : '';
    const thankYou = typeof getReceiptThankYouMessage === 'function'
        ? getReceiptThankYouMessage()
        : 'شكراً لالتزامكم، ونسعد دائماً بخدمتكم.';
    const sourceText = source === 'manager'
        ? 'تم إصدار هذا الإيصال من لوحة إدارة Manzil.'
        : 'تم إصدار هذا الإيصال من بوابة المالك في Manzil.';
    // The printed receipt is the same document as the exported image, so it is set in
    // the same face. The face is embedded by absolute URL because this markup is written
    // into a blank window, where a relative path would resolve against about:blank.
    const receiptFontUrl = typeof URL === 'function' && typeof document !== 'undefined' && document.baseURI
        ? new URL('fonts/noto-kufi-arabic.woff2', document.baseURI).href
        : 'fonts/noto-kufi-arabic.woff2';
    return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>إيصال ${esc(receiptDisplayRef(receipt) || '')} - Manzil</title>
    <style>
        @font-face { font-family:'Noto Kufi Arabic'; src:url('${receiptFontUrl}') format('woff2'); font-weight:100 900; font-style:normal; font-display:block; }
        :root {
            --receipt-doc-canvas: #f1f5f9;
            --receipt-doc-ink: #0f172a;
            --receipt-doc-surface: #fff;
            --receipt-doc-accent-ink: #fff;
            --receipt-doc-line: #cbd5e1;
            --receipt-doc-rule: #334155;
            --receipt-doc-muted: #475569;
            --receipt-doc-hairline: #e2e8f0;
            --receipt-doc-faint: #64748b;
            --receipt-doc-head-surface: #f8fafc;
            --receipt-doc-total-surface: #ecfdf5;
            --receipt-doc-total-ink: #065f46;
            --receipt-doc-accent: #4f46e5;
        }
        * { box-sizing:border-box; }
        body { margin:0; padding:24px; background:var(--receipt-doc-canvas); color:var(--receipt-doc-ink); font-family:'Noto Kufi Arabic',Tahoma,Arial,sans-serif; }
        .receipt { max-width:720px; margin:0 auto; padding:28px; background:var(--receipt-doc-surface); border:1px solid var(--receipt-doc-line); border-radius:16px; }
        header { display:flex; justify-content:space-between; align-items:center; gap:16px; padding-bottom:18px; border-bottom:2px solid var(--receipt-doc-rule); }
        h1 { margin:0; font-size:22px; } .brand { font-size:18px; font-weight:900; }
        .number { margin-top:8px; color:var(--receipt-doc-muted); font-size:12px; }
        .grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:22px 0; }
        .field { padding:11px; border:1px solid var(--receipt-doc-hairline); border-radius:10px; min-width:0; }
        .label { color:var(--receipt-doc-faint); font-size:11px; } .value { margin-top:6px; font-size:13px; font-weight:700; overflow-wrap:anywhere; }
        table { width:100%; border-collapse:collapse; margin-top:16px; }
        th,td { padding:12px 10px; text-align:right; border-bottom:1px solid var(--receipt-doc-hairline); font-size:12px; }
        th { color:var(--receipt-doc-muted); background:var(--receipt-doc-head-surface); }
        .notes { margin-top:16px; padding:12px; border:1px dashed var(--receipt-doc-line); border-radius:10px; }
        .notes p { margin:5px 0 0; font-size:12px; }
        .total { display:flex; justify-content:space-between; gap:12px; margin-top:18px; padding:16px; border-radius:10px; background:var(--receipt-doc-total-surface); color:var(--receipt-doc-total-ink); font-weight:900; }
        footer { margin-top:24px; padding-top:16px; border-top:1px solid var(--receipt-doc-hairline); text-align:center; color:var(--receipt-doc-muted); font-size:12px; line-height:1.8; }
        .actions { margin-top:20px; text-align:center; }
        .actions button { min-height:46px; padding:10px 22px; border:0; border-radius:10px; background:var(--receipt-doc-accent); color:var(--receipt-doc-accent-ink); font-size:14px; font-weight:700; cursor:pointer; }
        td:first-child, td:last-child { white-space:nowrap; }
        td.closing { padding:0; border:0; white-space:normal; text-align:inherit; }
        tr.status td { padding:8px 10px; white-space:normal; } tr.status-head td { padding-top:22px; } tr.status-head { color:var(--receipt-doc-muted); background:var(--receipt-doc-head-surface); font-weight:700; } .srow { display:grid; grid-template-columns:1.1fr 1fr 1fr; gap:8px; font-size:12px; }
        @media(max-width:480px) { body { padding:10px; } .receipt { padding:16px; } h1 { font-size:18px; } .grid { gap:8px; } .field { padding:9px; } th,td { padding:10px 6px; } }
        @page { size:A4; margin:10mm; }
        @media print {
            body { padding:0; background:var(--receipt-doc-surface); } .receipt { max-width:none; border:0; border-radius:0; padding:0; } .actions { display:none; }
            thead { display:table-header-group; } tfoot { display:table-footer-group; }
            tr, .field, .notes, .total, footer, header, .closing { break-inside:avoid; page-break-inside:avoid; }
            h2 { break-after:avoid; page-break-after:avoid; }
            tbody tr:nth-last-child(-n+3):not(.closing-row) { break-after:avoid; page-break-after:avoid; }
        }
        @media print { header { padding-bottom:10px; } .grid { grid-template-columns:repeat(3,minmax(0,1fr)); margin:10px 0; gap:6px; } .field { padding:6px; } .value { margin-top:3px; font-size:12px; } th,td { padding:6px 6px; } tr.status td { padding:4px 6px; } tr.status-head td { padding-top:10px; } .notes { margin-top:8px; padding:6px; } .total { margin-top:8px; padding:9px; } footer { margin-top:10px; padding-top:8px; line-height:1.6; } }
    ${priorPrintStyle}</style>
</head>
<body>
    <main class="receipt">
        <header>
            <div><div class="brand">${esc(state.buildingName || 'Manzil')}</div><p class="number">رقم الإيصال: ${esc(receiptDisplayRef(receipt) || '—')}</p></div>
            <h1>إيصال استلام</h1>
        </header>
        <section class="grid">
            <div class="field"><div class="label">اسم المالك</div><div class="value">${esc(receiptResidentName(receipt, resident) || '—')}</div></div>
            <div class="field"><div class="label">الشقة</div><div class="value">${esc(receiptApartmentText(receipt, resident))}</div></div>
            <div class="field"><div class="label">تاريخ الاستلام</div><div class="value">${esc(formatDate(receipt.date) || '—')}</div></div>
            <div class="field"><div class="label">طريقة الدفع</div><div class="value">${esc(getIncomePaymentMethodLabel(receipt.paymentMethod))}</div></div>
            <div class="field"><div class="label">الغرض</div><div class="value">${esc(receipt.purposeSummary)}</div></div>
            <div class="field"><div class="label">الصندوق</div><div class="value">${esc(receipt.cashboxSummary || '—')}</div></div>
        </section>
        <h2 style="font-size:14px;margin:0">تفاصيل السداد</h2>
        <table><thead><tr><th>الغرض</th><th>شهر / بند</th><th>الصندوق</th><th>المبلغ</th></tr></thead><tbody>${rows}${priorRowsHtml}${statusRows}<tr class="closing-row"><td colspan="4" class="closing">
        ${notesHtml}
        ${priorTotalsHtml}<div class="total"><span>${priorRows.length ? 'المستلم نقداً' : 'إجمالي المبلغ المستلم'}</span><span>${fmtMoney(receipt.totalAmount)}</span></div>
        <footer>${esc(thankYou)}<br>${sourceText}</footer>
        </td></tr></tbody></table>
        <div class="actions"><button type="button" id="receiptPrintButton">طباعة / حفظ PDF</button></div>
    </main>
</body>
</html>`;
}

function openReceiptPrintWindow(receipt, resident, source = 'owner') {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
        toast('اسمح بفتح نافذة الإيصال من المتصفح، ثم حاول مرة أخرى.', 'error');
        return;
    }
    try {
        printWindow.document.open();
        printWindow.document.write(buildReceiptDocument(receipt, resident, source));
        printWindow.document.close();
        printWindow.document.getElementById('receiptPrintButton')?.addEventListener('click', () => { try { printWindow.print(); } catch {} });
        printWindow.opener = null;
        printWindow.focus();
        // The receipt must never be printed before its face has loaded, or the sheet goes
        // out in the fallback font. Print once, as soon as the document's fonts settle, with
        // a bounded fallback for a document whose fonts never resolve.
        let printed = false;
        const printOnce = () => {
            if (printed) return;
            printed = true;
            try { printWindow.print(); } catch {}
        };
        const fontsReady = printWindow.document.fonts && printWindow.document.fonts.ready;
        if (fontsReady) {
            fontsReady.then(printOnce, printOnce);
            setTimeout(printOnce, 1500);
        } else {
            setTimeout(printOnce, 250);
        }
    } catch {
        try { printWindow.close(); } catch {}
        toast('تعذر تجهيز الإيصال للطباعة. حاول مرة أخرى.', 'error');
    }
}

function getOwnerManagerWhatsAppPhone() {
    if (typeof cleanPhone === 'function') return cleanPhone(state.managerPhone);
    let phone = String(state.managerPhone || '').replace(/\D/g, '');
    if (phone.startsWith('00')) phone = phone.slice(2);
    else if (phone.startsWith('0')) phone = '20' + phone.slice(1);
    else if (phone.length === 10) phone = '20' + phone;
    return phone;
}

/** تاريخ بوابة المالك: نفس دالة العرض الموحّدة، فأرقامه عربي-هندية زي أسماء الشهور والمبالغ في نفس البطاقة. */
function ownerPortalDate(iso) {
    if (!iso) return '';
    try {
        const date = new Date(iso);
        return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', year: 'numeric', month: 'short', day: 'numeric' });
    } catch (error) { return ''; }
}

/** كل مسارات واتساب في بوابة المالك بتمر من هنا: الجارد المشترك لو موجود، وإلا فتح مباشر. */
function openOwnerWhatsApp(entry) {
    if (typeof openWhatsAppWithLog === 'function') { openWhatsAppWithLog(entry); return; }
    window.open(entry.url, '_blank', 'noopener,noreferrer');
}

function contactOwnerManager() {
    if (currentUserRole !== 'owner' || !activeSession || !activeBuildingId || !currentResidentId) return;
    const phone = getOwnerManagerWhatsAppPhone();
    if (!phone || phone.length < 10) {
        toast('رقم مدير العمارة غير مسجل في إعدادات المبنى. اطلب تحديثه من الإدارة.', 'error');
        return;
    }
    const resident = state.residents.find(item => item.id === currentResidentId);
    if (!resident) return;
    const message = [
        'مرحبًا، أحتاج الاستفسار عن حساب شقتي في تطبيق Manzil.',
        `العمارة: ${state.buildingName || '—'}`,
        `الشقة: ${typeof formatApartmentLabelMessage === 'function' ? formatApartmentLabelMessage(resident.apartmentNumber) : receiptApartmentLabel(resident)}`,
        `الاسم: ${resident.name || '—'}`
    ].join('\n');
    openOwnerWhatsApp({ kind: 'owner_contact', phone, url: `https://wa.me/${phone}?text=${encodeURIComponent(message)}`, log: false });
}


/** يفتح واتساب للمدير برسالة جاهزة تبلّغ بدفعة (المبلغ والشهر)، والمدير يسجّلها بعد التأكد. */
function reportOwnerPaymentFromButton(button) {
    reportOwnerPayment(button.dataset.amount, button.dataset.month, button.dataset.arrears);
}

/** «متأخرات شهر X» / «متأخرات شهور X وY» / «متأخرات من X إلى Y (N شهرًا)»: الشهور عربي-هندي في الرسالة. */
function ownerArrearsPhrase(arrearsValue) {
    const months = String(arrearsValue || '').split('|').map(item => toArabicDigitsMessage(item.trim().slice(0, 40))).filter(Boolean);
    if (!months.length) return '';
    if (months.length === 1) return 'متأخرات شهر ' + months[0];
    if (months.length <= 3) return 'متأخرات شهور ' + months.join(' و');
    return `متأخرات من ${months[0]} إلى ${months[months.length - 1]} (${fmtNumMessage(months.length)} ${months.length <= 10 ? 'أشهر' : 'شهرًا'})`;
}

function reportOwnerPayment(amountValue, monthValue, arrearsValue) {
    if (currentUserRole !== 'owner' || !activeSession || !activeBuildingId || !currentResidentId) return;
    const phone = getOwnerManagerWhatsAppPhone();
    if (!phone || phone.length < 10) {
        toast('رقم مدير العمارة غير مسجل في إعدادات المبنى. اطلب تحديثه من الإدارة.', 'error');
        return;
    }
    const resident = state.residents.find(item => item.id === currentResidentId);
    if (!resident) return;
    const amount = Number(amountValue);
    const month = String(monthValue || '').trim().slice(0, 40);
    // لما الشهر الحالي مدفوع والمبلغ هو المتأخرات، الرسالة تذكر شهور المتأخرات مش الشهر الحالي.
    const arrears = ownerArrearsPhrase(arrearsValue);
    // الشهر في الرسالة بيتعرض عربي-هندي؛ `month` نفسه بيفضل لاتيني لأنه بيتحوّل لمفتاح للبلاغ.
    const monthText = toArabicDigitsMessage(month);
    const scope = arrears && month ? ' عن شهر ' + monthText + ' و' + arrears : arrears ? ' عن ' + arrears : (month ? ' عن شهر ' + monthText : '');
    const lines = [
        'مرحبًا، أبلّغكم بأنني دفعت' + (Number.isFinite(amount) && amount > 0 ? ' ' + fmtNumMessage(amount) + ' ج.م' : '') + scope + '.',
        `العمارة: ${state.buildingName || '—'}`,
        `الشقة: ${typeof formatApartmentLabelMessage === 'function' ? formatApartmentLabelMessage(resident.apartmentNumber) : receiptApartmentLabel(resident)}`,
        `الاسم: ${resident.name || '—'}`,
        'برجاء التأكيد وتسجيل الدفعة. وسأرسل صورة التحويل لو لزم.'
    ];
    // بلاغ الدفعة أخطر مسار: تابين = بلاغين للمدير على نفس التحويل.
    openOwnerWhatsApp({ kind: 'owner_payment_report', phone, url: `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`, log: false });
    recordOwnerPaymentReportForOwner({ resident, amount, month });
}

/* F14: واتساب لوحده مش بلاغ. بنسجّل البلاغ في القاعدة كمان، فيظهر في طابور
   «بلاغات دفعات الملاك» عند المدير حتى لو المالك مكمّلش المحادثة.
   فتح واتساب بيحصل الأول (جوه ضغطة المستخدم) والسجل بعديه، عشان مانكسرش المتصفح. */
function recordOwnerPaymentReportForOwner({ resident, amount, month }) {
    if (typeof recordOwnerPaymentReport !== 'function') return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return;
    const monthKey = typeof monthLabelToKey === 'function' ? String(monthLabelToKey(month) || '').slice(0, 7) : '';
    Promise.resolve(recordOwnerPaymentReport({
        buildingId: activeBuildingId,
        residentId: resident.id,
        amount: value,
        monthKey: /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : null,
        // الطريقة بتتحدد وقت القبول؛ المالك مش بالضرورة عارف إزاي المدير سجّلها.
        method: null,
        note: null
    })).then(result => {
        if (result && result.ok) {
            if (typeof refreshOwnerReportsQueue === 'function') refreshOwnerReportsQueue();
            return;
        }
        const reason = String(result?.reason || '');
        if (reason.includes('too_many_pending')) {
            toast('عندك ٣ بلاغات لسه بانتظار المدير. البلاغ ده اتبعت على واتساب بس.', 'info');
            return;
        }
        toast('البلاغ اتبعت على واتساب لكن مااتسجلش في التطبيق. جرّب تاني من الشاشة.', 'error');
    }).catch(() => {});
}


function printOwnerReceipt(receiptId) {
    if (currentUserRole !== 'owner' || !activeSession || !activeBuildingId || !currentResidentId) return;
    const resident = state.residents.find(item => item.id === currentResidentId);
    if (!resident) return;
    const receipt = groupOwnerPaymentsIntoReceipts(resident.id).find(item => item.id === receiptId);
    if (!receipt) {
        toast('تعذر العثور على الإيصال. حدّث الصفحة وحاول مرة أخرى.', 'error');
        return;
    }
    openReceiptPrintWindow(receipt, resident, 'owner');
}

let activeManagerReceipt = null;

function findManagerReceipt(incomeId) {
    const payment = (Array.isArray(state.income) ? state.income : []).find(item => item.id === incomeId);
    if (!payment) return null;
    const resident = state.residents.find(item => item.id === payment.residentId);
    if (!resident) return null;
    const receipt = groupOwnerPaymentsIntoReceipts(resident.id)
        .find(item => item.payments.some(entry => entry.id === incomeId));
    return receipt ? { payment, resident, receipt } : null;
}

function buildManagerReceiptPreview(receipt, resident) {
    const detailRows = receipt.payments.map(payment => `
        <div class="ds-card receipt-tile">
            <div class="receipt-tile-head"><span class="ds-field__label">${esc(ownerPaymentPurposeLabel(payment))}</span><span class="ds-amount ds-amount--income ds-amount--sm">${fmtMoney(payment.amount)}</span></div>
            <p class="ds-field__label">${esc(displayMonth(payment.month || '—'))} · ${esc(ownerPaymentCashLabel(payment) || '—')}</p>
        </div>`).join('');
    const notes = receiptNotesForPayments(receipt.payments);
    const thankYou = typeof getReceiptThankYouMessage === 'function'
        ? getReceiptThankYouMessage()
        : 'شكراً لالتزامكم، ونسعد دائماً بخدمتكم.';
    // خانات الإيصال بقت على مكوّنات الديزاين سيستم: كارت + تسمية الحقل + قيمة.
    const field = (label, value) => `<div class="ds-card receipt-tile"><p class="ds-field__label">${esc(label)}</p><p class="receipt-tile-value">${esc(value)}</p></div>`;
    return `
        <div class="flex items-start justify-between gap-3 border-b border-slate-700/60 pb-3">
            <div><p class="text-sm font-bold">${esc(state.buildingName || 'Manzil')}</p><p class="text-xs text-slate-400 mt-1">رقم الإيصال: ${esc(receiptDisplayRef(receipt) || '—')}</p></div>
            <span class="ds-badge ds-badge--success">إيصال استلام</span>
        </div>
        <div class="grid grid-cols-2 gap-2">
            ${field('الشقة', receiptApartmentText(receipt, resident))}
            ${field('اسم المالك', receiptResidentName(receipt, resident) || '—')}
            ${field('تاريخ الاستلام', formatDate(receipt.date) || '—')}
            ${field('طريقة الدفع', getIncomePaymentMethodLabel(receipt.paymentMethod))}
            ${field('الغرض', receipt.purposeSummary)}
            ${field('الصندوق', receipt.cashboxSummary || '—')}
        </div>
        <div class="space-y-1.5">${detailRows}</div>
        ${notes.length ? `<div class="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-2 space-y-1"><p class="text-xs font-bold text-indigo-300">ملاحظات الدفع</p>${notes.map(note => `<p class="text-xs text-slate-300">${esc(note)}</p>`).join('')}</div>` : ''}
        <div class="receipt-total"><span>إجمالي المبلغ المستلم</span><span class="ds-amount ds-amount--income">${fmtMoney(receipt.totalAmount)}</span></div>
        <p class="text-xs text-slate-500 leading-5">${esc(thankYou)}<br>تم إصدار هذا الإيصال من لوحة إدارة Manzil.</p>`;
}

function openIncomeReceiptModal(incomeId) {
    if (!requireManager()) return;
    const found = findManagerReceipt(incomeId);
    if (!found) {
        toast('تعذر العثور على الإيصال. حدّث السجل ثم حاول مرة أخرى.', 'error');
        return;
    }
    activeManagerReceipt = { residentId: found.resident.id, receiptId: found.receipt.id, incomeId };
    const subtitle = document.getElementById('incomeReceiptSubtitle');
    if (subtitle) subtitle.textContent = [receiptDisplayRef(found.receipt), found.resident.name].filter(Boolean).join(' · ');
    const content = document.getElementById('incomeReceiptContent');
    if (content) content.innerHTML = buildManagerReceiptPreview(found.receipt, found.resident);
    openModal('incomeReceiptModal');
}

function printActiveIncomeReceipt() {
    if (!requireManager() || !activeManagerReceipt) return;
    const resident = state.residents.find(item => item.id === activeManagerReceipt.residentId);
    if (!resident) {
        toast('تعذر العثور على بيانات الشقة.', 'error');
        return;
    }
    const receipt = groupOwnerPaymentsIntoReceipts(resident.id)
        .find(item => item.id === activeManagerReceipt.receiptId);
    if (!receipt) {
        toast('تعذر العثور على الإيصال. حدّث الصفحة وحاول مرة أخرى.', 'error');
        return;
    }
    openReceiptPrintWindow(receipt, resident, 'manager');
}

function sendActiveIncomeReceiptOnWhatsApp() {
    if (!requireManager() || !activeManagerReceipt) return;
    if (typeof sendIncomeReceiptOnWhatsApp === 'function') {
        sendIncomeReceiptOnWhatsApp(activeManagerReceipt.incomeId);
    }
}

// The exported receipt image is opened on a phone, and WhatsApp shows it at screen
// width, so what makes it readable is the type size relative to the image, not the
// pixel count alone. The canvas is laid out at a phone screen's width (1080) and the
// device scale doubles it, so the same layout stays sharp when it is zoomed or printed.
// The design carries the union's own identity: a deep emerald header with the الهدى
// roundel and the union's name, the amount raised on a white card over the header's
// edge with its confirmation pill, a few short labelled rows, and the receipt number
// on an emerald strip.
/* The receipt's type lock: one place for the face, the sizes and the spacing of a
   receipt, and the numbers every receipt path reads. The receipt image the owner sent
   on 8 December 2026 is the reference — at this size the sheet stays readable on a
   phone, which is why he asked for it to be fixed instead of tuned per path
   (docs/receipt-type-lock.md). Changing a value here changes what owners receive, so it
   is a deliberate, requested change: tests/receipt-type-lock.test.cjs fails on any edit
   and names the request behind it. */
const RECEIPT_TYPE = Object.freeze({
    family: 'Noto Kufi Arabic',
    fallback: 'Tahoma, "Segoe UI", Arial, sans-serif',
    width: 1080,
    scale: 1.5,
    spacing: Object.freeze({ inset: 62, row: 96, tableHead: 60, tableRow: 66 }),
    sizes: Object.freeze({
        building: Object.freeze([56, 50, 44, 38]),
        badge: 37,
        subtitle: 34,
        amount: Object.freeze([150, 132, 114, 96]),
        pill: 36,
        caption: 30,
        rowLabel: 35,
        rowValue: Object.freeze([47, 41, 35, 29]),
        sectionTitle: 40,
        tableLabel: 33,
        tableValue: Object.freeze([38, 33, 28]),
        notes: 36,
        notesTitle: 32,
        noteLine: 52,
        prior: 33,
        stripLabel: 33,
        stripRef: 44,
        footer: 33,
        source: 25
    })
});

// Kept as names so the paint pass reads as the design it draws.
const RECEIPT_IMAGE_WIDTH = RECEIPT_TYPE.width;
const RECEIPT_IMAGE_SCALE = RECEIPT_TYPE.scale;
const RECEIPT_IMAGE_INSET = RECEIPT_TYPE.spacing.inset;
const RECEIPT_IMAGE_ROW_HEIGHT = RECEIPT_TYPE.spacing.row;
const RECEIPT_IMAGE_TABLE_HEAD = RECEIPT_TYPE.spacing.tableHead;
const RECEIPT_IMAGE_TABLE_ROW = RECEIPT_TYPE.spacing.tableRow;

// Canonical palette for the exported Canvas receipt image. A canvas has no access to
// the CSS custom properties of the app, so the receipt colors live here as the single
// source of truth and every draw call references them.
const RECEIPT_IMAGE_PALETTE = Object.freeze({
    surface: '#ffffff',        // sheet background and raised amount card
    accentInk: '#ffffff',      // ink on the emerald header, strip and badge roundel
    ink: '#16221d',            // row values, table text and notes body
    headerMid: '#0a6b4f',      // emerald gradient start, row labels, pill and badge ring
    headerDeep: '#044e39',     // emerald gradient end, amount and badge ink
    headerMutedInk: '#bfe3d5', // subtitle and strip label drawn on emerald
    pillSurface: '#e8f5ef',    // confirmation pill and payment table head band
    muted: '#8aa097',          // amount caption and quiet table text
    faint: '#5d6f68',          // footer thanks line and prior-balance notes
    source: '#a9b5b0',         // provenance line under the footer
    hairline: '#e3eae7',       // dashed row, table and notes separators
    cardLine: '#e5efeb'        // amount card border
});

function receiptImageFilename(receipt) {
    const reference = String(receipt?.reference || '').replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 24) || 'receipt';
    return `manzil_receipt_${reference}.jpg`;
}

function receiptImageFields(receipt, resident) {
    return [
        ['اسم المالك', receiptResidentName(receipt, resident) || '—'],
        ['الشقة', receiptApartmentText(receipt, resident)],
        ['تاريخ الاستلام', formatDate(receipt?.date) || '—'],
        ['طريقة الدفع', getIncomePaymentMethodLabel(receipt?.paymentMethod)],
        ['الغرض', receipt?.purposeSummary || '—'],
        ['الصندوق', receipt?.cashboxSummary || '—']
    ];
}

/* Reading order on the image: who paid, for what, how and when. The union's name lives
   in the header and the receipt number on the emerald strip, so they are not rows. */
function receiptImageRows(fields) {
    const byLabel = new Map(fields.map(field => [field[0], field[1]]));
    return [
        ['اسم المالك', byLabel.get('اسم المالك') || '—'],
        ['الوحدة', byLabel.get('الشقة') || '—'],
        ['البيان', byLabel.get('الغرض') || '—'],
        ['طريقة الدفع', byLabel.get('طريقة الدفع') || '—'],
        ['التاريخ', byLabel.get('تاريخ الاستلام') || '—'],
        ['الصندوق', byLabel.get('الصندوق') || '—']
    ];
}

// The receipt image is part of the union's identity, so it is drawn in the receipt face
// (RECEIPT_TYPE.family). The font is self-hosted (fonts/noto-kufi-arabic.css), and the
// fallback stack stays for the rare case the face cannot load.
const RECEIPT_IMAGE_FONT_FAMILY = RECEIPT_TYPE.family;

function receiptImageFont(size, weight = 400) {
    return `${weight} ${size}px "${RECEIPT_IMAGE_FONT_FAMILY}", ${RECEIPT_TYPE.fallback}`;
}

let receiptImageFontPromise = null;

/* The canvas can only paint a webfont that finished loading, and the layout pass measures
   with it, so the face is registered and loaded before any receipt is planned or drawn.
   A slow network gets one bounded wait; on timeout the next export tries again. */
function ensureReceiptImageFont() {
    if (receiptImageFontPromise) return receiptImageFontPromise;
    receiptImageFontPromise = (async () => {
        try {
            if (typeof document === 'undefined' || !document.fonts) return;
            // The face is already declared once in fonts/noto-kufi-arabic.css, and the receipt
            // preview on screen uses it. Registering a second FontFace for the same file made the
            // browser fetch the same 168KB woff2 twice (measured on 4G: two 2.6s requests) and
            // left a second, slower copy competing with the CSS one. Asking the existing face to
            // load keeps one request and one face, and the export still waits for it before drawing.
            if (typeof document.fonts.load !== 'function') return;
            const loadOnce = document.fonts.load('700 40px "' + RECEIPT_IMAGE_FONT_FAMILY + '"');
            const loaded = await Promise.race([
                loadOnce.then(faces => Array.isArray(faces) && faces.length > 0, () => false),
                new Promise(resolve => setTimeout(() => resolve(false), 4000))
            ]);
            if (!loaded) receiptImageFontPromise = null;
        } catch {
            receiptImageFontPromise = null;
        }
    })();
    return receiptImageFontPromise;
}

let receiptImageMeasureContext = null;

// One measuring canvas is enough for every receipt: the layout pass and the paint pass
// share it. A runtime without a 2d context (a test sandbox) falls back to an estimate.
function receiptImageTextContext() {
    if (receiptImageMeasureContext !== null) return receiptImageMeasureContext;
    try {
        const canvas = document.createElement('canvas');
        receiptImageMeasureContext = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : false;
    } catch {
        receiptImageMeasureContext = false;
    }
    return receiptImageMeasureContext;
}

function receiptImageTextWidth(ctx, value, size, weight = 400) {
    const text = String(value ?? '');
    if (ctx) {
        ctx.font = receiptImageFont(size, weight);
        return ctx.measureText(text).width;
    }
    return text.length * size * 0.56;
}

// Largest size from the ladder whose text still fits. Keeps a long owner name or a long
// purpose inside its space instead of running past the edge of the image.
function receiptImageFitSize(ctx, value, maxWidth, sizes, weight = 700) {
    for (const size of sizes) {
        if (receiptImageTextWidth(ctx, value, size, weight) <= maxWidth) return size;
    }
    return sizes[sizes.length - 1];
}

// Wraps a free-text line (notes, footer) to the available width.
function receiptImageLines(ctx, value, maxWidth, size, weight = 400) {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return [];
    const words = text.split(' ');
    const lines = [];
    let current = '';
    words.forEach(word => {
        const next = current ? `${current} ${word}` : word;
        if (!current || receiptImageTextWidth(ctx, next, size, weight) <= maxWidth) { current = next; return; }
        lines.push(current);
        current = word;
    });
    if (current) lines.push(current);
    return lines;
}

/* The whole receipt is laid out once and painted once. With `draw` false the same pass
   only walks the layout and returns its height, so the canvas is never sized by a
   hand-written estimate that drifts from what is actually painted. */
function paintReceiptImage(plan, ctx, draw) {
    const width = plan.width;
    // Only the paint pass needs the sheet height (for the background fill); asking for
    // it during the layout walk would recurse into receiptImageHeight.
    const height = draw ? (plan.height || receiptImageHeight(plan)) : 0;
    const inset = RECEIPT_IMAGE_INSET;
    const left = inset;
    const right = width - inset;
    const center = width / 2;
    const contentWidth = width - inset * 2;
    const fill = (x, y, w, h, radius, color) => {
        if (!draw) return;
        ctx.fillStyle = color;
        receiptRoundRect(ctx, x, y, w, h, radius);
        ctx.fill();
    };
    const dash = (x1, y1, x2, y2, color) => {
        if (!draw) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
    };
    const text = (value, x, y, { size = 34, weight = 400, color = /** @type {string} */ (RECEIPT_IMAGE_PALETTE.ink), align = 'right' } = {}) => {
        if (!draw) return;
        ctx.font = receiptImageFont(size, weight);
        ctx.fillStyle = color;
        ctx.textAlign = /** @type {CanvasTextAlign} */ (align);
        ctx.fillText(String(value ?? ''), x, y);
    };
    // The deep emerald gradient the header and the receipt-number strip share.
    const emeraldGradient = (y, h) => {
        const gradient = ctx.createLinearGradient(0, y, 40, y + h);
        gradient.addColorStop(0, RECEIPT_IMAGE_PALETTE.headerMid);
        gradient.addColorStop(1, RECEIPT_IMAGE_PALETTE.headerDeep);
        return gradient;
    };
    // Small check stroke, used inside the confirmation pill.
    const checkStroke = (cx, cy, scale, color) => {
        if (!draw) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(4, scale * 0.32);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - scale * 0.48, cy + scale * 0.04);
        ctx.lineTo(cx - scale * 0.14, cy + scale * 0.38);
        ctx.lineTo(cx + scale * 0.5, cy - scale * 0.36);
        ctx.stroke();
        ctx.restore();
    };

    if (draw) {
        ctx.fillStyle = RECEIPT_IMAGE_PALETTE.surface;
        ctx.fillRect(0, 0, width, height);
    }

    // ---- header: the الهدى roundel, the union's name, then what this sheet is
    const buildingSize = receiptImageFitSize(ctx, plan.buildingName, contentWidth - 60, RECEIPT_TYPE.sizes.building, 700);
    const headerHeight = 74 + 194 + 40 + buildingSize + 26 + 38 + 128;
    if (draw) {
        ctx.fillStyle = emeraldGradient(0, headerHeight);
        ctx.fillRect(0, 0, width, headerHeight);
    }
    let y = 74;
    const badgeRadius = 97;
    const badgeCy = y + badgeRadius;
    if (draw) {
        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.arc(center, badgeCy, badgeRadius + 9, 0, Math.PI * 2);
        ctx.strokeStyle = RECEIPT_IMAGE_PALETTE.accentInk;
        ctx.lineWidth = 13;
        ctx.stroke();
        ctx.restore();
        ctx.beginPath();
        ctx.arc(center, badgeCy, badgeRadius, 0, Math.PI * 2);
        ctx.fillStyle = RECEIPT_IMAGE_PALETTE.accentInk;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(center, badgeCy, badgeRadius - 17, 0, Math.PI * 2);
        ctx.strokeStyle = RECEIPT_IMAGE_PALETTE.headerMid;
        ctx.lineWidth = 5;
        ctx.stroke();
    }
    text('الهدى', center, badgeCy + 13, { size: RECEIPT_TYPE.sizes.badge, weight: 700, color: RECEIPT_IMAGE_PALETTE.headerDeep, align: 'center' });
    y += badgeRadius * 2 + 40;
    text(plan.buildingName, center, y + buildingSize, { size: buildingSize, weight: 700, color: RECEIPT_IMAGE_PALETTE.accentInk, align: 'center' });
    y += buildingSize + 26;
    text(plan.title ? `${plan.title} نقدية` : 'إيصال استلام نقدية', center, y + 38, { size: RECEIPT_TYPE.sizes.subtitle, color: RECEIPT_IMAGE_PALETTE.headerMutedInk, align: 'center' });

    // ---- the amount: a white card raised over the header's edge
    const amountText = String(plan.total || '');
    const amountSize = receiptImageFitSize(ctx, amountText, contentWidth - 120, RECEIPT_TYPE.sizes.amount, 700);
    const pillLabel = 'تم استلام المبلغ';
    const pillTextWidth = receiptImageTextWidth(ctx, pillLabel, RECEIPT_TYPE.sizes.pill, 700);
    const pillHeight = 78;
    const pillWidth = Math.round(pillTextWidth) + 40 + 18 + 88;
    const cardTop = headerHeight - 84;
    const cardHeight = 42 + pillHeight + 34 + Math.round(amountSize * 1.25) + 14 + 36 + 42;
    if (draw) {
        ctx.save();
        ctx.shadowColor = 'rgba(6, 60, 45, 0.30)';
        ctx.shadowBlur = 34;
        ctx.shadowOffsetY = 16;
        ctx.fillStyle = RECEIPT_IMAGE_PALETTE.surface;
        receiptRoundRect(ctx, left, cardTop, contentWidth, cardHeight, 48);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = RECEIPT_IMAGE_PALETTE.cardLine;
        ctx.lineWidth = 2;
        receiptRoundRect(ctx, left, cardTop, contentWidth, cardHeight, 48);
        ctx.stroke();
    }
    let cardY = cardTop + 42;
    // confirmation pill: check on the right, the words to its left (reading order)
    const pillX = center - pillWidth / 2;
    fill(pillX, cardY, pillWidth, pillHeight, pillHeight / 2, RECEIPT_IMAGE_PALETTE.pillSurface);
    const checkCx = pillX + pillWidth - 44 - 13;
    checkStroke(checkCx, cardY + pillHeight / 2, 26, RECEIPT_IMAGE_PALETTE.headerMid);
    text(pillLabel, pillX + pillWidth - 44 - 40 - 14, cardY + pillHeight / 2 + 13, { size: RECEIPT_TYPE.sizes.pill, weight: 700, color: RECEIPT_IMAGE_PALETTE.headerMid });
    cardY += pillHeight + 34;
    text(amountText, center, cardY + amountSize, { size: amountSize, weight: 700, color: RECEIPT_IMAGE_PALETTE.headerDeep, align: 'center' });
    cardY += Math.round(amountSize * 1.25) + 14;
    text(plan.totalLabel || 'إجمالي المبلغ المستلم', center, cardY + 36, { size: RECEIPT_TYPE.sizes.caption, color: RECEIPT_IMAGE_PALETTE.muted, align: 'center' });
    y = cardTop + cardHeight + 58;

    // ---- short labelled rows, one fact per line, dashed separators
    const rows = plan.rows && plan.rows.length ? plan.rows : receiptImageRows(plan.fields || []);
    rows.forEach(([label, value], index) => {
        if (index > 0) dash(left, y, right, y, RECEIPT_IMAGE_PALETTE.hairline);
        text(label, right, y + 60, { size: RECEIPT_TYPE.sizes.rowLabel, weight: 700, color: RECEIPT_IMAGE_PALETTE.headerMid });
        const valueSize = receiptImageFitSize(ctx, value, contentWidth - 260, RECEIPT_TYPE.sizes.rowValue, 700);
        text(value, left, y + 60, { size: valueSize, weight: 700, align: 'left' });
        y += RECEIPT_IMAGE_ROW_HEIGHT;
    });

    // more than one payment on the same receipt: list the lines under the rows
    if (plan.items.length > 1) {
        y += 36;
        text('تفاصيل السداد', right, y + 8, { size: RECEIPT_TYPE.sizes.sectionTitle, weight: 700 });
        y += 26;
        const amountColumn = 250;
        const monthColumn = 300;
        const columns = [
            { label: 'الغرض', width: contentWidth - amountColumn - monthColumn, source: 'purpose', color: RECEIPT_IMAGE_PALETTE.ink, weight: 700 },
            { label: 'شهر / بند', width: monthColumn, source: 'month', color: RECEIPT_IMAGE_PALETTE.muted, weight: 400 },
            { label: 'المبلغ', width: amountColumn, source: 'amount', color: RECEIPT_IMAGE_PALETTE.headerDeep, weight: 700 }
        ];
        let columnRight = right;
        const columnEdges = columns.map(column => {
            const edge = { ...column, right: columnRight };
            columnRight -= column.width;
            return edge;
        });
        fill(inset, y, contentWidth, RECEIPT_IMAGE_TABLE_HEAD, 14, RECEIPT_IMAGE_PALETTE.pillSurface);
        columnEdges.forEach(edge => text(edge.label, edge.right - 18, y + 39, { size: RECEIPT_TYPE.sizes.tableLabel, weight: 700, color: RECEIPT_IMAGE_PALETTE.headerMid }));
        y += RECEIPT_IMAGE_TABLE_HEAD;
        plan.items.forEach(item => {
            columnEdges.forEach(edge => {
                const size = receiptImageFitSize(ctx, item[edge.source], edge.width - 36, RECEIPT_TYPE.sizes.tableValue, edge.weight);
                text(item[edge.source], edge.right - 18, y + 43, { size, weight: edge.weight, color: edge.color });
            });
            dash(inset, y + RECEIPT_IMAGE_TABLE_ROW, right, y + RECEIPT_IMAGE_TABLE_ROW, RECEIPT_IMAGE_PALETTE.hairline);
            y += RECEIPT_IMAGE_TABLE_ROW;
        });
    }

    // payment notes
    if (plan.notes.length) {
        const noteLines = plan.notes.map(note => receiptImageLines(ctx, note, contentWidth - 48, RECEIPT_TYPE.sizes.notes));
        const notesHeight = 46 + noteLines.reduce((sum, lines) => sum + lines.length * RECEIPT_TYPE.sizes.noteLine, 0) + 18;
        y += 30;
        if (draw) {
            ctx.save();
            ctx.strokeStyle = RECEIPT_IMAGE_PALETTE.hairline;
            ctx.lineWidth = 2;
            ctx.setLineDash([9, 7]);
            receiptRoundRect(ctx, inset, y, contentWidth, notesHeight, 18);
            ctx.stroke();
            ctx.restore();
        }
        text('ملاحظات الدفع', right - 24, y + 44, { size: RECEIPT_TYPE.sizes.notesTitle, weight: 700, color: RECEIPT_IMAGE_PALETTE.headerMid });
        let noteY = y + 96;
        noteLines.forEach(lines => lines.forEach(noteLine => {
            text(noteLine, right - 24, noteY, { size: RECEIPT_TYPE.sizes.notes, color: RECEIPT_IMAGE_PALETTE.ink });
            noteY += RECEIPT_TYPE.sizes.noteLine;
        }));
        y += notesHeight;
    }

    // prior-balance lines
    (plan.priorLines || []).forEach(priorLine => {
        y += 48;
        text(priorLine, right, y, { size: RECEIPT_TYPE.sizes.prior, color: RECEIPT_IMAGE_PALETTE.faint });
    });

    // ---- the receipt number on its emerald strip
    const reference = String(plan.reference || '');
    if (reference && reference !== '—') {
        y += 54;
        const stripHeight = 108;
        if (draw) {
            ctx.fillStyle = emeraldGradient(y, stripHeight);
            receiptRoundRect(ctx, inset, y, contentWidth, stripHeight, 40);
            ctx.fill();
        }
        text('رقم الإيصال', right - 44, y + 66, { size: RECEIPT_TYPE.sizes.stripLabel, color: RECEIPT_IMAGE_PALETTE.headerMutedInk });
        text(reference, left + 44, y + 68, { size: RECEIPT_TYPE.sizes.stripRef, weight: 700, color: RECEIPT_IMAGE_PALETTE.accentInk, align: 'left' });
        y += stripHeight;
    }

    // ---- footer
    y += 54;
    text(plan.footer, center, y, { size: RECEIPT_TYPE.sizes.footer, weight: 700, color: RECEIPT_IMAGE_PALETTE.faint, align: 'center' });
    text(plan.sourceText, center, y + 52, { size: RECEIPT_TYPE.sizes.source, color: RECEIPT_IMAGE_PALETTE.source, align: 'center' });
    return y + 52 + 64;
}

function receiptImageHeight(plan) {
    const ctx = receiptImageTextContext() || null;
    return Math.round(paintReceiptImage(plan, ctx, false));
}

function buildReceiptImagePlan(receipt, resident) {
    const priorRows = receiptPriorBalanceRows(receipt || { payments: [] }, resident);
    const fields = receiptImageFields(receipt, resident);
    const plan = {
        priorLines: priorRows.map(row => receiptPriorBalanceMonthLine(row)),
        totalLabel: priorRows.length ? 'المستلم نقداً' : 'إجمالي المبلغ المستلم',
        width: RECEIPT_IMAGE_WIDTH,
        scale: RECEIPT_IMAGE_SCALE,
        sections: ['header', 'body', 'footer'],
        buildingName: String(state.buildingName || 'Manzil'),
        title: 'إيصال استلام',
        reference: toLatinDigits(withRawDigits(() => receiptDisplayRef(receipt))) || '—',
        fields,
        rows: receiptImageRows(fields),
        items: (receipt?.payments || []).map(payment => ({
            purpose: ownerPaymentPurposeLabel(payment),
            month: payment.month || '—',
            cashbox: ownerPaymentCashLabel(payment) || '—',
            amount: `${fmtMoney(payment.amount)}`
        })).concat(priorRows.map(row => ({
            purpose: 'تسوية رصيد سابق',
            month: row.month,
            cashbox: 'غير نقدي',
            amount: `${fmtMoney(row.amount)}`
        }))),
        notes: receiptNotesForPayments(receipt?.payments || []),
        total: `${fmtMoney(receipt?.totalAmount)}`,
        footer: typeof getReceiptThankYouMessage === 'function'
            ? getReceiptThankYouMessage()
            : 'شكراً لالتزامكم، ونسعد دائماً بخدمتكم.',
        sourceText: 'تم إصدار هذا الإيصال من لوحة إدارة Manzil.'
    };
    plan.height = receiptImageHeight(plan);
    return plan;
}

function receiptRoundRect(ctx, x, y, width, height, radius) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function drawReceiptImage(plan) {
    const height = plan.height || receiptImageHeight(plan);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(plan.width * plan.scale);
    canvas.height = Math.round(height * plan.scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;
    ctx.scale(plan.scale, plan.scale);
    try { ctx.direction = 'rtl'; } catch { /* engines without rtl canvas text fall back to bidi order */ }
    ctx.textBaseline = 'alphabetic';
    paintReceiptImage(plan, ctx, true);
    return canvas;
}

// The sheet is a photo of a white card: no transparency to keep, so JPEG at high quality
// carries the same text with a third of the bytes and a fraction of the encode time
// (measured: PNG 338ms/1082KB vs JPEG 0.92 133ms/320KB at 2160px wide).
const RECEIPT_IMAGE_MIME = 'image/jpeg';
const RECEIPT_IMAGE_QUALITY = 0.94;

function receiptCanvasPngBlob(canvas) {
    return new Promise(resolve => {
        if (typeof canvas.toBlob !== 'function') { resolve(null); return; }
        canvas.toBlob(blob => resolve(blob), RECEIPT_IMAGE_MIME, RECEIPT_IMAGE_QUALITY);
    });
}

async function exportActiveIncomeReceiptImage() {
    if (!requireManager() || !activeManagerReceipt) return;
    const resident = state.residents.find(item => item.id === activeManagerReceipt.residentId);
    if (!resident) {
        toast('تعذر العثور على بيانات الشقة.', 'error');
        return;
    }
    const receipt = groupOwnerPaymentsIntoReceipts(resident.id)
        .find(item => item.id === activeManagerReceipt.receiptId);
    if (!receipt) {
        toast('تعذر العثور على الإيصال. حدّث الصفحة وحاول مرة أخرى.', 'error');
        return;
    }
    const button = /** @type {HTMLButtonElement | null} */ (document.getElementById('incomeReceiptImageBtn'));
    if (button) button.disabled = true;
    try {
        await ensureReceiptImageFont();
        const blob = await receiptCanvasPngBlob(drawReceiptImage(buildReceiptImagePlan(receipt, resident)));
        if (!(blob instanceof Blob) || blob.type !== RECEIPT_IMAGE_MIME || blob.size < 100) {
            throw new Error('receipt_image_generation_failed');
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = receiptImageFilename(receipt);
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast('تم حفظ صورة الإيصال بجودة عالية.', 'success');
    } catch (error) {
        console.error('Receipt image export failed:', error);
        toast('تعذر إنشاء صورة الإيصال. حاول مرة أخرى.', 'error');
    } finally {
        if (button) button.disabled = false;
    }
}

// نفس نقطة تحوّل بوابة المالك في CSS (تصميم الديسكتوب).
const OWNER_WIDE_QUERY = '(min-width: 1024px)';

/* ---------------------------------------------------------------------------
   مالك بأكتر من شقة: الحساب واحد والدخول واحد، وكل شقة حسابها لوحدها.
   الاختيار بيتحفظ على الجهاز (localStorage) لكل مستخدم، ومحتواه مش بيانات:
   مجرد معرّف الشقة اللي فتحها آخر مرة. غيابه أو تلفه = أول شقة.
   --------------------------------------------------------------------------- */
const OWNER_UNIT_KEY_PREFIX = 'manzil.ownerUnit.';

function readOwnerUnitPreference(userId) {
    if (!userId) return '';
    try { return localStorage.getItem(OWNER_UNIT_KEY_PREFIX + userId) || ''; } catch (_) { return ''; }
}

function rememberOwnerUnit(userId, residentId) {
    if (!userId || !residentId) return;
    try { localStorage.setItem(OWNER_UNIT_KEY_PREFIX + userId, residentId); } catch (_) { /* private mode */ }
}

/**
 * الشقة اللي البوابة تفتح عليها: اللي المالك اختارها آخر مرة لو لسه موجودة، وإلا أول شقة.
 * شقة واحدة = نفس السلوك القديم بالحرف.
 */
function resolveOwnerResidentId(residents, userId) {
    const list = (Array.isArray(residents) ? residents : []).filter(resident => resident && resident.id);
    if (!list.length) return null;
    const saved = readOwnerUnitPreference(userId);
    if (saved && list.some(resident => resident.id === saved)) return saved;
    return list[0].id;
}

/** حالة الشقة في شريط الاختيار: باين من غير ما يفتحها. */
function ownerUnitChipState(resident, month) {
    const remaining = typeof getMonthOutstanding === 'function' ? getMonthOutstanding(resident, month) : 0;
    if (remaining > 0) return { tone: 'is-due', label: `باقي ${fmtMoney(remaining)}` };
    const debt = typeof calculateCumulativeDebt === 'function' ? calculateCumulativeDebt(resident.id) : { totalDebt: 0 };
    if (debt && debt.totalDebt > 0) return { tone: 'is-due', label: `متأخرات ${fmtMoney(debt.totalDebt)}` };
    const noDue = typeof isMonthNoDue === 'function' && isMonthNoDue(resident, month);
    if (noDue) return { tone: '', label: 'لا مستحق' };
    return { tone: 'is-paid', label: 'مسددة' };
}

/**
 * تبديل الشقة المختارة في بوابة المالك. البوابة كلها بتقرأ currentResidentId،
 * فكل الأقسام (الشهر، الإيصالات، بلاغات الدفع، كشف الحساب) بتتبدّل معاها.
 * بلاغات الدفع بتتفرّغ الأول: عرض بلاغات شقة على شقة تانية أسوأ من فراغ.
 */
async function selectOwnerUnit(residentId) {
    if (typeof currentUserRole === 'undefined' || currentUserRole !== 'owner') return;
    const id = String(residentId || '');
    if (!id || id === currentResidentId) return;
    const resident = (state.residents || []).find(item => item && item.id === id);
    if (!resident) return;
    currentResidentId = id;
    rememberOwnerUnit(activeSession?.user?.id, id);
    if (typeof clearReportModelCache === 'function') clearReportModelCache();
    if (Array.isArray(state.ownerPaymentReports)) state.ownerPaymentReports = [];
    if (typeof loadOwnerPaymentReportsForOwner === 'function') {
        try { await loadOwnerPaymentReportsForOwner(); } catch (error) { console.error('Owner unit switch reports failed:', error); }
    }
    renderOwnerPortal();
    const switcher = document.getElementById('ownerUnitSwitcher');
    // querySelector بيرجّع Element، والـfocus على HTMLElement — الكاست للنوع بس.
    const unitButton = /** @type {HTMLElement | null} */ (switcher?.querySelector(`[data-unit-id="${CSS.escape(id)}"]`) || null);
    unitButton?.focus?.();
}

function renderOwnerPortal() {
    const portal = document.getElementById('ownerPortal');
    if (!portal) return;
    const resident = state.residents.find(item => item.id === currentResidentId);
    if (!resident) {
        // البوابة بتتفتح قبل ما الشقة تتربط بحساب المالك أحيانًا (مثلًا بعد تغيير الرمز
        // المؤقت). الكارت لوحده كان بيسيب الصفحة قصيرة جدًا فالفوتر يطلع ملزوق تحت
        // الهيدر وتبان كأن الصفحة وقعت. الحالة بقت حالة فاضية واضحة ومركزية، وبتاخد
        // ارتفاع يخلي الفوتر يفضل في آخر الصفحة.
        portal.innerHTML = '<div class="ds-state ds-state--inline owner-portal-empty"><span class="ds-state__icon"><i class="fa-solid fa-building-circle-exclamation" aria-hidden="true"></i></span><p class="ds-state__title">تعذر العثور على حساب الشقة</p><p class="ds-state__text">اطلب من المدير مراجعة الحساب.</p></div>';
        portal.classList.add('owner-portal--empty');
        portal.classList.remove('hidden');
        portal.setAttribute('aria-hidden', 'false');
        updateAccessSwitchButton();
        return;
    }
    portal.classList.remove('owner-portal--empty');
    const month = getCurrentMonth();
    const paidThisMonth = getMonthlyDuePaidAmount(resident.id, month);
    const priorThisMonth = typeof getPriorBalanceAmountForMonth === 'function' ? getPriorBalanceAmountForMonth(resident.id, month) : 0;
    const dueThisMonth = typeof getMonthlyDueAmountForMonth === 'function'
        ? getMonthlyDueAmountForMonth(resident, month) : getSubscriptionAmountForMonth(resident, month);
    const remainingThisMonth = getMonthOutstanding(resident, month);
    const debt = calculateCumulativeDebt(resident.id);
    // Nothing is due this month and nothing was paid, forgiven or settled: say so instead of «تم السداد».
    const noDueThisMonth = !debt.totalDebt && typeof isMonthNoDue === 'function' && isMonthNoDue(resident, month);
    // إعفاء/تخفيض بمبلغ على الشهر ده: الشهر بيتقفل من غير أي دفع، فالكلام «معفى» مش «دفعت ١٠٠٪».
    // عرض فقط: isMonthNoDue نفسه ما بيتغيّرش عشان الشبكة والشيت.
    const forgivenThisMonth = typeof getAdjustmentAmountForMonth === 'function'
        ? Math.max(0, Number(getAdjustmentAmountForMonth(resident.id, month)) || 0) : 0;
    const waivedThisMonth = forgivenThisMonth > 0 && !paidThisMonth && !remainingThisMonth;
    const paymentMethodLabels = typeof INCOME_PAYMENT_METHOD_LABELS !== 'undefined'
        ? INCOME_PAYMENT_METHOD_LABELS
        : { cash: 'نقدًا', wallet: 'محفظة إلكترونية', instapay: 'InstaPay', bank_transfer: 'تحويل بنكي' };
    const paymentSettings = typeof normalizePaymentSettings === 'function'
        ? normalizePaymentSettings(state.paymentSettings)
        : (state.paymentSettings || {
            cash: { enabled: true }, wallet: { enabled: false },
            instapay: { enabled: false }, bank_transfer: { enabled: false }
        });
    const paymentInstructions = Object.entries(paymentMethodLabels)
        .filter(([method]) => paymentSettings[method]?.enabled)
        .map(([method, label]) => {
            const settings = paymentSettings[method] || {};
            const details = [];
            if (method === 'wallet') {
                if (settings.provider) details.push('الشركة: ' + settings.provider);
                if (settings.accountName) details.push('صاحب المحفظة: ' + settings.accountName);
                if (settings.number) details.push('رقم المحفظة: ' + settings.number);
            } else if (method === 'instapay') {
                if (settings.accountName) details.push('صاحب الحساب: ' + settings.accountName);
                if (settings.address) details.push('عنوان الدفع: ' + settings.address);
            } else if (method === 'bank_transfer') {
                if (settings.bankName) details.push('البنك: ' + settings.bankName);
                if (settings.accountName) details.push('صاحب الحساب: ' + settings.accountName);
                if (settings.accountNumber) details.push('رقم الحساب: ' + settings.accountNumber);
                if (settings.iban) details.push('IBAN: ' + settings.iban);
            } else {
                details.push('يتم التسليم مباشرةً إلى مدير العمارة.');
            }
            // A method the manager enabled but never filled in has nothing to
            // show the owner, so it is left out instead of an empty card.
            if (!details.length) return '';
            return `<div class="ow-pm">
                <p class="ow-pm-name">${esc(label)}</p>
                ${details.map(item => `<p class="ow-pm-line">${esc(item)}</p>`).join('')}
            </div>`;
        }).join('');
    const paymentInstructionsHtml = paymentInstructions
        || '<p class="ow-muted ow-pm-empty">لم يضف المدير طرق الدفع بعد. اسأله كيف تدفع.</p>';
    const subscriptionDueDay = Math.min(28, Math.max(1, Number(state.subscriptionDueDay) || 1));
    const subscriptionGraceDays = Math.min(31, Math.max(0, Number(state.subscriptionGraceDays) || 0));
    // آخر يوم يدفع فيه الساكن من غير تأخير هو يوم الاستحقاق + السماح؛ التأخير يبدأ اليوم اللي بعده
    // (نفس اليوم اللي بتسميه شاشة الإعدادات). يوم الاستحقاق لوحده مش آخر موعد للدفع.
    const subscriptionLastPayDay = subscriptionDueDay + subscriptionGraceDays;
    const lastPaymentDayLabel = subscriptionLastPayDay <= 28
        ? `يوم ${toArabicDigits(subscriptionLastPayDay)} من كل شهر`
        : `يوم ${toArabicDigits(subscriptionDueDay)} من كل شهر + ${esc(formatOverdueDuration(subscriptionGraceDays))}`;
    const ownerReceipts = groupOwnerPaymentsIntoReceipts(resident.id);
    const renderReceiptRow = receipt => {
        const allocationRows = receipt.payments.map(payment => `
            <div class="ow-alloc">
                <span class="ow-alloc-what">
                    <span>${esc(ownerPaymentPurposeLabel(payment))} · ${esc(displayMonth(payment.month || '—'))}</span>
                    <span class="ow-muted">${esc(ownerPaymentCashLabel(payment) || '—')}</span>
                </span>
                <strong class="ow-money">${fmtMoney(payment.amount)}</strong>
            </div>`).join('');
        return `
            <details class="ow-rcpt">
                <summary>
                    <span class="ow-rcpt-main">
                        <strong>${receiptDisplayRef(receipt) ? 'إيصال رقم ' + esc(receiptDisplayRef(receipt)) : 'إيصال'}</strong>
                        <span class="ow-muted">${esc(ownerPortalDate(receipt.date) || '—')} · ${esc(getIncomePaymentMethodLabel(receipt.paymentMethod))} · <bdi class="ow-rcpt-kind">${esc(receipt.purposeSummary)}</bdi></span>
                        <span class="ow-muted">${esc(ownerReceiptMonthsLabel(receipt))}</span>
                    </span>
                    <strong class="ow-rcpt-amount">${fmtMoney(receipt.totalAmount)}</strong>
                </summary>
                <div class="ow-rcpt-body">
                    <dl class="ow-facts">
                        <div><dt>العمارة</dt><dd>${esc(state.buildingName || '—')}</dd></div>
                        <div><dt>الشقة</dt><dd>${esc((receipt.frozenApartment || resident.apartmentNumber) ? toArabicDigits(receipt.frozenApartment || resident.apartmentNumber) : '—')}</dd></div>
                        <div><dt>صاحب الإيصال</dt><dd>${esc(receiptResidentName(receipt, resident) || '—')}</dd></div>
                        <div><dt>طريقة الدفع</dt><dd>${esc(getIncomePaymentMethodLabel(receipt.paymentMethod))}</dd></div>
                        <div><dt>الغرض</dt><dd>${esc(receipt.purposeSummary)}</dd></div>
                        <div><dt>الصندوق</dt><dd>${esc(receipt.cashboxSummary || '—')}</dd></div>
                        <div><dt>تاريخ الاستلام</dt><dd>${esc(ownerPortalDate(receipt.date) || '—')}</dd></div>
                        <div><dt>المبلغ المستلم</dt><dd class="ow-money">${fmtMoney(receipt.totalAmount)}</dd></div>
                    </dl>
                    <div class="ow-allocs">
                        <p class="ow-muted ow-allocs-title">تفاصيل توزيع المبلغ</p>
                        ${allocationRows}
                    </div>
                    <p class="ow-muted">${esc(typeof getReceiptThankYouMessage === 'function' ? getReceiptThankYouMessage() : 'تم تسجيل عملية السداد بنجاح.')}</p>
                    <button type="button" data-on="click" data-action="printOwnerReceipt" data-args='${esc(JSON.stringify([String(receipt.id)]))}' class="ow-btn ow-btn-quiet"><i class="fa-solid fa-print" aria-hidden="true"></i> اطبع الإيصال أو احفظه PDF</button>
                </div>
            </details>`;
    };
    const OWNER_RECEIPTS_SHOWN = 4;
    const ownerReceiptRows = ownerReceipts.length
        ? ownerReceipts.slice(0, OWNER_RECEIPTS_SHOWN).map(renderReceiptRow).join('')
            + (ownerReceipts.length > OWNER_RECEIPTS_SHOWN ? `
        <details class="ow-more">
            <summary>عرض كل الإيصالات (${fmtNum(ownerReceipts.length)})</summary>
            <div class="ow-rcpt-list">${ownerReceipts.slice(OWNER_RECEIPTS_SHOWN).map(renderReceiptRow).join('')}</div>
        </details>` : '')
        : '<p class="ow-muted ow-empty">لم تُسجَّل أي دفعة باسم شقتك بعد.</p>';
    const ownerReceiptsTotal = ownerReceipts.reduce((sum, receipt) => sum + Math.round((Number(receipt.totalAmount) || 0) * 100), 0) / 100;
    const ownerArrears = Array.isArray(debt.unpaidMonthDetails) && debt.unpaidMonthDetails.length
        ? debt.unpaidMonthDetails.map(item => ({ month: item.month, amount: item.amount, daysOverdue: item.daysOverdue || 0 }))
        : (debt.unpaidMonths || []).map(unpaidMonth => ({
            month: unpaidMonth,
            amount: getMonthOutstanding(resident, unpaidMonth),
            daysOverdue: getSubscriptionOverdueDays(unpaidMonth)
        }));
    // «متأخرات سابقة» counts months before the current one only: the current month
    // has its own line in the card, so the two figures never overlap.
    const currentMonthKey = typeof monthLabelToKey === 'function' ? monthLabelToKey(month) : '';
    const previousArrearsMonths = ownerArrears.filter(item => {
        const key = typeof monthLabelToKey === 'function' ? monthLabelToKey(item.month) : '';
        return Boolean(key && currentMonthKey && key < currentMonthKey);
    });
    const previousArrears = previousArrearsMonths.reduce((sum, item) => sum + Math.round((Number(item.amount) || 0) * 100), 0) / 100;
    const previousArrearsCount = previousArrearsMonths.length;
    const previousArrearsCountLabel = ownerCountLabel(previousArrearsCount, {
        one: 'شهر واحد', two: 'شهران', few: 'شهور', many: 'شهرًا'
    });
    const previousArrearsDays = previousArrearsMonths.reduce((max, item) => Math.max(max, Number(item.daysOverdue) || 0), 0);
    // بند م٣: «٣ شهور · متأخر ١٠١ يومًا» مش بيقول العدّ من أنهي شهر. أقدم شهر متأخر هو المرجع.
    /** @type {{ key: string, month: string } | null} */
    let previousArrearsFirstMonth = null;
    previousArrearsMonths.forEach(item => {
        const key = typeof monthLabelToKey === 'function' ? monthLabelToKey(item.month) : '';
        if (!key) return;
        if (!previousArrearsFirstMonth || key < previousArrearsFirstMonth.key) previousArrearsFirstMonth = { key, month: item.month };
    });
    const ownerArrearsHtml = previousArrearsMonths.length
        ? `<details class="ow-fold">
            <summary><span class="ow-fold-ic" aria-hidden="true"><i class="fa-solid fa-calendar-xmark"></i></span><span class="ow-fold-title">الشهور المتأخرة</span><span class="ow-fold-note">${previousArrearsCountLabel}</span><span class="ow-fold-chev" aria-hidden="true"></span></summary>
            <div class="ow-fold-body">
                ${previousArrearsMonths.slice(0, 12).map(item => `
                    <div class="ow-line">
                        <span>${esc(displayMonth(item.month))}${item.daysOverdue ? ` <span class="ow-muted">· متأخر ${esc(formatOverdueDuration(item.daysOverdue))}</span>` : ''}</span>
                        <strong class="ow-owed">${fmtMoney(item.amount)}</strong>
                    </div>`).join('')}
                ${previousArrearsMonths.length > 12 ? `<p class="ow-muted">تم عرض أقدم ١٢ شهرًا من أصل ${fmtNum(previousArrearsMonths.length)} شهرًا.</p>` : ''}
            </div>
        </details>`
        // The summary row above already shows a zero total, so a second
        // "no arrears" line would only repeat it.
        : '';
    const managerPhone = String(state.managerPhone || '').trim();
    const managerPhoneTel = managerPhone.replace(/[^0-9+]/g, '');
    const managerLabel = typeof ownerFacingManagerName === 'function'
        ? ownerFacingManagerName()
        : (String(state.managerName || '').trim() || 'مدير العمارة');
    const managerContact = managerPhoneTel
        ? `<div class="ow-manager">
            <div class="ow-manager-who"><span class="ow-manager-initial" aria-hidden="true">${esc(String(managerLabel).trim().charAt(0) || 'م')}</span><div><p class="ow-manager-name">${esc(managerLabel)}</p><p class="ow-muted" dir="ltr">${esc(managerPhone)}</p></div></div>
            <div class="ow-manager-actions">
                <a href="tel:${esc(managerPhoneTel)}" class="ow-btn ow-btn-quiet"><i class="fa-solid fa-phone" aria-hidden="true"></i> اتصل بالمدير</a>
                <button type="button" data-on="click" data-action="contactOwnerManager" class="ow-btn ow-btn-wa"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> راسله واتساب</button>

            </div>
        </div>`
        : '<p class="ow-muted">لم يسجّل المدير رقم هاتف بعد. اطلب منه إضافته من بيانات العمارة.</p>';
    const noticeList = state.notices.slice().reverse();
    const notices = noticeList.length ? noticeList.map(notice => `
        <article class="ow-note">
            <p>${esc(notice.text)}</p>
            <time class="ow-muted">${ownerPortalDate(notice.date)}</time>
        </article>`).join('') : '<p class="ow-muted ow-empty">لا إعلانات من المدير حاليًا.</p>';
    const ownerNotifications = Array.isArray(state.ownerNotifications) ? state.ownerNotifications : [];
    const unreadNotifications = ownerNotifications.filter(notification => !notification.readAt);
    // مالك بأكتر من شقة: الاختيار فوق البوابة كلها، وكل شقة بتفضل حسابها لوحدها.
    // شقق المالك بتتفلتر بحسابه هو، مش باللي في state.residents. الاعتماد على إن
    // الحالة نضيفة طبقة واحدة بس: لو قائمة المدير فضلت على نفس الجهاز (تاب مفتوح،
    // logout ما نضّفش)، المالك كان هيشوف شقق حد تاني بأسماء ومبالغ.
    const sessionOwnerId = (typeof activeSession !== 'undefined' && activeSession && activeSession.user && activeSession.user.id)
        ? activeSession.user.id : null;
    const ownerUnits = (Array.isArray(state.residents) ? state.residents : []).filter(unit => {
        if (!unit || !unit.id) return false;
        // الحساب معروف (من الجلسة أو من صف الشقة المفتوحة): شققه بس.
        const unitOwner = sessionOwnerId || resident.userId || null;
        if (unitOwner) return unit.userId === unitOwner;
        // مفيش حساب معروف (تشغيل محلي/فحص): الشقة المفتوحة بس، مش القائمة كلها.
        return unit.id === resident.id;
    });
    const multiUnit = ownerUnits.length > 1;
    // شارة الشقة على صف الإشعار: الإشعار بيتخص شقة واحدة، والصندوق واحد للحساب.
    const ownerUnitLabelFor = residentId => {
        if (!multiUnit || !residentId) return '';
        const unit = ownerUnits.find(item => item.id === residentId);
        return unit ? formatApartmentLabelArabic(unit.apartmentNumber) : '';
    };
    const renderOwnerNotificationRow = notification => {
        const action = ownerNotificationAction(notification.actionPath);
        const unitLabel = ownerUnitLabelFor(notification.targetResidentId);
        return `
        <article class="ow-notif ${notification.readAt ? 'owner-notification-read' : ''}">
            <div class="ow-notif-head">
                <p class="ow-notif-title">${esc(toArabicDigits(notification.title))}</p>
                ${unitLabel ? `<span class="ow-notif-unit">${esc(unitLabel)}</span>` : ''}
                ${notification.readAt ? '<span class="ow-muted">مقروء</span>' : '<span class="ow-new">جديد</span>'}
            </div>
            <p class="ow-notif-body">${esc(toArabicDigits(notification.body))}</p>
            <div class="ow-notif-foot">
                <span class="ow-muted">${ownerPortalDate(notification.createdAt)}</span>
                ${action ? `<button type="button" data-on="click" data-action="openOwnerNotificationTarget" data-args='${esc(JSON.stringify([String(notification.actionPath)]))}' class="owner-notice-btn min-h-11">${esc(action.label)}</button>` : ''}
                ${notification.readAt ? '' : `<button type="button" data-on="click" data-action="markOwnerNotificationRead" data-args='${esc(JSON.stringify([String(notification.id)]))}' class="owner-notice-btn min-h-11">اعتبره مقروءًا</button>`}
            </div>
        </article>`;
    };
    const readOwnerNotifications = ownerNotifications.filter(notification => notification.readAt);
    const notificationRows = ownerNotifications.length
        ? (unreadNotifications.length
            ? unreadNotifications.map(renderOwnerNotificationRow).join('')
            : '<p class="ow-muted ow-empty">لا توجد إشعارات جديدة.</p>')
            + (readOwnerNotifications.length ? `
        <details class="owner-notifications-earlier ow-more">
            <summary>إشعارات سابقة (${fmtNum(readOwnerNotifications.length)})</summary>
            <div class="ow-rcpt-list">${readOwnerNotifications.map(renderOwnerNotificationRow).join('')}</div>
        </details>` : '')
        : '<p class="ow-muted ow-empty">لا توجد إشعارات حتى الآن.</p>';
    ownerNotificationsListHtmlCache = notificationRows;

    // Month figures. The ring shows how much of this month's subscription is
    // covered; the remaining amount stays the loudest number on the page.
    const monthShare = dueThisMonth > 0 ? Math.min(1, Math.max(0, paidThisMonth / dueThisMonth)) : (remainingThisMonth > 0 ? 0 : 1);
    const RING_LENGTH = 590.6;
    const ringDash = (monthShare * RING_LENGTH).toFixed(1);
    const monthPercent = Math.round(monthShare * 100);
    // One number for «المطلوب سداده الآن»: what is left of this month plus the arrears before it. The ring,
    // the figures under it and the payment report to the manager all use it.
    const totalDueNow = Math.round((Math.round(remainingThisMonth * 100) + Math.round(previousArrears * 100))) / 100;
    const reportAmount = totalDueNow;
    const monthName = String(month || '').split(' ')[0];
    const dueBreakdown = remainingThisMonth > 0 && previousArrears > 0
        ? `منه ${fmtNum(remainingThisMonth)} اشتراك ${esc(monthName)} + ${fmtNum(previousArrears)} متأخرات`
        : '';
    const reportArrearsMonths = previousArrearsMonths.map(item => item.month).join('|');
    // بلاغ الدفع بقى من جوه التطبيق: النافذة بتاخد المبلغ والشهور اللي عليها مستحق.
    const reportMonthChoices = [];
    const currentMonthKeyForReport = typeof monthLabelToKey === 'function' ? String(monthLabelToKey(month) || '').slice(0, 7) : '';
    if (remainingThisMonth > 0 && /^\d{4}-\d{2}$/.test(currentMonthKeyForReport)) {
        reportMonthChoices.push({ key: currentMonthKeyForReport, label: month, amount: remainingThisMonth });
    }
    previousArrearsMonths.forEach(item => {
        const key = typeof monthLabelToKey === 'function' ? String(monthLabelToKey(item.month) || '').slice(0, 7) : '';
        if (!/^\d{4}-\d{2}$/.test(key) || reportMonthChoices.some(choice => choice.key === key)) return;
        reportMonthChoices.push({ key, label: item.month, amount: Number(item.amount) || 0 });
    });
    const ownerReportPayload = JSON.stringify([{
        amount: reportAmount,
        monthKey: reportMonthChoices.length ? reportMonthChoices[0].key : '',
        months: reportMonthChoices
    }]);
    // «لا مستحق هذا الشهر» بتتقال مرة واحدة في شارة الحالة فوق؛ الكابشن تحت الحلقة
    // مكانه يشرح الرقم، فلو مفيش مستحق أصلًا ما بيتكتبش ومابنكررش نفس الجملة تحته.
    const ringCaption = noDueThisMonth
        ? ''
        : waivedThisMonth
            ? (previousArrears > 0 ? `معفى من اشتراك ${esc(monthName)} · عليك متأخرات سابقة ${fmtMoney(previousArrears)}` : 'معفى من اشتراك هذا الشهر')
            : `${!remainingThisMonth && !debt.totalDebt ? 'تم السداد · ' : ''}دفعت ${toArabicDigits(monthPercent)}٪ من اشتراك ${esc(monthName)}`;
    // الشهر المعفى: الكابشن بيقول «معفى» مش «دفعت ١٠٠٪»، والرقم الكبير هو totalDueNow (المتأخرات لو موجودة).
    const ringLabel = waivedThisMonth
        ? (previousArrears > 0 ? 'اشتراك الشهر معفى، وعليك متأخرات سابقة' : 'اشتراك الشهر معفى')
        : `دفعت ${monthPercent}٪ من اشتراك ${monthName}`;
    // Nothing due at all: the Arabic zero is a single dot, which reads as a stray mark in the
    // middle of the ring, so the ring says «مفيش» at the same weight instead. Any amount above zero stays an Arabic-Indic figure.
    const ringNumberHtml = (!totalDueNow && !debt.totalDebt)
        ? '<strong class="ow-ring-number is-clear">مفيش</strong>'
        : `<strong class="ow-ring-number" data-len="${String(fmtNum(totalDueNow)).replace(/[^0-9٠-٩]/g, '').length}">${fmtNum(totalDueNow)}</strong><span class="ow-ring-unit">ج.م</span>`;
    const sectionOpen = key => typeof isOwnerSectionOpen === 'function' && isOwnerSectionOpen(key);
    // رقم المالك: من صف البروفايل، ولو فاضي (حساب قديم أو بروفايل من غير رقم) من رقم الشقة
    // المسجل عند المدير — نفس الرقم اللي المبنى شايله، والغرض من الخانة تأكيده. مش باسورد ومش رقم مالك تاني.
    const residentPhone = typeof resident.phone === 'string' ? resident.phone.trim() : '';
    const ownerPhone = (typeof currentProfilePhone === 'string' && currentProfilePhone.trim())
        ? currentProfilePhone.trim()
        : (residentPhone || '—');
    // Every ledger section is the same object: an icon chip, a name over its
    // one-line summary, and a round chevron that turns as the section opens.
    const sectionHead = (key, id, title, summary, icon) => `<h3 class="ow-sec-title"><button type="button" class="ow-sec-btn" id="${id}" aria-expanded="${sectionOpen(key)}" aria-controls="ow-panel-${key}" data-on="click" data-action="toggleOwnerSection" data-args='["${key}"]'><span class="ow-sec-ic" aria-hidden="true"><i class="fa-solid ${icon}"></i></span><span class="ow-sec-text"><span class="ow-sec-name">${title}</span><span class="ow-sec-sum">${summary}</span></span><span class="ow-sec-chev" aria-hidden="true"></span></button></h3>`;
    const panelAttrs = key => `id="ow-panel-${key}" class="ow-panel${sectionOpen(key) ? '' : ' is-closed'}"`;
    const installHtml = typeof installChipHtml === 'function' ? installChipHtml() : '';
    const switchHtml = typeof pushSwitchHtml === 'function' ? pushSwitchHtml() : '';
    // على الشاشات الواسعة مفيش باندر إشعارات فوق الكارت الرئيسي: نفس زر الإشعارات
    // (بنفس الكلاس والـid) بيقعد في الهيدر جنب «حسابك كمالك»، والبانل بيفتح تحته.
    const widePortal = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        && window.matchMedia(OWNER_WIDE_QUERY).matches;
    const assistantChip = `<button type="button" class="abdo-home abdo-home--chip" data-on="click" data-action="openAssistantModal" aria-label="اسأل عم عبده البواب"><span class="abdo-home-figure" aria-hidden="true"><img src="icons/assistant-abbah-full.webp" alt="" width="102" height="118" decoding="async"></span><span class="abdo-home-title">اسأل عم عبده</span></button>`;
    // الإعدادات بقت لوحة مستقلة: المحتوى ده بيتحط في #ownerSettingsBody لما تفتح.
    ownerSettingsHtmlCache = `
                <dl class="ow-account-rows">
                    <div><dt>الاسم</dt><dd>${esc(resident.name)}</dd></div>
                    <div><dt>الموبايل</dt><dd dir="ltr">${esc(ownerPhone)}</dd></div>
                    <div><dt>الشقة</dt><dd>${multiUnit
                        ? esc(ownerUnits.map(unit => formatApartmentLabelArabic(unit.apartmentNumber)).join('، '))
                        : (resident.apartmentNumber ? esc(toArabicDigits(resident.apartmentNumber)) : '—')}</dd></div>
                </dl>
                <div class="ow-account-cta">
                    <button type="button" class="ow-btn ow-btn-main" data-on="click" data-action="openOwnerPinChange"><i class="fa-solid fa-key" aria-hidden="true"></i> تغيير الرقم السري</button>
                    <p class="ow-muted">الرقم السري ٦ أرقام بتختارها إنت، ومفيش حد يقدر يقراه. لو نسيته، المدير بيعمل إعادة تعيين ويطلع لك رقم مؤقت، وأول ما تدخل تحدد رقم جديد.</p>
                </div>
                ${(switchHtml || installHtml) ? `<div class="ow-settings-notifs"><p class="ow-settings-label">الإشعارات والتطبيق</p><div class="ow-settings-controls">${switchHtml}${installHtml}</div></div>` : ''}`;
    renderOwnerNotificationsBell();
    const unitSwitcher = multiUnit
        ? `<div class="ow-units" id="ownerUnitSwitcher" role="group" aria-label="اختيار الشقة">${ownerUnits.map(unit => {
            const chip = ownerUnitChipState(unit, month);
            const selected = unit.id === resident.id;
            return `<button type="button" class="ow-unit" data-unit-id="${esc(String(unit.id))}" aria-pressed="${selected}" data-on="click" data-action="selectOwnerUnit" data-args='${esc(JSON.stringify([String(unit.id)]))}'>
                <span class="ow-unit-name"><i class="fa-solid fa-door-open" aria-hidden="true"></i>${esc(formatApartmentLabelArabic(unit.apartmentNumber))}</span>
                <span class="ow-unit-state${chip.tone ? ' ' + chip.tone : ''}">${esc(chip.label)}</span>
            </button>`;
        }).join('')}</div>`
        : '';
    portal.innerHTML = `
        <header class="ow-head">
            <div class="ow-head-assist">${assistantChip}</div>
            <div class="ow-head-main">
                <h2 id="ownerPortalTitle" class="ow-greeting">أهلاً ${esc(resident.name)}</h2>
                <p class="ow-where">${[
                    // شقة واحدة: نفس سطر اليوم بالحرف. أكتر من شقة: الشقق بقت في شريط الاختيار تحت.
                    !multiUnit && resident.apartmentNumber ? `<span class="ow-where-chip"><i class="fa-solid fa-door-open" aria-hidden="true"></i>الشقة ${esc(toArabicDigits(resident.apartmentNumber))}</span>` : '',
                    state.buildingName ? `<span class="ow-where-building">${esc(state.buildingName)}</span>` : '',
                    multiUnit ? `<span class="ow-where-units">مالك ${esc(ownerCountLabel(ownerUnits.length, { one: 'شقة واحدة', two: 'شقتين', few: 'شقق', many: 'شقة' }))}</span>` : ''
                    // The chips are separate elements, so the line needs a real
                    // separator in its text: without it the DOM reads
                    // «الشقة ٨برج الاختبار» to a screen reader.
                ].filter(Boolean).join(' <span class="ow-where-sep">•</span> ')}</p>
                ${unitSwitcher}
                ${widePortal ? '<p class="ow-readonly"><i class="fa-solid fa-eye" aria-hidden="true"></i>للاطلاع فقط · التعديل من مكتب الإدارة</p>' : ''}
            </div>
            <div class="ow-head-side">
                <p class="ow-readonly"><i class="fa-solid fa-eye" aria-hidden="true"></i>للاطلاع فقط · التعديل من مكتب الإدارة</p>
            </div>
        </header>
        <div class="ow-layout">
            <section class="ow-month" aria-label="ملخص حساب الشقة">
                <div class="ow-month-head">
                    <h3 class="ow-month-title">حسابك عن <b>${esc(displayMonth(month))}</b></h3>
                    <span class="ow-state ${waivedThisMonth ? (debt.totalDebt ? 'is-arrears' : 'is-nodue') : noDueThisMonth ? 'is-nodue' : remainingThisMonth ? 'is-due' : (debt.totalDebt ? 'is-arrears' : 'is-paid')}"><span class="ow-state-dot" aria-hidden="true"></span>${waivedThisMonth ? (debt.totalDebt ? 'معفى هذا الشهر، وعليك متأخرات سابقة' : 'معفى هذا الشهر') : noDueThisMonth ? 'لا مستحق هذا الشهر' : remainingThisMonth ? 'باقي عليك مبلغ' : (debt.totalDebt ? 'الشهر الحالي مسدد، وعليك متأخرات سابقة' : 'تم السداد')}</span>
                </div>
                <div class="ow-ring-wrap">
                    <div class="ow-ring" role="img" aria-label="${esc(ringLabel.replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]))}">
                        <svg viewBox="0 0 220 220" aria-hidden="true" focusable="false">
                            <defs>
                                <linearGradient id="owRingFill" x1="0" y1="1" x2="1" y2="0">
                                    <stop offset="0%" stop-color="var(--c-money)"></stop>
                                    <stop offset="100%" stop-color="var(--c-money-ink)"></stop>
                                </linearGradient>
                            </defs>
                            <circle class="ow-ring-ticks" cx="110" cy="110" r="104"></circle>
                            <circle class="ow-ring-track" cx="110" cy="110" r="94"></circle>
                            <circle class="ow-ring-fill" cx="110" cy="110" r="94" stroke-dasharray="${ringDash} ${RING_LENGTH}" transform="rotate(-90 110 110)"></circle>
                        </svg>
                        <div class="ow-ring-center">
                            <span class="ow-ring-label">المطلوب سداده الآن</span>
                            ${ringNumberHtml}
                        </div>
                    </div>
                    ${ringCaption ? `<p class="ow-ring-caption">${ringCaption}</p>` : ''}${dueBreakdown ? `
                    <p class="ow-ring-caption ow-ring-breakdown">${dueBreakdown}</p>` : ''}
                </div>
                <dl class="ow-figures">
                    <div><dt>دفعت في ${esc(toArabicDigits(month))}</dt><dd class="ow-money">${figureMoney(paidThisMonth)} <small>ج.م</small></dd>${priorThisMonth > 0 ? `<dd class="ow-figure-note">منه تسوية رصيد سابق ${fmtMoney(priorThisMonth)}</dd>` : ''}</div>
                    <div><dt>اشتراك الشهر</dt><dd>${figureMoney(dueThisMonth)} <small>ج.م</small></dd>${forgivenThisMonth > 0 ? `<dd class="ow-figure-note">منه إعفاء/تخفيض ${fmtMoney(forgivenThisMonth)}</dd>` : ''}</div>
                    <div><dt>متأخرات سابقة</dt><dd class="${previousArrears ? 'ow-owed' : 'ow-money'}">${figureMoney(previousArrears)} <small>ج.م</small></dd>${previousArrears ? `<dd class="ow-figure-note">${previousArrearsDays && previousArrearsFirstMonth ? `متأخر ${esc(formatOverdueDuration(previousArrearsDays))} من ${esc(toArabicDigits(displayMonth(previousArrearsFirstMonth.month)))}` : previousArrearsCountLabel}</dd>` : ''}</div>
                </dl>
                <details class="ow-fold ow-pay">
                    <summary><span class="ow-fold-ic" aria-hidden="true"><i class="fa-solid fa-wallet"></i></span><span id="ownerPaymentMethodsTitle" class="ow-fold-title">كيف أدفع؟</span><span class="ow-fold-chev" aria-hidden="true"></span></summary>
                    <div class="ow-fold-body">
                        <p class="ow-muted">آخر موعد للدفع ${lastPaymentDayLabel} · ${subscriptionGraceDays ? `يُسمح بتأخير ${esc(formatOverdueDuration(subscriptionGraceDays))}` : 'بدون فترة سماح'}</p>
                        <div class="ow-pm-grid">${paymentInstructionsHtml}</div>
                    </div>
                </details>
                <div class="ow-cta">
                    ${remainingThisMonth > 0 || previousArrears > 0 ? `<button type="button" data-on="click" data-action="openOwnerPaymentReport" data-args='${esc(ownerReportPayload)}' class="ow-btn ow-btn-main"><i class="fa-solid fa-paper-plane" aria-hidden="true"></i> بلّغ المدير بدفعة دفعتها</button>
                    <p class="ow-muted">اكتب المبلغ والشهر وارفع صورة إثبات الدفع لو معاك · المدير هيراجع البلاغ ويأكده قبل ما تتسجل دفعة</p>` : `<p class="ow-muted">مفيش مبلغ مستحق عليك دلوقتي، فمش محتاج تبلّغ بدفعة. لو دفعت مقدمًا، المدير هيسجّلها في حساباتك.</p>`}
                    ${managerPhoneTel ? `<button type="button" data-on="click" data-action="reportOwnerPaymentFromButton" data-pass="element" data-amount="${esc(String(reportAmount))}" data-month="${esc(remainingThisMonth > 0 ? month : (previousArrears > 0 ? '' : month))}" data-arrears="${esc(previousArrears > 0 ? reportArrearsMonths : '')}" class="ow-btn ow-btn-quiet ow-btn-wa"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> أو ابعت رسالة واتساب للمدير</button>` : ''}
                </div>
                ${ownerArrearsHtml}
            </section>
            <section class="ow-sec ow-sec-receipts${sectionOpen('rcpt') ? ' is-open' : ''}" aria-labelledby="ownerReceiptsTitle">
                ${sectionHead('rcpt', 'ownerReceiptsTitle', 'إيصالات دفعاتك', ownerReceipts.length ? `<bdi>${ownerCountLabel(ownerReceipts.length, { one: 'إيصال واحد', two: 'إيصالان', few: 'إيصالات', many: 'إيصالًا' })}</bdi><bdi class="ow-sum-sep">إجمالي كل إيصالاتك ${fmtMoney(ownerReceiptsTotal)}</bdi>` : 'لا توجد إيصالات بعد', 'fa-receipt')}
                <div ${panelAttrs('rcpt')}>${ownerReceiptRows}</div>
            </section>
            ${typeof ownerPaymentReportsSectionHtml === 'function' ? ownerPaymentReportsSectionHtml({ sectionHead, panelAttrs, sectionOpen }) : ''}
            <section class="ow-sec ow-sec-notices${sectionOpen('notes') ? ' is-open' : ''}" aria-labelledby="ownerNoticesTitle">
                ${sectionHead('notes', 'ownerNoticesTitle', 'إعلانات العمارة', noticeList.length ? esc(ownerCountLabel(noticeList.length, { one: 'إعلان واحد', two: 'إعلانان', few: 'إعلانات', many: 'إعلانًا' })) : 'لا إعلانات', 'fa-bullhorn')}
                <div ${panelAttrs('notes')}>${notices}</div>
            </section>
            <section class="ow-sec ow-sec-manager${sectionOpen('mgr') ? ' is-open' : ''}" aria-labelledby="ownerManagerTitle">
                ${sectionHead('mgr', 'ownerManagerTitle', 'تواصل مع المدير', esc(managerLabel), 'fa-headset')}
                <div ${panelAttrs('mgr')}>${managerContact}</div>
            </section>
        </div>
        <p class="ow-foot">هنا بيانات ${multiUnit ? 'الشقة المختارة' : 'شقتك'} فقط. لو لاحظت خطأ أو عندك استفسار، كلّم المدير.</p>`;
    if (typeof hydrateOwnerProofImages === 'function') hydrateOwnerProofImages(portal);
    portal.classList.remove('hidden');
    portal.setAttribute('aria-hidden', 'false');
    // مدخل إعدادات الحساب ترس في هيدر التطبيق نفسه، وبيبان في وضع المالك بس.
    const headerSettings = document.getElementById('ownerHeaderSettingsBtn');
    if (headerSettings) {
        headerSettings.classList.remove('hidden');
    }
    // لو اللوحة مفتوحة وإعادة الرسم جت من تغيير حالة الإشعارات، المحتوى بيتحدّث
    // في مكانه عشان السويتش ما يفضلش على حالته القديمة.
    const settingsBody = document.getElementById('ownerSettingsBody');
    if (settingsBody && isOwnerSettingsOpen()) settingsBody.innerHTML = ownerSettingsHtmlCache;
    document.getElementById('headerBuildingTitle').textContent = state.buildingName || 'Manzil';
    document.getElementById('syncStatus').textContent = 'حساب مالك';
    document.getElementById('appSettingsBtn')?.classList.add('hidden');
    updateAccessSwitchButton();
    bindOwnerPortalResize();
    syncOwnerRingNumberLen(portal);
}

/** الرقم الكبير في الدايرة بياخد مقاس خطه من عدد أرقامه (data-len). البوابة بتتعاد بناؤها
    كاملة مع أي تغيير في البيانات، بس لو النص اتغيّر في مكانه من غير إعادة بناء، السمة كانت
    هتفضل على القديم والرقم يلف. بنزامنها من النص اللي في الـDOM فعلاً. */
function syncOwnerRingNumberLen(scope) {
    const root = scope || document;
    if (!root || typeof root.querySelectorAll !== 'function') return;
    root.querySelectorAll('.ow-ring-number').forEach((el) => {
        const digits = String(el.textContent || '').replace(/[^0-9٠-٩]/g, '').length;
        if (digits && el.dataset.len !== String(digits)) el.dataset.len = String(digits);
    });
}

// البوابة بتتبني حسب عرض الشاشة: على الواسع زر الإشعارات في الهيدر ومفيش باندر،
// وعلى الموبايل الباندر هو اللي شايله. من غير إعادة رسم عند تغيير المقاس، لف
// الموبايل أو تصغير النافذة بيسيب الباندر فاضي (أو مكرر) لحد ما الصفحة تتحمّل تاني.
let ownerPortalResizeBound = false;
// محتوى لوحة الإعدادات، بيتجهّز مع رسم البوابة وبيتحط في المودال لما تفتح.
let ownerSettingsHtmlCache = '';
// آخر قائمة إشعارات مرسومة — لوحة الجرس بقت هي المدخل الوحيد، فبتعيد استخدام نفس الـHTML.
let ownerNotificationsListHtmlCache = '';
function bindOwnerPortalResize() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (ownerPortalResizeBound) return;
    ownerPortalResizeBound = true;
    const query = window.matchMedia(OWNER_WIDE_QUERY);
    let wasWide = query.matches;
    const sync = () => {
        if (typeof currentUserRole === 'undefined' || currentUserRole !== 'owner') return;
        if (query.matches === wasWide) return;
        wasWide = query.matches;
        if (typeof renderOwnerPortal === 'function') renderOwnerPortal();
    };
    if (typeof query.addEventListener === 'function') query.addEventListener('change', sync);
    else if (typeof window.addEventListener === 'function') window.addEventListener('resize', sync, { passive: true });
}

// Which owner sections are open survives re-renders for the session, so a
// refresh or a new notification never folds a section the owner just opened.
const OWNER_SECTIONS_KEY = 'manzil.ownerSections';

function readOwnerSections() {
    try {
        const parsed = JSON.parse(sessionStorage.getItem(OWNER_SECTIONS_KEY) || '{}');
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) { return {}; }
}

function isOwnerSectionOpen(key) {
    return readOwnerSections()[key] === true;
}

function setOwnerSectionOpen(key, open) {
    const next = { ...readOwnerSections(), [key]: Boolean(open) };
    try { sessionStorage.setItem(OWNER_SECTIONS_KEY, JSON.stringify(next)); } catch (_) { /* private mode */ }
    const panel = document.getElementById('ow-panel-' + key);
    if (panel) {
        panel.hidden = !open;
        // The portal hides its panels with .is-closed, so the class has to move too:
        // the bell (focusOwnerNotifications) and the push notice open the sheet here.
        panel.classList.toggle('is-closed', !open);
        panel.closest('.ow-sec')?.classList.toggle('is-open', Boolean(open));
    }
    document.querySelectorAll('[aria-controls="ow-panel-' + key + '"]').forEach(button => button.setAttribute('aria-expanded', String(Boolean(open))));
}

function toggleOwnerSection(key) {
    const safeKey = String(key || '');
    if (!/^[a-z]+$/.test(safeKey)) return;
    // الإعدادات مش قسم بيتفتح في الصفحة: بتفتح لوحة مستقلة.
    if (safeKey === 'acct') { openOwnerSettings(); return; }
    const open = !isOwnerSectionOpen(safeKey);
    setOwnerSectionOpen(safeKey, open);
    for (const control of document.querySelectorAll(`#ownerPortal [aria-controls="ow-panel-${safeKey}"]`)) {
        control.setAttribute('aria-expanded', String(open));
    }
    const panel = document.getElementById(`ow-panel-${safeKey}`);
    if (panel) {
        panel.classList.toggle('is-closed', !open);
        panel.closest('.ow-sec')?.classList.toggle('is-open', open);
    }
    const headerSettings = document.getElementById('ownerHeaderSettingsBtn');
    if (headerSettings && safeKey === 'acct') headerSettings.setAttribute('aria-expanded', String(open));
    if (open && safeKey === 'notifs' && typeof refreshNotificationsFromServer === 'function') refreshNotificationsFromServer();
}

/**
 * إعدادات المالك بتفتح لوحة لوحدها (مودال الـDS) بدل ما الصفحة كلها تتفتح:
 * كانت بتفتح قسم داخل البوابة، فالصفحة كلها (الإشعارات والإيصالات والبلاغات
 * والتواصل) كانت بتظهر في عمود واحد طويل.
 */
function isOwnerSettingsOpen() {
    const modal = document.getElementById('ownerSettingsModal');
    return !!modal && !modal.classList.contains('hidden');
}

function openOwnerSettings() {
    const body = document.getElementById('ownerSettingsBody');
    if (!body) return false;
    body.innerHTML = ownerSettingsHtmlCache;
    openModal('ownerSettingsModal');
    return true;
}

async function persistOwnerTheme(theme) {
    const { error } = await supabaseClient.rpc('set_my_theme', { p_theme: theme });
    if (error) throw error;
}

async function setOwnerTheme(theme) {
    if (currentUserRole !== 'owner') {
        toast('اختيار المظهر متاح من بوابة المالك.', 'error');
        return;
    }
    const next = normalizeThemeName(theme);
    if (!next) return;
    const previous = normalizeThemeName(state.currentTheme) || 'dark';
    if (next === previous) return;
    state.currentTheme = next;
    applyThemeToDocument(next);
    /* تفضيل واجهة: بيفضل على الجهاز ده حتى لو الحساب ما اتزامنش */
    if (typeof rememberLocalTheme === 'function') rememberLocalTheme(next);
    try {
        await persistOwnerTheme(next);
        if (typeof rememberThemeSynced === 'function') rememberThemeSynced(next);
        toast('تم حفظ المظهر لحسابك.', 'success');
    } catch (error) {
        state.currentTheme = next;
        applyThemeToDocument(next);
        toast('المظهر محفوظ على الجهاز ده بس، وهيتزامن أول ما يكون فيه اتصال.', 'error');
        console.error('Owner theme error:', error);
    }
}

async function markOwnerNotificationRead(notificationId) {
    if (currentUserRole !== 'owner' || !activeSession || !activeBuildingId) return;
    const notification = (state.ownerNotifications || []).find(item => item.id === notificationId);
    if (!notification || notification.readAt) return;
    const readAt = new Date().toISOString();
    const { error } = await supabaseClient.from('notifications')
        .update({ read_at: readAt })
        .eq('id', notificationId)
        .eq('building_id', activeBuildingId)
        .eq('target_user_id', activeSession.user.id);
    if (error) {
        toast('تعذر تحديث حالة الإشعار. حاول مجددًا.', 'error');
        return;
    }
    notification.readAt = readAt;
    renderOwnerPortal();
}

async function markAllOwnerNotificationsRead() {
    if (currentUserRole !== 'owner' || !activeSession || !activeBuildingId) return;
    const unread = (state.ownerNotifications || []).filter(item => !item.readAt);
    if (!unread.length) return;
    const readAt = new Date().toISOString();
    const { error } = await supabaseClient.from('notifications')
        .update({ read_at: readAt })
        .eq('building_id', activeBuildingId)
        .eq('target_user_id', activeSession.user.id)
        .is('read_at', null);
    if (error) {
        toast('تعذر تحديث الإشعارات. حاول مجددًا.', 'error');
        return;
    }
    unread.forEach(notification => { notification.readAt = readAt; });
    renderOwnerPortal();
}

/**
 * فعل إشعار المالك: مسار واحد لكل نوع، بيروح على قسم موجود في البوابة نفسها.
 * مفيش شاشة جديدة ومفيش نص زيادة — الزرار بيقول للمالك هو رايح فين.
 */
const OWNER_NOTIFICATION_TARGETS = {
    '#owner-receipts': { section: 'rcpt', anchor: 'ownerReceiptsTitle', label: 'اعرض إيصالك' },
    // إشعار التحصيل بيتكتب من الداتابيز بالمسار ده (كل هجرات مسار الدخل)، وكان بره
    // الخريطة — فالضغط عليه ما كانش بيعمل حاجة، والـid اللي فيه نفسه اتشال من البوابة.
    // بيتفتح على الإيصالات، واللي بيعرض إيصال الشقة دي بعينها.
    '#ownerPaymentHistoryTitle': { section: 'rcpt', anchor: 'ownerReceiptsTitle', label: 'اعرض إيصالك' },
    '#owner-reports': { section: 'reports', anchor: 'ownerPaymentReportsTitle', label: 'اعرض بلاغك' }
};

function ownerNotificationAction(actionPath) {
    const path = String(actionPath || '').trim();
    return OWNER_NOTIFICATION_TARGETS[path] || null;
}

function openOwnerNotificationTarget(actionPath) {
    // الفعل جاي من جوّه لوحة الجرس: بنقفلها الأول عشان الوجهة تبان.
    closeOwnerNotificationsMenu();
    routeNotificationAction(actionPath, { role: 'owner' });
}

function renderOwnerNotificationsBell() {
    const button = document.getElementById('ownerNotificationsBtn');
    if (!button) return;
    const visible = currentUserRole === 'owner' && Boolean(activeSession);
    button.classList.toggle('hidden', !visible);
    document.getElementById('ownerNotificationsControl')?.classList.toggle('hidden', !visible);
    if (!visible) { closeOwnerNotificationsMenu(); return; }
    const unread = (Array.isArray(state.ownerNotifications) ? state.ownerNotifications : []).filter(item => !item.readAt).length;
    // الشارة رقم لوحده في دايرة: لاتيني، عشان «٥» عربي-هندي في حجم صغير بتتقري «٠».
    const label = unread > 99 ? '99+' : String(unread);
    const badge = document.getElementById('ownerNotificationsBadge');
    if (badge) {
        badge.textContent = label;
        badge.classList.toggle('hidden', unread === 0);
    }
    // Count agreement: 1 and 2 need the singular and dual forms; 3+ reads fine
    // with the non-human plural "غير مقروءة".
    const unreadLabel = unread === 1 ? 'إشعار واحد غير مقروء'
        : unread === 2 ? 'إشعاران غير مقروءان'
        : `${label} غير مقروءة`;
    button.setAttribute('aria-label', unread ? `الإشعارات، ${unreadLabel}` : 'الإشعارات');
    renderOwnerNotificationsMenu();
}

/* لوحة الجرس هي المدخل الوحيد للإشعارات في بوابة المالك: القائمة كاملة هنا —
   الصفوف وشارة الشقة و«اعتبر الكل مقروءًا» والحالة الفاضية. مفيش سطر إشعارات
   تاني في الصفحة، ومفيش زر «عرض الإشعارات» بيودّي على مكان تاني. */
/** جسم لوحة إشعارات المالك: تحميل/خطأ/صفوف، والفاضي بعد ما الطلب يخلص فعلًا. */
function notificationsPanelBody(rowsHtml, emptyHtml) {
    const loadState = typeof notificationsLoadState === 'string' ? notificationsLoadState : 'ready';
    if (!rowsHtml && (loadState === 'loading' || loadState === 'error')) {
        const card = notificationsStateCard(loadState);
        if (card) return card.outerHTML;
    }
    return rowsHtml || emptyHtml;
}

function renderOwnerNotificationsMenu() {
    const menu = document.getElementById('ownerNotificationsMenu');
    if (!menu) return;
    const list = Array.isArray(state.ownerNotifications) ? state.ownerNotifications : [];
    const unread = list.filter(item => !item.readAt).length;
    menu.innerHTML = `<div class="ow-sheet-head">
            <p class="ow-sheet-title">إشعارات حسابك</p>
            ${unread ? '<button type="button" data-on="click" data-action="markAllOwnerNotificationsRead" class="owner-notice-btn min-h-11">اعتبر الكل مقروءًا</button>' : ''}
        </div>
        <div class="ow-sheet-body">${notificationsPanelBody(ownerNotificationsListHtmlCache, '<div class="ds-state ds-state--inline"><p class="ds-state__text">لا توجد إشعارات حتى الآن.</p></div>')}</div>`;
}

function toggleOwnerNotificationsMenu(force) {
    const menu = document.getElementById('ownerNotificationsMenu');
    const button = document.getElementById('ownerNotificationsBtn');
    if (!menu || !button) return;
    const open = typeof force === 'boolean' ? force : menu.classList.contains('hidden');
    if (open) {
        renderOwnerNotificationsMenu();
        if (typeof refreshNotificationsFromServer === 'function') refreshNotificationsFromServer();
    }
    menu.classList.toggle('hidden', !open);
    button.setAttribute('aria-expanded', String(open));
}

function closeOwnerNotificationsMenu() { toggleOwnerNotificationsMenu(false); }

function bindOwnerNotificationsMenu() {
    document.addEventListener('click', event => {
        const control = document.getElementById('ownerNotificationsControl');
        const menu = document.getElementById('ownerNotificationsMenu');
        if (control && menu && !menu.classList.contains('hidden') && !control.contains(/** @type {Node} */ (event?.target))) closeOwnerNotificationsMenu();
    });
    document.addEventListener('keydown', event => {
        if (event?.key !== 'Escape') return;
        // Escape يقفل لوحة الجرس — إلا لو فيه مودال فوقها بياخد Escape.
        if (typeof getTopmostOpenModal === 'function' && getTopmostOpenModal()) return;
        closeOwnerNotificationsMenu();
    });
}

/* أي حاجة بتطلب «افتح الإشعارات» (الجرس، إشعار دفع) بتفتح لوحة الجرس نفسها. */
function focusOwnerNotifications() {
    // Tapping the bell is a moment the owner expects fresh news (throttled, no polling).
    if (typeof refreshNotificationsFromServer === 'function') refreshNotificationsFromServer();
    toggleOwnerNotificationsMenu(true);
    const first = /** @type {HTMLElement|null} */ (document.querySelector('#ownerNotificationsMenu .ow-notif-title'));
    if (first && typeof first.focus === 'function') {
        first.setAttribute('tabindex', '-1');
        first.focus({ preventScroll: true });
    }
}

function syncManagerNotificationsControl() {
    renderOwnerNotificationsBell();
    const control = document.getElementById('managerNotificationsControl');
    if (!control) return;
    const visible = currentUserRole === 'manager' && Boolean(activeSession);
    control.classList.toggle('hidden', !visible);
    if (!visible) closeManagerNotifications();
}

let managerShowEarlierNotifications = false;
let managerExpandedNotificationGroups = new Set();
// «إشعارات سابقة» بتتعرض على دفعات بدل سقف صامت عند 20.
const MANAGER_EARLIER_BATCH = 20;
let managerEarlierLimit = MANAGER_EARLIER_BATCH;
function toggleManagerEarlierNotifications() {
    managerShowEarlierNotifications = !managerShowEarlierNotifications;
    renderManagerNotifications();
}

/** دفعة إضافية من الإشعارات السابقة (بدل السقف الصامت عند 20). */
function showMoreEarlierNotifications() {
    managerEarlierLimit += MANAGER_EARLIER_BATCH;
    renderManagerNotifications();
}

/** فتح/قفل الباقي اللي اتجمّع في صف واحد تحت إشعاره الأحدث. */
function toggleManagerNotificationGroup(bucket) {
    const key = String(bucket || '');
    if (!key) return;
    if (managerExpandedNotificationGroups.has(key)) managerExpandedNotificationGroups.delete(key);
    else managerExpandedNotificationGroups.add(key);
    renderManagerNotifications();
}

/* بطاقة حالة من عائلة .ds-state — تحميل أو خطأ. الزرار هنا بيستخدم نفس
   التفويض (data-on/data-action) عشان يفضل شغال بعد أي innerHTML. */
function notificationsStateCard(kind) {
    const DSref = (typeof window !== 'undefined' && window.DS) ? window.DS : null;
    if (!DSref || typeof document === 'undefined') return null;
    if (kind === 'loading' && typeof DSref.loadingState === 'function') {
        return DSref.loadingState({ inline: true, message: 'لحظة… بنجيب إشعاراتك' });
    }
    if (kind === 'error' && typeof DSref.errorState === 'function') {
        const card = DSref.errorState({ inline: true, error: (typeof notificationsLoadError !== 'undefined' ? notificationsLoadError : null) });
        if (!card) return null;
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'ds-btn ds-btn--secondary';
        retry.setAttribute('data-on', 'click');
        retry.setAttribute('data-action', 'retryNotificationsLoad');
        retry.textContent = 'حاول تاني';
        card.appendChild(retry);
        return card;
    }
    return null;
}

/** «حاول تاني» في بطاقة خطأ الإشعارات. */
function retryNotificationsLoad() {
    if (typeof refreshNotificationsFromServer === 'function') refreshNotificationsFromServer({ force: true });
}

function renderManagerNotifications() {
    const control = document.getElementById('managerNotificationsControl');
    if (!control) return;
    const visible = currentUserRole === 'manager' && Boolean(activeSession);
    control.classList.toggle('hidden', !visible);
    if (!visible) return;
    const badge = document.getElementById('managerNotificationsBadge');
    const menu = document.getElementById('managerNotificationsMenu');
    const list = Array.isArray(state.managerNotifications) ? state.managerNotifications : [];
    const unread = list.filter(notification => !notification.readAt).length;
    // الشارة رقم لوحده في دايرة صغيرة، والأرقام العربي-هندي فيها مش مقروءة:
    // «٥» بتتقري «٠» ومفيش حاجة جنبها توضّح. فده استثناء مقصود ومقصود يفضل:
    // الشارة لاتينية، وكل رقم تاني على الشاشة عربي-هندي. عشان كده الرقم مش
    // متكرر في نص الهيدر («الإشعارات · جديد») — الرقم في الشارة بس، مفيش تناقض.
    const unreadLabel = unread > 99 ? '99+' : String(unread);
    if (badge) {
        badge.textContent = unreadLabel;
        badge.classList.toggle('hidden', unread === 0);
    }
    document.getElementById('managerNotificationsBtn')?.setAttribute(
        'aria-label',
        unread ? `إشعارات المدير، ${unreadLabel} غير مقروءة` : 'إشعارات المدير'
    );
    if (!menu) return;
    if (!list.length) {
        const loadState = typeof notificationsLoadState === 'string' ? notificationsLoadState : 'ready';
        if (loadState === 'loading' || loadState === 'error') {
            const card = notificationsStateCard(loadState);
            if (card) { menu.replaceChildren(card); return; }
        }
        menu.innerHTML = '<div class="ds-state ds-state--inline"><p class="ds-state__text">لا توجد إشعارات حتى الآن.</p></div>';
        return;
    }
    const unreadList = sortManagerNotifications(list.filter(notification => !notification.readAt));
    const readList = sortManagerNotifications(list.filter(notification => notification.readAt));
    const renderManagerNotificationRow = notification => `
            <button type="button" class="manager-notification-row block w-full text-right ${notification.readAt ? 'is-read' : ''}" data-on="click" data-action="openManagerNotification" data-args='${esc(JSON.stringify([String(notification.id)]))}'>
                <span class="flex items-start justify-between gap-2">
                    <span class="manager-notification-title text-xs font-bold">${esc(toArabicDigits(notification.title))}</span>
                    ${notification.readAt ? '' : '<span class="ds-badge ds-badge--primary shrink-0">جديد</span>'}
                </span>
                <span class="manager-notification-body block text-xs mt-1 whitespace-pre-line">${esc(toArabicDigits(notification.body))}</span>
                <span class="manager-notification-date block text-xs mt-1">${ownerPortalDate(notification.createdAt)}</span>
            </button>`;
    // التجميع إلزامي: إشعارات نفس المجموعة صف واحد بعدّاد، والعدّاد بيفتح الباقي مكانه.
    const renderManagerNotificationGroups = items => groupManagerNotifications(items).map(group => {
        const [newest, ...rest] = group.items;
        const expanded = managerExpandedNotificationGroups.has(group.bucket);
        const heading = group.label
            ? `<p class="manager-notifications-group-label text-xs font-bold mt-2 mb-1">${esc(group.label)}</p>`
            : '';
        const counter = rest.length
            ? `<button type="button" class="manager-notifications-earlier-toggle" data-on="click" data-action="toggleManagerNotificationGroup" data-args='${esc(JSON.stringify([group.bucket]))}' aria-expanded="${expanded}">
                ${expanded ? 'إخفاء الباقي' : `+${fmtNum(rest.length)} إشعار كمان`} <i class="fa-solid ${expanded ? 'fa-chevron-up' : 'fa-chevron-down'}" aria-hidden="true"></i>
            </button>`
            : '';
        const restRows = expanded ? rest.map(item => renderManagerNotificationRow(item)).join('') : '';
        return `${heading}${renderManagerNotificationRow(newest)}${counter}${restRows}`;
    }).join('');
    menu.innerHTML = `
        <div class="flex items-center justify-between gap-3 px-1 pb-2">
            <span class="text-xs font-bold">الإشعارات${unread ? ' · جديد' : ''}</span>
            ${unread ? '<button type="button" data-on="click" data-action="markAllManagerNotificationsRead" class="manager-notifications-mark-all text-xs font-bold">قراءة الكل</button>' : ''}
        </div>
        ${typeof pushControlHtml === 'function' ? pushControlHtml() : ''}
        ${renderManagerNotificationGroups(unreadList) || '<div class="ds-state ds-state--inline"><p class="ds-state__text">لا توجد إشعارات جديدة.</p></div>'}
        ${readList.length ? `
            <button type="button" class="manager-notifications-earlier-toggle" data-on="click" data-action="toggleManagerEarlierNotifications" aria-expanded="${managerShowEarlierNotifications}">
                إشعارات سابقة (${fmtNum(readList.length)}) <i class="fa-solid ${managerShowEarlierNotifications ? 'fa-chevron-up' : 'fa-chevron-down'}" aria-hidden="true"></i>
            </button>
            ${managerShowEarlierNotifications ? readList.slice(0, managerEarlierLimit).map(renderManagerNotificationRow).join('') : ''}
            ${managerShowEarlierNotifications && readList.length > managerEarlierLimit
                ? `<button type="button" class="manager-notifications-earlier-toggle" data-on="click" data-action="showMoreEarlierNotifications">عرض المزيد (${fmtNum(readList.length - managerEarlierLimit)} متبقي)</button>`
                : ''}` : ''}`;
}

function toggleManagerNotifications(force) {
    const menu = document.getElementById('managerNotificationsMenu');
    const button = document.getElementById('managerNotificationsBtn');
    if (!menu || !button) return;
    const open = typeof force === 'boolean' ? force : menu.classList.contains('hidden');
    if (open) {
        renderManagerNotifications();
        // Opening the bell is a moment the manager expects fresh news (throttled, no polling).
        if (typeof refreshNotificationsFromServer === 'function') refreshNotificationsFromServer();
    }
    menu.classList.toggle('hidden', !open);
    button.setAttribute('aria-expanded', String(open));
}

function closeManagerNotifications() { toggleManagerNotifications(false); }

function handleManagerNotificationsOutsideClick(event) {
    const control = document.getElementById('managerNotificationsControl');
    const menu = document.getElementById('managerNotificationsMenu');
    if (!control || !menu || menu.classList.contains('hidden')) return;
    // إعادة رسم القائمة بتشيل الزرار اللي اتضغط، فالصف القديم بيبقى مش في الصفحة.
    // ده مش ضغط برّه: من غيره القائمة كانت بتقفل في نفس الضغطة اللي فتحتها (مسار مش معروف).
    if (event?.target?.nodeType === 1 && !event.target.isConnected) return;
    if (control.contains(event?.target)) return;
    // زرار «افتح» في تنبيهات الرئيسية بيفتح نفس القائمة، فهو مش ضغطة برّه — من غيره القائمة
    // كانت بتفتح وتقفل في نفس الضغطة.
    if (event?.target?.closest?.('#dashboardNotificationsAlert .dash-action')) return;
    closeManagerNotifications();
}

function handleManagerNotificationsKeydown(event) {
    if (event?.key === 'Escape') closeManagerNotifications();
}

function bindManagerNotifications() {
    document.addEventListener('click', handleManagerNotificationsOutsideClick);
    document.addEventListener('keydown', handleManagerNotificationsKeydown);
}

async function markManagerNotificationRead(notificationId) {
    if (currentUserRole !== 'manager' || !activeSession || !activeBuildingId) return;
    const notification = (state.managerNotifications || []).find(item => item.id === notificationId);
    if (!notification || notification.readAt) return;
    const readAt = new Date().toISOString();
    const { error } = await supabaseClient.from('notifications')
        .update({ read_at: readAt })
        .eq('id', notificationId)
        .eq('building_id', activeBuildingId)
        .is('target_user_id', null);
    if (error) {
        toast('تعذر تحديث حالة الإشعار. حاول مجددًا.', 'error');
        return;
    }
    notification.readAt = readAt;
    renderManagerNotifications();
}

async function markAllManagerNotificationsRead() {
    if (currentUserRole !== 'manager' || !activeSession || !activeBuildingId) return;
    const unread = (state.managerNotifications || []).filter(item => !item.readAt);
    if (!unread.length) return;
    const readAt = new Date().toISOString();
    const { error } = await supabaseClient.from('notifications')
        .update({ read_at: readAt })
        .eq('building_id', activeBuildingId)
        .is('target_user_id', null)
        .is('read_at', null);
    if (error) {
        toast('تعذر تحديث الإشعارات. حاول مجددًا.', 'error');
        return;
    }
    unread.forEach(notification => { notification.readAt = readAt; });
    renderManagerNotifications();
}

async function openManagerNotification(notificationId) {
    const notification = (state.managerNotifications || []).find(item => item.id === notificationId);
    await markManagerNotificationRead(notificationId);
    closeManagerNotifications();
    // مسار مش معروف: منقفش ساكت — بنفتح الإشعارات نفسها.
    if (!routeNotificationAction(notification?.actionPath, { role: 'manager' }) && typeof toggleManagerNotifications === 'function') {
        toggleManagerNotifications(true);
    }
}

/** تابات المدير المعروفة — نفس قايمة switchTab في js/app.js (فيه تست بيقارن الاتنين). */
const NOTIFICATION_ROUTE_TABS = ['dashboard', 'income', 'expenses', 'cashbox', 'residents', 'reports'];

/**
 * توجيه فعل الإشعار — مصدر واحد للجرس جوه التطبيق وللـpush.
 * بيفهم: أقسام بوابة المالك، أقسام الإعدادات، قائمة التذكيرات، حركة بعينها
 * (`#expense-<id>` / `#income-<id>`)، تابات (`#tab-x`)، ومسارات التقارير
 * (`/?tab=reports&report=arrears`). بيرجع true لو فتح وجهة، وfalse لو المسار
 * مش معروف — واللي بينادي بيفتح الإشعار نفسه بدل ما يقف ساكت.
 */
function routeNotificationAction(actionPath, options = {}) {
    const raw = String(actionPath || '').trim();
    const role = String(options.role || currentUserRole || '');
    // أقسام بوابة المالك بتتقرأ من خريطتها: أي مسار فيها بيتفتح على قسمه، وأي مسار
    // جديد يتضاف للخريطة بيشتغل من غير ما نلمس الراوتر.
    const target = ownerNotificationAction(raw);
    if (target) {
        if (role !== 'owner') return false;
        setOwnerSectionOpen(target.section, true);
        const anchor = document.getElementById(target.anchor);
        if (!anchor) return false;
        anchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
        anchor.setAttribute('tabindex', '-1');
        anchor.focus({ preventScroll: true });
        return true;
    }
    if (role !== 'manager') return false;
    // الإعدادات مودال مش تاب، فبتتفتح بالدالة بتاعتها وبعدها القسم.
    if (raw === '#settings-backup' || raw === '#settings-notifications') {
        if (typeof openSettingsModal !== 'function') return false;
        openSettingsModal();
        if (typeof switchSettingsTab === 'function') switchSettingsTab(raw === '#settings-backup' ? 'backup' : 'notifications');
        return true;
    }
    // قسم «الأجهزة»: إشعار «دخل جهاز جديد» بيودّي هنا عشان صاحب الحساب يشوف الجهاز
    // ويطرده لو مش عارفه — من غير المسار ده التنبيه بيقف عند «اتقري».
    if (raw === '#settings-devices') {
        if (typeof openSettingsModal !== 'function') return false;
        openSettingsModal();
        if (typeof switchSettingsTab === 'function') switchSettingsTab('devices');
        return true;
    }
    if (raw === '#arrears-reminders') {
        if (typeof openArrearsRemindersList !== 'function') return false;
        openArrearsRemindersList('');
        return true;
    }
    // حركة بعينها: نفس لوحة التفاصيل اللي الرئيسية بتفتحها، مش التاب كله.
    const movement = raw.match(/^#(expense|income)-(.+)$/);
    if (movement) {
        if (typeof openTransactionDetail !== 'function') return false;
        // لو الحركة نفسها مش في الحالة المحلية، بنرجّع false عشان اللي بينادي يفتح الإشعار.
        return openTransactionDetail(movement[1], movement[2]) === true;
    }
    if (raw.startsWith('#')) {
        const tab = raw.slice(1).replace(/^tab-/, '');
        if (!NOTIFICATION_ROUTE_TABS.includes(tab) || typeof switchTab !== 'function') return false;
        switchTab(tab);
        return true;
    }
    const route = managerNotificationRoute(raw);
    if (!route || !NOTIFICATION_ROUTE_TABS.includes(route.tab) || typeof switchTab !== 'function') return false;
    switchTab(route.tab);
    if (route.report && typeof switchReportTab === 'function') switchReportTab(route.report);
    if (route.focus === 'ownerReports' && typeof focusOwnerReportsQueue === 'function') {
        // switchReportTab بتعمل scroll للشريط في rAF؛ التمرير للطابور بعدها عشان يفضل فوق.
        requestAnimationFrame(() => requestAnimationFrame(focusOwnerReportsQueue));
    }
    return true;
}

/** مسار الإشعار → التاب والتقرير اللي يتفتحوا. مسارات `#...` بتتعامل قبلها. */
function managerNotificationRoute(actionPath) {
    const raw = String(actionPath || '').trim();
    if (!raw || raw.startsWith('#')) return null;
    let url;
    try {
        url = new URL(raw, typeof location !== 'undefined' ? location.origin : 'https://app.invalid');
    } catch (error) {
        return null;
    }
    const tab = String(url.searchParams.get('tab') || '').trim();
    if (!tab) return null;
    const report = String(url.searchParams.get('report') || '').trim();
    return { tab, report, focus: report === 'arrears' ? 'ownerReports' : '' };
}

/*
 * تأكيد طلب الرقم السري.
 * التأكيد كان جوه قسم «مالك الشقة ولا تملك PIN؟» (<details>)، فأي قفل أو إخفاء
 * للقسم (زي clearAuthenticatedState اللي بيرجّع شاشة الدخول لوضع الحساب المحفوظ)
 * كان بيخفّض التأكيد لارتفاع صفر: المالك ما يشوفش أي تأكيد بعد الضغط.
 * بقى التأكيد بره القسم وبيفضل معروض لحد ما المالك يدخل أو يغيّر وضع الحساب،
 * وفيه لينك لنفس رسالة wa.me لو نافذة واتساب ما فتحتش.
 */
const OWNER_PIN_REQUEST_KEY = 'manzilOwnerPinRequest';
const OWNER_PIN_REQUEST_TTL_MS = 30 * 60 * 1000;
const OWNER_PIN_REQUEST_READY_TEXT = 'تم تجهيز طلبك في واتساب. اضغط «إرسال» لإبلاغ مدير المبنى، وسيُراجع طلبك ويرسل لك الرقم السري في أقرب وقت.';
const OWNER_PIN_REQUEST_NO_NUMBER_TEXT = 'تواصل مع مدير المبنى للحصول على الرقم السري.';

function isOwnerLoginMode() {
    return typeof authLoginMode !== 'undefined' && authLoginMode === 'owner';
}

/** طلب الرقم السري المحفوظ للجلسة الحالية، أو null لو مفيش أو انتهت مدته. */
function readOwnerPinRequest() {
    try {
        const raw = sessionStorage.getItem(OWNER_PIN_REQUEST_KEY);
        if (!raw) return null;
        const saved = JSON.parse(raw);
        const url = typeof saved?.url === 'string' ? saved.url : '';
        const message = typeof saved?.message === 'string' ? saved.message : '';
        const at = Number(saved?.at);
        if (!message || !Number.isFinite(at) || !(Date.now() - at < OWNER_PIN_REQUEST_TTL_MS)) return null;
        if (url && !/^https:\/\/wa\.me\/\d{8,15}\?text=/.test(url)) return null;
        return { message, url, at };
    } catch (error) {
        return null;
    }
}

function writeOwnerPinRequest(request) {
    try {
        if (request) sessionStorage.setItem(OWNER_PIN_REQUEST_KEY, JSON.stringify(request));
        else sessionStorage.removeItem(OWNER_PIN_REQUEST_KEY);
    } catch (error) { /* التخزين ممنوع: التأكيد بيفضل معروض في الصفحة الحالية */ }
}

/** يعرض تأكيد الطلب (أو يخفيه) حسب الوضع الحالي؛ الزر البرتقالي مش شرط يفضل مفتوح. */
function showOwnerPinRequestConfirmation(request) {
    // بعض الاختبارات بتحمّل الملف من غير DOM كامل؛ الدالة بتبقى no-op هناك.
    if (typeof document?.getElementById !== 'function') return;
    const box = document.getElementById('pinRequestConfirmation');
    const notice = document.getElementById('pinRequestNotice');
    const link = document.getElementById('pinRequestWhatsAppLink');
    const visible = Boolean(request) && isOwnerLoginMode();
    if (notice && request) notice.textContent = request.message;
    if (link) {
        if (request && request.url) {
            link.setAttribute('href', request.url);
            link.classList.remove('hidden');
        } else {
            link.setAttribute('href', '#');
            link.classList.add('hidden');
        }
    }
    if (box) box.classList.toggle('hidden', !visible);
}

/** يرسم التأكيد من الحالة المحفوظة؛ بينده من setLoginMode ومن تحميل الصفحة. */
function refreshOwnerPinRequestConfirmation() {
    showOwnerPinRequestConfirmation(readOwnerPinRequest());
}

function clearOwnerPinRequestConfirmation() {
    writeOwnerPinRequest(null);
    if (typeof document?.getElementById !== 'function') return;
    const box = document.getElementById('pinRequestConfirmation');
    if (box) box.classList.add('hidden');
}

/**
 * طلب الرقم السري على واتساب.
 * داخل البوابة (بعد ما العمارة تتحمّل): الرقم هو رقم مدير العمارة من `state.managerPhone`،
 * ولو العمارة ملهاش رقم مدير تظهر رسالة «تواصل مع مدير المبنى» بدون رقم.
 * على شاشة الدخول (قبل أي عمارة): الرقم الثابت بتاع الدعم، زي ما كان.
 */
function requestOwnerPinOnWhatsApp() {
    const managerPhone = typeof state !== 'undefined' && state ? String(state.managerPhone || '').trim() : '';
    const insidePortal = typeof activeSession !== 'undefined' && Boolean(activeSession);
    const digitsOnly = value => String(value || '').replace(/\D/g, '');
    const supportNumber = managerPhone
        ? digitsOnly(typeof getOwnerManagerWhatsAppPhone === 'function' ? getOwnerManagerWhatsAppPhone() : managerPhone)
        : (insidePortal ? '' : '201027767039');
    if (!supportNumber || supportNumber.length < 10) {
        const request = { message: OWNER_PIN_REQUEST_NO_NUMBER_TEXT, url: '', at: Date.now() };
        writeOwnerPinRequest(request);
        showOwnerPinRequestConfirmation(request);
        return;
    }
    const phone = /** @type {HTMLInputElement} */ (document.getElementById('authIdentifier'))?.value.trim() || '';
    const apartmentNumber = /** @type {HTMLInputElement} */ (document.getElementById('ownerApartmentRequestNumber'))?.value.trim() || '';
    const message = [
        'مرحبًا، أنا مالك شقة وأحتاج الرقم السري للدخول إلى تطبيق المبنى. من فضلك راجع طلبي وأرسل لي طريقة الدخول.',
        phone ? `رقم الجوال الذي أحاول الدخول به: ${phone}` : '',
        // الشقة هنا كتابة المالك بإيده في الخانة، فبتتعرض زي ما كتبها (مش رقم من البيانات).
        `رقم الشقة: ${apartmentNumber || '(اكتب رقم الشقة هنا)'}`
    ].filter(Boolean).join('\n');
    const url = `https://wa.me/${supportNumber}?text=${encodeURIComponent(message)}`;
    openOwnerWhatsApp({ kind: 'pin_request', phone: supportNumber, url, log: false });
    const request = { message: OWNER_PIN_REQUEST_READY_TEXT, url, at: Date.now() };
    writeOwnerPinRequest(request);
    showOwnerPinRequestConfirmation(request);
}

// الحزمة بتوصل بعد DOMContentLoaded (js/shell-loader.js)، فالحدث ممكن يكون فات قبل ما الملف يتنفذ.
function bindAccessMenus() {
    bindOwnerNotificationsMenu();
    bindManagerNotifications();
    updateAccessSwitchButton();
    refreshOwnerPinRequestConfirmation();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindAccessMenus, { once: true });
else if (document.readyState === 'interactive' || document.readyState === 'complete') bindAccessMenus();
