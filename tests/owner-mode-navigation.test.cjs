const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

test('owner portal does not expose manager-only bottom navigation', () => {
    assert.match(html, /<nav aria-label="التنقل الرئيسي"/);
    assert.match(html, /<section id="ownerPortal"/);
    assert.match(css, /body\.owner-mode nav\[aria-label="التنقل الرئيسي"\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
    assert.match(css, /body\.owner-mode #accessSwitchBtn \{ display: block !important; \}/, 'owner account switch control must remain available');
});

test('owner mode removes unused mobile bottom padding after hiding manager navigation', () => {
    assert.match(css, /@media screen and \(max-width: 640px\)[\s\S]*body\.owner-mode\s*\{\s*padding-bottom:\s*var\(--space-100\);\s*\}/, 'the phone-only block stays screen-scoped so A5 print never picks it up');
    assert.match(css, /body\.owner-mode #printableArea > #ownerPortal \{ display: block !important; \}/);
});
