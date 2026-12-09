const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const html = fs.readFileSync('index.html', 'utf8');

test('the priority numbers stay readable on a phone: full-width balance, then two half cards', () => {
    assert.match(html, /class="dashboard-kpis grid grid-cols-2 lg:grid-cols-4 gap-3"/);
    assert.match(html, /id="dashBalanceCard" class="dash-hero dash-balance app-card rounded-3xl border col-span-2 lg:col-span-1"/);
    assert.match(html, /id="dashIncomeCard" class="dash-hero app-card rounded-3xl border"/);
    assert.match(html, /id="dashArrearsCard" class="dash-hero app-card rounded-3xl border"/);
});

test('the answer rows keep every number in one line each on a phone', () => {
    assert.match(html, /id="duesSummaryLabel">المسدد <b id="duesPaidDisplay">/);
    assert.match(html, /id="duesOutstandingDisplay"/);
    assert.match(html, /id="collectionRateDisplay"/);
    assert.match(html, /id="dashPaidCount"/);
    assert.match(html, /id="dashUnpaidCount"/);
});

test('dashboard informational text keeps a 12px floor on every screen size', () => {
    const css = fs.readFileSync('css/style.css', 'utf8');
    for (const selector of ['.dash-hero-sub', '.dash-row-sub', '.dash-op-meta', '.dash-detail-meta']) {
        const rule = css.match(new RegExp(`\\${selector} \\{[^}]*font-size: var\\(--font-(\\d+)\\)`));
        assert.ok(rule, `${selector} font-size must come from a token`);
        assert.ok(Number(rule[1]) >= 75, `${selector} must not fall below 12px (--font-75)`);
    }
});
