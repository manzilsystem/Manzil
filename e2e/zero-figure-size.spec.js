const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// الصفر في رقم كبير بيتكتب أكبر من باقي الأرقام عشان ما يتقريش كنقطة. الاختبارات التانية بتتأكد إن
// الـspan موجود؛ ده بيقيس إنه فعلاً أكبر، وده اللي الحارس النصي القديم كان بيقفله بقيمة 1.45em.

async function seed(page) {
    await loadShell(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'مدير';
        state.startingBalance = 0;
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', floor: 1, monthlyAmount: 0, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [] }];
        state.income = [];
        state.expenses = [];
        renderAll();
        window.switchTab('dashboard');
    });
    await page.waitForTimeout(250);
}

test('the zero glyph renders bigger than the digits beside it', async ({ page }) => {
    await seed(page);
    const sizes = await page.evaluate(() => {
        const zero = document.querySelector('#netBalanceDisplay .fig-zero');
        const number = document.querySelector('#netBalanceDisplay .fig-num');
        if (!zero || !number) return null;
        return {
            zero: parseFloat(getComputedStyle(zero).fontSize),
            number: parseFloat(getComputedStyle(number).fontSize),
            text: zero.textContent.trim()
        };
    });
    expect(sizes, 'the hero balance must render a zero figure').not.toBeNull();
    expect(sizes.text).toBe('٠');
    expect(sizes.zero, `zero ${sizes.zero}px vs digits ${sizes.number}px`).toBeGreaterThan(sizes.number);
});
