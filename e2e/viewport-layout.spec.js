const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Runs only in the 1024 and 1280 Chromium projects (see playwright.config.js).
const REPORTS = ['landlord', 'period', 'cashflow', 'expenses', 'expenseVariance', 'paymentMethods', 'collectionCurve', 'annualSummary', 'cashForecast', 'statement', 'ownerStatements', 'apartments', 'arrears', 'paymentBehavior', 'adjustments', 'monthlyClose', 'audit'];
const TABS = ['dashboard', 'income', 'cashbox', 'expenses', 'residents', 'reports'];
const THEMES = ['dark', 'light'];

async function seed(page, theme) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(t => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        applyThemeToDocument(t);
        state.buildingName = 'برج الهدى';
        state.managerName = 'مدير';
        state.residents = [1, 2, 3].map(i => ({ id: 'r' + i, name: 'ساكن رقم ' + i + ' بإسم طويل جدًا للاختبار', apartmentNumber: String(i), monthlyAmount: 150, phone: '0100000000' + i, createdAt: '2024-01-01T00:00:00.000Z' }));
        state.income = [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 150, paymentMethod: 'cash' }];
        state.expenses = [{ id: 'e1', title: 'فاتورة كهرباء السلم والمصعد للعمارة', amount: 420, category: 'كهرباء', month: 'يناير 2024', date: '2024-01-05T00:00:00.000Z' }];
        renderAll();
    }, theme);
}

const overflow = page => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));

test.beforeEach(({}, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('viewport-'), 'mid-width layout checks run in the 1024 and 1280 projects only');
});

for (const theme of THEMES) {
    test.describe(theme + ': no horizontal overflow at mid widths', () => {
        for (const tab of TABS) {
            test('tab ' + tab, async ({ page }) => {
                await seed(page, theme);
                await page.evaluate(t => switchTab(t), tab);
                await page.waitForFunction(t => {
                    const panel = document.getElementById('tab-' + t);
                    return Boolean(panel) && !panel.classList.contains('hidden');
                }, tab);
                await page.evaluate(() => (document.fonts ? document.fonts.ready : null));
                const m = await overflow(page);
                expect(m.sw).toBe(m.cw);
                expect(m.bw).toBeLessThanOrEqual(m.cw);
            });
        }

        for (const [label, names] of [['first half', REPORTS.slice(0, 8)], ['second half', REPORTS.slice(8)]]) {
            test('report panels, ' + label, async ({ page }) => {
                test.setTimeout(75_000);
                await seed(page, theme);
                await page.evaluate(() => switchTab('reports'));
                for (const name of names) {
                    const view = await page.locator('#tab-reports').getAttribute('data-report-view');
                    if (view === 'panel') await page.getByRole('button', { name: 'رجوع إلى فهرس التقارير' }).click();
                    const item = page.locator(`[data-report-nav="${name}"]`);
                    await item.scrollIntoViewIfNeeded();
                    await item.click();
                    await expect(page.locator('#tab-reports')).toHaveAttribute('data-report-view', 'panel');
                    const m = await overflow(page);
                    expect(m.sw, 'report ' + name).toBe(m.cw);
                }
            });
        }

        test('settings overview and every settings tab', async ({ page }) => {
            await seed(page, theme);
            await page.evaluate(() => openSettingsModal());
            let m = await overflow(page);
            expect(m.sw).toBe(m.cw);
            for (const tab of ['building', 'payments', 'subscriptions', 'appearance', 'backup', 'receipts', 'reminders', 'account', 'abdo']) {
                await page.evaluate(t => switchSettingsTab(t), tab);
                m = await overflow(page);
                expect(m.sw, 'settings ' + tab).toBe(m.cw);
            }
        });

        test('income, expense and notice modals fit the viewport', async ({ page }) => {
            await seed(page, theme);
            const size = page.viewportSize();
            const openers = {
                'openNewIncomeModal()': () => openNewIncomeModal(),
                'openExpenseModal()': () => openExpenseModal(),
                "openModal('noticeModal')": () => openModal('noticeModal')
            };
            for (const open of Object.keys(openers)) {
                await page.evaluate(`(${openers[open].toString()})()`);
                const m = await overflow(page);
                expect(m.sw, open).toBe(m.cw);
                const box = await page.evaluate(() => {
                    const card = [...document.querySelectorAll('[role="dialog"]:not(.hidden) > .app-card')].pop();
                    if (!card) return null;
                    const r = card.getBoundingClientRect();
                    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
                });
                expect(box, open + ' dialog card').not.toBeNull();
                expect(box.left, open).toBeGreaterThanOrEqual(-1);
                expect(box.right, open).toBeLessThanOrEqual(size.width + 1);
                expect(box.bottom, open).toBeLessThanOrEqual(size.height + 1);
                await page.evaluate(() => document.querySelectorAll('[role="dialog"]:not(.hidden)').forEach(d => d.classList.add('hidden')));
            }
        });
    });
}
