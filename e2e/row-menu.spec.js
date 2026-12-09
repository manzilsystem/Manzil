const fs = require('node:fs');
const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The collection row keeps one «⋯» control whose menu labels every action and keeps delete away
// from edit, instead of four unlabelled icons in a row.

const SHOT_DIR = 'test-results/row-menu';

const SEED = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    try { sessionStorage.setItem('manzilAssistantGreetingSeen', '1'); } catch (e) {}
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    state.residents = [{ id: 'r0', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', phone: '01000000000' }];
    state.income = [{ id: 'i0', residentId: 'r0', month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash', date: '2026-11-05T10:00:00.000Z' }];
    state.expenses = [];
    renderAll();
};

test('the row actions live behind one labelled menu with delete apart from edit', async ({ page }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 360, height: 1600 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    await page.evaluate(() => switchTab('income'));
    const row = page.locator('#incomeCardsList .row-menu').first();
    const toggle = row.locator('summary');
    await expect(toggle).toHaveAttribute('aria-label', 'إجراءات التحصيل');
    await expect(row.locator('.row-menu-list')).toBeHidden();
    await toggle.click();
    const labels = await row.locator('.row-menu-list button span').allInnerTexts();
    expect(labels).toEqual(['عرض الإيصال', 'إرسال إيصال واتساب', 'تعديل', 'حذف']);
    const danger = row.locator('.row-menu-list button.is-danger');
    await expect(danger).toHaveText('حذف');
    const box = await page.evaluate(() => {
        const menu = document.querySelector('#incomeCardsList .row-menu-list');
        const rect = menu.getBoundingClientRect();
        return { width: rect.width, height: rect.height, right: rect.right, viewport: window.innerWidth };
    });
    expect(box.width).toBeGreaterThan(150);
    expect(box.right).toBeLessThanOrEqual(box.viewport);
    await page.screenshot({ path: `${SHOT_DIR}/row-menu-360.png`, scale: 'device' });
});

// الكارت ما بيتحركش: المنيو بتفتح فوق الكارت جوه حدوده، والكروت اللي تحته في مكانها، وكل إجراء بيوصل له.
test('the card menu opens over its card and the cards below stay put', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 900 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        document.documentElement.style.scrollBehavior = 'auto';
        state.residents = ['1', '2', '3', '4'].map(n => ({ id: 'r' + n, name: 'ساكن ' + n, apartmentNumber: n, monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
        state.income = state.residents.map((r, i) => ({ id: 'i' + i, residentId: r.id, month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash', date: '2026-11-05T10:00:00.000Z', notes: i === 0 ? 'دفعة متأخرة عن شهور سابقة مع تسوية مديونية قديمة جدًا' : '' }));
        state.expenses = [];
        renderAll();
        switchTab('income');
    });
    // «⋯» في أعلى الكارت في كل الكروت، مهما طال النص
    const offsets = await page.evaluate(() => [...document.querySelectorAll('#incomeCardsList .income-row')].map(row => {
        const trigger = row.querySelector('.row-menu > summary').getBoundingClientRect();
        const card = row.getBoundingClientRect();
        return Math.round(trigger.top - card.top);
    }));
    expect(offsets.length).toBe(4);
    expect(new Set(offsets).size, `trigger offsets ${offsets.join(',')}`).toBe(1);
    expect(offsets[0]).toBeLessThan(24);

    for (const index of [0, 1]) {
        // الكارت اللي بيتلمس لازم يكون ظاهر كله (زي ما المستخدم بيعمل)
        await page.evaluate(i => document.querySelectorAll('#incomeCardsList > *')[i].scrollIntoView({ block: 'center' }), index);
        await page.waitForTimeout(150);
        const before = await page.evaluate(() => [...document.querySelectorAll('#incomeCardsList > *')]
            .map(card => Math.round(card.getBoundingClientRect().top + window.scrollY)));
        await page.locator('#incomeCardsList .row-menu > summary').nth(index).click();
        const state = await page.evaluate(i => {
            const menu = document.querySelectorAll('#incomeCardsList .row-menu')[i];
            const list = menu.querySelector('.row-menu-list');
            const card = menu.closest('#incomeCardsList > *');
            const cards = [...document.querySelectorAll('#incomeCardsList > *')];
            const tops = cards.map(c => Math.round(c.getBoundingClientRect().top + window.scrollY));
            const cardRect = card.getBoundingClientRect();
            const listRect = list.getBoundingClientRect();
            const covered = [...list.querySelectorAll('button')].map(button => {
                list.scrollTop = Math.max(0, button.offsetTop - 8);
                const r = button.getBoundingClientRect();
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                return hit && button.contains(hit) ? '' : button.getAttribute('data-action') + ' under ' + (hit ? hit.tagName + '.' + hit.className : 'none');
            }).filter(Boolean);
            return {
                position: getComputedStyle(list).position,
                listWidth: Math.round(listRect.width),
                cardWidth: Math.round(cardRect.width),
                insideViewport: listRect.bottom <= window.innerHeight + 2 && listRect.top >= -2,
                covered,
                tops,
                open: document.querySelectorAll('#incomeCardsList .row-menu[open]').length
            };
        }, index);
        expect(state.open, 'only one menu is open').toBe(1);
        expect(state.position, 'the menu floats over its card').toBe('absolute');
        expect(state.listWidth, 'the menu fits the card width').toBeLessThanOrEqual(state.cardWidth);
        expect(state.listWidth, 'the menu is wide enough for its labels').toBeGreaterThan(150);
        expect(state.insideViewport, 'the menu stays on screen').toBe(true);
        expect(state.covered, `menu ${index} has actions hidden behind other content`).toEqual([]);
        expect(state.tops, 'the cards below did not move').toEqual(before);
        await page.locator('#incomeCardsList .row-menu > summary').nth(index).click();
    }
});
