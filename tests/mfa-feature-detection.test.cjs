// كشف وجود ميزة التحقق بخطوتين (13 ديسمبر 2026)
//
// الهجرة بتاعة الـMFA مؤجلة بقرار محمد، فدوالها مش موجودة على الإنتاج. قبل الإصلاح
// كانت شاشة الإعدادات ← «الأمان» بتفتح وتقول «تعذر قراءة حالة التحقق بخطوتين»،
// وبعدين ظهر إن الكارت كان بيفضل في الـDOM فبيتحسب ١٢ بدل ١١.
//
// دلوقتي: أول ما الإعدادات تتفتح بنسأل السيرفر مرة واحدة. لو الدالة مش موجودة،
// الكارت وعنصر التنقل واللوحة بيتشالوا من الـDOM خالص.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const mfa = () => read('js', 'mfa.js');

test('الإخفاء بيشيل العناصر من الـDOM (remove) مش hidden', () => {
    const source = mfa();
    const fn = source.slice(source.indexOf('function mfaHideSecurityUi'), source.indexOf('let mfaFeatureState'));
    assert.match(fn, /getElementById\('settings-tab-security'\)[\s\S]{0,80}\.remove\(\)/);
    assert.match(fn, /settings-nav-item\[data-settings-nav="security"\][\s\S]{0,80}\.remove\(\)/);
    assert.match(fn, /getElementById\('settings-panel-security'\)[\s\S]{0,80}\.remove\(\)/);
    assert.doesNotMatch(fn, /classList\.add\('hidden'\)/);
});

test('الكشف بيتم مرة واحدة وبيتخزن', () => {
    const source = mfa();
    assert.match(source, /let mfaFeatureState = null;/);
    const fn = source.slice(source.indexOf('async function mfaFeatureAvailable'), source.indexOf('async function renderSettings'));
    assert.match(fn, /if \(mfaFeatureState !== null\) return mfaFeatureState;/);
    assert.match(fn, /catch \{\s*\n\s*mfaFeatureState = false;\s*\n\s*mfaHideSecurityUi\(\);/);
});

test('فتح الإعدادات بينادي الكشف قبل العرض', () => {
    const settings = read('js', 'settings.js');
    const open = settings.slice(settings.indexOf('function openSettingsModal'));
    const head = open.slice(0, 400);
    assert.match(head, /window\.manzilMfa\?\.detect\?\.\(\)/);
    // والكشف متاح على الواجهة اللي mfa.js بيصدّرها
    assert.match(mfa(), /detect: \(\) => mfaFeatureAvailable\(\)/);
});

test('رسم قسم الأمان بيحترم نتيجة الكشف', () => {
    const source = mfa();
    const render = source.slice(source.indexOf('async function renderSettings'));
    assert.match(render.slice(0, 300), /if \(!\(await mfaFeatureAvailable\(\)\)\) return;/);
});

test('الدخول مفتوح لما الميزة مش موجودة (fail-open)', () => {
    const source = mfa();
    const requireFn = source.slice(source.indexOf('async require()'), source.indexOf('status: () => mfaRpc'));
    assert.match(requireFn, /catch \{\s*\n\s*return true;/);
});

test('اختبار المتصفح بيتوقع ١٢ كارت في البيئة اللي مفيهاش MFA', () => {
    const spec = read('e2e', 'settings.spec.js');
    assert.match(spec, /toHaveCount\(12\)/);
});
