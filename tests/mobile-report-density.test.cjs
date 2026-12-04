const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('the annual summary table starts collapsed on phones so the first screen stays short', () => {
    const summary = read('js/reports/extended/reports-annual-summary.js');
    assert.match(summary, /collapsed: typeof isReportPhoneView === 'function' && isReportPhoneView\(\)/);
    // البيانات ما بتتشالش: نفس الجدول بيتعرض مطويًا وبيفتح بزرار القسم.
    assert.match(summary, /renderSheetBlock\('السنة شهرًا بشهر'/);
});

test('the purpose and cashbox chips share one line on a 360 phone without shrinking the font', () => {
    const css = read('css/style.css');
    // ١٠٠px + ١٢١px في ٢٢٣px متاحة: حشو أفقي أضيق بيخليهم سطر واحد، والخط فضل على أرضية ١٢px.
    assert.match(css, /#incomeCardsList \.cash-account-tag \{ padding: var\(--space-8\) var\(--space-35\); \}/);
    assert.doesNotMatch(css, /#incomeCardsList \.cash-account-tag \{[^}]*font-size/);
});

test('a collection row labels its apartment number instead of showing two bare numbers', () => {
    const render = read('js/render.js');
    assert.match(render, /class="income-entry-apt[^"]*" title="شقة \$\{esc\(toArabicDigits\(resident\?\.apartmentNumber \|\| '\?'\)\)\}"/);
    assert.match(render, /class="income-entry-index/);
    const css = read('css/style.css');
    assert.match(css, /@media \(max-width: 430px\) \{\s*#incomeCardsList \.income-entry-index \{ display: none; \}/);
});
