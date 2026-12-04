const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('collection progress bar lives inside the collection-rate card, not as a full-width row', () => {
    const html = read('src/partials/main-tabs.html');
    const summary = html.slice(html.indexOf('aria-labelledby="monthSummaryTitle"'), html.indexOf('dashboard-arrears'));
    assert.match(summary, /id="collectionRateDisplay"[\s\S]*?role="progressbar"[\s\S]*?id="collectionRateBar"[\s\S]*?id="currentMonthPaidDisplay"/);
    // the three cards, then one short line explaining the rate (its «؟» opens the long version), then the section closes
    assert.match(summary, /id="partialPaymentsDisplay"[^\n]*<\/div>\s*<\/div>\s*<p[^>]*>[\s\S]*?المسدد[\s\S]*?<\/p>\s*<\/section>/);
});

test('progress bar is hidden at 0% and shown above it', () => {
    const render = read('js/render.js');
    assert.match(render, /progress\.classList\[collectionRate > 0 \? 'remove' : 'add'\]\('hidden'\)/);
    assert.match(read('src/partials/main-tabs.html'), /class="dashboard-progress-track hidden /);
});
