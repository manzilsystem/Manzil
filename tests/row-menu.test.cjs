const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const render = fs.readFileSync(path.join(root, 'js', 'render.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

test('the row menu closes when one of its items is chosen', () => {
    assert.match(render, /function closeRowMenus\(keepOpen\)/);
    // capture-phase click, so the menu is gone before the chosen action opens its modal
    assert.match(render, /document\.addEventListener\('click', event => \{[\s\S]*?closest\(ROW_MENU_LIST_SELECTOR \+ ' button'\)\) closeRowMenus\(\);/);
});

test('the row menu closes on an outside tap, on scroll and on a tab change', () => {
    assert.match(render, /document\.addEventListener\('pointerdown', event => \{[\s\S]*?if \(target\.closest\(ROW_MENU_SELECTOR\)\) return;\s*closeRowMenus\(\);/);
    assert.match(render, /document\.addEventListener\('wheel', closeOnScrollGesture, \{ capture: true, passive: true \}\)/);
    assert.match(render, /document\.addEventListener\('touchmove', closeOnScrollGesture, \{ capture: true, passive: true \}\)/);
    // scrolling inside the menu must not close it
    assert.match(render, /if \(target instanceof Element && target\.closest\(ROW_MENU_SELECTOR\)\) return;/);
    assert.match(app, /function switchTab\(tab\) \{[\s\S]*?if \(typeof closeRowMenus === 'function'\) closeRowMenus\(\);/);
});

test('the card «⋯» keeps one fixed place at the top of the card whatever the text length', () => {
    // الكارت: المبلغ و«⋯» بلوك واحد مثبّت فوق شمال، والصف ما بيلفّش
    assert.match(render, /<div class="income-row ds-card-row flex justify-between/);
    assert.match(render, /<div class="income-row-actions ds-card-actions flex items-center gap-2 shrink-0">/);
    assert.match(css, /\.ds-card-actions \.row-menu\[open\] \{ flex-basis: auto; \}/);
    assert.match(css, /\.ds-card-actions \.row-menu\[open\] \.row-menu-list \{\s*position: absolute;/);
    // صف الجدول فضل زي ما هو: المنيو بتفتح جوه الصف وبتزحزح اللي تحته
    assert.match(css, /\.row-menu\[open\] \{ flex-basis: 100%; \}/);
    assert.match(css, /\.row-menu-list \{ position: static; width: 100%;/);
});

test('a card menu with no room below opens upward instead of hiding behind the bottom bar', () => {
    assert.match(render, /menu\.classList\.add\('is-up'\)/);
    assert.match(render, /const floor = bar \? bar\.getBoundingClientRect\(\)\.top : window\.innerHeight;/);
    assert.match(css, /\.ds-card-actions \.row-menu\.is-up \.row-menu-list \{[^}]*inset-block-end:/);
});

test('the design system owns the pinned card actions', () => {
    const ds = fs.readFileSync(path.join(root, 'css', 'ds-components.css'), 'utf8');
    assert.match(ds, /\.ds-card-row \{[^}]*flex-wrap: nowrap;[^}]*align-items: flex-start;/);
    assert.match(ds, /\.ds-card-actions \{[^}]*align-self: flex-start;/);
});

test('nothing is left of the floating menu', () => {
    assert.doesNotMatch(render, /placeRowMenu/);
    assert.doesNotMatch(css, /opens-up/);
    assert.doesNotMatch(css, /row-menu-max-height/);
    assert.doesNotMatch(css, /\.row-menu \{ position: relative; \}/);
});

test('only one row menu is open at a time', () => {
    assert.match(render, /if \(\/\*\* @type \{HTMLDetailsElement\} \*\/ \(menu\)\.open\) closeRowMenus\(menu\);/);
});

test('the expenses row uses the same «⋯» menu as the collections row', () => {
    // one menu per expense row, and the bare pencil / trash / receipt icons are gone
    assert.match(render, /<div class="expense-row ds-card-row app-card p-3 rounded-2xl border flex justify-between items-center gap-2">/);
    assert.match(render, /<div class="expense-row-actions ds-card-actions flex items-center gap-2 shrink-0">/);
    assert.match(render, /renderRowMenu\('إجراءات المصروف', \[/);
    assert.doesNotMatch(render, /data-action="deleteExpense"[^>]*class="icon-action/);
    assert.doesNotMatch(render, /data-action="openExpenseEditModal"[^>]*class="icon-action/);
    // نفس القاعدة للاتنين: بلوك إجراءات واحد في أعلى الكارت
    assert.match(css, /\.ds-card-actions \.row-menu\[open\] \.row-menu-list \{\s*position: absolute;/);
});

test('a row action is 32px tall with a 44px touch area', () => {
    assert.match(css, /\.row-menu > summary \{ position: relative; list-style: none; display: flex; align-items: center; justify-content: center; width: 2rem; height: 2rem; margin-inline-start: auto;/);
    assert.match(css, /\.row-menu > summary::after \{ content: ''; position: absolute; inset: -0\.375rem; \}/);
});

test('both lists share one button scale', () => {
    // الأزرار اللي على الديزاين سيستم (ds-btn) بتاخد مقاسها من المكوّن، والباقي بياخد المقاس الموحّد ده
    assert.match(css, /#tab-income \.section-toolbar > button:not\(\.ds-btn\), #tab-expenses \.section-toolbar > button:not\(\.ds-btn\) \{ min-height: var\(--ds-control-h-lg\); border-radius: var\(--ds-radius-control\); font-weight: var\(--weight-700\); \}/);
    assert.match(css, /#incomeCardsList \.list-empty-btn, #expenseCardsList \.list-empty-btn \{ min-height: var\(--ds-control-h-lg\); border-radius: var\(--ds-radius-control\); \}/);
});
