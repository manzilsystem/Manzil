const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('the collection progress bar sits inside the subscriptions row, under its numbers', () => {
    const html = read('src/partials/main-tabs.html');
    const row = html.slice(html.indexOf('data-args=\'["dues"]\''), html.indexOf('data-args=\'["expenses"]\''));
    assert.match(row, /id="duesSummaryLabel"[\s\S]*?id="collectionRateDisplay"[\s\S]*?role="progressbar"[\s\S]*?id="collectionRateBar"[\s\S]*?id="duesOutstandingDisplay"/);
});

test('progress bar is hidden at 0% and shown above it', () => {
    const render = read('js/render.js');
    assert.match(render, /track\.classList\[collectionRate > 0 \? 'remove' : 'add'\]\('hidden'\)/);
    assert.match(read('src/partials/main-tabs.html'), /class="dash-progress-track dashboard-progress-track hidden"/);
});
