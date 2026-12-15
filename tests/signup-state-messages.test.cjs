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
    assert.match(supabase, /userFacingMessage = loadError && \/\*\* @type \{any\} \*\/ \(loadError\)\.userMessage \? String\(loadError\.message \|\| ''\) : ''/);
    assert.match(supabase, /userFacingMessage \|\| authLoadFailureMessage\(loadError\)/);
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
