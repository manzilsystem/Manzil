const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Runs only in the 1920, 2560 and 3840 Chromium projects (see playwright.config.js).
// Two things have to hold on a wide monitor: the page never scrolls sideways, and the
// content stays inside its column instead of stretching across the whole screen.
const TABS = ['dashboard', 'income', 'cashbox', 'expenses', 'residents', 'reports'];
const REPORTS = ['landlord', 'period', 'cashflow', 'apartments', 'arrears'];

async function seed(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        applyThemeToDocument('light');
        state.buildingName = 'برج الهدى';
        state.managerName = 'محمد عادل';
        state.residents = [
            { id: 'r1', name: 'د/ محمد عادل عبد الرحمن السيد', apartmentNumber: '1', monthlyAmount: 150, phone: '01000000001', createdAt: '2024-01-01T00:00:00.000Z' },
            { id: 'r2', name: 'ساكن رقم ٢ بإسم طويل جدًا للاختبار', apartmentNumber: '2', monthlyAmount: 200, phone: '01000000002', createdAt: '2024-01-01T00:00:00.000Z' },
            { id: 'r3', name: 'ساكن رقم ٣', apartmentNumber: '3', monthlyAmount: 175, phone: '01000000003', createdAt: '2024-01-01T00:00:00.000Z' }
        ];
        state.income = [
            { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 150, paymentMethod: 'cash' },
            { id: 'i2', residentId: 'r2', month: 'يناير 2024', amount: 100, paymentMethod: 'instapay' }
        ];
        state.expenses = [
            { id: 'e1', title: 'فاتورة كهرباء السلم والمصعد للعمارة', amount: 420, category: 'كهرباء', month: 'يناير 2024', date: '2024-01-05T00:00:00.000Z', cashAccountCode: 'main' }
        ];
        renderAll();
    });
}

const metrics = page => page.evaluate(() => {
    const main = document.querySelector('main#printableArea');
    const header = document.querySelector('header .container');
    const mainRect = main.getBoundingClientRect();
    const cap = parseFloat(getComputedStyle(main).maxWidth);
    const openTab = ['dashboard', 'income', 'cashbox', 'expenses', 'residents', 'reports']
        .find(name => {
            const panel = document.getElementById('tab-' + name);
            return Boolean(panel) && !panel.classList.contains('hidden');
        });
    const panel = openTab ? document.getElementById('tab-' + openTab) : null;
    const spills = [];
    if (panel) {
        for (const child of panel.children) {
            if (child.offsetParent === null) continue;
            const r = child.getBoundingClientRect();
            if (!r.width) continue;
            if (r.left < mainRect.left - 1 || r.right > mainRect.right + 1) {
                spills.push(child.id || String(child.className).slice(0, 40));
            }
        }
    }
    const headerRect = header ? header.getBoundingClientRect() : null;
    return {
        doc: document.documentElement.scrollWidth,
        vw: document.documentElement.clientWidth,
        body: document.body.scrollWidth,
        mainWidth: mainRect.width,
        mainLeft: mainRect.left,
        mainRight: mainRect.right,
        cap: Number.isFinite(cap) ? cap : null,
        openTab,
        spills,
        headerWidth: headerRect ? headerRect.width : null,
        headerCap: header ? parseFloat(getComputedStyle(header).maxWidth) : null
    };
});

async function openTab(page, tab) {
    await page.evaluate(name => switchTab(name), tab);
    await page.waitForFunction(name => {
        const panel = document.getElementById('tab-' + name);
        return Boolean(panel) && !panel.classList.contains('hidden');
    }, tab);
    await page.evaluate(() => (document.fonts ? document.fonts.ready : null));
}

function expectFitsWideScreen(m) {
    expect(m.doc).toBe(m.vw);
    expect(m.body).toBeLessThanOrEqual(m.vw);
    // The content column keeps its cap instead of stretching over the monitor.
    expect(m.cap).not.toBeNull();
    expect(m.mainWidth).toBeLessThanOrEqual(m.cap + 1);
    expect(m.mainLeft).toBeGreaterThanOrEqual(-1);
    expect(m.mainRight).toBeLessThanOrEqual(m.vw + 1);
    // Nothing inside the open tab spills out of the column.
    expect(m.spills).toEqual([]);
}

test.beforeEach(({}, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('wide-'), 'wide-screen checks run in the 1920, 2560 and 3840 projects only');
});

test('the sign-in screen fits the wide screen', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openSettingsModal === 'function');
    await page.evaluate(() => {
        const modal = document.getElementById('pinLockModal');
        modal.classList.remove('hidden');
        modal.removeAttribute('inert');
    });
    await expect(page.locator('#pinLockModal .auth-shell')).toBeVisible();
    const m = await page.evaluate(() => {
        const shell = document.querySelector('#pinLockModal .auth-shell').getBoundingClientRect();
        return {
            doc: document.documentElement.scrollWidth,
            vw: document.documentElement.clientWidth,
            left: shell.left,
            right: shell.right
        };
    });
    expect(m.doc).toBe(m.vw);
    expect(m.left).toBeGreaterThanOrEqual(-1);
    expect(m.right).toBeLessThanOrEqual(m.vw + 1);
});

for (const tab of TABS) {
    test('tab ' + tab + ' fits the wide screen', async ({ page }) => {
        await seed(page);
        await openTab(page, tab);
        expectFitsWideScreen(await metrics(page));
    });
}

test('the header keeps the same column as the page', async ({ page }) => {
    await seed(page);
    await openTab(page, 'dashboard');
    const m = await metrics(page);
    expect(m.headerWidth).not.toBeNull();
    expect(Number.isFinite(m.headerCap)).toBe(true);
    expect(m.headerWidth).toBeLessThanOrEqual(m.headerCap + 1);
    expectFitsWideScreen(m);
});

test('report panels fit the wide screen', async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page);
    await openTab(page, 'reports');
    for (const name of REPORTS) {
        const view = await page.locator('#tab-reports').getAttribute('data-report-view');
        if (view === 'panel') await page.getByRole('button', { name: 'رجوع إلى فهرس التقارير' }).click();
        const item = page.locator(`[data-report-nav="${name}"]`);
        await item.scrollIntoViewIfNeeded();
        await item.click();
        await expect(page.locator('#tab-reports')).toHaveAttribute('data-report-view', 'panel');
        const m = await metrics(page);
        expect(m.doc, 'report ' + name).toBe(m.vw);
        expect(m.spills, 'report ' + name).toEqual([]);
        expect(m.mainWidth, 'report ' + name).toBeLessThanOrEqual(m.cap + 1);
    }
});
