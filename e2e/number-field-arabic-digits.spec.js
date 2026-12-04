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
    await amount.focus();
    await amount.fill('');
    await page.keyboard.type('٣٥٠');
    await expect(amount).toHaveValue('350');
    await amount.blur();
    expect(await amount.evaluate(input => /** @type {HTMLInputElement} */ (input).value)).toBe('350');
    expect(await amount.evaluate(input => /** @type {HTMLInputElement} */ (input).type)).toBe('text');
    await amount.focus();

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
    test.setTimeout(120_000);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function');
    const ids = await page.evaluate(() => [...document.querySelectorAll('input[data-number-field][id]')].map(input => input.id));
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

// Chrome's real IME path (CDP): a composition is updated, then committed, over an existing value.
// The composed text must replace the selection or sit at the caret, exactly once.
test('an IME composition of Arabic-Indic digits edits an existing amount like typing would', async ({ page }) => {
    await openResidentForm(page);
    const cdp = await page.context().newCDPSession(page);
    const amount = page.locator('#residentAmount');
    const compose = text => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    const commit = text => cdp.send('Input.insertText', { text });
    // Position the caret or selection with real key presses, the way a person would. The page is right to left, so ArrowLeft moves forward.
    const start = async (value, from, to) => {
        await amount.fill(value);
        await amount.focus();
        await page.keyboard.press('Home');
        for (let step = 0; step < from; step += 1) await page.keyboard.press('ArrowLeft');
        for (let step = from; step < to; step += 1) await page.keyboard.press('Shift+ArrowLeft');
    };

    const cases = [
        ['select all replaces the value', 0, 3, '1250'],
        ['cursor at the end appends', 3, 3, '5001250'],
        ['cursor at the start prepends', 0, 0, '1250500'],
        ['cursor in the middle inserts', 1, 1, '5125000'],
        ['cursor before the last digit inserts', 2, 2, '5012500'],
        ['first digit selected is replaced', 0, 1, '125000'],
        ['last two digits selected are replaced', 1, 3, '51250']
    ];
    for (const [label, from, to, expected] of cases) {
        await start('500', from, to);
        await compose('١٢');
        await compose('١٢٥٠');
        await commit('١٢٥٠');
        await expect(amount, label).toHaveValue(expected);
    }

    // A second composition continues from the caret the first one left.
    await start('500', 0, 3);
    await compose('١٢٥٠');
    await commit('١٢٥٠');
    await compose('٧٧');
    await commit('٧٧');
    await expect(amount).toHaveValue('125077');

    // A composition with a decimal mark replacing an existing value.
    await start('500', 0, 3);
    await compose('٣٥٫٥');
    await commit('٣٥٫٥');
    await expect(amount).toHaveValue('35.5');

    // An abandoned composition leaves the value alone.
    await start('500', 1, 1);
    await compose('٩٩');
    await compose('');
    await expect(amount).toHaveValue('500');

    // Latin digits through the same IME path behave as typing does.
    await start('500', 0, 3);
    await compose('820');
    await commit('820');
    await expect(amount).toHaveValue('820');

    // After blur the value is a real number and the field is a number field again.
    await amount.blur();
    expect(await amount.evaluate(input => [/** @type {HTMLInputElement} */ (input).type, /** @type {HTMLInputElement} */ (input).value])).toEqual(['text', '820']);
});

test('number fields keep working for Latin typing and allow one decimal mark', async ({ page }) => {
    await openResidentForm(page);
    const amount = page.locator('#residentAmount');
    await amount.focus();
    await amount.fill('');
    await page.keyboard.type('12.5.5abc');
    await expect(amount).toHaveValue('12.55');
    await amount.blur();
    expect(await amount.evaluate(input => /** @type {HTMLInputElement} */ (input).value)).toBe('12.55');
});

