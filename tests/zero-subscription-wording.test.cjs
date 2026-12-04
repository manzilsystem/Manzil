const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const access = read('js/access.js');
const render = read('js/render.js');

test('an owner with nothing due reads the MSA wording in the ring, not the colloquial word', () => {
    assert.match(access, /<strong class="ow-ring-number is-clear">لا مستحق<\/strong>/);
    assert.doesNotMatch(access, /ow-ring-number is-clear">مفيش</);
});

test('reporting a payment is the main action only when money is actually due', () => {
    assert.match(access, /class="ow-btn \$\{remainingThisMonth > 0 \|\| previousArrears > 0 \? 'ow-btn-main' : 'ow-btn-quiet'\}"/);
});

test('status chips count in brackets and zero-count chips stay out of the row', () => {
    assert.match(render, /<span>\$\{esc\(chip\.label\)\}<\/span><b aria-hidden="true">\(\$\{fmtNum\(chip\.count\)\}\)<\/b><\/button>/);
    assert.match(render, /\]\.filter\(chip => chip\.key === 'all' \|\| chip\.count > 0\)/);
});
