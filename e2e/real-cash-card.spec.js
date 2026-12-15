const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// كارت «الفلوس الفعلية» في الرئيسية: صف لكل صندوق + المجمع، وأعمدة دخل/مصروف/باقي،
// والتحويل بين الصناديق نقل مش دخل ولا مصروف. الأرقام من الحركات بتاريخها الفعلي.

const SEED = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    const pin = document.getElementById('pinLockModal');
    if (pin) pin.classList.add('hidden');
    try { sessionStorage.setItem('manzilAssistantGreetingSeen', '1'); } catch (e) {}
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    state.startingBalance = 1000;
    state.cashAccountBalances = { main: 1650, development: 850, emergency: 300 };
    state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z', phone: '' }];
    state.income = [
        { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 1000, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-05' },
        { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 500, purposeCode: 'development', cashAccountCode: 'development', date: '2024-02-10' },
        { id: 'i3', residentId: 'r1', month: 'مارس 2024', amount: 300, purposeCode: 'subscription', cashAccountCode: '', date: '2024-03-01' },
        { id: 'i4', residentId: 'r1', month: 'يناير 2024', amount: 200, purposeCode: 'other', cashAccountCode: 'emergency', date: '2024-01-20' }
    ];
    state.expenses = [
        { id: 'e1', month: 'يناير 2024', amount: 150, category: 'صيانة', title: 'سباكة', cashAccountCode: 'main', date: '2024-01-15' },
        { id: 'e2', month: 'فبراير 2024', amount: 50, category: 'صيانة', title: 'كهرباء', cashAccountCode: 'development', date: '2024-02-20' }
    ];
    state.cashTransfers = [
        { id: 't1', fromAccountCode: 'main', toAccountCode: 'development', amount: 400, transferredAt: '2024-02-15' },
        { id: 't2', fromAccountCode: 'main', toAccountCode: 'emergency', amount: 100, transferredAt: '2024-03-05' }
    ];
    renderAll();
};

test('كارت الفلوس الفعلية: صفوف وأعمدة وأرقام صح', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 2400 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    const card = page.locator('#realCashCard');
    await expect(card).toBeVisible();
    const rows = await page.evaluate(() => Array.from(document.querySelectorAll('#realCashRows tr'))
        .map(tr => Array.from(tr.children).map(cell => cell.textContent.trim())));
    expect(rows.length).toBe(4);
    expect(rows[3][0]).toBe('المجمع');
    // ٢٨٠٠ = ١٠٠٠ رصيد بداية + ٢٠٠٠ دخل − ٢٠٠ مصروف (التحويلات بتلغي بعضها).
    expect(rows[3][3]).toContain('٢٬٨٠٠');
    expect(rows[3][1]).toContain('٢٬٠٠٠');
    expect(rows[3][2]).toContain('٢٠٠');
    // مفيش عمود بيتقص على ٣٩٠.
    const overflow = await page.evaluate(() => {
        const table = document.querySelector('.dash-real-cash-table');
        return table.scrollWidth - table.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(1);
    // كل أرقام الكارت عربي-هندي: ولا رقم لاتيني واحد في الكارت كله.
    const hasLatinDigit = await page.evaluate(() => /[0-9]/.test(document.getElementById('realCashCard').textContent));
    expect(hasLatinDigit, 'مفيش أرقام لاتينية في الكارت').toBe(false);
});

test('لقطات الكارت: موبايل ٣٩٠ وكمبيوتر ١٤٤٠', async ({ page }, testInfo) => {
    const shoot = async (width, height, file) => {
        await page.setViewportSize({ width, height });
        await page.goto('/index.html');
        await page.waitForFunction(() => typeof window.renderAll === 'function');
        await page.evaluate(SEED);
        await page.evaluate(() => document.getElementById('realCashCard').scrollIntoView({ block: 'center' }));
        await page.screenshot({ path: file, fullPage: false });
    };
    // الافتراضي جوّه مجلد نتائج الاختبار: /downloads موجود عندي بس، مش على الـCI.
    await shoot(390, 900, process.env.SHOT_390 || testInfo.outputPath('real-cash-after-390.png'));
    await shoot(1440, 1000, process.env.SHOT_1440 || testInfo.outputPath('real-cash-after-1440.png'));
});
