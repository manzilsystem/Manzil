const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

test('light theme maps dark-theme indigo and emerald utilities to semantic tokens', () => {
    assert.match(css, /\[data-theme="light"\] \.text-indigo-300,\[data-theme="light"\] \.text-indigo-400 \{ color:var\(--indigo-bright\); \}/);
    assert.match(css, /\[data-theme="light"\] \.text-emerald-300,\[data-theme="light"\] \.text-emerald-400 \{ color:var\(--state-success\); \}/);
    assert.match(css, /\[data-theme="light"\] \.bg-emerald-600 \{ background-color:var\(--state-success\)/);
});

test('notice modal header is deepened on dark-family themes and its cancel button has a light variant', () => {
    assert.match(css, /\[data-theme="dark"\] \.settings-modal-header,\[data-theme="emerald"\] \.settings-modal-header,\[data-theme="ocean"\] \.settings-modal-header \{ background:color-mix\(in srgb, var\(--accent-color\) 52%, #0b1020\); \}/);
    assert.match(css, /\[data-theme="light"\] #noticeModal \.bg-slate-800 \{/);
});
