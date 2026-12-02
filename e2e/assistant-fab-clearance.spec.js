const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The doorman floats over the dashboard. On tablets he used to dock on the left, over the
// accordion headers - a control the manager taps - so tapping the chevron opened the chat.
// He now docks bottom-right like on phones, and the page keeps an empty lane on his side, so
// no summary, label or chevron rests underneath him. Phones keep the corner they always had.

const SEED = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    try { sessionStorage.setItem('manzilAssistantGreetingSeen', '1'); } catch (e) {}
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    const names = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف', 'هبة مصطفى', 'عمر فتحي'];
    state.residents = names.map((n, i) => ({ id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
    const months = ['يناير ٢٠٢٤', 'فبراير ٢٠٢٤', 'مارس ٢٠٢٤'];
    state.income = [];
    let k = 0;
    state.residents.forEach((r, i) => months.forEach((m, j) => { if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150, paymentMethod: j % 2 ? 'cash' : 'instapay' }); }));
    state.expenses = [
        { id: 'e1', month: 'يناير ٢٠٢٤', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' },
        { id: 'e2', month: 'فبراير ٢٠٢٤', title: 'صيانة الأسانسير', amount: 600, category: 'صيانة', cashAccountCode: 'main' }
    ];
    renderAll();
};

// Everything a tap could land on: accordion summaries (box, label and chevron) and any control.
// Measured against the part of the doorman that is actually on screen - while the page scrolls
// he tucks half behind the screen edge, so the raw box runs past the viewport.
async function underDoorman(page) {
    return page.evaluate(() => {
        const fab = document.getElementById('assistantFab');
        const raw = fab.getBoundingClientRect();
        const fr = {
            left: Math.max(raw.left, 0),
            right: Math.min(raw.right, window.innerWidth),
            top: Math.max(raw.top, 0),
            bottom: Math.min(raw.bottom, window.innerHeight)
        };
        const hit = r => r.left < fr.right && r.right > fr.left && r.top < fr.bottom && r.bottom > fr.top;
        const out = [];
        for (const s of document.querySelectorAll('summary')) {
            if (!s.getClientRects().length) continue;
            const label = s.querySelector('span') || s;
            const parts = [['box', s.getBoundingClientRect()], ['label', label.getBoundingClientRect()]];
            for (const svg of s.querySelectorAll('svg')) parts.push(['chevron', svg.getBoundingClientRect()]);
            const name = (s.textContent || '').trim().slice(0, 24);
            for (const [part, r] of parts) if (hit(r)) out.push(`${part}:${name}`);
        }
        // nothing tappable anywhere under the visible part of the launcher
        const prev = fab.style.visibility;
        fab.style.visibility = 'hidden';
        for (let x = fr.left + 3; x < fr.right - 2; x += 10) {
            for (let y = fr.top + 3; y < fr.bottom - 2; y += 10) {
                const el = document.elementFromPoint(x, y);
                const ctrl = el && el.closest('summary, button, a, [role="button"], input, select, label');
                // the doorman's own greeting bubble is part of him, not page content under him
                if (ctrl && !ctrl.closest('#assistantFab')) out.push('ctrl:' + ((ctrl.textContent || '').trim().slice(0, 20) || ctrl.tagName));
            }
        }
        fab.style.visibility = prev;
        // and the centre of every summary must belong to that summary, not to the doorman
        for (const s of document.querySelectorAll('summary')) {
            const r = s.getBoundingClientRect();
            if (!s.getClientRects().length || r.bottom < 0 || r.top > window.innerHeight) continue;
            const el = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
            if (el && el.closest('#assistantFab')) out.push('centre:' + (s.textContent || '').trim().slice(0, 24));
        }
        return [...new Set(out)];
    });
}

async function settle(page) {
    await page.waitForFunction(() => {
        const splash = document.getElementById('appSplash');
        return !splash || getComputedStyle(splash).opacity === '0' || splash.hidden;
    }, undefined, { timeout: 8000 }).catch(() => {});
    // scrolling fades the figure and tucks it away; wait for that to clear before measuring
    await page.waitForTimeout(900);
}

for (const width of [561, 768, 1023]) {
    test(`the doorman rests on empty space on ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await loadShell(page);
        await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
        await page.evaluate(SEED);
        await page.evaluate(() => switchTab('dashboard'));
        await settle(page);

        const fab = page.locator('#assistantFab');
        await expect(fab).toBeVisible();
        const box = await fab.boundingBox();
        expect(box.width, 'launcher is at least 44px wide').toBeGreaterThanOrEqual(44);
        expect(box.height, 'launcher is at least 44px tall').toBeGreaterThanOrEqual(44);

        // 1. the resting page, where the manager reads the cards
        expect(await underDoorman(page), 'launcher covers (top of page)').toEqual([]);

        // 2. scrolled to the last card, where the old left dock sat on its header
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await settle(page);
        expect(await underDoorman(page), 'launcher covers (end of page)').toEqual([]);

        // 3. and it still opens the chat when tapped
        await page.evaluate(() => window.scrollTo(0, 0));
        await settle(page);
        await fab.click();
        await expect(page.locator('#assistantModal')).not.toHaveClass(/hidden/);
    });
}

test('the doorman keeps its phone corner on 390', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(SEED);
    await page.evaluate(() => switchTab('dashboard'));
    await settle(page);
    const fab = page.locator('#assistantFab');
    await expect(fab).toBeVisible();
    const box = await fab.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    // bottom-right, the corner phones have always used - not the left dock this change removed
    expect(box.x + box.width / 2).toBeGreaterThan(390 / 2);
    await fab.click();
    await expect(page.locator('#assistantModal')).not.toHaveClass(/hidden/);
});
