const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// أرضية القراءة ١٢px: بدل ما نفتش على كلاس `text-[11px]` في الملفات، بنقيس الخط المرسوم
// فعليًا في المتصفح على كل شاشة. الاختبار بيفشل لو أي نص ظاهر على الشاشة نزل تحت ١٢px.

const TABS = ['dashboard', 'income', 'cashbox', 'expenses', 'residents'];

async function seed(page) {
    await loadShell(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الهدى';
        state.managerName = 'مدير';
        state.startingBalance = 1000;
        state.residents = [1, 2, 3].map(i => ({
            id: 'r' + i, name: 'ساكن رقم ' + i, apartmentNumber: String(i), monthlyAmount: 150,
            phone: '0100000000' + i, createdAt: '2024-01-01T00:00:00.000Z',
            subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 150 }]
        }));
        state.income = [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 150, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2024-01-05T00:00:00.000Z' }];
        state.expenses = [{ id: 'e1', title: 'فاتورة كهرباء السلم', amount: 200, category: 'مرافق', month: 'يناير 2024', cashAccountCode: 'main', date: '2024-01-06T00:00:00.000Z' }];
        renderAll();
    });
}

/** كل عنصر بيحمل نص ظاهر على الشاشة وخطّه أصغر من ١٢px. */
function textBelow12(page, scope = '#app') {
    return page.evaluate((selector) => {
        const small = [];
        document.querySelectorAll(selector + ' *').forEach(el => {
            const style = getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return;
            const ownsText = Array.from(el.childNodes).some(node => node.nodeType === 3 && node.textContent.trim().length > 1);
            if (!ownsText) return;
            const box = el.getBoundingClientRect();
            if (box.width === 0 || box.height === 0) return;
            const size = parseFloat(style.fontSize);
            if (size < 12) small.push({ cls: String(el.className).slice(0, 70), size, text: el.textContent.trim().slice(0, 24) });
        });
        return small;
    }, scope);
}

test.describe('reading floor: nothing visible renders below 12px', () => {
    for (const tab of TABS) {
        test(`${tab} at 390px`, async ({ page }) => {
            await seed(page);
            await page.evaluate(t => window.switchTab(t), tab);
            await page.waitForTimeout(200);
            expect(await textBelow12(page)).toEqual([]);
        });
    }

    test('the owner portal at 390px', async ({ page }) => {
        await loadShell(page);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
        await page.evaluate(() => {
            sessionStorage.clear();
            window.currentUserRole = 'owner';
            window.currentResidentId = 'owner-floor-test';
            document.body.classList.remove('session-locked', 'modal-open');
            document.body.classList.add('owner-mode');
            const pinLock = document.getElementById('pinLockModal');
            pinLock.classList.add('hidden');
            pinLock.classList.remove('flex');
            state.buildingName = 'برج الاختبار';
            state.managerName = 'مدير الاختبار';
            state.managerPhone = '01012345678';
            state.residents = [{ id: 'owner-floor-test', name: 'مالك تجريبي', apartmentNumber: '12', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
            state.income = [{ id: 'pay-1', residentId: 'owner-floor-test', amount: 600, month: '2026-09', date: '2026-09-03', paymentMethod: 'cash', purposeCode: 'subscription' }];
            state.adjustments = [];
            state.notices = [];
            state.ownerNotifications = [];
            activeSession = { user: { id: 'owner-floor-test' } };
            window.renderAll();
            window.renderOwnerPortal();
        });
        await page.waitForSelector('#ownerPortal', { state: 'visible', timeout: 10_000 });
        await page.waitForTimeout(200);
        expect(await textBelow12(page, '#ownerPortal')).toEqual([]);
    });

    for (const [dialogId, opener] of [['residentModal', 'resident'], ['incomeModal', 'income'], ['expenseModal', 'expense']]) {
        test(`the ${opener} form keeps the 12px floor at 390px`, async ({ page }) => {
            await seed(page);
            await page.evaluate((id) => {
                const dialog = document.getElementById(id);
                dialog.classList.remove('hidden');
                dialog.style.display = 'flex';
                dialog.removeAttribute('inert');
            }, dialogId);
            await page.waitForTimeout(250);
            expect(await textBelow12(page, '#' + dialogId)).toEqual([]);
        });
    }

    test('the monthly close preview keeps the 12px floor at 390px', async ({ page }) => {
        await seed(page);
        await page.waitForFunction(() => typeof window.renderMonthlyClosePreview === 'function', undefined, { timeout: 20_000 });
        await page.evaluate(() => {
            const report = {
                month: 'مارس 2024', time_zone: 'Africa/Cairo', reconciled: true,
                totals: { opening_balance: 1000, income: 2400, expenses: 1200, net_movement: 1200, transfers_in: 0, transfers_out: 0, closing_balance: 2200 },
                accounts: {
                    main: { opening_balance: 800, income: 2000, expenses: 900, transfers_in: 0, transfers_out: 100, net_movement: 1000, closing_balance: 1800 },
                    development: { opening_balance: 200, income: 400, expenses: 300, transfers_in: 100, transfers_out: 0, net_movement: 200, closing_balance: 400 },
                    emergency: { opening_balance: 0, income: 0, expenses: 0, transfers_in: 0, transfers_out: 0, net_movement: 0, closing_balance: 0 }
                }
            };
            activeBuildingId = 'b1';
            monthlyCloseLastReport = { data: report, buildingId: 'b1', monthKey: '2024-03-01' };
            const preview = document.getElementById('monthlyClosePreview');
            preview.innerHTML = renderMonthlyClosePreview(report);
            const panel = preview.closest('[id]') || preview;
            if (panel.classList) panel.classList.remove('hidden');
            preview.style.display = 'block';
        });
        await page.waitForTimeout(250);
        expect(await textBelow12(page, '#monthlyClosePreview')).toEqual([]);
    });

    test('the settings panel at 390px', async ({ page }) => {
        await seed(page);
        await page.evaluate(() => window.openSettingsModal());
        await page.waitForSelector('#settingsModal:not(.hidden)', { timeout: 10_000 });
        await page.waitForTimeout(200);
        expect(await textBelow12(page, '#settingsModal')).toEqual([]);
    });

    test('the settings panel on a narrow phone (360px)', async ({ page }) => {
        await seed(page);
        await page.setViewportSize({ width: 360, height: 800 });
        await page.evaluate(() => window.openSettingsModal());
        await page.waitForSelector('#settingsModal:not(.hidden)', { timeout: 10_000 });
        await page.waitForTimeout(200);
        expect(await textBelow12(page, '#settingsModal')).toEqual([]);
    });
});
