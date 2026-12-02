const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The doorman's speech bubble floats above the launcher. On phones and tablets there
// is no free corner, so it must stay hidden; wherever it does show it must not cover
// a card (it used to sit on the last accordion on 768 and hide its chevron).
const VIEWPORTS = [
    { width: 390, height: 844, label: 'phone' },
    { width: 768, height: 1024, label: 'tablet' },
    { width: 1440, height: 900, label: 'desktop' }
];

for (const vp of VIEWPORTS) {
    test(`the doorman greeting never covers a card on ${vp.label} ${vp.width}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await loadShell(page);
        await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
        await page.evaluate(() => {
            window.currentUserRole = 'manager';
            document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
            document.getElementById('pinLockModal').classList.add('hidden');
            state.buildingName = 'عمارة النور';
            state.managerName = 'محمد عادل';
            state.residents = [
                { id: 'r1', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' },
                { id: 'r2', name: 'منى حسن', apartmentNumber: '2', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }
            ];
            state.income = [{ id: 'i1', residentId: 'r1', month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash' }];
            state.expenses = [{ id: 'e1', month: 'نوفمبر ٢٠٢٦', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' }];
            renderAll();
        });
        // The floating launcher is a phone/tablet affordance; wide screens use the sidebar.
        const fabVisible = await page.locator('#assistantFab').isVisible();
        if (!fabVisible) {
            await expect(page.locator('.assistant-fab-greeting')).toBeHidden();
            return;
        }
        // Arm the bubble the same way the app does when it greets. It fades in over
        // ~1.5s, so wait for it to actually reach the screen before judging.
        await page.evaluate(() => document.getElementById('assistantFab').classList.add('is-greeting'));
        const shown = await page.waitForFunction(() => {
            const bubble = document.querySelector('.assistant-fab-greeting');
            if (!bubble) return false;
            const style = getComputedStyle(bubble);
            return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0.5;
        }, undefined, { timeout: 2500 }).then(() => true).catch(() => false);
        if (vp.width <= 1023) {
            // Phones and tablets: no room beside the launcher, so the bubble stays hidden.
            expect(shown, `bubble must stay hidden on ${vp.label}`).toBe(false);
        } else if (shown) {
            // Wider screens may greet, but never on top of a card.
            const overlaps = await page.evaluate(() => {
                const r = document.querySelector('.assistant-fab-greeting').getBoundingClientRect();
                return [...document.querySelectorAll('.app-card')].filter(c => c.getClientRects().length).filter(c => {
                    const b = c.getBoundingClientRect();
                    return r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
                }).map(c => c.id || c.className.split(' ')[0]);
            });
            expect(overlaps, `bubble overlaps ${overlaps.join(', ')}`).toEqual([]);
        }
        // The launcher itself still opens the chat.
        await page.locator('#assistantFab').click();
        await expect(page.locator('#assistantModal')).not.toHaveClass(/hidden/);
    });
}
