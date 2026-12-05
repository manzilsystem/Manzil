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
    // scrolling inside a tall menu must not close it
    assert.match(render, /if \(target instanceof Element && target\.closest\(ROW_MENU_SELECTOR\)\) return;/);
    assert.match(app, /function switchTab\(tab\) \{[\s\S]*?if \(typeof closeRowMenus === 'function'\) closeRowMenus\(\);/);
});

test('the row menu opens upward when the space below cannot hold it', () => {
    assert.match(render, /const openUp = below < wanted && above > below;/);
    assert.match(render, /menu\.classList\.toggle\('opens-up', openUp\)/);
    assert.match(css, /\.income-row-menu\.opens-up \.income-row-menu-list \{ top: auto; bottom: calc\(100% \+ \.35rem\); \}/);
});

test('the row menu never grows past the room it has', () => {
    assert.match(render, /menu\.style\.setProperty\('--row-menu-max-height', Math\.max\(88, Math\.min\(wanted, room\)\) \+ 'px'\)/);
    assert.match(css, /\.income-row-menu-list \{[^}]*max-height: var\(--row-menu-max-height, 60vh\)[^}]*overflow-y: auto/);
    // the bottom nav is the floor: the menu stops above it instead of hiding behind it
    assert.match(render, /document\.querySelector\('nav\[class\*="bottom-0"\]'\)/);
});

test('only one row menu is open at a time', () => {
    assert.match(render, /closeRowMenus\(menu\);\s*\n\s*placeRowMenu\(menu\);/);
});
