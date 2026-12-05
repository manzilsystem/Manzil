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

test('the row menu opens inside its row and pushes the rows below down', () => {
    assert.match(render, /<div class="income-row flex justify-between/);
    assert.match(render, /<div class="income-row-actions flex items-center gap-2 shrink-0">/);
    assert.match(css, /\.income-row \{ flex-wrap: wrap; \}/);
    assert.match(css, /\.income-row > \.income-row-actions \{ display: contents; \}/);
    assert.match(css, /\.income-row-menu \{ flex-basis: 100%; \}/);
    assert.match(css, /\.income-row-menu-list \{ position: static; width: 100%;/);
});

test('nothing is left of the floating menu', () => {
    assert.doesNotMatch(render, /placeRowMenu/);
    assert.doesNotMatch(css, /opens-up/);
    assert.doesNotMatch(css, /row-menu-max-height/);
    assert.doesNotMatch(css, /\.income-row-menu \{ position: relative; \}/);
});

test('only one row menu is open at a time', () => {
    assert.match(render, /if \(\/\*\* @type \{HTMLDetailsElement\} \*\/ \(menu\)\.open\) closeRowMenus\(menu\);/);
});
