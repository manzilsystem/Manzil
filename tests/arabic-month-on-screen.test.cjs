// شهور الشاشة عربي-هندية: خمسة مواضع كانت بتطبع سنة لاتينية (16 ديسمبر 2026)
//
// العيب: القيمة المخزّنة «ديسمبر 2026» (اسم عربي + سنة لاتينية) كانت بتتحط في النص زي ما هي
// في خمس مواضع بتوصل للمستخدم: توست إرجاع شقة نشطة، تلميح منتقي شهر التحصيل، تأكيد وتوست
// تعديل بداية المحاسبة، رسالة تعارض بداية المحاسبة، سطر طباعة الإقفال الشهري، وسطرين في
// ردود عم عبده. باقي التطبيق بيعرض «ديسمبر ٢٠٢٦».
//
// التصميم: الشكل بس هو اللي بيتغيّر عبر displayMonth (نفس اللي الشاشات بتستخدمه).
// مفيش أي تغيير في الكلام ولا في الترتيب ولا في القيم اللي بتتبعت كبيانات.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function extract(source, name) {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    let depth = 0;
    for (let i = source.indexOf('{', start); i < source.length; i += 1) {
        if (source[i] === '{') depth += 1;
        if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error(name);
}

function toArabicDigits(value) {
    return String(value ?? '').replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
}
function displayMonth(label) { return toArabicDigits(label); }
function monthKeyToLabel(monthKey) {
    const [year, month] = String(monthKey || '').split('-').map(Number);
    if (!year || !month || month < 1 || month > 12) return '';
    return `${MONTHS[month - 1]} ${year}`;
}

const baseHelpers = { displayMonth, monthKeyToLabel, toArabicDigits };

test('رسالة تعارض بداية المحاسبة بتطبع الشهر عربي-هندي', () => {
    const source = read('js/state.js');
    const sandbox = { ...baseHelpers };
    vm.runInNewContext(extract(source, 'billingStartPaymentConflictMessage')
        + '\nthis.message = billingStartPaymentConflictMessage;', sandbox);
    const message = sandbox.message('2024-03-01');
    assert.match(message, /\(مارس ٢٠٢٤\)/);
    assert.match(message, /بداية المحاسبة مارس ٢٠٢٤ أو قبله/);
    assert.doesNotMatch(message, /2024/);
});

test('تلميح منتقي شهر التحصيل بيعرض الشهر عربي-هندي', () => {
    const source = read('js/crud.js');
    const elements = {
        incomeMonthPicker: { value: '2026-11' },
        incomeMonthPickerHint: { className: '', textContent: '' }
    };
    const sandbox = {
        ...baseHelpers,
        document: { getElementById: id => elements[id] || null },
        getIncomeResidentFromForm: () => ({ id: 'r1', name: 'أحمد' }),
        getIncomeBillingStartKey: () => '2026-12-01',
        getIncomeMonthPickerStatus: () => null,
        fmtMoney: value => String(value),
        resident: { id: 'r1', name: 'أحمد' }
    };
    vm.runInNewContext(extract(source, 'updateIncomeMonthPickerHint')
        + '\nthis.hint = updateIncomeMonthPickerHint;', sandbox);
    sandbox.hint({ id: 'r1', name: 'أحمد' });
    assert.match(elements.incomeMonthPickerHint.textContent, /\(ديسمبر ٢٠٢٦\)/);
    assert.doesNotMatch(elements.incomeMonthPickerHint.textContent, /2026/);
});

