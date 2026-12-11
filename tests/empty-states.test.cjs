const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const files = {
    crud: read('js/crud.js'),
    signup: read('js/manager-signup.js'),
    notices: read('js/notices.js'),
    access: read('js/access.js')
};

test('empty lists across screens use the shared ds-state component', () => {
    // ملف الشقة: التحصيلات، تغييرات الاشتراك، الإعفاءات
    assert.equal((files.crud.match(/ds-state ds-state--inline/g) || []).length, 3);
    // طلبات التسجيل وقايمة المديرين
    assert.equal((files.signup.match(/ds-state ds-state--inline/g) || []).length, 2);
    // سجل الإشعارات/الملاحظات
    assert.equal((files.notices.match(/ds-state ds-state--inline/g) || []).length, 1);
    // قائمة الجرس، إشعارات المدير، شيت الإشعارات، وحالة «تعذر العثور على حساب الشقة» (جاية من #1505
    // وبتستخدم نفس المكوّن أصلاً، فبقت ٤ بعد الدمج)
    assert.equal((files.access.match(/ds-state ds-state--inline/g) || []).length, 4);
});

test('no screen keeps the old ad-hoc empty-state paragraph', () => {
    for (const [name, source] of Object.entries(files)) {
        for (const match of source.matchAll(/<p class="text-xs text-slate-500 text-center py-\d">([^<]*)</g)) {
            // «جاري التحميل» حالة تحميل مش قائمة فاضية، وسايبينها زي ما هي في البند ده.
            assert.match(match[1], /جاري التحميل/, `${name} still has a one-off empty state: ${match[1]}`);
        }
    }
});

test('the empty-state text keeps its wording and lives in ds-state__text', () => {
    for (const phrase of [
        'لا توجد تحصيلات مسجلة للشقة.',
        'لا توجد تغييرات تاريخية مسجلة.',
        'لا توجد إعفاءات أو تخفيضات أو تسويات مسجلة.'
    ]) {
        assert.ok(files.crud.includes(`<p class="ds-state__text">${phrase}</p>`), phrase);
    }
    assert.ok(files.notices.includes('esc(emptyText)'), 'the notices screen must keep its dynamic empty text');
});

test('loading rows stay loading rows, not empty states', () => {
    // «جاري التحميل» حالة تحميل مش قائمة فاضية، وسايبينها زي ما هي في البند ده.
    assert.match(files.signup, /جاري التحميل/);
    assert.doesNotMatch(files.signup, /ds-state[^>]*>\s*<p class="ds-state__text">جاري التحميل/);
});
