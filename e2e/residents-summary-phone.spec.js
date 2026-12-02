const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The summary strip sits in a two-column grid on phones, so each figure has about half the
// screen. With 9-digit amounts («محصّل الشهر» + «من …») the numbers used to spill out of their
// cell: the strip scrolled 10px sideways and the label line was cut. The figure now stacks its
// label, number and unit, so every line fits inside its own cell.
const WIDTHS = [320, 360, 390, 414];

test('the residents summary keeps 9-digit amounts inside their cell', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الهدى';
        state.managerName = 'مدير';
        state.residents = [1, 2, 3, 4].map(i => ({ id: 'r' + i, name: 'ساكن ' + i, apartmentNumber: String(i), monthlyAmount: 123456789, createdAt: '2024-01-01T00:00:00.000Z' }));
        state.income = []; state.expenses = []; state.adjustments = []; state.notices = [];
        renderAll();
    });
    await page.evaluate(() => switchTab('residents'));
    for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 844 });
        const metrics = await page.evaluate(() => {
            const box = document.getElementById('residentsSummary');
            const figures = [...box.querySelectorAll('.map-figure')].map(figure => {
                const label = figure.querySelector('span');
                const range = document.createRange();
                range.selectNodeContents(label);
                const ink = [...range.getClientRects()].filter(rect => rect.width > 0);
                const labelRect = label.getBoundingClientRect();
                return {
                    overflow: figure.scrollWidth - figure.clientWidth,
                    clipped: ink.length ? Math.max(...ink.map(rect => rect.right)) > labelRect.right + 0.5
                        || Math.min(...ink.map(rect => rect.left)) < labelRect.left - 0.5 : false
                };
            });
            return {
                doc: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth,
                stripOverflow: box.scrollWidth - box.clientWidth,
                figures
            };
        });
        expect(metrics.doc, 'page width at ' + width).toBe(metrics.vw);
        expect(metrics.stripOverflow, 'summary strip at ' + width).toBe(0);
        for (const figure of metrics.figures) {
            expect(figure.overflow, 'figure cell at ' + width).toBeLessThanOrEqual(1);
            expect(figure.clipped, 'label ink at ' + width).toBe(false);
        }
    }
});
