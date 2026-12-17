const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// عنوان «حركة الصناديق الشهرية» لازم يفضل سطر واحد على الموبايل. البديل القديم كان بيقفل قاعدة CSS
// نصية؛ هنا بنقيس ارتفاع السطر المرسوم ونقارنه بـline-height الفعلي.

async function seed(page, width) {
    await loadShell(page);
    await page.setViewportSize({ width, height: 844 });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الهدى';
        state.managerName = 'مدير';
        state.startingBalance = 1000;
        state.residents = [{ id: 'r1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 150 }] }];
        state.income = [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 150, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2024-01-05T00:00:00.000Z' }];
        state.expenses = [];
        renderAll();
        window.switchTab('cashbox');
    });
    await page.waitForTimeout(200);
}

function titleBox(page) {
    return page.evaluate(() => {
        const title = document.querySelector('.cashbox-card-title');
        if (!title) return null;
        const box = title.getBoundingClientRect();
        const style = getComputedStyle(title);
        return {
            height: box.height,
            lineHeight: parseFloat(style.lineHeight) || parseFloat(style.fontSize),
            width: box.width,
            text: title.textContent.trim()
        };
    });
}

for (const width of [390, 430, 360]) {
    test(`the cashbox title stays on one line at ${width}px`, async ({ page }) => {
        await seed(page, width);
        const box = await titleBox(page);
        expect(box, 'the cashbox card title must exist').not.toBeNull();
        expect(box.text.length).toBeGreaterThan(5);
        expect(box.height, `title height ${box.height} vs line ${box.lineHeight}`).toBeLessThanOrEqual(box.lineHeight * 1.25);
    });
}

test('the title keeps its full text and does not shrink away on a wide screen', async ({ page }) => {
    await seed(page, 1280);
    const box = await titleBox(page);
    expect(box.text).toContain('حركة الصناديق');
    expect(box.width).toBeGreaterThan(120);
    expect(box.height).toBeLessThanOrEqual(box.lineHeight * 1.25);
});
