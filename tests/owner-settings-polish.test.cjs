'use strict';

// تنضيف مودال إعدادات المالك: × شريط التثبيت، توزيع صف الإشعارات، عرض الأزرار،
// ونص ملخص «بلاغات الدفع» اللي لازم يطابق حالة البلاغ.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const css = read('css/style.css');
const reportSource = read('js/owner-payment-report.js');

test('× إخفاء شريط التثبيت ملاصق للنص (مفيش فجوة، ومساحة اللمس زي ما هي)', () => {
    assert.match(css, /\.ow-install \{[^}]*gap: var\(--space-none\)/);
    assert.match(css, /\.ow-install \.ow-chip-x \{[^}]*justify-content: flex-start/);
    assert.match(css, /\.ow-chip-x \{[^}]*min-width: 2\.75rem/, 'مساحة اللمس 44px اتحذفت');
});

test('صف الإشعارات بيتوزّع على الطرفين: النص يمين والسويتش شمال', () => {
    assert.match(css, /\.ow-settings-controls \{[^}]*justify-content: space-between/);
    assert.match(css, /\.ow-settings-controls \.ow-install \{[^}]*flex-basis: 100%/, 'شريط التثبيت لازم ياخد سطر لوحده');
});

test('أزرار المودال على قاعدة واحدة: «تغيير الرقم السري» بعرض الكارت زي «تم»', () => {
    assert.match(css, /\.ow-account-cta \{[^}]*justify-items: stretch/);
    assert.match(css, /\.ow-account-cta \.ow-btn-main \{ width: 100%; \}/);
    assert.match(css, /\.owner-settings-done \{ width: 100%;/);
});

function loadReportModule() {
    const arabicCount = (n, forms) => {
        const count = Number(n) || 0;
        if (count === 0) return forms.zero;
        if (count === 1) return forms.one;
        if (count === 2) return forms.two;
        return String(count) + ' ' + (count <= 10 ? forms.few : forms.many);
    };
    const sandbox = { module: { exports: {} }, console, arabicCount, fmtNum: n => String(n) };
    sandbox.globalThis = sandbox;
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(reportSource, sandbox);
    return sandbox.module.exports;
}

test('ملخص بلاغات الدفع بيطابق حالة البلاغ', () => {
    const { ownerPaymentReportsSummary } = loadReportModule();
    assert.equal(ownerPaymentReportsSummary([{ status: 'rejected' }]), 'بلاغ واحد · اترفض');
    assert.equal(ownerPaymentReportsSummary([{ status: 'accepted' }]), 'بلاغ واحد · اتقبل');
    assert.equal(ownerPaymentReportsSummary([{ status: 'pending' }]), 'بلاغ واحد بانتظار المراجعة');
    assert.equal(ownerPaymentReportsSummary([{ status: 'accepted' }, { status: 'rejected' }]), 'بلاغين · اتحسموا');
    assert.equal(ownerPaymentReportsSummary([{ status: 'rejected' }, { status: 'rejected' }, { status: 'rejected' }]), '3 بلاغات · اترفضت');
    assert.equal(ownerPaymentReportsSummary([]), 'مفيش بلاغات لسه');
});

test('القسم بيستخدم الملخص الجديد بدل «اتحسم» الثابتة', () => {
    assert.match(reportSource, /const summary = ownerPaymentReportsSummary\(reports\);/);
    assert.ok(!/one: 'بلاغ واحد · اتحسم'/.test(reportSource), 'النص القديم لسه موجود');
});
