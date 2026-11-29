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
    assert.match(rootBlock, /--focus-ring\s*:\s*#fb7185\s*;/, ':root must define --focus-ring as the brand rose');
    assert.equal([...css.matchAll(/--focus-ring\s*:/g)].length, 2, 'only :root and the light theme may set --focus-ring');
});

test('the light theme remaps --focus-ring for light surfaces', () => {
    const lightBlock = blocks(css, '\\[data-theme="light"\\]')[0][1];
    assert.match(lightBlock, /--focus-ring\s*:\s*#be123c\s*;/);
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
