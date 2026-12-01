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
    assert.match(rootBlock, /--focus-ring\s*:\s*#818cf8\s*;/, ':root must define --focus-ring as dark-theme indigo');
    assert.equal([...css.matchAll(/--focus-ring\s*:/g)].length, 2, 'only :root and the light theme may set --focus-ring');
});

test('the light theme remaps --focus-ring for light surfaces', () => {
    const lightBlock = blocks(css, '\\[data-theme="light"\\]')[0][1];
    assert.match(lightBlock, /--focus-ring\s*:\s*#4338ca\s*;/);
});

test('the shared focus-visible outline consumes the token, not the accent mix', () => {
    const rules = blocks(css, 'button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, a:focus-visible');
    assert.equal(rules.length, 1, 'the global focus-visible rule should exist once');
    assert.ok(/outline\s*:\s*3px solid var\(--focus-ring\)/.test(rules[0][1]));
    assert.ok(!/accent-color/.test(rules[0][1]), 'focus ring must not come from the per-theme indigo accent');
});

test('the shared focus-visible ring stays inside the element border box', () => {
    const rules = blocks(css, 'button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, a:focus-visible');
    const offset = rules[0][1].match(/outline-offset\s*:\s*(-?\d+)px/);
    assert.ok(offset, 'the rule must pin an explicit outline-offset');
    assert.ok(Number(offset[1]) <= 0,
        'outline-offset must be <= 0 so the ring hugs the field instead of overlapping the label above it');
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


test('dark and light focus-ring tokens maintain at least 3:1 contrast on input surfaces', () => {
    const luminance = hex => {
        const channels = hex.match(/[a-f0-9]{2}/gi).map(value => parseInt(value, 16) / 255);
        const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const contrast = (a, b) => {
        const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (values[0] + 0.05) / (values[1] + 0.05);
    };
    assert.ok(contrast('#818cf8', '#0d1527') >= 3, 'dark ring must contrast with dark input surface');
    assert.ok(contrast('#4338ca', '#f7f9fd') >= 3, 'light ring must contrast with light input surface');
});

test('the global focus-visible selector includes input, select, textarea, and button', () => {
    const rules = blocks(css, 'button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, a:focus-visible');
    assert.equal(rules.length, 1);
    for (const element of ['button', 'input', 'select', 'textarea']) {
        assert.ok(rules[0][0].includes(`${element}:focus-visible`), `${element} must retain a visible focus ring`);
    }
});
