// شاشة الدخول ما تعرضش نص خطأ خام من القاعدة (14 ديسمبر 2026).
//
// الحادثة: تحميل البيانات بعد الدخول اتنفذ من غير جلسة، والقراءة بالـanon على
// audit_logs بترجع «permission denied for table audit_logs»، والنص الخام ده ظهر
// للمستخدم على شاشة الدخول. القاعدة: الشاشة بتشوف رسالة عربية واحدة مفهومة،
// والتفاصيل الخام تروح الكونسول بس.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = () => fs.readFileSync(path.join(__dirname, '..', 'js', 'supabase.js'), 'utf8');

test('مفيش عرض لنص الخطأ الخام في أي مسار تحميل بعد الدخول', () => {
    const js = source();
    assert.doesNotMatch(js, /showSupabaseError\(loadError\?\.message/);
    assert.doesNotMatch(js, /loadError\?\.message \|\|/);
});

test('الرسالة اللي بتظهر للمستخدم ثابتة ومفهومة', () => {
    const js = source();
    assert.match(js, /const AUTH_LOAD_FAILED_MESSAGE = 'تعذر تحميل بيانات المبنى\. اتأكد من الاتصال وحاول تدخل تاني\.';/);
    assert.match(js, /const AUTH_LOAD_OFFLINE_MESSAGE = 'تعذر الاتصال بالإنترنت\. اتأكد من الشبكة وحاول تاني\.';/);
});

test('كل مسارات الإقلاع والدخول بتستخدم المترجم، والتفاصيل في الكونسول', () => {
    const js = source();
    // المساران المباشران بقوا بيفضّلوا رسالة الحالة المقصودة قبل المترجم.
    const direct = js.match(/showSupabaseError\(userFacingLoadMessage\(loadError\) \|\| authLoadFailureMessage\(loadError\)\)/g) || [];
    assert.equal(direct.length, 2, 'مسار onAuthStateChange ومسار الإقلاع');
    // مسار إرسال الدخول بيفضّل رسالة الحالة المقصودة (حساب مجمّد/مرفوض)، وبيرجع للمترجم لأي خطأ تاني.
    assert.match(js, /userFacingLoadMessage\(loadError\) \|\| authLoadFailureMessage\(loadError\)/, 'ومسار إرسال الدخول');
    assert.match(js, /console\.error\('Manzil: تعذر تحميل البيانات بعد الدخول', loadError\)/);
});

test('رسالة «الجهاز أوفلاين» بتتقدّم على الرسالة العامة', () => {
    const js = source();
    const helper = js.slice(js.indexOf('function authLoadFailureMessage'), js.indexOf('const LOGIN_MODE_STORAGE_KEY'));
    assert.match(helper, /isBrowserOffline\(\)/);
    assert.match(helper, /return AUTH_LOAD_OFFLINE_MESSAGE;/);
    assert.match(helper, /return AUTH_LOAD_FAILED_MESSAGE;/);
});

test('مفيش نص تقني إنجليزي في رسائل شاشة الدخول', () => {
    const js = source();
    assert.doesNotMatch(js, /showSupabaseError\(['"][^'"]*permission denied/);
    assert.doesNotMatch(js, /showSupabaseError\(['"][^'"]*(row-level security|violates|syntax error|relation ")/i);
});
