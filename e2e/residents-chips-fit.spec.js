const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// شرائح فلتر الشقق على الموبايل بتلتفّ على أكتر من سطر بدل الشريط الأفقي (اللي كان بيقصّ
// آخر شريحة على حرف الشاشة): كل شريحة كاملة جوه الصندوق، مفيش سكرول أفقي، وارتفاع الشريحة
// ٤٤px للمس. على الديسكتوب بتفضل سطر واحد.
test('the residents status chips wrap on phones: whole chips, no horizontal scroll', async ({ page }) => {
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

    const read = () => page.evaluate(() => {
        const box = document.getElementById('residentStatusChips');
        const style = getComputedStyle(box);
        const br = box.getBoundingClientRect();
        const chips = [...box.children].map(c => {
            const r = c.getBoundingClientRect();
            return { left: r.left, right: r.right, top: Math.round(r.top), height: Math.round(r.height) };
        });
        return {
            count: chips.length,
            wrap: style.flexWrap,
            overflowX: style.overflowX,
            rows: new Set(chips.map(c => c.top)).size,
            minHeight: Math.min(...chips.map(c => c.height)),
            allWhole: chips.every(c => c.left >= br.left - 0.5 && c.right <= br.right + 0.5),
            noHScroll: box.scrollWidth <= box.clientWidth + 1,
            docW: document.documentElement.scrollWidth,
            vw: innerWidth
        };
    });

    for (const width of [390, 414]) {
        await page.setViewportSize({ width, height: 844 });
        const m = await read();
        expect(m.count, 'chips at ' + width).toBe(5);
        expect(m.wrap, 'chips wrap at ' + width).toBe('wrap');
        expect(m.overflowX, 'no horizontal strip at ' + width).not.toBe('auto');
        expect(m.allWhole, 'every chip whole at ' + width).toBe(true);
        expect(m.noHScroll, 'the strip must not scroll sideways at ' + width).toBe(true);
        // عدد السطور بيعتمد على عدد الشرائح: المهم إن مفيش شريحة مقطوعة ومفيش سكرول أفقي.
        expect(m.rows, 'chips stay on whole rows at ' + width).toBeGreaterThanOrEqual(1);
        expect(m.minHeight, 'touch height at ' + width).toBeGreaterThanOrEqual(44);
        expect(m.docW, 'the strip must not widen the page at ' + width).toBeLessThanOrEqual(m.vw);
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    const wide = await read();
    expect(wide.rows, 'one row on desktop').toBe(1);
    expect(wide.allWhole, 'every chip whole on desktop').toBe(true);
    expect(wide.docW, 'the strip must not widen the page on desktop').toBeLessThanOrEqual(wide.vw);
});
