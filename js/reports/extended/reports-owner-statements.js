// @ts-check
/**
 * تقرير كشوف حسابات الملاك — Manzil
 * كشف مجمّع لكل الملاك في تقرير واحد: صفحة لكل مالك فيها مستحقاته شهرًا بشهر،
 * وكل حركة مالية عليه (تحصيلات بأي غرض، إعفاء، تخفيض، تسوية، رصيد سابق).
 * يوسّع «كشف حساب المالك» ولا يكرر حسابه: كل رقم يأتي من buildResidentStatement
 * كما هو، وهذا الملف يجمّعه ويقصّه على الفترة فقط. قراءة فقط من state.
 * المصروفات والتحويلات بين الصناديق غير مربوطة بمالك في النظام فلا تدخل هنا.
 * يُحمّل بعد js/reports.js وjs/reports/extended/reports-insights.js.
 */

/* تسجيل التقرير في سجلات مركز التقارير دون تعديل دوال js/reports.js */
if (typeof REPORT_TABS !== 'undefined' && Array.isArray(REPORT_TABS) && !REPORT_TABS.includes('ownerStatements')) {
    REPORT_TABS.push('ownerStatements');
    Object.assign(REPORT_PANEL_IDS, { ownerStatements: 'ownerStatementsPanel' });
    Object.assign(REPORT_OUTPUT_BUTTON_IDS, { ownerStatements: 'ownerStatementsPrintBtn' });
    Object.assign(REPORT_FILTER_DESCRIPTORS, {
        ownerStatements: [
            { id: 'ownerStatementsFromMonth', label: 'من شهر', text: ownerStatementsMonthChip },
            { id: 'ownerStatementsToMonth', label: 'إلى شهر', text: ownerStatementsMonthChip },
            { id: 'ownerStatementsGroup', label: 'التجميع', text: value => (value === 'apartment' ? 'صفحة لكل شقة' : '') }
        ]
    });
}

/** Chip text for a month select whose value is a yyyy-mm-01 key. */
function ownerStatementsMonthChip(value) {
    return /^\d{4}-\d{2}-01$/.test(String(value)) ? displayMonth(monthKeyToLabel(String(value))) : '';
}

const OWNER_STATEMENTS_SIGNATURE_PREFIX = 'built:';
const OWNER_STATEMENTS_ACTION_IDS = ['ownerStatementsPrintBtn', 'ownerStatementsPdfBtn', 'ownerStatementsCsvBtn', 'ownerStatementsExcelBtn'];

let ownerStatementsSnapshot = null;
let ownerStatementsSignature = '';

function ownerStatementsValue(id) {
    if (typeof document === 'undefined') return '';
    const element = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (document.getElementById(id));
    return String(element?.value || '');
}

/** @returns {{fromKey: string, toKey: string, group: 'owner' | 'apartment'}} */
function getOwnerStatementsSelection() {
    const group = ownerStatementsValue('ownerStatementsGroup');
    return {
        fromKey: ownerStatementsValue('ownerStatementsFromMonth'),
        toKey: ownerStatementsValue('ownerStatementsToMonth'),
        group: group === 'apartment' ? 'apartment' : /** @type {'owner'} */ ('owner')
    };
}

function getOwnerStatementsSignature() {
    const selection = getOwnerStatementsSelection();
    const fingerprint = typeof insightsDataFingerprint === 'function' ? insightsDataFingerprint() : '';
    return `${selection.fromKey}/${selection.toKey}/${selection.group}/${fingerprint}`;
}

function setOwnerStatementsActions(enabled) {
    if (typeof insightsSetActions === 'function') insightsSetActions(OWNER_STATEMENTS_ACTION_IDS, enabled);
}

function clearOwnerStatementsPreview(message) {
    if (typeof insightsClearPreview === 'function') {
        insightsClearPreview('ownerStatementsPreview', message, OWNER_STATEMENTS_ACTION_IDS);
    }
}

function invalidateOwnerStatementsPreview() {
    if (!ownerStatementsSnapshot) return;
    ownerStatementsSnapshot = null;
    clearOwnerStatementsPreview('غيّرت الفلاتر المعاينة. اضغط «معاينة» لتحديث التقرير.');
}

function isOwnerStatementsCurrent() {
    return Boolean(ownerStatementsSnapshot) && ownerStatementsSignature === OWNER_STATEMENTS_SIGNATURE_PREFIX + getOwnerStatementsSignature();
}

function invalidateOwnerStatementsIfStale() {
    if (!ownerStatementsSnapshot) return;
    if (!isOwnerStatementsCurrent()) invalidateOwnerStatementsPreview();
}

