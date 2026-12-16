// إعلان اشتراك الشهر: الشهر باسم عربي وأرقام عربية-هندية (16 ديسمبر 2026)
//
// العيب: قالب «تذكير اشتراك شهري» في نافذة الإعلانات كان بيحط getCurrentMonth() زي ما هو،
// فالنص اللي المدير بيبعته للملاك بيطلع «اشتراك شهر نوفمبر 2026» بسنة لاتينية وسط نص عربي،
// وباقي التطبيق بيكتب «نوفمبر ٢٠٢٦».
//
// التصميم: الشهر بس هو اللي بيتغيّر شكله عبر messageMonthLabel (نفس اللي الإيصال والتذكير
// بيستخدموه). مفيش أي تغيير في الكلام ولا الترتيب ولا الحقول.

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

function applyTemplate(currentMonth) {
    const fields = {};
    const sandbox = {
        state: { defaultSubscription: 150 },
        getCurrentMonth: () => currentMonth,
        requireManager: () => true,
        toast: () => {},
        openModal: () => {},
        document: {
            getElementById: id => (fields[id] ||= { value: '' }),
            querySelector: () => null
        },
        toArabicDigitsMessage,
        fmtNumMessage,
        monthKeyToLabel,
        ...{ window: { open: () => {} }, localStorage: { getItem: () => null, setItem: () => {} } }
    };
    const api = vm.runInNewContext(notices + '\n({ applyNoticeTemplate })', sandbox);
    api.applyNoticeTemplate('monthly_sub');
    return fields.noticeInput.value;
}

test('إعلان الاشتراك بيكتب الشهر عربي-هندي', () => {
    const text = applyTemplate('ديسمبر 2026');
    assert.match(text, /اشتراك شهر ديسمبر ٢٠٢٦/);
    assert.doesNotMatch(text, /2026/);
});

test('شهر مخزّن YYYY-MM بيتحول لاسم شهر عربي', () => {
    const text = applyTemplate('2026-11');
    assert.match(text, /اشتراك شهر نوفمبر ٢٠٢٦/);
});

test('نفس كلام الإعلان وترتيبه وحقوله', () => {
    const lines = applyTemplate('ديسمبر 2026').split('\n');
    assert.equal(lines[0], 'السادة ملاك العمارة،');
    assert.equal(lines[1], 'نذكركم بضرورة سداد اشتراك شهر ديسمبر ٢٠٢٦ وقدره ١٥٠ جنيه.');
    assert.equal(lines[2], 'شاكرين تعاونكم.');
});

test('باقي قوالب الإعلانات ماتغيّرتش', () => {
    const sandbox = {
        state: { defaultSubscription: 150 },
        getCurrentMonth: () => 'ديسمبر 2026',
        requireManager: () => true,
        toast: () => {},
        openModal: () => {},
        document: { getElementById: () => ({ value: '' }), querySelector: () => null },
        toArabicDigitsMessage, fmtNumMessage, monthKeyToLabel,
        window: { open: () => {} }, localStorage: { getItem: () => null, setItem: () => {} }
    };
    const api = vm.runInNewContext(notices + '\n({ applyNoticeTemplate })', sandbox);
    const fields = {};
    sandbox.document.getElementById = id => (fields[id] ||= { value: '' });
    api.applyNoticeTemplate('cleaning');
    assert.match(fields.noticeInput.value, /سيتم عمل حملة نظافة للعمارة يوم ____ القادم\./);
});
