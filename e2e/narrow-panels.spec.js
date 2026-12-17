const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// على شاشة ٣٦٠: عناصر الإعدادات ما تتقلّصش ولا تتقص، صف تحديث النسخ الاحتياطي يفضل جوّه الكارت،
// وتلميح المساعد بيلفّ بدل ما يتقص بنقط. البديل القديم كان بيقفل كلاسات Tailwind نصية.

async function seed(page) {
    await loadShell(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الهدى';
        state.managerName = 'مدير';
        state.startingBalance = 1000;
        state.residents = [{ id: 'r1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 150 }] }];
        state.income = [];
        state.expenses = [];
        renderAll();
        window.openSettingsModal();
    });
    await page.waitForSelector('#settingsModal:not(.hidden)', { timeout: 10_000 });
    await page.waitForTimeout(250);
}

test('settings overview children keep their full height instead of shrinking', async ({ page }) => {
    await seed(page);
    const children = await page.evaluate(() => {
        const overview = document.querySelector('#settingsModal .settings-overview');
        return Array.from(overview.children).map(child => {
            const box = child.getBoundingClientRect();
            return {
                cls: String(child.className).slice(0, 40),
                height: Math.round(box.height),
                scroll: child.scrollHeight,
                client: child.clientHeight
            };
        });
    });
    expect(children.length).toBeGreaterThan(1);
    for (const child of children) {
        expect(child.height, `${child.cls} collapsed`).toBeGreaterThan(30);
        expect(child.height, `${child.cls} is clipped (${child.height} < ${child.scroll})`).toBeGreaterThanOrEqual(child.scroll - 4);
    }
});

test('the assistant composer hint wraps instead of cutting the sentence', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => {
        const dialog = document.getElementById('assistantModal');
        dialog.classList.remove('hidden');
        dialog.style.display = 'flex';
        dialog.removeAttribute('inert');
    });
    await page.waitForTimeout(300);
    const hint = await page.evaluate(() => {
        const el = document.getElementById('assistantInputHint');
        if (!el) return null;
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return {
            visible: box.width > 0,
            whiteSpace: style.whiteSpace,
            textOverflow: style.textOverflow,
            overflowX: style.overflow,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            lines: Math.round(box.height / (parseFloat(style.lineHeight) || parseFloat(style.fontSize)))
        };
    });
    expect(hint, 'the composer hint must exist').not.toBeNull();
    expect(hint.visible).toBe(true);
    expect(hint.whiteSpace).toBe('normal');
    expect(hint.textOverflow).not.toBe('ellipsis');
    expect(hint.scrollWidth, 'the hint is cut horizontally').toBeLessThanOrEqual(hint.clientWidth + 1);
});
