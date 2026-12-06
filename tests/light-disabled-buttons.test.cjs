const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test('light theme renders disabled solid buttons as neutral, not faded brand color', () => {
    assert.match(css, /\[data-theme="light"\] button\[class\*="disabled:opacity"\]:disabled \{ background-color:var\(--c-surface-3\) !important; color:var\(--c-text-2\) !important; opacity:var\(--opacity-100\) !important;/);
    // The label has to stay readable on the neutral fill it now sits on.
    // The light block routes --c-* through the palette layer, so the resolved
    // light value lives on --p-light-*.
    const value = name => {
        const found = css.match(new RegExp(`--p-light-${name}\\s*:\\s*(#[0-9a-fA-F]{6})`));
        assert.ok(found, `the palette layer must define --p-light-${name}`);
        return found[1];
    };
    assert.ok(ratio(rgb(value('text-2')), rgb(value('surface-3'))) >= 4.5);
});
