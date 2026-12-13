'use strict';

// شعار «للاطلاع فقط» في بوابة المالك: على الشاشات الواسعة (≥1024) كان بيطلع مرتين
// على نفس السطر — نسخة جوه .ow-head-main (access.js) ونسخة في .ow-head-side.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const css = read('css/style.css');
const access = read('js/access.js');

test('access.js بيرسم شعار «للاطلاع فقط» مرة في الهيدر لما الشاشة واسعة', () => {
    assert.match(access, /const widePortal = typeof window !== 'undefined'[\s\S]*?OWNER_WIDE_QUERY/);
    assert.match(access, /widePortal \? '<p class="ow-readonly">/, 'نسخة الشاشة الواسعة مش موجودة');
    assert.match(access, /<p class="ow-readonly">/, 'نسخة الهيدر الأساسية مش موجودة');
});

test('CSS بيخفي نسخة ow-head-side جوه بلوك 1024px فالشعار يبقى واحد', () => {
    const hide = '.ow-head-side .ow-readonly { display: none; }';
    const hideIndex = css.indexOf(hide);
    assert.ok(hideIndex > 0, 'مفيش قاعدة إخفاء للتكرار');
    const mediaStart = css.lastIndexOf('@media', hideIndex);
    const mediaHead = css.slice(mediaStart, css.indexOf('{', mediaStart) + 1);
    assert.match(mediaHead, /min-width: 1024px/, 'القاعدة مش جوه بلوك الواسع');
    const sideStart = css.indexOf('.ow-head-side { flex: 0 0 auto;');
    assert.ok(sideStart > 0 && hideIndex > sideStart, 'القاعدة مش بعد قاعدة ow-head-side');
});

test('القاعدة ما بتخفيش الشعار على الموبايل (بره بلوك 1024)', () => {
    const hide = '.ow-head-side .ow-readonly { display: none; }';
    const hideIndex = css.indexOf(hide);
    const mediaStart = css.lastIndexOf('@media', hideIndex);
    assert.ok(mediaStart > 0 && css.slice(mediaStart, css.indexOf('{', mediaStart)).includes('1024'), 'القاعدة موجودة بره بلوك الواسع');
});