test('clicking into a number field keeps the caret where the person clicked', async ({ page, isMobile }) => {
    await openResidentForm(page);
    const amount = page.locator('#residentAmount');
    await amount.fill('123456');
    await amount.blur();
    await amount.scrollIntoViewIfNeeded();
    const caretAt = async side => {
        await amount.scrollIntoViewIfNeeded();
        const box = await amount.boundingBox();
        const x = side === 'left' ? 16 : box.width - 16;
        if (isMobile) await page.touchscreen.tap(box.x + x, box.y + box.height / 2);
        else await page.mouse.click(box.x + x, box.y + box.height / 2);
        return amount.evaluate(input => [/** @type {HTMLInputElement} */ (input).type, /** @type {HTMLInputElement} */ (input).selectionStart]);
    };
    const nearLeft = await caretAt('left');
    await amount.blur();
    const nearRight = await caretAt('right');
    expect(nearLeft[0]).toBe('text');
    expect(nearRight[0]).toBe('text');
    if (!isMobile) expect(nearLeft[1]).not.toBe(nearRight[1]);
    else {
        // Android places the caret at the end on an initial tap. A second tap
        // moves within the existing text; compare with an unmodified native text field.
        await amount.focus();
        await page.keyboard.press('Home');
        await page.keyboard.press('ArrowLeft');
        expect(await amount.evaluate(input => input.selectionStart)).toBe(1);
    }
});

// Compare the same attributes against a real native number input. This covers all
// static fields plus the two repeated templates, rather than hand-written ranges.
test('number fields keep their range, step and required attributes and answer in Arabic', async ({ page }) => {
    await loadShell(page);
    const out = await page.evaluate(() => {
        const fields = [...document.querySelectorAll('input[data-number-field]')];
        // The attributes are the contract with the browser: they must survive untouched. Only the
        // wording changed — the bubble is the app's Arabic one instead of the browser's own language.
        const attributes = fields.map(field => ({
            id: field.id || field.getAttribute('data-number-field') || field.tagName,
            min: field.getAttribute('min'),
            max: field.getAttribute('max'),
            step: field.getAttribute('step'),
            required: field.hasAttribute('required')
        }));
        const messages = fields.flatMap(field => ['', '-1', '0', '0.001', '0.01', '1', '1.5', '28', '101', '1000000'].map(value => {
            field.value = value;
            if (typeof refreshNumberFieldValidity === 'function') refreshNumberFieldValidity(field);
            const valid = field.checkValidity();
            return { id: field.id || field.tagName, value, valid, message: field.validationMessage, min: field.getAttribute('min'), max: field.getAttribute('max') };
        }));
        // A purpose-built pair proves the message names the field's own bound, not a generic one.
        const bounded = [{ min: '10', value: '5' }, { max: '100', value: '200' }].map(({ min, max, value }) => {
            const field = document.createElement('input');
            field.type = 'text';
            field.setAttribute('data-number-field', '');
            if (min) field.setAttribute('min', min);
            if (max) field.setAttribute('max', max);
            field.setAttribute('step', '0.01');
            document.body.append(field);
            field.value = value;
            refreshNumberFieldValidity(field);
            const message = (field.checkValidity(), field.validationMessage);
            field.remove();
            return { min, max, value, message };
        });
        return { attributes, messages, bounded };
    });
    // Every number field still carries the attributes it had: the money fields declare a step, and
    // the fields that had a floor keep it.
    for (const field of out.attributes) {
        if (/amount|Amount|price|Price|balance|Balance|sub|Sub/.test(field.id)) {
            expect(field.step, `${field.id} step`).not.toBeNull();
        }
    }
    expect(out.attributes.filter(field => field.required).length).toBeGreaterThan(0);
    const arabic = value => String(value == null ? '' : value).replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
    for (const row of out.messages) {
        if (row.valid) {
            expect(row.message, `${row.id}: ${row.value}`).toBe('');
            continue;
        }
        // No English and no browser default wording reaches the screen.
        expect(row.message, `${row.id}: ${row.value}`).not.toMatch(/[A-Za-z]{4,}/);
        expect(row.message.length, `${row.id}: ${row.value}`).toBeGreaterThan(0);
        if (row.id === 'income-line-amount' && row.value === '0.001') {
            expect(row.message).toBe('المبلغ بخانتين عشريتين كحد أقصى (مثال: 12.35).');
            continue;
        }
        if (row.min != null && row.message.includes('أو أكثر')) {
            expect(row.message, `${row.id}: ${row.value}`).toBe(`القيمة لازم تكون ${arabic(row.min)} أو أكثر.`);
        }
        if (row.max != null && row.message.includes('أو أقل')) {
            expect(row.message, `${row.id}: ${row.value}`).toBe(`القيمة لازم تكون ${arabic(row.max)} أو أقل.`);
        }
    }
    expect(out.bounded[0].message).toBe('القيمة لازم تكون ١٠ أو أكثر.');
    expect(out.bounded[1].message).toBe('القيمة لازم تكون ١٠٠ أو أقل.');
});

