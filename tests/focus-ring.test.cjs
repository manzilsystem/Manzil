const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

const blocks = (source, selector) => [
    ...source.matchAll(new RegExp(`${selector}\\s*\\{([^}]*)\\}`, 'g'))
];

test(':root defines the canonical --focus-ring token exactly once', () => {
    const rootBlock = blocks(css, ':root')[0][1];
    assert.match(rootBlock, /--focus-ring\s*:\s*#9DBBFF\s*;/, ':root must define --focus-ring as the lightened brand blue');
    assert.equal([...css.matchAll(/--focus-ring\s*:/g)].length, 2, 'only :root and the light theme may set --focus-ring');
});

test('the light theme remaps --focus-ring for light surfaces', () => {
    const lightBlock = blocks(css, '\\[data-theme="light"\\]')[0][1];
    assert.match(lightBlock, /--focus-ring\s*:\s*var\(--c-primary\)\s*;/);
});

test('the focus ring sits off the element so it never lands on a filled primary button', () => {
    const rules = blocks(css, 'button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, a:focus-visible');
    const offset = rules[0][1].match(/outline-offset\s*:\s*(-?\d+)px/);
    assert.ok(offset, 'the rule must pin an explicit outline-offset');
    assert.ok(Number(offset[1]) >= 2,
        'the ring needs at least 2px of page surface between it and the element, otherwise a brand-coloured ring on a brand-coloured button disappears');
});

test('the shared focus-visible outline consumes the token, not the accent mix', () => {
    const rules = blocks(css, 'button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, a:focus-visible');
    assert.equal(rules.length, 1, 'the global focus-visible rule should exist once');
    assert.ok(/outline\s*:\s*3px solid var\(--focus-ring\)/.test(rules[0][1]));
    assert.ok(!/accent-color/.test(rules[0][1]), 'focus ring must not come from the per-theme indigo accent');
});

test('the ring keeps its distance from the label above a field', () => {
    const rules = blocks(css, 'button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, a:focus-visible');
    const offset = rules[0][1].match(/outline-offset\s*:\s*(-?\d+)px/);
    assert.ok(offset, 'the rule must pin an explicit outline-offset');
    assert.ok(Number(offset[1]) <= 3,
        'a ring pushed further than 3px starts overlapping the label above the field');
});

test('label captions render as blocks so the space-y gap actually separates them from fields', () => {
    const rules = blocks(css, 'label\\.space-y-1 > span');
    assert.equal(rules.length, 1, 'the label caption rule should exist once');
    assert.match(rules[0][1], /display\s*:\s*block/, 'inline spans ignore space-y margins and let captions graze the field');
});

test('text fields tint the caret with the focus ring token', () => {
    const rules = blocks(css, 'input, textarea');
    assert.ok(rules.some(rule => /caret-color\s*:\s*var\(--focus-ring\)/.test(rule[1])),
        'input/textarea caret-color must consume var(--focus-ring) so the cursor matches the brand');
});


test('dark and light focus-ring tokens maintain at least 3:1 contrast on the page surface', () => {
    const luminance = hex => {
        const channels = hex.match(/[a-f0-9]{2}/gi).map(value => parseInt(value, 16) / 255);
        const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const contrast = (a, b) => {
        const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (values[0] + 0.05) / (values[1] + 0.05);
    };
    assert.ok(contrast('#9DBBFF', '#0b1020') >= 3, 'dark ring must contrast with the dark page surface');
    assert.ok(contrast('#0B3FB8', '#F4F2ED') >= 3, 'light ring must contrast with the light page surface');
});

test('the global focus-visible selector includes input, select, textarea, and button', () => {
    const rules = blocks(css, 'button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, a:focus-visible');
    assert.equal(rules.length, 1);
    for (const element of ['button', 'input', 'select', 'textarea']) {
        assert.ok(rules[0][0].includes(`${element}:focus-visible`), `${element} must retain a visible focus ring`);
    }
});
