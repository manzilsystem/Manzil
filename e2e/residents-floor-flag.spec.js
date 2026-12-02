const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The floor band header shows that floor's total arrears beside the floor label. The amount
// and its currency have to stay fully visible at every width: a raised font may wrap the
// flag, but it must never be cut with an ellipsis or run into the centered floor label.
const WIDTHS = [320, 360, 390, 414, 768, 1440];

const SEED = () => {
    document.body.classList.remove('session-locked', 'owner-mode');
    const lock = document.getElementById('pinLockModal');
    if (lock) lock.classList.add('hidden');
    window.currentUserRole = 'manager';
    state.buildingName = 'برج الهدى';
    state.defaultSubscription = 300;
    const mk = (id, name, apt, floor, amount) => ({
        id, name, apartmentNumber: apt, floor, monthlyAmount: amount,
        phone: '0100000000' + id.slice(-1), subscriptionRates: [],
        billingStartMonth: '2026-01-01', createdAt: '2025-01-01T00:00:00Z'
    });
    state.residents = [
        mk('r1', 'أحمد علي محمد', '11', '1', 2040),
        mk('r2', 'سيد إبراهيم', '12', '1', 2310),
        mk('r3', 'محمود عبد الله', '21', '2', 2935)
    ];
    state.income = []; state.expenses = []; state.adjustments = [];
    state.notices = []; state.ownerNotifications = [];
    renderAll();
};

const MEASURE = () => [...document.querySelectorAll('.floor-band-flag')].map(flag => {
    const range = document.createRange();
    range.selectNodeContents(flag);
    const lines = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
    const box = flag.getBoundingClientRect();
    const head = flag.closest('.floor-band-head').getBoundingClientRect();
    const band = flag.closest('.floor-band').getBoundingClientRect();
    const label = flag.closest('.floor-band-head').querySelector('.floor-band-label');
    const labelRange = document.createRange();
    labelRange.selectNodeContents(label);
    const labelInk = [...labelRange.getClientRects()][0];
    const style = getComputedStyle(flag);
    return {
        text: flag.textContent.replace(/\s+/g, ' ').trim(),
        textOverflow: style.textOverflow,
        overflowX: flag.scrollWidth - flag.clientWidth,
        lines: lines.length,
        inkLeft: Math.min(...lines.map(r => r.left)),
        inkRight: Math.max(...lines.map(r => r.right)),
        inkTop: Math.min(...lines.map(r => r.top)),
        inkBottom: Math.max(...lines.map(r => r.bottom)),
        labelInkRight: labelInk.right,
        headTop: head.top, headBottom: head.bottom, headLeft: head.left, headRight: head.right,
        bandLeft: band.left, bandRight: band.right
    };
});

test('floor arrears flag shows the whole amount at every width', async ({ page }) => {
    test.setTimeout(180000);
    for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await loadShell(page);
        await page.evaluate(SEED);
        await page.evaluate(() => switchTab('residents'));
        await page.waitForTimeout(250);

        const rows = await page.evaluate(MEASURE);
        expect(rows.length, `no arrears flag rendered at ${width}px`).toBeGreaterThan(0);
        for (const row of rows) {
            expect(row.text, `flag lost its amount at ${width}px`).toMatch(/متأخرات\s+[٠-٩\d٬]+\s+ج\.م/);
            expect(row.textOverflow, `flag still uses an ellipsis at ${width}px`).not.toBe('ellipsis');
            expect(row.overflowX, `flag content is wider than its box at ${width}px: ${row.text}`).toBeLessThanOrEqual(1);
            // the text has to sit inside the header row, not spill out of it
            expect(row.inkTop, `flag text spills above the header at ${width}px`).toBeGreaterThanOrEqual(row.headTop - 2);
            expect(row.inkBottom, `flag text spills below the header at ${width}px`).toBeLessThanOrEqual(row.headBottom + 2);
            // and it has to stop before the centered floor label starts
            expect(row.inkLeft, `flag runs into the floor label at ${width}px: ${row.text}`).toBeGreaterThanOrEqual(row.labelInkRight - 1);
            expect(row.inkRight, `flag leaves the band at ${width}px`).toBeLessThanOrEqual(row.bandRight + 1);
        }
    }
});
