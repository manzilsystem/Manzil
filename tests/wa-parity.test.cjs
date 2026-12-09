const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const digitHelpers = require('./helpers/digits.cjs');
const { run } = require('./helpers/wa-parity-harness.cjs');

const root = path.join(__dirname, '..');
const snapshot = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'wa-main-snapshot.json'), 'utf8'));

test('WhatsApp builders and the notice template match the pinned text byte for byte', () => {
    const out = run(fs.readFileSync(path.join(root, 'js/notices.js'), 'utf8'), {
        appNow: () => new Date(),
        appDayKey: (now = new Date()) => now.toISOString().slice(0, 10),
        fmtNum: digitHelpers.fmtNumDisplay,
        fmtNumRaw: digitHelpers.fmtNumRaw,
        fmtNumMessage: digitHelpers.fmtNumMessage,
        formatOverdueDuration: digitHelpers.formatOverdueDuration,
        incomeReceiptReference: digitHelpers.incomeReceiptReference,
        toArabicDigitsMessage: digitHelpers.toArabicDigitsMessage,
        formatApartmentLabelMessage: digitHelpers.formatApartmentLabelMessage,
        displayMonth: digitHelpers.displayMonth
    });
    assert.deepEqual(out, snapshot);
});

test('the other wa.me builders carry Arabic-Indic digits and never rewrite user text', () => {
    for (const file of ['js/access.js', 'js/crud.js', 'js/notices.js']) {
        const source = fs.readFileSync(path.join(root, file), 'utf8');
        source.split('\n').forEach((line, index) => {
            if (line.includes('wa.me/')) assert.ok(!line.includes('toLatinDigits('), `${file}:${index + 1} rewrites message text`);
        });
    }
    const access = fs.readFileSync(path.join(root, 'js/access.js'), 'utf8');
    assert.match(access, /fmtNumMessage\(amount\) \+ ' ج\.م'/);
    const notices = fs.readFileSync(path.join(root, 'js/notices.js'), 'utf8');
    // A message that leaves the app reads in Arabic-Indic digits, so the raw formatter has no place here.
    assert.doesNotMatch(notices, /fmtNumRaw\(/, 'notices.js builds messages for residents: use fmtNumMessage');
    assert.doesNotMatch(access, /fmtNumRaw\(/, 'access.js builds messages for owners: use fmtNumMessage');
    const display = notices.split('\n').filter(line => /fmtNum\(/.test(line));
    // fmtNum stays the on-screen formatter; message text goes through fmtNumMessage instead.
    for (const line of display) assert.match(line, /textContent|innerHTML|insertAdjacentHTML|parts\.push|' \+ |\? \(pending|text-/, line);
});
