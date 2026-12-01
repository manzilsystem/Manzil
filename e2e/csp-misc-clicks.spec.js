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
