const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The header partial serves the owner and the manager portal. These checks pin the shape the
// owner sees: one row from 320px up, a name that ellipsises instead of running under the buttons,
// one icon size, square buttons, and a header that shares the page's content column on desktop.
const PHONE_WIDTHS = [320, 360, 375, 390, 530];
const DESKTOP_WIDTHS = [1024, 1280, 1440];

async function openOwnerPortal(page, width, buildingName = 'برج الهدي') {
    await page.setViewportSize({ width, height: 800 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate((name) => {
        window.currentUserRole = 'owner';
        window.currentResidentId = 'owner-header-test';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = name;
        state.residents = [{ id: 'owner-header-test', name: 'مالك تجريبي', apartmentNumber: '12', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = []; state.adjustments = []; state.notices = []; state.ownerNotifications = [];
        window.renderAll();
        window.renderOwnerPortal();
    }, buildingName);
}

function readHeader(page) {
    return page.evaluate(() => {
        const header = document.querySelector('header');
        const container = header.querySelector('.container');
        const brand = container.children[0];
        const icons = container.children[1];
        const title = document.getElementById('headerBuildingTitle');
        const dot = header.querySelector('.header-sync-dot');
        const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
        const buttons = [...header.querySelectorAll('button')]
            .filter((button) => button.getBoundingClientRect().width > 0)
            .map((button) => {
                const box = button.getBoundingClientRect();
                const icon = [...button.querySelectorAll('i, svg')].find((el) => el.getBoundingClientRect().width > 0);
                // Font Awesome draws a glyph (its size is the font size); the theme toggle draws an SVG.
                const iconSize = icon
                    ? Math.round(icon.tagName.toLowerCase() === 'svg' ? icon.getBoundingClientRect().width : parseFloat(getComputedStyle(icon).fontSize))
                    : null;
                return {
                    id: button.id,
                    width: Math.round(box.width),
                    height: Math.round(box.height),
                    iconSize
                };
            });
        return {
            header: rect(header),
            brand: rect(brand),
            icons: rect(icons),
            title: rect(title),
            titleClipped: title.scrollWidth - title.clientWidth,
            dotDisplay: dot ? getComputedStyle(dot).display : null,
            buttons,
            docWidth: document.documentElement.scrollWidth,
            viewWidth: document.documentElement.clientWidth
        };
    });
}

test('the header status stays on one line at 360 wide and the portal still says read-only', async ({ page }) => {
    await openOwnerPortal(page, 360);
    const status = page.locator('#syncStatus');
    await expect(status).toHaveText('حساب مالك');
    const box = await status.boundingBox();
    expect(box.height).toBeLessThan(24);
    await expect(page.locator('#ownerPortal')).toContainText('للاطلاع فقط');
});

for (const width of PHONE_WIDTHS) {
    test(`owner header keeps one row, one icon size and no overlap at ${width}px`, async ({ page }) => {
        await openOwnerPortal(page, width);
        const m = await readHeader(page);
        expect(m.icons.y < m.brand.bottom && m.icons.bottom > m.brand.y, 'brand and buttons share a row').toBe(true);
        expect(m.header.height, 'header stays compact').toBeLessThanOrEqual(88);
        expect(m.docWidth, 'no horizontal overflow').toBe(m.viewWidth);
        expect(m.icons.right, 'buttons never run under the building name').toBeLessThanOrEqual(m.title.x + 0.5);
        expect(new Set(m.buttons.map((b) => b.width)), 'square buttons').toEqual(new Set(m.buttons.map((b) => b.height)));
        expect(new Set(m.buttons.map((b) => b.iconSize)).size, 'one icon size').toBe(1);
        expect(m.buttons[0].iconSize).toBe(18);
    });
}

test('a long building name ellipsises instead of running under the buttons', async ({ page }) => {
    await openOwnerPortal(page, 390, 'عمارة النور السكنية الجديدة');
    const m = await readHeader(page);
    expect(m.icons.y < m.brand.bottom && m.icons.bottom > m.brand.y, 'the long name does not push the buttons to a second row').toBe(true);
    expect(m.header.height).toBeLessThanOrEqual(88);
    expect(m.titleClipped, 'the name is truncated, not spilling out').toBeGreaterThan(0);
    expect(m.icons.right, 'no overlap between the name and the buttons').toBeLessThanOrEqual(m.title.x + 0.5);
});

for (const width of DESKTOP_WIDTHS) {
    test(`header sits on the page content column at ${width}px`, async ({ page }) => {
        await openOwnerPortal(page, width);
        const m = await page.evaluate(() => {
            const header = document.querySelector('header');
            const logo = header.querySelector('.header-brand-mark').getBoundingClientRect();
            const icons = header.querySelector('.container').children[1].getBoundingClientRect();
            const card = document.querySelector('main .app-card, main section').getBoundingClientRect();
            return { logoRight: logo.right, iconsLeft: icons.left, cardLeft: card.left, cardRight: card.right };
        });
        expect(Math.abs(m.logoRight - m.cardRight), 'logo lines up with the cards').toBeLessThanOrEqual(1);
        expect(Math.abs(m.iconsLeft - m.cardLeft), 'buttons line up with the cards').toBeLessThanOrEqual(1);
    });
}

test('the owner header has no pulsing sync dot', async ({ page }) => {
    await openOwnerPortal(page, 390);
    const m = await readHeader(page);
    expect(m.dotDisplay).toBe('none');
    await expect(page.locator('#syncStatus')).toHaveText('حساب مالك');
});

test('the manager header keeps the live sync dot', async ({ page }) => {
    // 530px: above the 420px line where the manager's live sync line is hidden on purpose.
    await openOwnerPortal(page, 530);
    await page.evaluate(() => document.body.classList.remove('owner-mode'));
    await expect(page.locator('header .header-sync-dot')).toBeVisible();
});

// The building name is the header's priority: from 360px up it shows whole, and the status line
// under it is the part that truncates. A viewport-percentage cap on the title is exactly the bug
// these two tests were written to catch.
for (const width of [360, 375, 390, 530]) {
    test(`the building name shows whole at ${width}px`, async ({ page }) => {
        await openOwnerPortal(page, width);
        const m = await page.evaluate(() => {
            const title = document.getElementById('headerBuildingTitle');
            return { text: title.textContent.trim(), need: title.scrollWidth, have: title.clientWidth };
        });
        expect(m.text).toBe('برج الهدي');
        expect(m.need, 'the name is not truncated').toBeLessThanOrEqual(m.have + 1);
        const label = await page.evaluate(() => {
            const status = document.getElementById('syncStatus');
            const row = status.parentElement;
            return { text: status.textContent.trim(), shown: status.offsetParent !== null, need: row.scrollWidth, have: row.clientWidth };
        });
        expect(label.text).toBe('حساب مالك');
        expect(label.shown, `owner label visible at ${width}`).toBe(true);
        expect(label.need, `owner label not clipped at ${width}`).toBeLessThanOrEqual(label.have + 1);
    });
}

test('at 320px the name stays whole and the status line gives way', async ({ page }) => {
    await openOwnerPortal(page, 320);
    const m = await page.evaluate(() => {
        document.getElementById('signupAdminBtn').classList.remove('hidden');
        document.getElementById('accessSwitchBtn').classList.remove('hidden');
        document.getElementById('syncStatus').textContent = 'Supabase — مدير';
        const title = document.getElementById('headerBuildingTitle');
        const status = document.getElementById('syncStatus').parentElement;
        const css = getComputedStyle(status);
        return {
            titleNeed: title.scrollWidth,
            titleHave: title.clientWidth,
            statusOverflow: css.overflow,
            statusTextOverflow: css.textOverflow,
            statusWhiteSpace: css.whiteSpace,
        };
    });
    expect(m.titleNeed, 'the name is not the thing that gets cut').toBeLessThanOrEqual(m.titleHave + 1);
    expect(m.statusOverflow, 'the status line carries the overflow').toBe('hidden');
    expect(m.statusTextOverflow).toBe('ellipsis');
    expect(m.statusWhiteSpace).toBe('nowrap');
});

// No header text may ever be clipped: under 420px the manager's live sync line is hidden outright
// (a half-cut word reads worse than no line), while the owner's short fixed label always shows.
// 320px is the tightest row in the app, so both rules are checked there in one page load.
test('at 320px the name and the owner label both show whole, and the manager status is hidden', async ({ page }) => {
    await openOwnerPortal(page, 320);
    const owner = await page.evaluate(() => {
        const status = document.getElementById('syncStatus');
        const row = status.parentElement;
        const title = document.getElementById('headerBuildingTitle');
        return {
            text: status.textContent.trim(),
            shown: status.offsetParent !== null,
            statusNeed: row.scrollWidth,
            statusHave: row.clientWidth,
            titleNeed: title.scrollWidth,
            titleHave: title.clientWidth,
        };
    });
    expect(owner.titleNeed, 'the building name is whole').toBeLessThanOrEqual(owner.titleHave + 1);
    expect(owner.text).toBe('حساب مالك');
    expect(owner.shown, 'the owner label stays visible').toBe(true);
    expect(owner.statusNeed, 'the owner label is not clipped').toBeLessThanOrEqual(owner.statusHave + 1);

    const manager = await page.evaluate(() => {
        document.body.classList.remove('owner-mode');
        document.getElementById('syncStatus').textContent = 'Supabase — مدير';
        return document.getElementById('syncStatus').offsetParent !== null;
    });
    expect(manager, 'the manager status line is hidden, not clipped').toBe(false);
});
