const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const digitHelpers = require('./helpers/digits.cjs');
const { run } = require('./helpers/wa-parity-harness.cjs');

const root = path.join(__dirname, '..');
const snapshot = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'wa-main-snapshot.json'), 'utf8'));

test('WhatsApp builders and the notice template match main byte for byte, with the display fmtNum active', () => {
    const out = run(fs.readFileSync(path.join(root, 'js/notices.js'), 'utf8'), {
        appNow: () => new Date(),
        appDayKey: (now = new Date()) => now.toISOString().slice(0, 10),
        fmtNum: digitHelpers.fmtNumDisplay,
        fmtNumRaw: digitHelpers.fmtNumRaw,
        displayMonth: digitHelpers.displayMonth
    });
    assert.deepEqual(out, snapshot);
});

test('the other wa.me builders and the PIN message build text with raw formatters and never rewrite user text', () => {
    for (const file of ['js/access.js', 'js/crud.js', 'js/notices.js']) {
        const source = fs.readFileSync(path.join(root, file), 'utf8');
        source.split('\n').forEach((line, index) => {
            if (line.includes('wa.me/')) assert.ok(!line.includes('toLatinDigits('), `${file}:${index + 1} rewrites message text`);
        });
    }
    const access = fs.readFileSync(path.join(root, 'js/access.js'), 'utf8');
    assert.match(access, /' ' \+ fmtNumRaw\(amount\) \+ ' ج\.م'/);
    const notices = fs.readFileSync(path.join(root, 'js/notices.js'), 'utf8');
    const display = notices.split('\n').filter(line => /fmtNum\(/.test(line));
    // Only on-screen counts may use the display formatter; message and saved text use fmtNumRaw.
    for (const line of display) assert.match(line, /textContent|innerHTML|insertAdjacentHTML|parts\.push|' \+ |\? \(pending|text-/, line);
});
