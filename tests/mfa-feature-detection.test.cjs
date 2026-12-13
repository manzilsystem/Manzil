// كشف وجود ميزة التحقق بخطوتين (13 ديسمبر 2026)
//
// الهجرة بتاعة الـMFA مؤجلة بقرار محمد، فدوالها مش موجودة على الإنتاج. قبل الإصلاح
// كانت شاشة الإعدادات ← «الأمان» بتفتح وتقول «تعذر قراءة حالة التحقق بخطوتين».
// دلوقتي: لو قراءة الحالة فشلت، القسم كله (الكارت + عنصر التنقل + اللوحة) بيتخفي،
// ومحدش بيتطلب منه تحقق بخطوتين.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const mfa = () => read('js', 'mfa.js');

test('فشل قراءة الحالة بيخفي قسم الأمان بدل ما يعرض رسالة خطأ', () => {
    const source = mfa();
    assert.match(source, /function mfaHideSecurityUi\(\)/);
    const body = source.slice(source.indexOf('async function renderSettings'));
    const catchBlock = body.slice(body.indexOf('} catch {'), body.indexOf('} catch {') + 200);
    assert.match(catchBlock, /mfaHideSecurityUi\(\)/);
    assert.doesNotMatch(catchBlock, /تعذر قراءة حالة التحقق بخطوتين/);
});

test('الإخفاء بيغطي الكارت وعنصر التنقل واللوحة', () => {
    const source = mfa();
    const fn = source.slice(source.indexOf('function mfaHideSecurityUi'), source.indexOf('async function renderSettings'));
    assert.match(fn, /getElementById\('settings-tab-security'\)/);
    assert.match(fn, /settings-nav-item\[data-settings-nav="security"\]/);
    assert.match(fn, /getElementById\('settings-panel-security'\)/);
    assert.match(fn, /classList\.add\('hidden'\)/);
});

test('الدخول مفتوح لما الميزة مش موجودة (fail-open)', () => {
    const source = mfa();
    const requireFn = source.slice(source.indexOf('async require()'), source.indexOf('status: () => mfaRpc'));
    assert.match(requireFn, /catch \{\s*\n\s*return true;/);
});

test('اختبار المتصفح بيتوقع ١١ كارت في البيئة اللي مفيهاش MFA', () => {
    const spec = read('e2e', 'settings.spec.js');
    assert.match(spec, /toHaveCount\(11\)/);
});