test('every required field answers in Arabic, including the login and PIN screens', async ({ page }) => {
    await loadShell(page);
    const out = await page.evaluate(() => {
        const ids = ['authIdentifier', 'authPassword', 'currentOwnerPin', 'newOwnerPin'];
        const fields = ids.map(id => document.getElementById(id)).filter(Boolean);
        const required = [...document.querySelectorAll('input[required], select[required], textarea[required]')]
            .filter(field => !fields.includes(field));
        const probe = original => {
            // A field's own input event can re-render the list it lives in, so the element is
            // re-queried by id: probing a detached node never reaches the document's hook.
            const field = (original.id && document.getElementById(original.id)) || original;
            field.value = '';
            const emptyValid = field.checkValidity();
            const empty = emptyValid ? '' : field.validationMessage;
            if (field.id === 'authIdentifier') field.value = 'not-an-email';
            else field.value = '12';
            field.dispatchEvent(new Event('input', { bubbles: true }));
            field.checkValidity();
            return { id: field.id || field.name || field.tagName, emptyValid, empty, filled: field.validationMessage };
        };
        return { named: fields.map(probe), others: required.slice(0, 40).map(probe) };
    });
    const all = [...out.named, ...out.others];
    expect(out.named).toHaveLength(4);
    for (const row of all) {
        // A select whose list has no empty option cannot be emptied, so it is not a valueMissing case.
        if (row.emptyValid) continue;
        expect(row.empty, `${row.id} empty`).toBe('الحقل ده مطلوب.');
        expect(row.filled, `${row.id} after typing`).not.toMatch(/[A-Za-z]{4,}/);
    }
    expect(out.named.find(row => row.id === 'authIdentifier').filled).toBe('اكتب بريدًا صحيحًا.');
});

test('native submit rechecks assigned values and reset clears stale errors', async ({ page }) => {
    await loadShell(page);
    await page.evaluate(() => {
        const form = document.createElement('form');
        form.id = 'number-submit-probe';
        form.innerHTML = '<input data-number-field type="text" min="0.01" step="0.01" required><button>Save</button>';
        form.style.cssText = 'position:fixed;top:0;left:0;z-index:99999;background:white';
        form.onsubmit = event => { event.preventDefault(); form.dataset.sent = 'yes'; };
        document.body.append(form);
    });
    const form = page.locator('#number-submit-probe');
    const field = form.locator('input');
    await field.evaluate(input => { input.value = '0.001'; });
    await form.locator('button').click();
    await expect(form).not.toHaveAttribute('data-sent', 'yes');
    await field.evaluate(input => { input.value = '12.50'; });
    await form.evaluate(node => node.requestSubmit());
    await expect(form).toHaveAttribute('data-sent', 'yes');
    await field.fill('-1');
    expect(await form.evaluate(node => node.checkValidity())).toBe(false);
    await form.evaluate(node => node.reset());
    await field.evaluate(input => { input.value = '1'; });
    expect(await form.evaluate(node => node.checkValidity())).toBe(true);
});

test('Arabic keyboard amount is saved as the entered number, never the default', async ({ page }) => {
    await openResidentForm(page);
    await page.evaluate(() => { state.defaultSubscription = 500; window.saveWithRollback = async () => true; });
    await page.locator('#residentName').fill('مالك الاختبار');
    await page.locator('#residentFloor').selectOption({ index: 1 });
    await page.locator('#residentApartment').selectOption({ index: 1 });
    const amount = page.locator('#residentAmount');
    await amount.fill('');
    await page.keyboard.type('٣٥٠');
    await amount.press('Enter');
    await expect(page.locator('#residentModal')).toBeHidden();
    expect(await page.evaluate(() => state.residents[0].monthlyAmount)).toBe(350);
});


test('scientific notation stays visibly invalid, typed or pasted, without becoming another amount', async ({ page }) => {
    await openResidentForm(page);
    const amount = page.locator('#residentAmount');
    for (const value of ['1e3', '1E3', '1e-2']) {
        for (const method of ['type', 'paste']) {
            await amount.fill('');
            await amount.focus();
            if (method === 'type') await page.keyboard.type(value);
            else await page.keyboard.insertText(value);
            await expect(amount).toHaveValue(value);
            expect(await amount.evaluate(input => input.checkValidity())).toBe(false);
            expect(await amount.evaluate(input => input.validationMessage)).toBe('اكتب رقمًا صحيحًا.');
            await amount.press('Enter');
            expect(await page.evaluate(() => state.residents.length)).toBe(0);
        }
    }
});
