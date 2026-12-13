// شكل الشهر واحد في البرنامج كله: «ديسمبر 2026» (اسم عربي + أرقام لاتينية).
//
// السبب: عمود month نص مش تاريخ، فأي مقارنة حرفية بشكل مختلف بترجع صفر بصمت.
// اللي بيضمن الشكل: canonicalMonthLabel في js/state.js، وبتستخدم في الحفظ
// (js/supabase.js) وفي استيراد النسخة الاحتياطية (js/backup.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const stateSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');

function load() {
    return vm.runInNewContext(
        `${stateSource}\n({ canonicalMonthLabel, monthLabelToKey, monthKeyToLabel, normalizeMonthLabel })`,
        {},
        { filename: 'js/state.js' }
    );
}

test('أي شكل شهر بيتحول للشكل المتخزن نفسه', () => {
    const { canonicalMonthLabel } = load();
    // الشكل المتخزن
    assert.equal(canonicalMonthLabel('ديسمبر 2026'), 'ديسمبر 2026');
    // أرقام عربية (اللي كانت بترجع صفر في الاستعلامات)
    assert.equal(canonicalMonthLabel('ديسمبر ٢٠٢٦'), 'ديسمبر 2026');
    assert.equal(canonicalMonthLabel('نوفمبر ٢٠٢٦'), 'نوفمبر 2026');
    // أرقام فارسية
    assert.equal(canonicalMonthLabel('ديسمبر ۲۰۲۶'), 'ديسمبر 2026');
    // مسافات زيادة
    assert.equal(canonicalMonthLabel('  ديسمبر   2026 '), 'ديسمبر 2026');
    // صيغة ISO (زي owner_payment_reports.month)
    assert.equal(canonicalMonthLabel('2026-12'), 'ديسمبر 2026');
    assert.equal(canonicalMonthLabel('2026-12-01'), 'ديسمبر 2026');
    assert.equal(canonicalMonthLabel('2026-11'), 'نوفمبر 2026');
    // تشكيل الهمزة
    assert.equal(canonicalMonthLabel('إبريل 2026'), 'أبريل 2026');
});

test('الشهر غير المفهوم بيرجع فاضي بدل ما يتخزن زي ما هو', () => {
    const { canonicalMonthLabel } = load();
    assert.equal(canonicalMonthLabel(''), '');
    assert.equal(canonicalMonthLabel(null), '');
    assert.equal(canonicalMonthLabel('ديسمبر'), '');
    assert.equal(canonicalMonthLabel('13-2026'), '');
    assert.equal(canonicalMonthLabel('2026-13'), '');
    assert.equal(canonicalMonthLabel('كانون الأول 2026'), '');
    assert.equal(canonicalMonthLabel('ديسمبر 26'), '');
});

test('التحويل ذهاب وعودة بين المفتاح والشكل المتخزن', () => {
    const { canonicalMonthLabel, monthLabelToKey, monthKeyToLabel } = load();
    for (const key of ['2026-10', '2026-11', '2026-12']) {
        const label = monthKeyToLabel(key);
        assert.equal(canonicalMonthLabel(label), label);
        assert.equal(monthLabelToKey(label).slice(0, 7), key);
    }
});

test('حفظ الشهر بيستخدم التطبيع، وتصفية التقارير بتقارن بالشكل المتخزن', () => {
    const supabase = fs.readFileSync(path.join(__dirname, '..', 'js', 'supabase.js'), 'utf8');
    const backup = fs.readFileSync(path.join(__dirname, '..', 'js', 'backup.js'), 'utf8');
    // مسار الحفظ بيمر على التطبيع وبيرفض الشهر غير المفهوم
    assert.match(supabase, /month: canonicalMonthLabel\(i\.month\)/);
    assert.match(supabase, /month: canonicalMonthLabel\(e\.month\)/);
    assert.match(supabase, /const badMonthRow = \(state\.income \|\| \[\]\)\.find\(row => !canonicalMonthLabel\(row\.month\)\)/);
    // استيراد النسخة الاحتياطية بيستخدم نفس الدالة المشتركة بدل قايمة شهور خاصة
    assert.match(backup, /const monthKeyFromLabel = value => \{[\s\S]{0,200}canonicalMonthLabel\(value\)/);
    assert.doesNotMatch(backup, /const monthIndex = \['يناير'/);
});
