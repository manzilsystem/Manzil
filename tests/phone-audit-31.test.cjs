const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const css = fs.readFileSync('css/style.css', 'utf8');
const render = fs.readFileSync('js/render.js', 'utf8');

test('settings overview children do not shrink inside the scrolling column on phone', () => {
    assert.match(css, /#settingsModal \.settings-overview > \* \{ flex-shrink: 0; \}/);
    assert.match(css, /#settingsModal \.settings-hero \{\s*flex: 0 0 auto;\s*flex-direction: column;/);
});

test('every control on the building map keeps a 44px tap target', () => {
    // A tile is the whole apartment: one target that opens its sheet.
    assert.match(render, /class="apt-tile apt-tile--\$\{esc\(item\.status\.key\)\}"/);
    assert.match(css, /\.apt-tile \{[^}]*min-height: 5\.5rem;/);
    // Search, the filter button and the status chips clear the same floor.
    assert.match(css, /\.residents-search \{[^}]*min-height: 2\.75rem;/);
    assert.match(css, /\.residents-filter-btn \{[^}]*min-height: 2\.75rem;/);
    assert.match(css, /\.residents-chip \{[^}]*min-height: 2\.25rem;/);
    // The sheet's actions too.
    assert.match(css, /\.sheet-action \{[^}]*min-height: 3\.25rem;/);
});
