// إشعار الموبايل: أرقام عربي-هندية وقت الإرسال، والنص المخزّن ما يتغيّرش (16 ديسمبر 2026)
//
// العيب: جسم الإشعار بيتكتب في الداتابيز بأرقام لاتينية («… بمبلغ 275.00 ج.م عن ديسمبر 2026»)،
// والتحويل لعربي-هندي بيحصل وقت العرض جوه التطبيق بس (toArabicDigits في js/access.js).
// دالة send-push كانت بتاخد record.body زي ما هو، فالإشعار اللي بيظهر على شاشة الموبايل
// بيطلع بأرقام لاتينية.
//
// التصميم: التحويل جوه send-push وقت بناء الرسالة. النص المخزّن يفضل canonical، فمفيش
// تغيير في الداتابيز ولا في أي مقارنة أو dedupe (المفاتيح كلها على المعرّفات مش على النص).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'supabase/functions/send-push/index.ts'), 'utf8');

function extractFunction(name) {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `مش لاقي ${name}`);
    let depth = 0;
    for (let i = source.indexOf('{', start); i < source.length; i += 1) {
        if (source[i] === '{') depth += 1;
        if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error(name);
}

test('الدالة بتحوّل الأرقام لعربي-هندي وبتسيب الحروف زي ما هي', () => {
    const sandbox = {};
    // نشيل تعريفات النوع (TypeScript) عشان نقدر نشغّل نفس الجسم في node.
    const plain = extractFunction('toArabicDigits').replace(/:\s*string/g, '');
    vm.runInNewContext(plain + '\nthis.convert = toArabicDigits;', sandbox);
    assert.equal(sandbox.convert('شقة 971 بمبلغ 275.00 ج.م عن ديسمبر 2026'), 'شقة ٩٧١ بمبلغ ٢٧٥.٠٠ ج.م عن ديسمبر ٢٠٢٦');
    assert.equal(sandbox.convert('بلاغ واحد بانتظار قرارك'), 'بلاغ واحد بانتظار قرارك');
    assert.equal(sandbox.convert('12/2026'), '١٢/٢٠٢٦');
});

test('العنوان والجسم بيتبعتوا بعد التحويل', () => {
    assert.match(source, /title: toArabicDigits\(String\(record\.title \|\| 'منزل'\)\.slice\(0, 120\)\)/);
    assert.match(source, /body: toArabicDigits\(String\(record\.body \|\| ''\)\.slice\(0, 300\)\)/);
});

test('النص المخزّن ما بيتغيّرش: مفيش كتابة على record.body', () => {
    assert.doesNotMatch(source, /record\.body\s*=/);
    assert.doesNotMatch(source, /record\.title\s*=/);
});

test('مفيش مقارنة أو مفتاح على نص الإشعار', () => {
    // المفتاح الوحيد في المسار هو معرّف الإشعار، والتكرار بيتحسم في الداتابيز بـdedupe_key.
    assert.match(source, /Topic: notificationId\.replace\(\/-\/g, ''\)\.slice\(0, 32\)/);
    assert.doesNotMatch(source, /body\s*===|===\s*record\.body|record\.body\s*\.\s*(includes|startsWith|match)/);
});
