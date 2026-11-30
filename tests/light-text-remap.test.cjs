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

// Tinted chips and buttons: light-mode text must reach WCAG AA (4.5:1) on the pale tint it sits on.
test('light theme tinted emerald and amber chips use a deeper text shade that clears 4.5:1', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
    const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    const tint = (hex, alpha) => rgb(hex).map(v => v * alpha + 255 * (1 - alpha));
    assert.match(css, /\[data-theme="light"\] \[class\*="bg-emerald-"\]\[class\*="\/"\]:is\(\.text-emerald-300, \.text-emerald-400\) \{ color:#065f46; \}/);
    assert.match(css, /\[data-theme="light"\] \[class\*="bg-amber-"\]\[class\*="\/"\]:is\(\.text-amber-300, \.text-amber-400\) \{ color:#92400e; \}/);
    // Strongest tints used in the app: emerald-600 at 20%, amber-500 at 10%, amber-600 at 15%, over a white card.
    assert.ok(ratio(rgb('#065f46'), tint('#059669', 0.2)) >= 4.5);
    assert.ok(ratio(rgb('#92400e'), tint('#f59e0b', 0.1)) >= 4.5);
    assert.ok(ratio(rgb('#92400e'), tint('#d97706', 0.15)) >= 4.5);
});
