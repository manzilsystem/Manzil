'use strict';

// رسائل حالة التسجيل: الحساب المجمّد والمرفوض لازم يقولوا حالتهما بصراحة،
// والجلسة اللي بترجع من رابط تأكيد الإيميل لازم تفتح التطبيق.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const supabase = read('js/supabase.js');
const signup = read('js/manager-signup.js');

test('حساب مجمّد أو مرفوض بيطلع رسالته هو، مش رسالة الاتصال', () => {
    assert.match(signup, /if \(data\.status === 'frozen'\) return PENDING_ACTIVATION_MESSAGE;/);
    assert.match(signup, /status === 'rejected'/, 'فيه رسالة للحساب المرفوض');
    // الخطأ بيتعلّم كرسالة مقصودة، والـcatch بيفضّله على الرسالة العامة.
    assert.match(supabase, /membershipError\.userMessage = true;/);
    assert.match(supabase, /function userFacingLoadMessage\(loadError\) \{[\s\S]{0,220}userMessage \? String\(loadError\.message \|\| ''\) : ''/);
    assert.match(supabase, /userFacingLoadMessage\(loadError\) \|\| authLoadFailureMessage\(loadError\)/);
});

test('فشل تجهيز الجلسة بعد دخول ناجح ما بيقولش «لم تُنشأ جلسة دخول»', () => {
    const block = supabase.slice(supabase.indexOf('let loaded = await loadState();'), supabase.indexOf('let loaded = await loadState();') + 900);
    assert.ok(block.includes('loaded = await loadState();'), 'فيه محاولة تانية قبل الرسالة');
    assert.ok(!/لم تُنشأ جلسة دخول/.test(block), 'الرسالة القديمة اتشالت من المسار ده');
    assert.ok(block.includes('الدخول نجح لكن تجهيز الجلسة اتأخر'), 'فيه رسالة بتوصف اللي حصل فعلًا');
});

test('جلسة راجعة من رابط تأكيد الإيميل (INITIAL_SESSION) بتفتح التطبيق', () => {
    assert.match(supabase, /event === 'SIGNED_IN' \|\| event === 'INITIAL_SESSION'/, 'INITIAL_SESSION بتشغّل تحميل الجلسة');
});

test('كل مسارات تحميل ما بعد الدخول بتفضّل رسالة الحالة المقصودة', () => {
    const direct = supabase.match(/userFacingLoadMessage\(loadError\) \|\| authLoadFailureMessage\(loadError\)/g) || [];
    assert.ok(direct.length >= 3, 'مسار الدخول + مسار الإقلاع + مسار التحديث، لقينا ' + direct.length);
});

test('إعادة التحميل بتحفظ سبب الفشل عشان رسالة الحساب المجمّد توصل للشاشة', () => {
    // الدالة كانت بتبلّع الخطأ وترجّع false، فالمسار اللي بعدها كان بيقول الرسالة العامة.
    const retry = supabase.slice(supabase.indexOf('async function reloadStateWithCurrentSession'), supabase.indexOf('async function reloadStateWithCurrentSession') + 700);
    assert.ok(retry.includes('lastReloadLoadError = error;'), 'الخطأ بيتحفظ مش بيتجاهل');
    assert.ok(retry.includes('lastReloadLoadError = null;'), 'السبب القديم بيتصفّر قبل كل محاولة');
    assert.ok(/let lastReloadLoadError = null;/.test(supabase), 'السبب معرّف على مستوى الملف');
});

test('مفيش أي مسار تحميل لسه بيقول «تعذر تحميل بيانات المبنى» كنص ثابت', () => {
    // المسارين اللي كانوا بيعرضوا الرسالة العامة قبل أي رسالة حالة مقصودة.
    assert.ok(!/showSupabaseError\('تعذر تحميل بيانات المبنى/.test(supabase), 'مسار الدخول');
    assert.ok(!/setAuthModal\(true, 'تعذر تحميل بيانات المبنى/.test(supabase), 'مسار تغيّر الجلسة');
    const routed = supabase.match(/userFacingLoadMessage\(lastReloadLoadError\) \|\| 'تعذر تحميل بيانات المبنى، جرّب تدخل تاني\.'/g) || [];
    assert.equal(routed.length, 2, 'المسارين بيرجعوا لرسالة الحالة المقصودة أولًا، لقينا ' + routed.length);
});
