const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const modals = fs.readFileSync('src/partials/modals.html', 'utf8');
const css = fs.readFileSync('css/style.css', 'utf8');

test('modal header close buttons have 44px tap targets', () => {
    assert.doesNotMatch(modals, /class="text-white\/80 hover:text-white"/);
    const n = (modals.match(/text-white\/80 hover:text-white inline-flex items-center justify-center min-w-\[2\.75rem\] min-h-\[2\.75rem\] -m-2/g) || []).length;
    assert.ok(n >= 10, 'expected all 10 close buttons, got ' + n);
});

test('resident rented checkbox row and report search are 44px tall', () => {
    assert.match(modals, /cursor-pointer min-h-\[2\.75rem\]">\s*<input type="checkbox" id="residentIsRented"/);
    assert.match(css, /\.report-index-search \{\s*display: flex; align-items: center; gap: var\(--space-55\); min-height: 2\.75rem;/);
});

test('a long resident name wraps inside its tile instead of widening the floor', () => {
    const render = fs.readFileSync('js/render.js', 'utf8');
    // The tile prints the resident name through the display formatter, which only normalises the
    // spaces around a slash in titles. The stored name is untouched.
    assert.match(render, /<span class="apt-tile-name">\$\{esc\(displayPersonName\(r\.name\)\)\}<\/span>/);
    const rule = css.match(/\.apt-tile-name \{([^}]*)\}/);
    assert.ok(rule, 'expected the apartment tile name rule');
    assert.doesNotMatch(rule[1], /white-space: nowrap/, 'a long name must wrap, not stay on one line');
    assert.match(rule[1], /-webkit-line-clamp: 2;/, 'the name wraps onto two lines at most');
    assert.match(rule[1], /font-size: max\(var\(--font-70\), 12px\)/, 'the name never shrinks below the readable minimum');
    assert.match(css, /\.apt-tile \{[^}]*min-height: 5\.5rem;/);
});
