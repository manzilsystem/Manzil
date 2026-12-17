const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// نموذج المصروف: ٤ حقول مطلوبة، وكل واحد عليه علامة «*» واحدة على اللابل بتاعه — مش جوّه الخانة.
// البديل القديم كان بيعدّ الـ`required` والعلامات كنص في الماركب.

async function openExpenseForm(page) {
    await loadShell(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الاختبار';
        state.startingBalance = 1000;
        state.residents = [];
        state.income = [];
        state.expenses = [];
        renderAll();
        const dialog = document.getElementById('expenseModal');
        dialog.classList.remove('hidden');
        dialog.style.display = 'flex';
        dialog.removeAttribute('inert');
    });
    await page.waitForTimeout(250);
}

test('the expense form marks every required field exactly once', async ({ page }) => {
    await openExpenseForm(page);
    const counts = await page.evaluate(() => {
        const form = document.getElementById('expenseForm');
        const required = Array.from(form.querySelectorAll('[required]')).filter(el => el.getBoundingClientRect().width > 0);
        const markers = Array.from(form.querySelectorAll('label span')).filter(span => span.textContent.trim() === '*' && span.getBoundingClientRect().width > 0);
        return { required: required.length, markers: markers.length };
    });
    expect(counts.required, 'the expense form should have four required fields').toBe(4);
    expect(counts.markers, `${counts.required} required fields but ${counts.markers} markers`).toBe(counts.required);
});

test('each required field carries its marker on the label, not inside the field', async ({ page }) => {
    await openExpenseForm(page);
    const result = await page.evaluate(() => {
        const form = document.getElementById('expenseForm');
        const fields = Array.from(form.querySelectorAll('[required]')).filter(el => el.getBoundingClientRect().width > 0);
        return fields.map(field => {
            const label = field.closest('label');
            const marker = label ? Array.from(label.querySelectorAll('span')).find(span => span.textContent.trim() === '*') : null;
            const markerInsideField = field.tagName === 'SELECT' || field.tagName === 'INPUT'
                ? Array.from(field.children || []).some(child => (child.textContent || '').trim() === '*')
                : false;
            return {
                id: field.id || field.name || field.tagName,
                hasLabel: Boolean(label),
                hasMarker: Boolean(marker),
                markerOnLabel: Boolean(marker && label && label.contains(marker)),
                markerInsideField
            };
        });
    });
    expect(result.length).toBe(4);
    for (const field of result) {
        expect(field.hasLabel, `${field.id}: no label`).toBe(true);
        expect(field.hasMarker, `${field.id}: no required marker on its label`).toBe(true);
        expect(field.markerInsideField, `${field.id}: the marker sits inside the field`).toBe(false);
    }
});
