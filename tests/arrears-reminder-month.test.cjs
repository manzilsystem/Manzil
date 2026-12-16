// تذكير المتأخرين على واتساب: الشهور باسم عربي وأرقام عربية-هندية (16 ديسمبر 2026)
//
// العيب: قايمة الشهور في رسالة التذكير كانت بتطبع النص المخزّن زي ما هو، فلو الشهر متخزّن
// «نوفمبر 2026» (سنة لاتينية، ودي صيغة التخزين اللي بيستخدمها التطبيق) تطلع لاتينية وسط
// رسالة كلها عربي: «نوفمبر 2026، ديسمبر ٢٠٢٦». نفس العيب في {month} لو المدير كتبه في القالب.
//
// التصميم: نفس قاعدة الإيصال — الشهر بس هو اللي بيتغيّر شكله، مفيش أي تغيير في الكلام ولا
// الترتيب. المخزّن YYYY-MM بيتحول لاسم شهر، وأي نص حر بيتسيب زي ما هو بأرقام عربية.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const notices = fs.readFileSync(path.join(root, 'js', 'notices.js'), 'utf8');
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function toArabicDigitsMessage(value) {
    return String(value ?? '').replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
}
function fmtNumRaw(value) { return (Number(value) || 0).toLocaleString('en-US'); }
function fmtNumMessage(value) { return toArabicDigitsMessage(fmtNumRaw(value)).replace(/,/g, '٬').replace(/\./g, '٫'); }
function monthKeyToLabel(monthKey) {
    const [year, month] = String(monthKey || '').split('-').map(Number);
    if (!year || !month || month < 1 || month > 12) return '';
    return `${MONTHS[month - 1]} ${year}`;
}

function build(overrides = {}) {
    const sandbox = {
        state: {
            buildingName: 'عمارة ١٢ النور',
            reminderMessageTemplate: undefined,
            residents: [{ id: 'r1', name: 'أحمد', apartmentNumber: '10', phone: '01012345678' }]
        },
        getCurrentMonth: () => 'ديسمبر 2026',
        getReminderMessageTemplate: () => 'مرحباً {name}،\nالشهور المستحقة: {months}\nشهر الرسالة: {month}\nشكراً لتعاونكم.',
        renderReminderTemplate: (template, values) => String(template || '').replace(/\{([a-z_]+)\}/gi, (match, key) => String(values[key.toLowerCase()] ?? '')),
        getArrearsReminderStatus: () => ({ kind: 'none' }),
        formatOverdueDuration: () => '٤٥ يومًا',
        cleanPhone: value => String(value || '').replace(/\D/g, ''),
        requireManager: () => true,
        toast: () => {},
        toArabicDigitsMessage,
        fmtNumMessage,
        monthKeyToLabel,
        appNow: () => new Date('2026-12-16T00:00:00.000Z'),
        document: { getElementById: () => null },
        localStorage: { getItem: () => null, setItem: () => {} },
        window: { open: () => {} },
        ...overrides
    };
    const api = vm.runInNewContext(notices + '\n({ buildArrearsReminderMessage })', sandbox);
    // الدالة الحقيقية جوه notices.js بتقرا من الستور، فبنستبدلها بعد التحميل زي أي stub تاني.
    sandbox.getArrearsReminderStatus = () => ({ kind: 'none' });
    return api.buildArrearsReminderMessage({
        resident: sandbox.state.residents[0],
        unpaidMonths: [{ month: 'نوفمبر 2026' }, { month: 'ديسمبر ٢٠٢٦' }],
        count: 2,
        totalDebt: 3350.5,
        daysOverdue: 45
    });
}

test('شهور التذكير كلها عربية-هندية حتى لو المخزّن فيه سنة لاتينية', () => {
    const message = build().message;
    assert.match(message, /الشهور المستحقة: نوفمبر ٢٠٢٦، ديسمبر ٢٠٢٦/);
    assert.doesNotMatch(message, /2026/);
});

test('{month} في القالب بيتكتب عربي-هندي كمان', () => {
    const message = build().message;
    assert.match(message, /شهر الرسالة: ديسمبر ٢٠٢٦/);
});

test('الشهور المخزّنة YYYY-MM بتتحول لاسم شهر عربي', () => {
    const api = vm.runInNewContext(notices + '\n({ buildArrearsReminderMessage, arrearsMonthsMessageLabel })', {
        state: { buildingName: 'عمارة', residents: [{ id: 'r1', name: 'أحمد', apartmentNumber: '10', phone: '01012345678' }] },
        getCurrentMonth: () => '2026-12',
        getReminderMessageTemplate: () => '{months}',
        renderReminderTemplate: (template, values) => String(template || '').replace(/\{([a-z_]+)\}/gi, (m, key) => String(values[key.toLowerCase()] ?? '')),
        getArrearsReminderStatus: () => ({ kind: 'none' }),
        formatOverdueDuration: () => '',
        cleanPhone: value => String(value || ''),
        requireManager: () => true,
        toast: () => {},
        toArabicDigitsMessage, fmtNumMessage, monthKeyToLabel,
        document: { getElementById: () => null },
        localStorage: { getItem: () => null, setItem: () => {} },
        window: { open: () => {} }
    });
    assert.equal(api.arrearsMonthsMessageLabel(['2026-11', '2026-12']), 'نوفمبر ٢٠٢٦، ديسمبر ٢٠٢٦');
});

test('أكتر من تلات شهور: «أقدمها» بالشهر العربي', () => {
    const api = vm.runInNewContext(notices + '\n({ arrearsMonthsMessageLabel })', {
        toArabicDigitsMessage, monthKeyToLabel,
        document: { getElementById: () => null }, localStorage: { getItem: () => null, setItem: () => {} }
    });
    const label = api.arrearsMonthsMessageLabel(['نوفمبر 2026', 'ديسمبر 2026', 'يناير 2027', 'فبراير 2027', 'مارس 2027']);
    assert.equal(label, 'أقدمها نوفمبر ٢٠٢٦');
});

test('كلام الرسالة وترتيبها زي ما هو', () => {
    const lines = build().message.split('\n');
    assert.equal(lines[0], 'مرحباً أحمد،');
    assert.equal(lines[1], 'الشهور المستحقة: نوفمبر ٢٠٢٦، ديسمبر ٢٠٢٦');
    assert.equal(lines[2], 'شهر الرسالة: ديسمبر ٢٠٢٦');
    assert.equal(lines[3], 'شكراً لتعاونكم.');
});
