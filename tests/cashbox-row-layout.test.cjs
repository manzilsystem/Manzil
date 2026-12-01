const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const cashbox = fs.readFileSync(path.join(root, 'js', 'cashbox.js'), 'utf8');

// On a 390 phone the movement row stacked three facts: the title, the date under
// it, and the amount squeezed to the left edge with its currency clipped. The row
// is now a two-line grid — title and amount share the first line, the date takes
// the second — and the fund card keeps its net amount off the card edge.

const phoneBlock = () => {
    const match = css.match(/@media \(max-width: 639\.98px\) \{\s*#tab-cashbox \.cashbox-row \{[\s\S]*?\n\}/);
    assert.ok(match, 'the phone cashbox rules must exist');
    return match[0];
};

test('a phone movement row puts the title and the amount on one line', () => {
    const block = phoneBlock();
    assert.match(block, /grid-template-areas:\s*'icon title amount'\s*'icon sub sub'/, 'title and amount share the first line, the date takes the second');
    assert.match(block, /\.cashbox-row-main \{ display: contents; \}/, 'the title and the date must become grid items of the row');
});

test('the amount never wraps and never clips its currency', () => {
    const block = phoneBlock();
    assert.match(block, /\.cashbox-row-amount \{[^}]*white-space: nowrap;/, 'a money value must stay on one line');
    assert.match(block, /\.cashbox-row-amount \{[^}]*line-height: var\(--leading-150\)/, 'a tight line box clipped the currency');
    assert.match(block, /\.cashbox-fund-net \{[^}]*white-space: nowrap;/, 'the fund net amount must stay on one line too');
});

test('the fund card keeps its name and net amount on one row', () => {
    const block = phoneBlock();
    assert.match(block, /\.cashbox-fund-head \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto;/, 'the head must not wrap the net amount onto its own line at the card edge');
});

test('the row markup still carries the three parts the grid names', () => {
    assert.match(cashbox, /<article class="cashbox-row">/);
    assert.match(cashbox, /class="cashbox-row-icon /);
    assert.match(cashbox, /class="cashbox-row-main"/);
    assert.match(cashbox, /class="cashbox-row-title"/);
    assert.match(cashbox, /class="cashbox-row-sub"/);
    assert.match(cashbox, /class="cashbox-row-amount /);
});
