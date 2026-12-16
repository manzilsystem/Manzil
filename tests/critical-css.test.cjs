const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const indexHtml = read('index.html');
const template = read('src/index.template.html');
const critical = read('css/style-critical.css');
const prefs = read('js/ui-prefs.js');

test('the critical stylesheet is generated, self-contained and small enough to pay for itself', () => {
    const size = Buffer.byteLength(critical, 'utf8');
    assert.ok(size > 0, 'css/style-critical.css is empty: run npm run build:index');
    // السقف اتوسّع من 60,000 لـ100,000 بعد ما الملف الحرج بقى يجمع قواعد شاشة الدخول من
    // ds-tokens + ds-components + login.css + style.css بدل style.css لوحده (49,127 ← 63,805 بايت)
    // مقابل توفير ٣ طلبات حاجبة، والمحصلة −218 مللي على أول لحظة كتابة (2,246 ← 2,028، ٣ تشغيلات).
    // السقف حارس ضد الانزلاق، مش ضد تحسين مقاس ومثبت.
    assert.ok(size < 100000, `css/style-critical.css is ${size} bytes, too big to be worth inlining`);
    assert.ok(!/@import/i.test(critical), 'the critical file must not pull in another stylesheet');
    // url() مسموح لصورة خلفية شاشة الدخول، بشرط إن الملف موجود فعلاً: رابط مكسور بيسيب فراغ.
    for (const match of critical.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) {
        const ref = match[1].trim();
        if (/^(data:|https?:)/i.test(ref)) continue;
        const candidates = [path.join(root, 'css', ref), path.join(root, ref), path.join(root, 'icons', path.basename(ref)), path.join(root, 'fonts', path.basename(ref))];
        assert.ok(candidates.some(candidate => fs.existsSync(candidate)), `the critical file references a missing asset: ${ref}`);
    }
});

test('the critical rules travel inside the document, not as one more request', () => {
    assert.ok(template.includes('<!-- @critical-css -->'), 'the template must keep the inline slot');
    assert.ok(!indexHtml.includes('href="css/style-critical.css'), 'the built page must not link the critical file');
    const styleStart = indexHtml.indexOf('<style>');
    assert.ok(styleStart !== -1, 'the built page must carry an inline style block');
    const inline = indexHtml.slice(styleStart, indexHtml.indexOf('</style>', styleStart));
    const probe = critical.trim().split('\n').find(line => line.includes('{')) || '';
    assert.ok(probe.length > 10 && inline.includes(probe.trim()), 'the inline block must be the generated critical CSS');
    assert.ok(indexHtml.indexOf('<style>') < indexHtml.indexOf('href="css/style.css'), 'the inline block must come before the full stylesheet');
});

test('the full stylesheet loads after the critical one, deferred by media until JS swaps it', () => {
    const fullAt = indexHtml.indexOf('href="css/style.css');
    assert.ok(fullAt !== -1, 'the full stylesheet must still be linked');
    const fullTag = indexHtml.slice(fullAt, indexHtml.indexOf('>', fullAt));
    assert.ok(/media="print"/.test(fullTag), 'the full stylesheet must start as media="print"');
    assert.ok(/data-defer-media/.test(fullTag), 'the full stylesheet needs the swap hook');
    assert.ok(/<noscript><link rel="stylesheet" href="css\/style\.css/.test(indexHtml), 'no-JS visitors need the full stylesheet');
});

test('a swap failure still applies the stylesheet, so a broken load cannot leave the app unstyled', () => {
    assert.ok(/function applyDeferredStylesheets/.test(prefs), 'ui-prefs.js must own the swap');
    assert.ok(/querySelectorAll\('link\[data-defer-media\]'\)/.test(prefs), 'the swap must target the deferral hook');
    assert.ok(/addEventListener\('error', apply\)/.test(prefs), 'a failed stylesheet must still be applied');
    assert.ok(/link\.media = 'all'/.test(prefs), 'the swap must set media to all');
});

test('the critical file carries the sign-in screen only, never another modal', () => {
    // العيب اللي دخل مرة: قواعد مودالات مخفية (التحصيل/الساكن/المصروفات) اتجمعت في الملف الحرج
    // فغيّرت الشلال على الشاشات الداخلية وزر «رجوع» اتحرك ٥٥ بكسل. الحارس ده يمنع رجوعه.
    const otherModal = /#(residentModal|incomeModal|incomeEditModal|expenseModal|subscriptionRateModal)\b/;
    assert.ok(!otherModal.test(critical), 'the critical file must not carry rules for app modals: ' + (critical.match(otherModal) || [''])[0]);
    // :root واحد بس (التوكنز)، ولو زاد يبقى اتجمّع أكتر من مصدر بالغلط.
    const roots = critical.match(/(^|[},])\s*:root\s*\{/g) || [];
    assert.ok(roots.length <= 2, 'unexpected extra :root blocks in the critical file: ' + roots.length);
});
