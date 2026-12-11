const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');

test('the collection wizard keeps its back button in one place on every step', () => {
    // The rule lives in a phone media query and pins the back button to its own row above the
    // primary action, so step 2 and step 3 show it at the same spot.
    assert.match(css, /#incomeModal \.sticky-modal-footer #incomeWizardBack \{ order: 1; margin-inline-end: auto; \}/);
    assert.match(css, /#incomeModal \.sticky-modal-footer #incomeWizardNext,\s*\n\s*#incomeModal \.sticky-modal-footer #incomeSubmitButton \{ order: 2; flex: 1 1 100%; \}/);
});
