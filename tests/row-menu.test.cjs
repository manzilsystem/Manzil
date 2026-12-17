const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const render = fs.readFileSync(path.join(root, 'js', 'render.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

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

test('a row action is 32px tall with a 44px touch area', () => {
    assert.match(css, /\.row-menu > summary \{ position: relative; list-style: none; display: flex; align-items: center; justify-content: center; width: 2rem; height: 2rem; margin-inline-start: auto;/);
    assert.match(css, /\.row-menu > summary::after \{ content: ''; position: absolute; inset: -0\.375rem; \}/);
});

test('both lists share one button scale', () => {
    // الأزرار اللي على الديزاين سيستم (ds-btn) بتاخد مقاسها من المكوّن، والباقي بياخد المقاس الموحّد ده
    assert.match(css, /#tab-income \.section-toolbar > button:not\(\.ds-btn\), #tab-expenses \.section-toolbar > button:not\(\.ds-btn\) \{ min-height: var\(--ds-control-h-lg\); border-radius: var\(--ds-radius-control\); font-weight: var\(--weight-700\); \}/);
    assert.match(css, /#incomeCardsList \.list-empty-btn, #expenseCardsList \.list-empty-btn \{ min-height: var\(--ds-control-h-lg\); border-radius: var\(--ds-radius-control\); \}/);
});
