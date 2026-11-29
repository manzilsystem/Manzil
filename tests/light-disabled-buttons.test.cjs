const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

test('light theme renders disabled solid buttons as neutral, not faded brand color', () => {
    assert.match(css, /\[data-theme="light"\] button\[class\*="disabled:opacity"\]:disabled \{ background-color:#e2e8f0 !important; color:#475569 !important; opacity:var\(--opacity-100\) !important;/);
});
