const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

// The phone card layout for wide report tables: each row is a grid of labelled
// cells. A fixed three-column grid gave a money cell ~69px inside the 240px
// preview, so "١٬٢٠٠ ج.م" was clipped to ".٢٠٠ ج.م" — a wrong number on screen.
// The columns now fit the content and the value wraps instead of being cut.

const CARD_RULE = /body > :not\(\[data-report-export-stage\], \.html2pdf__overlay\) \.sheet-cards tr \{[^}]*\}/;

test('the phone card grid sizes its columns to the content, not to a fixed three', () => {
    const rule = css.match(CARD_RULE);
    assert.ok(rule, 'the phone sheet-cards row rule must exist');
    assert.match(rule[0], /grid-template-columns: repeat\(auto-fit, minmax\([\d.]+rem, 1fr\)\)/,
        'a fixed repeat(3, ...) squeezes a money cell below the width of its value');
    assert.doesNotMatch(rule[0], /repeat\(3, minmax\(0, 1fr\)\)/);
    const min = Number(rule[0].match(/minmax\(([\d.]+)rem/)[1]);
    // "١٬٩٠٠ ج.م" needs about 4.6rem at the card font size; keep a real margin over it.
    assert.ok(min >= 5, `a cell must be at least 5rem wide, got ${min}rem`);
});

test('a card cell wraps its value instead of clipping it', () => {
    const cell = css.match(/body > :not\(\[data-report-export-stage\], \.html2pdf__overlay\) \.sheet-cards td \{[^}]*\}/);
    assert.ok(cell, 'the phone sheet-cards cell rule must exist');
    assert.match(cell[0], /overflow-wrap: anywhere/, 'a long value must wrap, never be cut off');
    assert.match(cell[0], /min-width: 0/, 'a grid cell must be allowed to shrink for the wrap to work');
});
