const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Real names are long: "د/ محمد عادل عبد الرحمن السيد". The apartment tile used to keep the
// name on one line and grow past the phone edge (46px of page scroll at 320). It wraps onto
// a second line now, and the 12px font never shrinks below the readable minimum.
const LONG_NAME = 'د/ محمد عادل عبد الرحمن السيد إبراهيم الششتاوي';

async function openResidents(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(name => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الهدى';
        state.managerName = 'مدير';
        state.residents = [1, 2, 3, 4].map(i => ({
            id: 'r' + i,
            name: name + ' ' + i,
            apartmentNumber: String(i),
            monthlyAmount: 150,
            phone: '0100000000' + i,
            createdAt: '2024-01-01T00:00:00.000Z'
        }));
        state.income = [];
        state.expenses = [];
        renderAll();
        switchTab('residents');
    }, LONG_NAME);
    await page.waitForFunction(() => {
        const panel = document.getElementById('tab-residents');
        return Boolean(panel) && !panel.classList.contains('hidden') && panel.querySelector('.apt-tile-name');
    });
    await page.evaluate(() => (document.fonts ? document.fonts.ready : null));
}

for (const width of [320, 360, 390]) {
    test(`a long apartment name wraps inside its tile at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openResidents(page);

        const m = await page.evaluate(() => {
            const names = [...document.querySelectorAll('.apt-tile-name')];
            const tiles = [...document.querySelectorAll('.apt-tile')];
            const first = names[0];
            const cs = getComputedStyle(first);
            const lineHeight = parseFloat(cs.lineHeight);
            return {
                doc: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth,
                body: document.body.scrollWidth,
                fontSize: parseFloat(cs.fontSize),
                lines: names.map(el => Math.round(el.getBoundingClientRect().height / lineHeight)),
                outside: names.filter(el => {
                    const name = el.getBoundingClientRect();
                    const tile = el.closest('.apt-tile').getBoundingClientRect();
                    return name.left < tile.left - 1 || name.right > tile.right + 1;
                }).length,
                tileSpill: Math.max(...tiles.map(t => t.scrollWidth - t.clientWidth)),
                count: names.length
            };
        });

        expect(m.count).toBeGreaterThan(0);
        // The page itself never scrolls sideways.
        expect(m.doc).toBe(m.vw);
        expect(m.body).toBeLessThanOrEqual(m.vw);
        // Every name is drawn inside its own tile, on one or two lines.
        expect(m.outside).toBe(0);
        expect(m.tileSpill).toBeLessThanOrEqual(1);
        expect(Math.max(...m.lines)).toBeLessThanOrEqual(2);
        expect(Math.min(...m.lines)).toBeGreaterThanOrEqual(1);
        // Readable size, never shrunk to fit.
        expect(m.fontSize).toBeGreaterThanOrEqual(12);
    });
}