test('سطر الإعفاءات في رد عم عبده (مدير) بيعرض الشهر عربي-هندي', () => {
    const source = read('js/assistant.js');
    const sandbox = {
        ...baseHelpers,
        state: {
            residents: [{ id: 'r1', name: 'أحمد', apartmentNumber: '12' }],
            adjustments: [{ residentId: 'r1', kind: 'waiver', amount: 100, effectiveMonth: '2024-03-01' }]
        },
        getAssistantMonthNames: () => MONTHS,
        getAdjustmentKindLabel: () => 'إعفاء',
        toCents: value => Math.round((Number(value) || 0) * 100),
        assistantRow: (label, value) => `<row>${label}:${value}</row>`,
        assistantList: rows => `<list>${rows.join('')}</list>`,
        assistantNote: text => `<note>${text}</note>`,
        assistantMoney: value => String(value),
        assistantNumber: value => String(value),
        assistantEscape: value => String(value),
        assistantApartmentLabel: resident => 'شقة ' + resident.apartmentNumber,
        assistantResidentName: resident => resident.name
    };
    vm.runInNewContext(extract(source, 'buildAssistantAdjustmentsAnswer')
        + '\nthis.answer = buildAssistantAdjustmentsAnswer;', sandbox);
    // شهور الفترة بالنص المخزّن (سنة لاتينية) — المقارنة لازم تفضل على نفس الشكل
    const answer = sandbox.answer({ months: ['مارس 2024'] });
    assert.match(answer.html, /مارس ٢٠٢٤/);
    assert.doesNotMatch(answer.html, /مارس 2024/);
});

test('سطر الإعفاءات في رد عم عبده (مالك) بيعرض الشهر عربي-هندي', () => {
    const source = read('js/assistant.js');
    const row = source.slice(source.indexOf("return `${assistantEscape(kindLabel(adjustment.kind))}"));
    assert.match(row.slice(0, 200), /assistantEscape\(displayMonth\(month\)\)/);
});

test('توست إرجاع الشقة نشطة ونافذة تأكيد بداية المحاسبة بيطبعوا الشهر عربي-هندي', () => {
    const source = read('js/crud.js');
    assert.match(source, /رجعت الشقة نشطة من \$\{displayMonth\(monthKeyToLabel\(returnMonth\)\)\}/);
    assert.match(source, /الشهر المختار \$\{displayMonth\(label\)\} قبل بداية محاسبة الشقة \(\$\{displayMonth\(monthKeyToLabel\(billingStartKey\)\)\}\)/);
    assert.match(source, /تم تعديل بداية المحاسبة إلى \$\{displayMonth\(label\)\}\./);
});

test('سطر طباعة الإقفال الشهري بيعرض الشهر عربي-هندي', () => {
    const source = read('js/monthly-close.js');
    assert.match(source, /escapeMonthlyCloseMeta\('شهر ' \+ displayMonth\(monthlyCloseMonthLabel\(report\.data\.month\)\)\)/);
});

test('سطر المصروف في معاينة إجراءات عم عبده بيعرض الشهر عربي-هندي', () => {
    const source = read('js/assistant.js');
    const sandbox = {
        ...baseHelpers,
        assistantApartment: value => 'شقة ' + value,
        assistantResidentName: resident => resident.name,
        assistantMoney: value => String(value)
    };
    vm.runInNewContext(extract(source, 'assistantMutationRecordLabel')
        + '\nthis.label = assistantMutationRecordLabel;', sandbox);
    const label = sandbox.label({ type: 'expense', record: { title: 'كهرباء', amount: 300, month: 'مارس 2024' } });
    assert.match(label, /مارس ٢٠٢٤/);
    assert.doesNotMatch(label, /مارس 2024/);
});

test('سطر «الشهر إلى …» في ملاحظة تعديل المسودة عربي-هندي', () => {
    const source = read('js/assistant.js');
    const sandbox = { ...baseHelpers, assistantMoney: value => String(value) };
    vm.runInNewContext(extract(source, 'buildAssistantOperationChangeNote')
        + '\nthis.note = buildAssistantOperationChangeNote;', sandbox);
    const note = sandbox.note({}, { month: 'مارس 2024' });
    assert.match(note, /الشهر إلى مارس ٢٠٢٤/);
    assert.doesNotMatch(note, /2024/);
});

test('ملاحظة «دفعات مسجلة على شهر …» في رد عم عبده عربي-هندية', () => {
    const source = read('js/assistant.js');
    assert.match(source, /دفعات مسجلة على شهر \$\{displayMonth\(snapshot\.month\)\}/);
});

test('سطر إجمالي الرصيد السابق في إيصال واتساب بياخد الشهر المنسّق', () => {
    const source = read('js/notices.js');
    assert.match(source, /receiptPriorBalanceMonthLine\(\{ \.\.\.row, month: monthText\(row\.month\) \}\)/);
});
