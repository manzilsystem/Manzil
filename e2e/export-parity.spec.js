const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { loadShell } = require('./helpers');
const { collectOutputs, freezeClock } = require('./export-parity-collect');

// Every CSV, Excel, backup and PDF output stays byte-identical to the pinned snapshot, so a display
// change can never alter a file. WhatsApp texts and the notice template are pinned too: they follow
// the app's digits rule (Arabic-Indic for anything a person reads, Latin for phones and receipt numbers).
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
