const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const css = fs.readFileSync('css/style.css', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const render = fs.readFileSync('js/render.js', 'utf8');

test('the header stays on one row from 320px up, with one icon size and square buttons', () => {
    // The brand shrinks and the building name ellipsises; it never pushes the buttons to a second row.
    assert.match(css, /header \.container > div:first-child > div:last-child \{ min-width: 0; \}/);
    // The building name is never capped by a viewport percentage: it keeps its space and the
    // status line under it is the part that truncates.
    assert.match(css, /#headerBuildingTitle \{ max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap !important; \}/);
    assert.doesNotMatch(css, /#headerBuildingTitle \{ max-width: 42vw/, 'the name is not capped at a fraction of the viewport');
    assert.match(css, /header \.container > div:first-child > div:last-child > p \{ min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/);
    assert.doesNotMatch(css, /#headerBuildingTitle \{ max-width: none; overflow: visible;/, 'the name never overflows under the buttons');
    // Under 420px the manager's live sync line is hidden outright instead of clipping; the owner label stays.
    assert.match(css, /body:not\(\.owner-mode\) header \.container > div:first-child > div:last-child > p \{ display: none; \}/);
    assert.match(css, /header \.container > div:first-child \{ min-width: 0; flex: 1 1 0; \}/);
    // Every header button is a square with the same icon size, at every width.
    assert.match(css, /header \.container > div:last-child > button,[\s\S]{0,120}?\{ display: inline-flex;[^}]*width: 44px; min-width: 44px; height: 44px; min-height: 44px; padding: var\(--space-none\); \}/);
    assert.match(css, /header \.container > div:last-child > button i,[\s\S]{0,140}?\{ font-size: 18px; \}/);
    // Mohamed: أزرار الهيدر تبقى كلها بارتفاع واحد على كل المقاسات — مفيش تصغير على الموبايل.
    assert.doesNotMatch(css, /div:last-child > button,[\s\S]{0,140}?\{ width: 40px/, 'مفيش أزرار ٤٠ على الموبايل');
    assert.doesNotMatch(css, /div:last-child > button,[\s\S]{0,140}?\{ width: 36px/, 'مفيش أزرار ٣٦ على الشاشات الضيقة');
    // ومسافة واحدة بين كل عناصر الصف على كل المقاسات.
    assert.match(css, /header \.container > div:last-child \{ gap: var\(--space-50\); \}/, 'مسافة واحدة ٨ بكسل');
    assert.match(css, /header \.container > div:last-child > button,[\s\S]{0,160}?\{ border-radius: var\(--radius-75\); \}/, 'نفس نصف القطر لكل الأزرار');
    // The bell's dropdown lives in the same header div: the icon-button sizing must not leak into it.
    assert.doesNotMatch(css, /header \.container > div:last-child button \{/,
        'a bare descendant selector turns every notification row into a 44px icon square');
    assert.match(css, /\.header-brand-mark \{ width:44px; height:44px;/, 'the logo is the same size on phones and desktops');
    // The header shares the page's content column, so it never sticks out past the cards.
    assert.match(css, /body main#printableArea, body header \.container \{ max-width: 72rem; \}/);
    assert.doesNotMatch(css, /body header \.container \{ max-width: 80rem; \}/);
});

test('the owner header drops the live sync dot, the manager header keeps it', () => {
    assert.match(css, /body\.owner-mode \.header-sync-dot \{ display: none; \}/);
    assert.match(html, /class="header-sync-dot w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse"/);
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

test('financial list icon actions keep a usable touch width', () => {
    assert.match(css, /\.icon-action \{ display: inline-flex; align-items: center; justify-content: center; min-width: 32px; min-height: 32px; \}/);
    // Both lists moved their actions into one labelled «⋯» menu (e2e/row-menu.spec.js), so a
    // collection row no longer carries bare icon buttons; the month-adjustment rows still do.
    assert.equal((render.match(/class="icon-action /g) || []).length, 0);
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
