const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const css = fs.readFileSync('css/style.css', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const render = fs.readFileSync('js/render.js', 'utf8');

test('narrow mobile header keeps its content inside the available width', () => {
    assert.match(css, /@media \(max-width: 360px\)/);
    assert.match(css, /header \.container > div:first-child \{ min-width: 0; flex: 1 1 9rem;/);
    assert.match(css, /header \.container \{ flex-wrap: wrap;/, 'many header buttons wrap under the brand instead of overflowing');
    assert.match(css, /header \.container > div:last-child \{ flex-shrink: 0;/);
    assert.match(css, /header \.container > div:last-child button \{ min-width: 40px; min-height: 40px;/);
    assert.match(css, /#headerBuildingTitle \{ max-width: 28vw; \}/);
});

test('modal cards and controls stay usable on small screens', () => {
    assert.match(css, /\[role="dialog"\] > \.app-card,/);
    assert.match(css, /max-height: calc\(100dvh - 2rem\);/);
    assert.match(css, /\[role="dialog"\] button \{ min-height: 44px; \}/);
    assert.match(css, /\[role="dialog"\] \.grid\.grid-cols-2 \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    // Buttons that ask for an explicit min width (min-w-11 icon buttons) keep it.
    assert.match(css, /\[role="dialog"\] \.flex\.gap-2 > button:not\(\[class\*="min-w-"\]\) \{ min-width: 0; \}/);
});

test('mobile action bars and filters can wrap without horizontal overflow', () => {
    assert.match(html, /class="quick-actions-grid grid grid-cols-4 gap-2"/);
    assert.ok((html.match(/class="section-toolbar /g) || []).length >= 2);
    assert.ok((html.match(/class="list-filters /g) || []).length >= 2);
    assert.match(css, /\.section-toolbar > button \{ flex-shrink: 0; white-space: nowrap; \}/);
    assert.match(css, /\.list-filters input \{ min-width: 10rem; flex: 1 1 12rem; \}/);
    assert.match(css, /\.list-filters input, \.list-filters select \{ width: 100%; min-width: 0; flex-basis: auto; \}/);
    assert.match(css, /\.resident-filters-grid \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); gap: var\(--space-50\); \}/);
});


test('footer contact link keeps a usable touch height', () => {
    assert.match(css, /#appCopyright a \{ display: inline-flex; align-items: center; min-height: 24px; padding-inline: var\(--space-20\); \}/);
});

test('financial list row actions keep a usable touch width', () => {
    assert.match(css, /\.icon-action \{ display: inline-flex; align-items: center; justify-content: center; min-width: 32px; min-height: 32px; \}/);
    // بند د٣: التعديل والحذف انتقلوا لقائمة «⋯» بتسميات (الحذف مش جنب التعديل)، فبقى فيه
    // اتنين icon-action ظاهرين، وبنود القائمة نفسها بحد لمس 44px.
    assert.equal((render.match(/class="icon-action /g) || []).length, 2);
    assert.match(css, /\.income-row-more-item \{[^}]*min-height: 44px/);
});

test('form controls expose accessible names for assistive technology', () => {
    const controlIds = [
        'filterIncomeMonth',
        'filterExpenseCategory',
        'filterExpenseMonth',
        'reportMonthSelect',
        'noticeInput',
        'residentNotes',
        'incomeNotes',
        'expenseCategory',
        'expenseNotes'
    ];
    for (const id of controlIds) {
        const control = html.match(new RegExp('<(?:input|select|textarea)[^>]*id="' + id + '"[^>]*>'));
        assert.ok(control, `expected control #${id} to exist`);
        assert.ok(control[0].includes('aria-label="'), `expected control #${id} to have an accessible name`);
    }
});


test('modal focus management restores focus per modal and targets the topmost open dialog', () => {
    const app = fs.readFileSync('js/app.js', 'utf8');
    assert.match(app, /const modalReturnFocus = new Map\(\)/);
    assert.match(app, /function getTopmostOpenModal\(\)/);
    assert.match(app, /return pool\[pool\.length - 1\] \|\| null/);
    assert.match(app, /modalReturnFocus\.set\(id, document\.activeElement\)/);
    assert.match(app, /modalReturnFocus\.get\(id\)/);
    assert.match(app, /modalReturnFocus\.delete\(id\)/);
    assert.match(app, /const modal = getTopmostOpenModal\(\)/);
    assert.match(app, /topmostModal\.contains\(returnFocus\)/);
    assert.match(app, /function getModalFocusableElements\(modal\)/);
    assert.match(app, /!modal\.contains\(document\.activeElement\)/);
});

test('expenses list folds its filters and pages the list like collections', () => {
    const partial = fs.readFileSync('src/partials/main-tabs.html', 'utf8');
    assert.match(partial, /id="expenseFiltersToggle"[^>]*aria-expanded="false"[^>]*aria-controls="expenseFiltersMore"/);
    assert.match(partial, /id="expenseFiltersMore"[^>]*\bhidden\b/);
    assert.match(partial, /id="expenseResultsSummary"/);
    assert.match(render, /EXPENSE_LIST_PAGE_SIZE = 8/);
    assert.match(render, /data-action="renderExpenseTable" data-args='\[\{"more":true\}\]'/);
});

test('apartments page keeps its search, quick filters and paging', () => {
    const partial = fs.readFileSync('src/partials/main-tabs.html', 'utf8');
    assert.match(partial, /id="residentFiltersToggle"[^>]*aria-expanded="false"[^>]*aria-controls="residentFiltersMore"/);
    assert.match(partial, /id="residentFiltersMore"[^>]*\bhidden\b/);
    assert.match(partial, /id="residentsSummary"/);
    assert.match(render, /RESIDENT_LIST_PAGE_SIZE = 8/);
    assert.match(render, /data-action="renderResidentsGrid" data-args='\[\{"more":true\}\]'/);
});

test('settings sub-blocks fold into an accordion on phones', () => {
    const settings = fs.readFileSync('js/settings.js', 'utf8');
    assert.match(settings, /function setupSettingsAccordion\(tab\)/);
    assert.match(settings, /\.settings-subsection, \.settings-payment-card/);
    assert.match(css, /\.is-folded > :not\(\.settings-subsection-heading, \.settings-method-head/);
});
