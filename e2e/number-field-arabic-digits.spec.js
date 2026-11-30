const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// A manager on an Arabic keyboard types ٣٥٠. Number fields used to drop it and the form fell back to its default.
async function openResidentForm(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof openResidentModal === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.floorCount = 3;
        state.apartmentsPerFloor = 2;
        state.residents = [];
        renderAll();
        switchTab('residents');
        openResidentModal('add');
    });
    await expect(page.locator('#residentModal')).toBeVisible();
}

test('Arabic-Indic digits typed on the keyboard reach the resident amount field as Latin digits', async ({ page }) => {
    await openResidentForm(page);
    const amount = page.locator('#residentAmount');
    await amount.click();
    await amount.fill('');
    await page.keyboard.type('٣٥٠');
    await expect(amount).toHaveValue('350');
    expect(await amount.evaluate(input => /** @type {HTMLInputElement} */ (input).valueAsNumber)).toBe(350);

    await amount.fill('');
    await page.keyboard.type('١٢٫٥');
    await expect(amount).toHaveValue('12.5');

    await amount.fill('');
    await page.keyboard.type('٧٥');
    await page.keyboard.type('0');
    await expect(amount).toHaveValue('750');

    // Latin digits keep working and nothing else is touched.
    await amount.fill('');
    await page.keyboard.type('420');
    await expect(amount).toHaveValue('420');
});

test('every number field in the app converts Arabic-Indic digits, including pasted text', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function');
    const ids = await page.evaluate(() => [...document.querySelectorAll('input[type="number"][id]')].map(input => input.id));
    expect(ids.length).toBeGreaterThan(10);
    // Each field is cloned into view with its own attributes, because most of them live in closed modals.
    const results = await page.evaluate(async idList => {
        const out = {};
        for (const id of idList) {
            const copy = /** @type {HTMLInputElement} */ (document.getElementById(id).cloneNode(false));
            copy.id = 'probe-' + id;
            copy.value = '';
            copy.removeAttribute('oninput');
            copy.style.cssText = 'position:fixed;top:0;left:0;width:200px;height:40px;z-index:99999';
            document.body.appendChild(copy);
            out[id] = copy.id;
        }
        return out;
    }, ids);
    for (const id of ids) {
        const probe = page.locator('#' + results[id]);
        await probe.focus();
        await page.keyboard.type('٤٢');
        await expect(probe, id).toHaveValue('42');
        await probe.fill('');
        await page.keyboard.insertText('٥٠٫٢٥');
        await expect(probe, id).toHaveValue('50.25');
        await probe.evaluate(input => input.remove());
    }
});

// Chrome's real IME path: a composition is updated, then committed. The text must land exactly once.
test('an IME composition of Arabic-Indic digits lands in the amount field exactly once', async ({ page }) => {
    await openResidentForm(page);
    const cdp = await page.context().newCDPSession(page);
    const amount = page.locator('#residentAmount');
    const compose = async text => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    const commit = async text => cdp.send('Input.insertText', { text });

    await amount.click();
    await amount.fill('');
    await compose('١٢');
    await compose('١٢٥٠');
    await commit('١٢٥٠');
    await expect(amount).toHaveValue('1250');

    // A second composition on the same field appends once more, never twice.
    await compose('٧٧');
    await commit('٧٧');
    await expect(amount).toHaveValue('125077');

    // Composition with a decimal mark.
    await amount.fill('');
    await compose('٣٥٫٥');
    await commit('٣٥٫٥');
    await expect(amount).toHaveValue('35.5');

    // An abandoned composition leaves the field as it was.
    await amount.fill('40');
    await compose('٩٩');
    await compose('');
    await expect(amount).toHaveValue('40');

    // Latin digits through the same IME path are untouched.
    await amount.fill('');
    await compose('820');
    await commit('820');
    await expect(amount).toHaveValue('820');
});
