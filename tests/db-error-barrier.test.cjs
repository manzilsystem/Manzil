// أي خطأ قاعدة بيانات بيتحول لرسالة عربية قبل ما يوصل للمستخدم (14 ديسمبر 2026).
//
// محمد شاف «permission denied for table income» على شاشة الدخول، وقبلها
// «permission denied for table audit_logs». النص الخام مش رسالة: مابيقولوش يعمل
// إيه وبيكشف شكل النظام. القاعدة: النص الخام في الكونسول، والشاشة عربي.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

function loadTranslator() {
    const logged = [];
    const sandbox = {
        console: { error: (...args) => logged.push(args.join(' ')), log() {}, warn() {} },
        document: { getElementById: () => null, body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } } },
        window: {},
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        setTimeout: () => 0, clearTimeout() {},
        isBrowserOffline: () => false,
    };
    const source = read('js', 'state.js');
    const api = vm.runInNewContext(
        `${source}\n({ manzilUserError, isRawDatabaseError, toast })`,
        sandbox,
        { filename: 'js/state.js' }
    );
    return { api, logged };
}

test('نص قاعدة خام مابيوصلش للمستخدم — بيتحول لرسالة عربية', () => {
    const { api, logged } = loadTranslator();
    const raw = [
        'permission denied for table income',
        'permission denied for table audit_logs',
        'new row violates row-level security policy for table "residents"',
        'duplicate key value violates unique constraint "income_pkey"',
        'relation "public.foo" does not exist',
        'invalid input syntax for type uuid: "abc"',
        'JWT expired',
        'PGRST301',
    ];
    for (const message of raw) {
        const shown = api.manzilUserError(message);
        assert.doesNotMatch(shown, /permission denied|violates|relation "|JWT|PGRST|syntax/i, message);
        assert.match(shown, /[\u0600-\u06FF]/, message + ' → لازم رسالة عربية');
    }
    assert.ok(logged.length >= raw.length, 'النص الخام بيتسجل في الكونسول');
    assert.ok(logged.some(line => line.includes('permission denied for table income')), 'اللوج فيه النص الأصلي');
});

test('الرسالة العربية العادية بتعدي زي ما هي', () => {
    const { api } = loadTranslator();
    const arabic = 'الدفعة اتسجلت والرصيد اتحدّث.';
    assert.equal(api.manzilUserError(arabic), arabic);
    assert.equal(api.manzilUserError(''), 'حصل خطأ غير متوقع. حاول تاني، ولو اتكرر ابعتلنا وقت الحادثة.');
});

test('toast بيترجم أخطاء القاعدة قبل العرض', () => {
    const source = read('js', 'state.js');
    const toastBody = source.slice(source.indexOf('function toast('), source.indexOf('function toast(') + 400);
    assert.match(toastBody, /if \(type === 'error'\) msg = manzilUserError\(msg\);/);
    const { api } = loadTranslator();
    assert.equal(api.isRawDatabaseError('permission denied for table income'), true);
    assert.equal(api.isRawDatabaseError('تم الحفظ بنجاح'), false);
});

test('شاشة الدخول بتعرض الرسالة المترجمة', () => {
    const source = read('js', 'supabase.js');
    const body = source.slice(source.indexOf('function showSupabaseError('), source.indexOf('function showSupabaseError(') + 300);
    assert.match(body, /manzilUserError\(message\)/);
    assert.doesNotMatch(body, /setAuthModal\(true, message\);/);
});
