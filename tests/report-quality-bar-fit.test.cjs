const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const bar = () => {
    const match = css.match(/\.report-quality-bar \{[^}]*\}/);
    assert.ok(match, 'the quality bar rule must exist');
    return match[0];
};
const note = () => {
    const match = css.match(/#reportQualityNote \{[^}]*\}/);
    assert.ok(match, 'the quality note rule must exist');
    return match[0];
};

// The bar sits on a 319px width with a 58px button and a 23px meter. It had no
// horizontal padding, so the note and the meter touched the border and looked
// cut; and the note could grow past its 221px and run into the button when the
// numbers get long ("١٢٤ حركة و٢٢٤ مالك").

test('the quality bar keeps its content off the border', () => {
    assert.match(bar(), /padding: var\(--space-50\) var\(--space-60\) var\(--space-none\)/,
        'the bar needs horizontal padding so the note and meter are not on the border');
});

test('a long note shortens instead of running into the check button', () => {
    const rule = note();
    assert.match(rule, /min-width: 0/, 'a flex item cannot shrink below its content without this');
    assert.match(rule, /text-overflow: ellipsis/, 'a note that outgrows its line must end in an ellipsis');
    assert.match(rule, /overflow: hidden/, 'ellipsis needs a clipped box');
    assert.match(rule, /white-space: nowrap/, 'the note stays one line');
    assert.match(rule, /flex: 1 1 auto/, 'the note takes the free width instead of a fixed one');
});
