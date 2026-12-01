const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Stage 2 batch 2 (notices, push, manager-signup, settings, report templates): every converted control
// must reach the same function with the same argument through the dispatcher.
async function clickAll(page, setup) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderSignupRequests === 'function' && typeof window.renderTemplateList === 'function');
    return page.evaluate(setup);
}

test('signup, manager, push and template controls dispatch the right action with the right arguments', async ({ page }) => {
    const out = await clickAll(page, () => {
        const calls = [];
        const names = ['decideSignupRequest', 'removeBuildingManager', 'togglePush', 'installManzilApp', 'dismissInstallCard', 'applyTemplate', 'deleteTemplate'];
        for (const name of names) window[name] = (...args) => { calls.push({ name, args }); };
        const host = document.createElement('div');
        host.id = 'miscHost';
        host.innerHTML = '<div id="tplHost"></div><div id="pushHost"></div>';
        document.body.appendChild(host);
        const weird = `r"1'x`;
        renderSignupRequests([{ id: weird, full_name: 'اسم', phone: '0100' }]);
        renderBuildingManagers([{ user_id: `u"1'x`, is_primary: false, full_name: 'مدير', phone: '0101' }]);
        localStorage.setItem('manzil_report_templates', JSON.stringify([{ id: `t"1'x`, name: 'قالب', reportType: 'income', filters: {} }]));
        try { renderTemplateList('income', 'tplHost'); } catch (e) { /* reported below */ }
        window.getPushState = () => 'disabled';
        document.getElementById('pushHost').innerHTML = pushControlHtml();
        window.appIsInstalled = () => false; window.installCardDismissed = () => false;
        document.getElementById('pushHost').innerHTML += installCardHtml();
        const res = { seen: {}, mismatches: [], args: {} };
        for (const el of document.querySelectorAll('#signupRequestsList [data-action], #buildingManagersList [data-action], #miscHost [data-action]')) {
            const action = el.getAttribute('data-action');
            const before = calls.length;
            el.click();
            const got = calls.slice(before);
            if (got.length !== 1 || got[0].name !== action) { res.mismatches.push({ action, got: got.map(c => c.name) }); continue; }
            res.seen[action] = (res.seen[action] || 0) + 1;
            (res.args[action] = res.args[action] || []).push(got[0].args);
        }
        return res;
    });
    expect(out.mismatches).toEqual([]);
    for (const action of ['decideSignupRequest', 'removeBuildingManager', 'togglePush', 'applyTemplate', 'deleteTemplate']) {
        expect(out.seen[action], action + ' must be rendered and clickable').toBeGreaterThan(0);
    }
    expect(out.args.decideSignupRequest).toEqual([[`r"1'x`, 'activate'], [`r"1'x`, 'reject']]);
    expect(out.args.removeBuildingManager).toEqual([[`u"1'x`]]);
    expect(out.args.applyTemplate).toEqual([[`t"1'x`]]);
    expect(out.args.deleteTemplate).toEqual([[`t"1'x`]]);
});

async function managerShell(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openArrearsRemindersList === 'function' && typeof window.renderSettingsOwnerAccess === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور'; state.reminderMessageTemplate = null;
        try { localStorage.clear(); } catch { /* ignore */ }
        state.residents = Array.from({ length: 60 }, (_, i) => ({ id: i === 0 ? `r"0'x` : 'r' + i, name: 'ساكن ' + i, apartmentNumber: String(i + 1), monthlyAmount: 150, phone: '0101000' + String(1000 + i), billingStartMonth: '2024-01-01', createdAt: '2024-01-01T00:00:00.000Z' }));
        state.income = []; state.expenses = []; state.adjustments = [];
    });
}

test('the five arrears reminder controls dispatch through the dispatcher with the right arguments', async ({ page }) => {
    await managerShell(page);
    const out = await page.evaluate(() => {
        renderAll();
        openArrearsRemindersList('');
        const modal = document.getElementById('arrearsRemindersModal');
        const calls = [];
        const real = { toggle: window.toggleArrearsReminderPreview };
        for (const name of ['setArrearsReminderTone', 'setArrearsReminderFilter', 'sendArrearsReminderFor', 'showMoreArrearsReminders']) window[name] = (...args) => { calls.push({ name, args }); };
        window.toggleArrearsReminderPreview = el => { calls.push({ name: 'toggleArrearsReminderPreview', isElement: el instanceof HTMLElement && el.tagName === 'BUTTON' }); };
        const res = { missing: [], bad: [] };
        for (const action of ['setArrearsReminderTone', 'setArrearsReminderFilter', 'sendArrearsReminderFor', 'toggleArrearsReminderPreview', 'showMoreArrearsReminders']) {
            const el = modal.querySelector(`[data-action="${action}"]`);
            if (!el) { res.missing.push(action); continue; }
            const before = calls.length;
            el.click();
            const got = calls.slice(before);
            if (got.length !== 1 || got[0].name !== action) { res.bad.push({ action, got: got.map(c => c.name) }); continue; }
            if (action === 'toggleArrearsReminderPreview' && !got[0].isElement) res.bad.push({ action, why: 'this/element not passed' });
            if (action === 'sendArrearsReminderFor' && !(got[0].args.length === 1 && typeof got[0].args[0] === 'string' && got[0].args[0])) res.bad.push({ action, args: got[0].args });
            if (action === 'setArrearsReminderTone' && !['formal', 'gentle', 'firm'].includes(got[0].args[0])) res.bad.push({ action, args: got[0].args });
            if (action === 'setArrearsReminderFilter' && !['all', 'new', 'followup'].includes(got[0].args[0])) res.bad.push({ action, args: got[0].args });
        }
        return res;
    });
    expect(out.missing).toEqual([]);
    expect(out.bad).toEqual([]);
});

test('the settings owner access buttons dispatch provision and edit with the apartment id', async ({ page }) => {
    await managerShell(page);
    const out = await page.evaluate(() => {
        state.residents[0].userId = null;
        document.getElementById('settingsOwnerAccessSearch').value = '';
        renderSettingsOwnerAccess();
        const calls = [];
        for (const name of ['provisionOwnerAccess', 'editResident']) window[name] = (...args) => { calls.push({ name, args }); };
        const list = document.getElementById('settingsOwnerAccessList');
        const res = { seen: {}, bad: [] };
        for (const el of list.querySelectorAll('[data-action]')) {
            const action = el.getAttribute('data-action');
            const before = calls.length;
            el.click();
            const got = calls.slice(before);
            if (got.length !== 1 || got[0].name !== action || got[0].args.length !== 1 || !state.residents.some(r => r.id === got[0].args[0])) { res.bad.push({ action, got }); continue; }
            res.seen[action] = (res.seen[action] || 0) + 1;
        }
        const first = list.querySelector('[data-action="provisionOwnerAccess"]');
        res.firstArg = first && JSON.parse(first.getAttribute('data-args'));
        return res;
    });
    expect(out.bad).toEqual([]);
    expect(out.seen.provisionOwnerAccess).toBeGreaterThan(0);
    expect(out.seen.editResident).toBeGreaterThan(0);
});
