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
    assert.ok(size < 60000, `css/style-critical.css is ${size} bytes, too close to style.css to be worth a round trip`);
    assert.ok(!/@import/i.test(critical), 'the critical file must not pull in another stylesheet');
    assert.ok(!/url\(/i.test(critical), 'the critical file must not add image or font requests');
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
