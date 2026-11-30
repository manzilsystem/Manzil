const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

// Dark-theme text shades (rose/amber/sky 300-400) are 1.6:1 to 2.9:1 on the
// light surfaces, so the light theme must remap them to the semantic tokens.
test('light theme remaps rose, amber and sky text shades to the semantic tokens', () => {
    const pairs = [['rose', 'danger'], ['amber', 'warning'], ['sky', 'info']];
    for (const [hue, token] of pairs) {
        const rule = new RegExp(`\\[data-theme="light"\\] \\.text-${hue}-300,\\[data-theme="light"\\] \\.text-${hue}-400 \\{ color:var\\(--state-${token}\\); \\}`);
        assert.match(css, rule, `light theme must map text-${hue}-300/400 to --state-${token}`);
    }
});

test('emerald-600 buttons use emerald-700 in every theme so the white label passes AA', () => {
    assert.match(css, /\n\.bg-emerald-600 \{ background-color:#047857; \}/);
});

test('amber-600 buttons use amber-700 so the white label passes AA', () => {
    assert.match(css, /\n\.bg-amber-600 \{ background-color:#b45309; \}/);
});