/** أشهر القائمة: من أقدم شهر له حركة أو استحقاق إلى الشهر الحالي، مفاتيحها yyyy-mm-01. */
function ownerStatementsMonthKeys() {
    const currentKey = monthLabelToKey(getCurrentMonth()) || '';
    let earliest = currentKey;
    const residents = Array.isArray(state.residents) ? state.residents : [];
    residents.forEach(resident => {
        const start = typeof getResidentBillingStartKey === 'function' ? getResidentBillingStartKey(resident) : null;
        if (start && start < earliest) earliest = start;
    });
    [...(Array.isArray(state.income) ? state.income : [])].forEach(payment => {
        const key = monthLabelToKey(payment.month);
        if (key && key < earliest) earliest = key;
    });
    (Array.isArray(state.adjustments) ? state.adjustments : []).forEach(adjustment => {
        const key = String(adjustment.effectiveMonth || '').slice(0, 7) + '-01';
        if (/^\d{4}-\d{2}-01$/.test(key) && key < earliest) earliest = key;
    });
    const keys = [];
    if (!earliest) return keys;
    for (let key = earliest, guard = 0; key <= currentKey && guard < 240; guard += 1) {
        keys.push(key);
        const [year, month] = key.split('-').map(Number);
        const next = new Date(year, month, 1);
        key = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`;
    }
    return keys;
}

function populateOwnerStatementsFilters() {
    const from = /** @type {HTMLSelectElement | null} */ (document.getElementById('ownerStatementsFromMonth'));
    const to = /** @type {HTMLSelectElement | null} */ (document.getElementById('ownerStatementsToMonth'));
    const group = /** @type {HTMLSelectElement | null} */ (document.getElementById('ownerStatementsGroup'));
    if (!from || !to) return;
    const keys = ownerStatementsMonthKeys();
    if (!keys.length) return;
    const options = keys.map(key => '<option value="' + esc(key) + '">' + esc(displayMonth(monthKeyToLabel(key))) + '</option>').join('');
    // A selection left on the old first/last option follows the data (earliest month to this month).
    const previousFrom = from.value;
    const previousTo = to.value;
    const wasEarliest = !previousFrom || (from.options.length > 0 && previousFrom === from.options[0].value);
    const wasLatest = !previousTo || (to.options.length > 0 && previousTo === to.options[to.options.length - 1].value);
    from.innerHTML = options;
    to.innerHTML = options;
    from.value = !wasEarliest && keys.includes(previousFrom) ? previousFrom : keys[0];
    to.value = !wasLatest && keys.includes(previousTo) ? previousTo : keys[keys.length - 1];
    if (group && !group.value) group.value = 'owner';
}

/** مسح فلاتر كشوف الملاك دون المساس بالسجلات المالية. */
function clearOwnerStatementsFilters() {
    const from = /** @type {HTMLSelectElement | null} */ (document.getElementById('ownerStatementsFromMonth'));
    const to = /** @type {HTMLSelectElement | null} */ (document.getElementById('ownerStatementsToMonth'));
    const group = /** @type {HTMLSelectElement | null} */ (document.getElementById('ownerStatementsGroup'));
    if (from) from.value = '';
    if (to) to.value = '';
    if (group) group.value = 'owner';
    populateOwnerStatementsFilters();
    invalidateOwnerStatementsPreview();
    if (typeof syncReportNavStatus === 'function') syncReportNavStatus();
}

/** اسم المالك للمقارنة فقط: مسافات موحّدة وفواصل الألقاب ثابتة وأشكال الألف موحّدة. */
function ownerStatementsNameKey(name) {
    return String(name || '')
        .replace(/[\u064B-\u065F\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/\s*\/\s*/g, ' / ')
        .replace(/\s+/g, ' ')
        .trim();
}

function ownerStatementsDisplayName(name) {
    return String(name || '').replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ').trim() || 'بدون اسم';
}

function ownerStatementsApartmentSort(a, b) {
    return String(a.apartmentNumber || '').localeCompare(String(b.apartmentNumber || ''), 'ar', { numeric: true });
}

/**
 * يجمّع الشقق في مالكين: نفس الاسم (بعد توحيد المسافات) ونفس رقم الموبايل معًا. اسم متطابق
 * مع موبايل ناقص أو مختلف يبقى صفحة منفصلة (قرار صاحب المشروع).
 * @param {any[]} residents
 * @param {'owner' | 'apartment'} mode
 */
function groupOwnerStatementsResidents(residents, mode) {
    const sorted = residents.slice().sort(ownerStatementsApartmentSort);
    if (mode === 'apartment') {
        return sorted.map(resident => ({ key: 'apt:' + resident.id, name: ownerStatementsDisplayName(resident.name), residents: [resident], mergedByName: false, mergedByAccount: false }));
    }
    // الترتيب: حساب المالك (user_id) لو الشقة مربوطة، وإلا نفس الحساب اللي شقة تانية بنفس الاسم والموبايل
    // مربوطة بيه، وإلا نفس الاسم ونفس رقم الموبايل معًا. الاسم المتطابق مع موبايل ناقص أو مختلف يبقى صفحة منفصلة.
    const accountByOwner = new Map();
    sorted.forEach(resident => {
        const userId = String(resident.userId || '').trim();
        const nameKey = ownerStatementsNameKey(resident.name);
        const phone = String(resident.phone || '').replace(/\D+/g, '');
        if (!userId || !nameKey || !phone) return;
        const fingerprint = nameKey + '|' + phone;
        const known = accountByOwner.get(fingerprint);
        // حسابين مختلفين لنفس الاسم والموبايل = التطابق ملتبس، فمش بنستعير حساب حد.
        accountByOwner.set(fingerprint, known === undefined || known === userId ? userId : '');
    });
    const groups = [];
    const byKey = new Map();
    sorted.forEach(resident => {
        const ownUserId = String(resident.userId || '').trim();
        const nameKey = ownerStatementsNameKey(resident.name);
        const phone = String(resident.phone || '').replace(/\D+/g, '');
        const borrowedUserId = !ownUserId && nameKey && phone ? String(accountByOwner.get(nameKey + '|' + phone) || '') : '';
        const userId = ownUserId || borrowedUserId;
        const accountKey = userId ? 'own:u:' + userId : '';
        const namePhoneKey = nameKey && phone ? 'own:p:' + nameKey + '|' + phone : '';
        const key = accountKey || namePhoneKey;
        const match = key ? byKey.get(key) : null;
        if (match) {
            match.residents.push(resident);
            match.mergedByName = true;
            if (accountKey) match.mergedByAccount = true;
            return;
        }
        const group = {
            key: key || 'own:' + resident.id, nameKey, phoneKey: phone, userId,
            name: ownerStatementsDisplayName(resident.name),
            phones: resident.phone ? [String(resident.phone).replace(/\s+/g, '')] : [],
            residents: [resident], mergedByName: false, mergedByAccount: false
        };
        if (key) byKey.set(key, group);
        groups.push(group);
    });
    return groups;
}

/**
 * يبني كشوف كل الملاك لفترة. كل شقة تؤخذ من buildResidentStatement ثم تُقصّ على الفترة؛
 * ما قبل الفترة يظهر سطر «متأخرات قبل الفترة» ولا يضيع.
 * @param {{fromKey?: string, toKey?: string, group?: 'owner' | 'apartment'}} [selection]
 */
function buildOwnerStatementsReport(selection = {}) {
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const currentKey = monthLabelToKey(getCurrentMonth()) || '';
    const keys = ownerStatementsMonthKeys();
    const fromKey = /^\d{4}-\d{2}-01$/.test(String(selection.fromKey || '')) ? String(selection.fromKey) : (keys[0] || currentKey);
    const toKey = /^\d{4}-\d{2}-01$/.test(String(selection.toKey || '')) ? String(selection.toKey) : (keys[keys.length - 1] || currentKey);
    if (!fromKey || !toKey || fromKey > toKey) return null;
    const mode = selection.group === 'apartment' ? 'apartment' : 'owner';
    const inRange = key => Boolean(key) && key >= fromKey && key <= toKey;
    const blank = () => ({ dueCents: 0, adjustmentCents: 0, paidCents: 0, priorCents: 0, remainingCents: 0, openingCents: 0, collectedCents: 0, unallocatedCents: 0 });

    const owners = groupOwnerStatementsResidents(residents, mode).map(group => {
        const totals = blank();
        const movements = [];
        const apartments = [];
        group.residents.forEach(resident => {
            const statement = typeof buildResidentStatement === 'function' ? buildResidentStatement(resident.id) : null;
            if (!statement) return;
            const months = statement.months.filter(row => inRange(row.key));
            const earlier = statement.months.filter(row => row.key < fromKey);
            const apartmentTotals = blank();
            months.forEach(row => {
                apartmentTotals.dueCents += row.dueCents;
                apartmentTotals.adjustmentCents += row.adjustmentCents;
                apartmentTotals.paidCents += row.paidCents;
                apartmentTotals.priorCents += row.priorBalanceCents || 0;
                apartmentTotals.remainingCents += row.remainingCents;
                // المدفوع الزايد عن صافي مستحق الشهر بيتسجل هنا عشان يظهر للمالك بالأرقام.
                apartmentTotals.unallocatedCents += Math.max(0, row.paidCents - row.netDueCents);
            });
            apartmentTotals.openingCents = earlier.reduce((sum, row) => sum + row.remainingCents, 0);
            const apartmentLabel = String(resident.apartmentNumber || '—');
            statement.payments.forEach(payment => {
                const key = monthLabelToKey(payment.month);
                if (key && !inRange(key)) return;
                apartmentTotals.collectedCents += payment.amountCents;
                movements.push({
                    sortKey: (key || '0000-00-00') + '|' + String(payment.date || ''),
                    month: payment.month, date: payment.date, apartment: apartmentLabel,
                    type: payment.purpose, kind: 'payment', amountCents: payment.amountCents,
                    detail: [payment.method === 'غير محدد' ? '' : payment.method, payment.cashAccount, ownerStatementsCleanNote(payment.notes)].filter(Boolean).join(' · ')
                });
            });
            [...statement.adjustments, ...(statement.priorBalanceSettlements || [])].forEach(adjustment => {
                if (!inRange(adjustment.key)) return;
                movements.push({
                    sortKey: adjustment.key + '|~',
                    month: adjustment.month, date: '', apartment: apartmentLabel,
                    type: adjustment.kindLabel, kind: 'adjustment', amountCents: adjustment.amountCents,
                    priorCents: adjustment.kind === 'prior_balance' ? adjustment.amountCents : 0,
                    detail: adjustment.reason || ''
                });
            });
            Object.keys(totals).forEach(name => { totals[name] += apartmentTotals[name]; });
            apartments.push({
                resident, apartmentNumber: apartmentLabel, floor: resident.floor || '',
                months, totals: apartmentTotals,
                isActive: typeof isResidentActiveInMonth === 'function' ? isResidentActiveInMonth(resident, toKey) : true
            });
        });
        movements.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
        return {
            key: group.key, name: group.name, phones: group.phones || [],
            mergedByName: group.mergedByName, mergedByAccount: Boolean(group.mergedByAccount), apartments, totals, movements
        };
    }).filter(owner => owner.apartments.length > 0);

    const totals = owners.reduce((acc, owner) => {
        Object.keys(acc).forEach(name => { if (name !== 'ownerCount' && name !== 'apartmentCount') acc[name] += owner.totals[name]; });
        acc.apartmentCount += owner.apartments.length;
        return acc;
    }, { ownerCount: owners.length, apartmentCount: 0, ...blank() });
    return { fromKey, toKey, group: mode, owners, totals };
}

/** يشيل أي معرّف داخلي (رقم دفعة موزعة أو كود طويل) من الملاحظة ويترك الكلام المقروء فقط. */
function ownerStatementsCleanNote(note) {
    return String(note || '')
        .replace(/دفعة\s+موزعة\s*[0-9A-Fa-f]{6,}\s*(\(\s*\d+\s*\/\s*\d+\s*\))?/g, '')
        .replace(/\b[0-9A-Fa-f]{10,}\b/g, '')
        .split('·').map(part => part.trim()).filter(Boolean).join(' · ');
}

function ownerStatementsPeriodLabel(report) {
    const from = displayMonth(monthKeyToLabel(report.fromKey));
    const to = displayMonth(monthKeyToLabel(report.toKey));
    // عزل اتجاهي كي يبقى الترتيب «من – إلى» سليمًا داخل أي سطر عربي أو رقمي حوله.
    return from === to ? from : '\u2067' + from + ' – ' + to + '\u2069';
}

function ownerStatementsPaidSplit(totals) {
    const prior = Number(totals.priorCents) || 0;
    const cash = (Number(totals.paidCents) || 0) - prior;
    // «المسدد» بقى كاش صافي، فالرصيد السابق ليه كارت لوحده ومش جزء من الرقم ده.
    return prior > 0 ? 'نقدي · الرصيد السابق في كارت لوحده' : 'نقدي بالكامل';
}

function ownerStatementsStatItems(report) {
    const money = ownerStatementMoney;
    return [
        { label: 'عدد الملاك', text: fmtNum(report.totals.ownerCount), sub: fmtNum(report.totals.apartmentCount) + ' شقة' },
        { label: 'إجمالي المستحق', text: money(report.totals.dueCents) },
        ...(report.totals.adjustmentCents > 0 ? [{ label: 'إعفاء/تخفيض/تسوية', text: money(report.totals.adjustmentCents), tone: 'amber' }] : []),
        ...(report.totals.priorCents > 0 ? [{ label: 'رصيد سابق محتسب', text: money(report.totals.priorCents), tone: 'amber' }] : []),
        { label: 'إجمالي المسدد', text: money(report.totals.paidCents - (report.totals.priorCents || 0)), tone: 'emerald', sub: ownerStatementsPaidSplit(report.totals) },
        { label: 'إجمالي المتبقي', text: money(report.totals.remainingCents), tone: report.totals.remainingCents ? 'rose' : 'emerald', sub: 'المستحق − الإعفاء − رصيد سابق − المدفوع نقدًا' }
    ];
}

function renderOwnerKpis(items) {
    return '<div class="owner-kpis" data-count="' + items.length + '">' + items.map(item =>
        '<div class="owner-kpi"><span class="owner-kpi-label">' + esc(item.label) + '</span>' +
        '<span class="owner-kpi-value' + (item.tone ? ' sheet-' + item.tone : '') + '">' + esc(item.text) + '</span>' +
        (item.sub ? '<span class="owner-kpi-sub">' + esc(item.sub) + '</span>' : '') + '</div>').join('') + '</div>';
}

function ownerStatementsOwnerStatItems(owner) {
    const money = ownerStatementMoney;
    const totals = owner.totals;
    return [
        { label: 'المستحق', text: money(totals.dueCents) },
        ...(totals.adjustmentCents > 0 ? [{ label: 'إعفاء/تخفيض/تسوية', text: money(totals.adjustmentCents), tone: 'amber' }] : []),
        ...(totals.priorCents > 0 ? [{ label: 'رصيد سابق محتسب', text: money(totals.priorCents), tone: 'amber' }] : []),
        { label: 'المسدد', text: money(totals.paidCents - (totals.priorCents || 0)), tone: 'emerald', sub: ownerStatementsPaidSplit(totals) },
        { label: 'المتبقي', text: money(totals.remainingCents), tone: totals.remainingCents ? 'rose' : 'emerald', sub: 'المستحق − الإعفاء − رصيد سابق − المدفوع نقدًا' },
        ...((totals.unallocatedCents || 0) > 0 ? [{ label: 'دفعة مقدمة (زيادة غير مخصصة)', text: money(totals.unallocatedCents), tone: 'emerald', sub: 'مدفوع أكبر من المستحق في شهوره، لسه مش موزّع على شهور تانية' }] : []),
        ...(totals.openingCents > 0 ? [{ label: 'متأخرات قبل الفترة', text: money(totals.openingCents), tone: 'rose' }] : []),
        { label: 'إجمالي ما دفعه', text: money(totals.collectedCents), sub: 'كل الأغراض: اشتراكات + تطوير' }
    ];
}

function ownerStatementsApartmentsText(owner) {
    return owner.apartments.map(apartment => 'شقة ' + apartment.apartmentNumber + (apartment.floor ? ' (' + floorBandLabel(apartment.floor) + ')' : '')).join(' · ');
}

/** عمود «رصيد سابق» يظهر بس لما الفترة فيها رصيد سابق، و«المدفوع» يفضل كاش صافي. */
function ownerStatementsMonthHeaders(withPrior) {
    return ['الشهر', 'المستحق', 'إعفاء/تخفيض', ...(withPrior ? ['رصيد سابق'] : []), 'المدفوع', 'المتبقي', 'الحالة'];
}

function ownerStatementsMonthRows(apartment, withPrior = false) {
    const money = ownerStatementMoney;
    return apartment.months.map(row => [
        esc(displayMonth(row.month)), money(row.dueCents),
        row.adjustmentCents ? '<span class="sheet-amber">' + money(row.adjustmentCents) + '</span>' : '—',
        ...(withPrior ? [row.priorBalanceCents ? '<span class="sheet-amber">' + money(row.priorBalanceCents) + '</span>' : '—'] : []),
        '<span class="sheet-positive">' + money(row.paidCents - (row.priorBalanceCents || 0)) + '</span>',
        row.remainingCents ? '<span class="sheet-negative">' + money(row.remainingCents) + '</span>' : money(0),
        esc(row.status.label)
    ]);
}

function ownerStatementsMovementRows(owner) {
    const money = ownerStatementMoney;
    const multi = owner.apartments.length > 1;
    return owner.movements.map(movement => [
        esc(displayMonth(movement.month || '—')),
        esc(formatDate(movement.date) || '—'),
        esc(movement.type) + (multi ? ' <small class="owner-cell-sub">شقة ' + esc(movement.apartment) + '</small>' : ''),
        esc(movement.detail || '—'),
        movement.kind === 'payment'
            ? '<span class="sheet-positive">' + money(movement.amountCents) + '</span>'
            : '<span class="sheet-amber">' + money(movement.amountCents) + '</span>'
    ]);
}

function renderOwnerStatementPage(owner, report) {
    const money = ownerStatementMoney;
    const multi = owner.apartments.length > 1;
    const withPrior = (report.totals.priorCents || 0) > 0;
    const monthBlocks = owner.apartments.map(apartment => renderSheetBlock(
        multi ? 'شقة ' + apartment.apartmentNumber + ' · المستحق شهرًا بشهر' : 'المستحق شهرًا بشهر',
        ownerStatementsMonthHeaders(withPrior),
        ownerStatementsMonthRows(apartment, withPrior),
        {
            empty: 'لا توجد أشهر في الفترة.', numeric: [1, 2, 3, 4, 5], tableClass: 'statement-table',
            foot: ['الإجمالي', money(apartment.totals.dueCents),
                apartment.totals.adjustmentCents ? '<span class="sheet-amber">' + money(apartment.totals.adjustmentCents) + '</span>' : '—',
                ...(withPrior ? ['<span class="sheet-amber">' + money(apartment.totals.priorCents || 0) + '</span>'] : []),
                '<span class="sheet-positive">' + money(apartment.totals.paidCents - (apartment.totals.priorCents || 0)) + '</span>',
                apartment.totals.remainingCents ? '<span class="sheet-negative">' + money(apartment.totals.remainingCents) + '</span>' : money(0), '']
        }
    )).join('');
    const collected = owner.movements.filter(item => item.kind === 'payment').reduce((sum, item) => sum + item.amountCents, 0);
    // الرصيد السابق بيقفل المستحق من غير كاش، فبيتكتب سطر لوحده بدل ما يتدس في التحصيلات.
    const priorSettledCents = owner.movements
        .filter(item => item.kind === 'adjustment' && item.priorCents)
        .reduce((sum, item) => sum + item.priorCents, 0);
    const movementsBlock = renderSheetBlock('كل الحركات المالية', ['الشهر', 'التاريخ', 'النوع', 'البيان', 'المبلغ'], ownerStatementsMovementRows(owner), {
        empty: 'لا توجد حركات في الفترة.', numeric: [4], tableClass: 'statement-table',
        foot: ['الإجمالي', '', fmtNum(owner.movements.length) + ' حركة', 'تحصيلات نقدية', '<span class="sheet-positive">' + money(collected) + '</span>']
    });
    const priorNote = priorSettledCents > 0
        ? '<p class="owner-statement-flag">رصيد سابق محتسب في الفترة: ' + money(priorSettledCents) + ' — بيقفل المستحق من غير كاش، ومش داخل في التحصيلات.</p>'
        : '';
    const flags = [
        owner.mergedByAccount
            ? '<p class="owner-statement-flag">جُمعت شقق هذا المالك لأنها على نفس حساب المالك.</p>'
            : (owner.mergedByName ? '<p class="owner-statement-flag">جُمعت شقق هذا المالك لأن الاسم ورقم الموبايل متطابقان.</p>' : ''),
        owner.apartments.some(apartment => !apartment.isActive) ? '<p class="owner-statement-flag">إحدى الشقق غير نشطة في آخر الفترة.</p>' : ''
    ].join('');
    return '<section class="owner-statement-page" data-owner-page data-pdf-page-start data-owner-key="' + esc(owner.key) + '">' +
        renderReportHeader(owner.name, [
            esc(ownerStatementsApartmentsText(owner)) + (owner.phones.length ? ' · ' + esc(owner.phones.join(' · ')) : ''),
            'الفترة: ' + esc(ownerStatementsPeriodLabel(report))
        ]) +
        renderOwnerKpis(ownerStatementsOwnerStatItems(owner)) +
        monthBlocks + movementsBlock + priorNote + flags + '</section>';
}

// الشاشة: أرقام عربي-هندي + فاصل «٬» زي باقي البرنامج. الورق بس هو اللي بيتحوّل لـ«,»
// في normalizeReportPaperSeparators. الكسر دايمًا بخانتين (٠٫٥٠ مش ٠٫٥) زي fmtCashMoney.
function ownerStatementMoney(cents) {
    const amount = (Number(cents) || 0) / 100;
    const text = typeof fmtCashMoney === 'function' ? fmtCashMoney(amount) : fmtNum(amount);
    return text + ' ج.م';
}

function renderOwnerStatementsHtml(report) {
    const money = ownerStatementMoney;
    const summaryRows = report.owners.map(owner => [
        '<span class="owner-cell-name">' + esc(owner.name) + '</span><small class="owner-cell-sub">' + esc(ownerStatementsApartmentsText(owner)) + '</small>',
        money(owner.totals.dueCents),
        '<span class="sheet-positive">' + money(owner.totals.paidCents) + '</span>',
        owner.totals.remainingCents ? '<span class="sheet-negative">' + money(owner.totals.remainingCents) + '</span>' : money(0)
    ]);
    const summary = renderSheetBlock('ملخص الملاك', ['المالك', 'المستحق', 'المسدد', 'المتبقي'], summaryRows, {
        empty: 'لا يوجد ملاك.', numeric: [1, 2, 3], tableClass: 'statement-table', wrapClass: 'owner-summary-cards',
        foot: [fmtNum(report.totals.ownerCount) + ' مالك', money(report.totals.dueCents),
            '<span class="sheet-positive">' + money(report.totals.paidCents) + '</span>',
            report.totals.remainingCents ? '<span class="sheet-negative">' + money(report.totals.remainingCents) + '</span>' : money(0)]
    });
    const merged = report.owners.filter(owner => owner.mergedByName);
    return [
        '<div class="report-preview-flow owner-statements-flow" dir="rtl">',
        '<div class="owner-statements-cover">',
        renderReportHeader('كشوف حسابات الملاك · ' + (state.buildingName || 'العمارة'), [
            'الفترة: ' + esc(ownerStatementsPeriodLabel(report)) + ' • ' + (report.group === 'owner' ? 'صفحة لكل مالك' : 'صفحة لكل شقة'),
            'تم الإنشاء ' + esc(formatDate(new Date().toISOString()))
        ]),
        renderOwnerKpis(ownerStatementsStatItems(report)),
        summary,
        // الأساس باسمه وشرحه، من نفس المصدر المشترك. الـPDF بيبني من نفس الماركب ده.
        '<p class="owner-basis-line">' + esc(typeof reportBasisLine === 'function' ? reportBasisLine('ownerStatements') : (typeof reportBasisNote === 'function' ? reportBasisNote('ownerStatements') : '')) + '</p>',
        renderReportNotes([
            '<p>المدفوع = اشتراكات وتسويات ورصيد سابق محتسب، والمتبقي يخص الأشهر الواقعة في الفترة. «إجمالي ما دفعه» يشمل كل ما دفعه المالك بأي غرض. أي متأخرات قبل الفترة تظهر في صفحة المالك سطرًا مستقلًا.</p>',
            merged.length ? '<p>جُمعت الشقق لأن الاسم والموبايل متطابقان في: ' + merged.map(owner => esc(owner.name) + ' (' + esc(ownerStatementsApartmentsText(owner)) + ')').join('، ') + '.</p>' : ''
        ]),
        '</div>',
        report.owners.map(owner => renderOwnerStatementPage(owner, report)).join(''),
        '</div>'
    ].join('');
}

function generateOwnerStatementsReport() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const selection = getOwnerStatementsSelection();
    const report = buildOwnerStatementsReport(selection);
    if (!report) {
        clearOwnerStatementsPreview('تعذر بناء التقرير: اختر فترة صحيحة (من شهر قبل إلى شهر).');
        return;
    }
    ownerStatementsSnapshot = report;
    ownerStatementsSignature = OWNER_STATEMENTS_SIGNATURE_PREFIX + getOwnerStatementsSignature();
    const preview = document.getElementById('ownerStatementsPreview');
    if (preview) preview.innerHTML = renderOwnerStatementsHtml(report);
    markReportPreviewStale('ownerStatementsPreview', false);
    setOwnerStatementsActions(true);
    if (typeof syncReportNavStatus === 'function') syncReportNavStatus();
}

function getSelectedOwnerStatementsSnapshot() {
    if (!isOwnerStatementsCurrent()) {
        if (ownerStatementsSnapshot) invalidateOwnerStatementsPreview();
        return null;
    }
    return ownerStatementsSnapshot;
}

function printOwnerStatementsReport() {
    const report = getSelectedOwnerStatementsSnapshot();
    if (!report) return;
    if (typeof printInsightsReport === 'function') {
        printInsightsReport('print-owner-statements', 'كشوف حسابات الملاك',
            'الفترة ' + ownerStatementsPeriodLabel(report) + ' • ' + fmtNum(report.totals.ownerCount) + ' مالك');
    }
}

function ownerStatementsFileSlug(report) {
    return 'manzil_owner_statements_' + report.fromKey.slice(0, 7) + '_' + report.toKey.slice(0, 7);
}

const OWNER_STATEMENTS_MONTH_HEADERS = ['الشهر', 'المستحق', 'إعفاء/تخفيض', 'رصيد سابق', 'المدفوع', 'المتبقي', 'الحالة'];
const OWNER_STATEMENTS_MOVEMENT_HEADERS = ['الشهر', 'التاريخ', 'النوع', 'الشقة', 'البيان', 'المبلغ'];

function ownerStatementsCents(cents) { return (cents / 100).toFixed(2); }

/** CSV: صف لكل شهر لكل شقة، مع اسم المالك في أول عمود. */
function ownerStatementsCsvRows(report) {
    const rows = [['المالك', 'الشقة', ...OWNER_STATEMENTS_MONTH_HEADERS]];
    report.owners.forEach(owner => {
        owner.apartments.forEach(apartment => {
            apartment.months.forEach(row => {
                rows.push([owner.name, apartment.apartmentNumber, row.month, ownerStatementsCents(row.dueCents),
                    ownerStatementsCents(row.adjustmentCents), ownerStatementsCents(row.priorBalanceCents || 0),
                    ownerStatementsCents(row.paidCents - (row.priorBalanceCents || 0)),
                    ownerStatementsCents(row.remainingCents), row.status.label]);
            });
        });
    });
    rows.push(['الإجمالي', '', '', ownerStatementsCents(report.totals.dueCents), ownerStatementsCents(report.totals.adjustmentCents),
        ownerStatementsCents(report.totals.priorCents || 0), ownerStatementsCents(report.totals.paidCents - (report.totals.priorCents || 0)),
        ownerStatementsCents(report.totals.remainingCents), '']);
    return exportRows(rows);
}

function ownerStatementsSheetName(owner, taken) {
    const base = (owner.apartments.map(apartment => apartment.apartmentNumber).join('+') + ' ' + owner.name)
        .replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'مالك';
    let name = base;
    let counter = 2;
    while (taken.has(name)) { name = base.slice(0, 26) + ' ' + counter; counter += 1; }
    taken.add(name);
    return name;
}

/** Excel: ورقة ملخص ثم ورقة لكل مالك (المستحق شهريًا ثم كل الحركات). */
function ownerStatementsExcelSheets(report) {
    const taken = new Set(['ملخص الملاك']);
    const summary = [['المالك', 'الشقق', 'المستحق', 'إعفاء/تخفيض', 'رصيد سابق', 'المدفوع', 'المتبقي', 'متأخرات قبل الفترة', 'إجمالي التحصيلات']];
    report.owners.forEach(owner => {
        summary.push([owner.name, owner.apartments.map(apartment => apartment.apartmentNumber).join(' + '),
            ownerStatementsCents(owner.totals.dueCents), ownerStatementsCents(owner.totals.adjustmentCents),
            ownerStatementsCents(owner.totals.priorCents || 0), ownerStatementsCents(owner.totals.paidCents - (owner.totals.priorCents || 0)),
            ownerStatementsCents(owner.totals.remainingCents),
            ownerStatementsCents(owner.totals.openingCents), ownerStatementsCents(owner.totals.collectedCents)]);
    });
    summary.push(['الإجمالي', '', ownerStatementsCents(report.totals.dueCents), ownerStatementsCents(report.totals.adjustmentCents),
        ownerStatementsCents(report.totals.priorCents || 0), ownerStatementsCents(report.totals.paidCents - (report.totals.priorCents || 0)),
        ownerStatementsCents(report.totals.remainingCents),
        ownerStatementsCents(report.totals.openingCents), ownerStatementsCents(report.totals.collectedCents)]);
    const sheets = [{ name: 'ملخص الملاك', rows: summary }];
    report.owners.forEach(owner => {
        const rows = [[owner.name], [ownerStatementsApartmentsText(owner)], ['الفترة', ownerStatementsPeriodLabel(report)], [], ['المستحق شهرًا بشهر'],
            ['الشقة', ...OWNER_STATEMENTS_MONTH_HEADERS]];
        owner.apartments.forEach(apartment => {
            apartment.months.forEach(row => rows.push([apartment.apartmentNumber, row.month, ownerStatementsCents(row.dueCents),
                ownerStatementsCents(row.adjustmentCents), ownerStatementsCents(row.priorBalanceCents || 0),
                ownerStatementsCents(row.paidCents - (row.priorBalanceCents || 0)), ownerStatementsCents(row.remainingCents), row.status.label]));
        });
        rows.push(['الإجمالي', '', ownerStatementsCents(owner.totals.dueCents), ownerStatementsCents(owner.totals.adjustmentCents),
            ownerStatementsCents(owner.totals.priorCents || 0), ownerStatementsCents(owner.totals.paidCents - (owner.totals.priorCents || 0)),
            ownerStatementsCents(owner.totals.remainingCents), '']);
        rows.push([], ['كل الحركات المالية'], OWNER_STATEMENTS_MOVEMENT_HEADERS);
        // التاريخ الخام (ISO) بيدخل الإكسل كخلية تاريخ حقيقية، مش نص.
        owner.movements.forEach(movement => rows.push([movement.month, movement.date || '', movement.type,
            movement.apartment, movement.detail, ownerStatementsCents(movement.amountCents)]));
        sheets.push({ name: ownerStatementsSheetName(owner, taken), rows });
    });
    return sheets;
}

function exportOwnerStatementsCsv() {
    const report = getSelectedOwnerStatementsSnapshot();
    if (!report) return;
    downloadCsv(ownerStatementsFileSlug(report) + '.csv', ownerStatementsCsvRows(report));
    toast('تم تصدير كشوف حسابات الملاك', 'success');
}

function exportOwnerStatementsExcel() {
    const report = getSelectedOwnerStatementsSnapshot();
    if (!report) return;
    exportReportExcel(ownerStatementsFileSlug(report), ownerStatementsExcelSheets(report));
}

// html2canvas cannot read the color() values the app's color-mix backgrounds compute to,
// so the export sheet gets plain palette colours on a light surface.
function ownerStatementsPdfStyle() {
    const p = REPORT_PDF_PALETTE;
    return '<style>' +
        '.owner-pdf{color:' + p.ink + ';background:' + p.surface + ';--text:' + p.ink + ';--text-muted:' + p.muted + ';--border-color:' + p.line + '}' +
        '.owner-pdf *{background-color:transparent !important;border-color:' + p.line + ' !important;box-shadow:none !important;text-shadow:none !important;letter-spacing:0 !important}' +
        '.owner-pdf,.owner-pdf h1,.owner-pdf h2,.owner-pdf h3,.owner-pdf p,.owner-pdf td,.owner-pdf th,.owner-pdf span,.owner-pdf small,.owner-pdf summary{color:' + p.ink + '}' +
        '.owner-pdf thead th,.owner-pdf tfoot td{color:' + p.ink + ' !important}' +
        '.owner-pdf td,.owner-pdf th{padding-block:4px !important}' +
        '.owner-pdf .owner-kpi-label,.owner-pdf .owner-kpi-sub,.owner-pdf .owner-cell-sub,.owner-pdf .owner-basis-line,.owner-pdf .report-preview-meta,.owner-pdf .report-preview-sub{color:' + p.muted + '}' +
        '.owner-pdf .sheet-positive,.owner-pdf .sheet-emerald{color:#047857}' +
        '.owner-pdf .sheet-negative,.owner-pdf .sheet-rose{color:#b91c1c}' +
        '.owner-pdf .sheet-amber{color:#b45309}' +
        '.owner-pdf thead th{background-color:' + p.hairline + ' !important}' +
        '.owner-pdf tfoot td{background-color:' + p.hairline + ' !important;font-weight:700}' +
        '.owner-pdf .owner-kpi{border:1px solid ' + p.line + ' !important}' +
        '.owner-pdf .sheet-wrap{max-height:none !important;overflow:visible !important}' +
        '.owner-pdf .report-block-toggle,.owner-pdf .report-block-count,.owner-pdf .no-print{display:none !important}' +
        '</style>';
}
function renderOwnerStatementsPdfHtml(report) {
    // الورق عربي-هندي زي الشاشة؛ الفاصل اللاتيني جاي من ownerStatementMoney نفسه.
    return '<div class="owner-pdf" dir="rtl">' + ownerStatementsPdfStyle() + renderOwnerStatementsHtml(report) + '</div>';
}

async function exportOwnerStatementsPdf() {
    const report = getSelectedOwnerStatementsSnapshot();
    if (!report) return;
    await downloadStatementPdf(renderOwnerStatementsPdfHtml(report),
        ownerStatementsFileSlug(report) + '.pdf',
        'ownerStatementsPdfBtn', 'تم تنزيل كشوف حسابات الملاك', 'owner statements pdf',
        () => Boolean(ownerStatementsSnapshot));
}

const OWNER_STATEMENTS_REPORT_API = {
    buildOwnerStatementsReport,
    groupOwnerStatementsResidents,
    renderOwnerStatementsHtml,
    renderOwnerStatementsPdfHtml,
    ownerStatementsCsvRows,
    ownerStatementsExcelSheets,
    ownerStatementsStatItems,
    ownerStatementsMonthKeys,
    getOwnerStatementsSignature,
    generateOwnerStatementsReport,
    getSelectedOwnerStatementsSnapshot,
    invalidateOwnerStatementsPreview,
    invalidateOwnerStatementsIfStale,
    populateOwnerStatementsFilters,
    clearOwnerStatementsFilters,
    printOwnerStatementsReport,
    exportOwnerStatementsCsv,
    exportOwnerStatementsExcel,
    exportOwnerStatementsPdf
};

if (typeof window !== 'undefined') window.MANZIL_OWNER_STATEMENTS_REPORT = OWNER_STATEMENTS_REPORT_API;
