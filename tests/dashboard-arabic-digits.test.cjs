const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('audit log, notice board and notifications render stored text with Arabic-Indic digits', () => {
    const render = read('js/render.js');
    const access = read('js/access.js');
    // التفاصيل بتتحوّل لعربي بعد شيل كود الدفعة الداخلي (tests/batch-code-display.test.cjs).
    assert.match(render, /esc\(auditDetailsForDisplay\(entry\.details\)\)/);
    assert.match(render, /esc\(toArabicDigits\(entry\.action\)\)/);
    assert.match(render, /esc\(toArabicDigits\(n\.text\)\)/);
    assert.equal((access.match(/esc\(toArabicDigits\(notification\.(title|body)\)\)/g) || []).length, 4);
});

test('an apartment tile and its sheet show their figures with Arabic-Indic digits', () => {
    const render = read('js/render.js');
    assert.match(render, /<span class="apt-tile-amount ds-amount ds-amount--sm\$\{amount > 0 \? '' : ' is-paid'\}">\$\{shownAmount > 0/);
    assert.match(render, /\$\{fmtNum\(shownAmount\)\} ج\.م/, 'a paid tile shows its amount in Arabic-Indic digits too');
    assert.match(render, /<div class="sheet-figure"><span>المتأخرات<\/span><strong class="ds-amount ds-amount--sm \$\{debt\.totalDebt > 0 \? 'is-danger' : ''\}">\$\{fmtNum\(debt\.totalDebt\) === '٠' \? '<span class="fig-zero">٠<\/span>' : fmtNum\(debt\.totalDebt\)\}\\u00a0ج\.م<\/strong>/);
    // «الاشتراك» في الشيت نفس سعر الترويسة: الساري في الشهر الحالي، وبـ«ج.م».
    assert.match(render, /<span>الاشتراك<\/span><strong class="ds-amount ds-amount--sm">\$\{fmtNum\(sheetSubscription\)\}\\u00a0ج\.م<\/strong>/);
});

test('collection progress track follows the theme and the fill takes the status colour', () => {
    const html = read('src/partials/main-tabs.html');
    const css = read('css/style.css');
    const render = read('js/render.js');
    assert.doesNotMatch(html, /bg-slate-800 overflow-hidden" role="progressbar"/);
    assert.match(html, /class="[^"]*dashboard-progress-track[^"]*"[^>]*role="progressbar"/);
    assert.match(css, /\.dashboard-progress-track \{ background: color-mix\(in srgb, var\(--text-muted\)/);
    assert.match(css, /\.dashboard-progress-fill\[data-tone="success"\] \{ background: var\(--state-success\)/);
    assert.match(render, /setAttribute\('data-tone', collectionRate >= 80 \? 'success' : collectionRate >= 50 \? 'warning' : 'danger'\)/);
});
