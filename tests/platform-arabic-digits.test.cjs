const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

// لوحة المنصة بتعرض أرقامها عربي زي باقي التطبيق. الاختبار ده بيحمي القاعدة:
// أي رقم لاتيني في بند متابعة أو في تسمية الشهر = فشل.
globalThis.monthsNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
require(path.join(__dirname, '..', 'js/platform/platform-core.js'));
require(path.join(__dirname, '..', 'js/platform/platform-data.js'));
const { PlatformData } = globalThis;

const LATIN_DIGIT = /[0-9]/;

test('بنود المتابعة ما فيهاش أي رقم لاتيني', () => {
    const building = { id: 'b1', name: 'برج الهدي' };
    const stats = {
        apartments: 22, managers: 1, suspended: 3, arrearsCount: 6,
        worstDays: 41, arrearsTotal: 800, ownersPending: 2,
        ownersWithAccount: 5, ownersWithout: 16
    };
    const items = PlatformData.followupsForBuilding(building, stats);
    assert.ok(items.length >= 4, 'لازم يطلع بنود للمتابعة');
    for (const item of items) {
        for (const field of ['title', 'detail', 'value']) {
            const text = String(item[field] ?? '');
            assert.ok(!LATIN_DIGIT.test(text), `رقم لاتيني في ${field}: ${text}`);
        }
    }
});

test('تسمية الشهر بتطلع بأرقام عربية', () => {
    assert.equal(PlatformData.ar(2026), '٢٠٢٦');
    assert.equal(PlatformData.ar(0), '٠');
});

test('مفتاح الشهر اللي بيتقارن بيه البيانات يفضل لاتيني مهما كان تنسيق العرض', () => {
    // التحصيل بيتحسب بمطابقة income.month («ديسمبر 2026»)، فأي تنسيق عربي هنا
    // بيخلي كل الصفوف ماتطابقش والنتيجة تطلع صفر.
    const label = PlatformData.monthLabelOf(new Date(2026, 11, 11));
    assert.equal(label, 'ديسمبر 2026');
    assert.ok(!/[\u0660-\u0669]/.test(label), 'مفتاح الشهر ممنوع يكون فيه أرقام عربية');
});
