const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const modals = fs.readFileSync(path.join(__dirname, '..', 'src', 'partials', 'modals.html'), 'utf8');

test('modal headers use only the semantic palette (indigo, emerald, rose)', () => {
    const headers = [...modals.matchAll(/<div class="bg-([a-z]+)-(\d+) text-white px-5 py-4/g)].map(match => match[1]);
    assert.ok(headers.length >= 10, 'expected the solid modal headers to be found');
    for (const hue of headers) {
        assert.ok(['indigo', 'emerald', 'rose'].includes(hue), `${hue} is not a palette hue for a modal header`);
    }
});
