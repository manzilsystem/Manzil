const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// أرضية اللمس ٤٤×٤٤ بتتقاس من الصندوق المرسوم فعليًا (getBoundingClientRect) مش من كلاس في الملف.
// البديل القديم كان بيدوّر على `min-h-[2.75rem]` في الماركب ويفشل مع أي تعديل شكلي.

const MIN = 44;

async function seed(page, { longName = false } = {}) {
    await loadShell(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate((useLongName) => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الهدى';
        state.managerName = 'مدير';
        state.startingBalance = 1000;
        state.residents = [1, 2, 3].map(i => ({
            id: 'r' + i,
            name: useLongName && i === 1 ? 'أحمد محمد عبد الرحمن السيد الطويل جدًا للاختبار' : 'ساكن ' + i,
            apartmentNumber: String(i), monthlyAmount: 150, phone: '0100000000' + i,
            createdAt: '2024-01-01T00:00:00.000Z',
            subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 150 }]
        }));
        state.income = [];
        state.expenses = [];
        renderAll();
        window.switchTab('residents');
    }, longName);
    await page.waitForTimeout(200);
}

function boxes(page, selector) {
    return page.evaluate((sel) => Array.from(document.querySelectorAll(sel))
        .map(el => {
            const box = el.getBoundingClientRect();
            return { w: Math.round(box.width), h: Math.round(box.height), label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24) };
        })
        .filter(box => box.w > 0 && box.h > 0), selector);
}

test('every control on the building map clears 44 by 44 at 390px', async ({ page }) => {
    await seed(page);
    for (const selector of ['.apt-tile', '.residents-search', '.residents-filter-btn', '.residents-chip']) {
        const found = await boxes(page, selector);
        expect(found.length, selector + ' should render at least one control').toBeGreaterThan(0);
        for (const box of found) {
            expect(box.h, `${selector} height (${box.label})`).toBeGreaterThanOrEqual(MIN);
            expect(box.w, `${selector} width (${box.label})`).toBeGreaterThanOrEqual(MIN);
        }
    }
});

test('every button inside the collection dialog clears 44 by 44', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => {
        const dialog = document.getElementById('incomeModal');
        dialog.classList.remove('hidden');
        dialog.style.display = 'flex';
        dialog.removeAttribute('inert');
    });
    await page.waitForTimeout(250);
    const buttons = await boxes(page, '#incomeModal button');
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    for (const box of buttons) {
        expect(box.h, `button height (${box.label})`).toBeGreaterThanOrEqual(MIN);
        expect(box.w, `button width (${box.label})`).toBeGreaterThanOrEqual(MIN);
    }
});

test('the rented checkbox row and the report search clear 44 by 44', async ({ page }) => {
    await seed(page);
    const row = await page.evaluate(() => {
        const dialog = document.getElementById('residentModal');
        if (dialog) { dialog.classList.remove('hidden'); dialog.style.display = 'flex'; dialog.removeAttribute('inert'); }
        const box = document.getElementById('residentIsRented');
        const label = box ? box.closest('label') : null;
        const rect = label ? label.getBoundingClientRect() : null;
        return rect ? { h: Math.round(rect.height) } : null;
    });
    expect(row, 'the rented row must exist').not.toBeNull();
    expect(row.h, 'rented row height').toBeGreaterThanOrEqual(MIN);

    const search = await page.evaluate(() => {
        window.switchTab('reports');
        const box = document.querySelector('.report-index-search');
        const rect = box ? box.getBoundingClientRect() : null;
        return rect ? { h: Math.round(rect.height) } : null;
    });
    expect(search, 'the report search must exist').not.toBeNull();
    expect(search.h, 'report search height').toBeGreaterThanOrEqual(MIN);
});

test('a long resident name wraps inside its tile instead of widening it', async ({ page }) => {
    await seed(page);
    const shortTile = await page.evaluate(() => Math.round(document.querySelector('.apt-tile').getBoundingClientRect().width));
    await seed(page, { longName: true });
    const longTile = await page.evaluate(() => Math.round(document.querySelector('.apt-tile').getBoundingClientRect().width));
    const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    expect(longTile).toBe(shortTile);
    expect(pageOverflow).toBeLessThanOrEqual(0);
    const nameBox = await page.evaluate(() => {
        const el = document.querySelector('.apt-tile-name');
        const box = el.getBoundingClientRect();
        return { w: Math.round(box.width), tile: Math.round(el.closest('.apt-tile').getBoundingClientRect().width), text: el.textContent.trim() };
    });
    expect(nameBox.text).toContain('أحمد محمد');
    expect(nameBox.w).toBeLessThanOrEqual(nameBox.tile);
});
