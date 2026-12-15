const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// كارت «الفلوس الفعلية» في الرئيسية: صف لكل صندوق + المجمع، وأعمدة دخل/مصروف/باقي،
// والتحويل بين الصناديق نقل مش دخل ولا مصروف. الأرقام من الحركات بتاريخها الفعلي،
// والعرض شهري (الشهر الحالي افتراضي) أو «كل الشهور». الباقي في الشهر تراكمي آخر الشهر.

const SEED = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    const pin = document.getElementById('pinLockModal');
    if (pin) pin.classList.add('hidden');
    try { sessionStorage.setItem('manzilAssistantGreetingSeen', '1'); } catch (e) {}
    const now = new Date();
    const key = (offset) => {
        const date = new Date(Date.UTC(now.getFullYear(), now.getMonth() + offset, 1));
        return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    };
    const day = (monthKey, dd) => `${monthKey}-${String(dd).padStart(2, '0')}`;
    const label = monthKey => (typeof getStatementMonthLabel === 'function' ? getStatementMonthLabel(monthKey) : monthKey);
    const current = key(0);
    const previous = key(-1);
    const older = key(-2);
    window.__cashKeys = { current, previous, older };
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    state.startingBalance = 1000;
    state.cashAccountBalances = { main: 2750, development: 850, emergency: 200 };
    state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z', phone: '' }];
    state.income = [
        { id: 'i1', residentId: 'r1', month: label(current), amount: 1300, purposeCode: 'subscription', cashAccountCode: 'main', date: day(current, 5) },
        { id: 'i2', residentId: 'r1', month: label(current), amount: 500, purposeCode: 'development', cashAccountCode: 'development', date: day(current, 8) },
        { id: 'i3', residentId: 'r1', month: label(current), amount: 200, purposeCode: 'other', cashAccountCode: 'emergency', date: day(current, 10) },
        { id: 'i4', residentId: 'r1', month: label(previous), amount: 1000, purposeCode: 'subscription', cashAccountCode: 'main', date: day(previous, 5) }
    ];
    state.expenses = [
        { id: 'e1', month: label(current), amount: 150, category: 'صيانة', title: 'سباكة', cashAccountCode: 'main', date: day(current, 12) },
        { id: 'e2', month: label(older), amount: 50, category: 'صيانة', title: 'كهرباء', cashAccountCode: 'development', date: day(older, 20) }
    ];
    state.cashTransfers = [
        { id: 't1', fromAccountCode: 'main', toAccountCode: 'development', amount: 400, transferredAt: day(previous, 15) }
    ];
    renderAll();
};

const cardRows = page => page.evaluate(() => Array.from(document.querySelectorAll('#realCashRows tr'))
    .map(tr => Array.from(tr.children).map(cell => cell.textContent.trim())));

test('الشهر الحالي هو الافتراضي، والباقي فيه رصيد تراكمي آخر الشهر', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 2600 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    const keys = await page.evaluate(() => window.__cashKeys);
    const selected = await page.evaluate(() => document.getElementById('realCashMonth').value);
    expect(selected, 'الشهر الحالي افتراضي').toBe(keys.current);
    const rows = await cardRows(page);
    expect(rows.length).toBe(4);
    expect(rows[3][0]).toBe('المجمع');
    // الشهر الحالي: دخل ٢٠٠٠، مصروف ١٥٠، الباقي تراكمي ٣٨٠٠.
    expect(rows[3][1]).toContain('٢٬٠٠٠');
    expect(rows[3][2]).toContain('١٥٠');
    expect(rows[3][3]).toContain('٣٬٨٠٠');
    // الخزنة الرئيسية: دخل ١٣٠٠ ومصروف ١٥٠ والباقي ٢٧٥٠ (رصيد بداية ١٠٠٠ + حركة الشهرين).
    expect(rows[0][1]).toContain('١٬٣٠٠');
    expect(rows[0][3]).toContain('٢٬٧٥٠');
});

test('اختيار شهر تاني بيعرض حركته ورصيده التراكمي، و«كل الشهور» بيعرض الإجمالي', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 2600 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    const keys = await page.evaluate(() => window.__cashKeys);

    await page.selectOption('#realCashMonth', keys.previous);
    let rows = await cardRows(page);
    // الشهر السابق: دخل ١٠٠٠، مفيش مصروف، والباقي التراكمي ١٩٥٠
    // (١٠٠٠ رصيد بداية + ١٠٠٠ دخل − ٥٠ مصروف الشهر الأقدم).
    expect(rows[3][1]).toContain('١٬٠٠٠');
    expect(rows[3][2]).toContain('٠');
    expect(rows[3][3]).toContain('١٬٩٥٠');

    await page.selectOption('#realCashMonth', 'all');
    rows = await cardRows(page);
    // كل الشهور: دخل ٣٠٠٠، مصروف ٢٠٠، الباقي ٣٨٠٠.
    expect(rows[3][1]).toContain('٣٬٠٠٠');
    expect(rows[3][2]).toContain('٢٠٠');
    expect(rows[3][3]).toContain('٣٬٨٠٠');
    const leftHead = await page.evaluate(() => document.getElementById('realCashLeftHead').textContent.trim());
    expect(leftHead).toBe('الباقي');
});

test('الكارت بيعدي ٣٢٠px من غير سكرول أفقي، وكل أرقامه عربي-هندي', async ({ page }) => {
    for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 2600 });
        await loadShell(page);
        await page.waitForFunction(() => typeof window.renderAll === 'function');
        await page.evaluate(SEED);
        const result = await page.evaluate(() => ({
            scrollW: document.documentElement.scrollWidth,
            vw: innerWidth,
            latin: /[0-9]/.test(document.getElementById('realCashCard').textContent)
        }));
        expect(result.scrollW, `عرض ${width}`).toBeLessThanOrEqual(result.vw);
        expect(result.latin, `أرقام لاتينية عند ${width}`).toBe(false);
    }
});

test('لقطات: الشهر الحالي وشهر تاني وكل الشهور — ٣٩٠ و١٤٤٠', async ({ page }, testInfo) => {
    const shoot = async (width, height) => {
        await page.setViewportSize({ width, height });
        await page.goto('/index.html');
        await page.waitForFunction(() => typeof window.renderAll === 'function');
        await page.evaluate(SEED);
        const keys = await page.evaluate(() => window.__cashKeys);
        const shot = async (value, name) => {
            await page.selectOption('#realCashMonth', value);
            await page.evaluate(() => document.getElementById('realCashCard').scrollIntoView({ block: 'center' }));
            await page.waitForTimeout(150);
            // جوّه مجلد نتائج الاختبار: /downloads موجود عندي بس، مش على الـCI.
            await page.screenshot({ path: testInfo.outputPath(`real-cash-month-${name}-${width}.png`) });
        };
        await shot(keys.current, 'current');
        await shot(keys.previous, 'previous');
        await shot('all', 'all');
    };
    await shoot(390, 900);
    await shoot(1440, 1000);
});
