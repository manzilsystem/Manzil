const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const css = fs.readFileSync('css/style.css', 'utf8');
const render = fs.readFileSync('js/render.js', 'utf8');

test('settings overview children do not shrink inside the scrolling column on phone', () => {
    assert.match(css, /#settingsModal \.settings-overview > \* \{ flex-shrink: 0; \}/);
    assert.match(css, /#settingsModal \.settings-hero \{\s*flex: 0 0 auto;\s*flex-direction: column;/);
});

test('resident card keeps 44px tap targets on the controls it shows', () => {
    const buttons = render.split('\n').filter((l) => /data-action="(openResidentProfile|quickPayResident|openResidentActionMenu)"/.test(l) && l.includes('<button'));
    assert.ok(buttons.length >= 3);
    for (const l of buttons) assert.match(l, /resident-card-action|resident-card-menu|min-h-11/);
    // اتصال moved into تفاصيل; its original link stays in the card, out of the layout.
    assert.match(render, /href="tel:\$\{esc\(r\.phone\)\}" class="resident-menu-source"/);
    assert.match(css, /\.resident-card-action \{[^}]*min-height: 2\.75rem;/);
    assert.match(css, /\.resident-card-menu \{[^}]*min-width: 2\.75rem; min-height: 2\.75rem;/);
    // The menu is built from the card's own original controls: they stay in the DOM, out of the layout.
    assert.match(css, /\.resident-card-sources \{ display: none !important; \}/);
});
