const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// الشريط بيتسحب أفقيًا على الموبايل بقصد: حشو على الطرفين وسناب، فأول شريحة بتظهر كاملة
// ومفيش شريحة طالعة بره حدود الشريط، والشريط نفسه ما بيوسّعش الصفحة.
test('the residents status chips scroll cleanly: padding, snap, first chip whole', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.residents = [1, 2, 3, 4].map(i => ({ id: 'r' + i, name: 'ساكن ' + i, apartmentNumber: String(i), monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }));
        state.income = []; state.expenses = []; state.adjustments = []; state.notices = [];
        renderAll();
        switchTab('residents');
    });
    for (const width of [390, 414]) {
        await page.setViewportSize({ width, height: 844 });
        const m = await page.evaluate(() => {
            const box = document.getElementById('residentStatusChips');
            const style = getComputedStyle(box);
            const br = box.getBoundingClientRect();
            const first = box.children[0].getBoundingClientRect();
            return {
                count: box.children.length,
                padStart: parseFloat(style.paddingInlineStart) || 0,
                padEnd: parseFloat(style.paddingInlineEnd) || 0,
                snap: style.scrollSnapType || '',
                firstWhole: first.left >= br.left - 0.5 && first.right <= br.right + 0.5,
                docW: document.documentElement.scrollWidth,
                vw: innerWidth
            };
        });
        expect(m.count, 'chips at ' + width).toBe(5);
        expect(m.padStart, 'padding on both ends at ' + width).toBeGreaterThan(0);
        expect(m.padEnd, 'padding on both ends at ' + width).toBeGreaterThan(0);
        expect(m.snap, 'snap on the strip at ' + width).toContain('x');
        expect(m.firstWhole, 'first chip whole at ' + width).toBe(true);
        expect(m.docW, 'the strip must not widen the page at ' + width).toBeLessThanOrEqual(m.vw);
    }
});
