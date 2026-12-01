const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const render = fs.readFileSync(path.join(root, 'js', 'render.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

// An apartment row carried four bare icons, so "delete" sat next to "suspend"
// with the same weight and only a colour between them. Every action now says
// what it does, delete carries its own danger outline, and a phone keeps the
// icon alone with the aria-label carrying the meaning.

const ACTIONS = ['openResidentProfile', 'editResident', 'openResidentSuspendModal', 'deleteResident'];

test('every apartment action button shows its own label', () => {
    for (const action of ACTIONS) {
        const button = render.match(new RegExp(`<button[^>]*data-action="${action}"[^>]*>[\\s\\S]*?</button>`));
        assert.ok(button, `${action} button must exist`);
        assert.match(button[0], /<span class="resident-action-label">[^<]+<\/span>/, `${action} needs a visible label`);
        assert.match(button[0], /aria-label="/, `${action} keeps its aria-label for phones`);
        assert.match(button[0], /aria-hidden="true"/, `${action} icon must not be read twice`);
    }
});

test('delete is separated from the other actions, not just tinted', () => {
    const del = render.match(/<button[^>]*data-action="deleteResident"[^>]*>/);
    assert.match(del[0], /class="resident-action is-danger /, 'delete must carry its own outline class');
    assert.match(css, /\.resident-action\.is-danger \{[^}]*border: 1px solid/, 'the outline must be a real border');
});

test('a phone keeps the icon alone', () => {
    assert.match(css, /@media \(max-width: 639\.98px\) \{\s*\.resident-action-label \{ display: none; \}/,
        'the labels must step aside on a phone where the row has no width');
    assert.match(css, /\.resident-action \{ padding-inline: var\(--space-25\); white-space: nowrap; \}/,
        'a labelled action must not wrap its own text');
    assert.match(render, /class="flex flex-wrap gap-1 shrink-0 mr-auto"/, 'the action row must wrap instead of colliding');
});
