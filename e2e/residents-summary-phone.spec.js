const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The summary strip sits in a two-column grid on phones, so each figure has about half the
// screen. The figure keeps its label, number and unit on one line while they fit: ordinary
// amounts keep the compact strip, and only an amount that outgrows its cell drops to a second
// line, so the strip never scrolls sideways and the label line is never cut.
const WIDTHS = [320, 360, 390, 414];

const seed = (page, monthlyAmount) => page.evaluate(amount => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    state.buildingName = 'برج الهدى';
    state.managerName = 'مدير';
    state.residents = [1, 2, 3, 4].map(i => ({ id: 'r' + i, name: 'ساكن ' + i, apartmentNumber: String(i), monthlyAmount: amount, createdAt: '2024-01-01T00:00:00.000Z' }));
    const month = getCurrentMonth();
    // Ordinary months come in paid, so the strip shows the collected figure too.
    state.income = amount > 10000 ? [] : [1, 2, 3, 4].map(i => ({ id: 'p' + i, residentId: 'r' + i, month, amount, purposeCode: 'subscription', date: '2024-01-01T00:00:00.000Z' }));
    state.expenses = []; state.adjustments = []; state.notices = [];
    renderAll();
}, monthlyAmount);

const measure = page => page.evaluate(() => {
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
        height: Math.round(box.getBoundingClientRect().height * 100) / 100,
        figures
    };
});

test('the residents summary keeps 9-digit amounts inside their cell', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await seed(page, 123456789);
    await page.evaluate(() => switchTab('residents'));
    for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 844 });
        const metrics = await measure(page);
        expect(metrics.doc, 'page width at ' + width).toBe(metrics.vw);
        expect(metrics.stripOverflow, 'summary strip at ' + width).toBe(0);
        for (const figure of metrics.figures) {
            expect(figure.overflow, 'figure cell at ' + width).toBeLessThanOrEqual(1);
            expect(figure.clipped, 'label ink at ' + width).toBe(false);
        }
    }
});

test('the residents summary stays compact with ordinary amounts', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await seed(page, 150);
    await page.evaluate(() => switchTab('residents'));
    for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 844 });
        const metrics = await measure(page);
        expect(metrics.stripOverflow, 'summary strip at ' + width).toBe(0);
        // One line per figure plus the bar row: about 55px. Only the narrowest phones wrap, and
        // only the one figure whose amount outgrows a 126px cell.
        expect(metrics.height, 'strip height at ' + width).toBeLessThanOrEqual(width < 360 ? 80 : 60);
        for (const figure of metrics.figures) {
            expect(figure.clipped, 'label ink at ' + width).toBe(false);
        }
    }
});
