const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const tint = (hex, alpha) => rgb(hex).map(v => v * alpha + 255 * (1 - alpha));

// Read a token's value out of the light theme block, so the contrast checks below
// run on the colour the browser resolves instead of on a copy pasted into the test.
function lightToken(name) {
    // The light block routes --c-* through the palette layer, so the resolved
    // light value is the matching --p-light-* entry.
    const found = css.match(new RegExp(`--p-light-${name.replace(/^c-/, '')}\\s*:\\s*(#[0-9a-fA-F]{6})`));
    assert.ok(found, `the palette layer must define --p-light-${name.replace(/^c-/, '')}`);
    return found[1];
}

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
    assert.match(css, /\n\.bg-emerald-600 \{ background-color:var\(--c-money-solid\); \}/);
    const solid = css.match(/--c-money-solid: (#[0-9a-fA-F]{6});/);
    assert.ok(solid, ':root must define --c-money-solid');
    assert.ok(ratio(rgb(solid[1]), rgb('#ffffff')) >= 4.5, 'the solid fill must clear 4.5:1 against its white label');
});

test('amber-600 buttons use amber-700 so the white label passes AA', () => {
    assert.match(css, /\n\.bg-amber-600 \{ background-color:var\(--c-due-solid\); \}/);
    const solid = css.match(/--c-due-solid: (#[0-9a-fA-F]{6});/);
    assert.ok(solid, ':root must define --c-due-solid');
    assert.ok(ratio(rgb(solid[1]), rgb('#ffffff')) >= 4.5, 'the solid fill must clear 4.5:1 against its white label');
});

// Tinted chips and buttons: light-mode text must reach WCAG AA (4.5:1) on the pale tint it sits on.
test('light theme tinted emerald and amber chips use a deeper text shade that clears 4.5:1', () => {
    assert.match(css, /\[data-theme="light"\] \[class\*="bg-emerald-"\]\[class\*="\/"\]:is\(\.text-emerald-300, \.text-emerald-400\) \{ color:var\(--c-money-ink\); \}/);
    assert.match(css, /\[data-theme="light"\] \[class\*="bg-amber-"\]\[class\*="\/"\]:is\(\.text-amber-300, \.text-amber-400\) \{ color:var\(--c-due-ink\); \}/);
    // Strongest tints used in the app: emerald-600 at 20%, amber-500 at 10%, amber-600 at 15%, over a white card.
    assert.ok(ratio(rgb(lightToken('c-money-ink')), tint('#059669', 0.2)) >= 4.5);
    assert.ok(ratio(rgb(lightToken('c-due-ink')), tint('#f59e0b', 0.1)) >= 4.5);
    assert.ok(ratio(rgb(lightToken('c-due-ink')), tint('#d97706', 0.15)) >= 4.5);
});
