const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { loadShell } = require('./helpers');
const { collectOutputs, freezeClock } = require('./export-parity-collect');

// Every CSV, Excel, backup, audit-free WhatsApp and notice output must equal what main produced
// for the same data, so a display-only change can never alter what residents or files receive.
test('exports and WhatsApp texts equal the snapshot taken from main', async ({ page }) => {
    test.setTimeout(120_000);
    await freezeClock(page);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    const out = await collectOutputs(page);
    const snapshot = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'export-main-snapshot.json'), 'utf8'));
    expect(Object.keys(out).sort()).toEqual(Object.keys(snapshot).sort());
    for (const key of Object.keys(snapshot)) expect(out[key], key).toEqual(snapshot[key]);
});
