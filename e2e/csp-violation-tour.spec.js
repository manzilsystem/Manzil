const { test, expect } = require('@playwright/test');
const { loadShell, loadAssistant, loadReports } = require('./helpers');

// CSP stage 1: the regression net for the inline-handler migration. This tour
// installs a securitypolicyviolation listener before any page script runs,
// walks the main manager tabs, every report tab, every settings section, the
// assistant, and the owner portal while clicking real controls, then asserts
// the browser reported zero CSP violations. It is green under today's policy
// (script-src 'unsafe-inline'); stage 3 runs the same tour against a
// report-only policy without 'unsafe-inline' and must stay green there too.
// The third test proves the recorder is not a no-op: served under a policy
// without 'unsafe-inline', the same clicks produce violations.

const MANAGER_TABS = ['dashboard', 'income', 'expenses', 'cashbox', 'residents', 'reports'];
const REPORT_TABS = ['collectionCurve', 'cashflow', 'arrears', 'apartments', 'expenses', 'adjustments', 'monthlyClose', 'annualSummary', 'expenseVariance', 'cashForecast', 'landlord', 'ownerStatements', 'audit'];
const SETTINGS_TABS = ['building', 'subscriptions', 'payments', 'receipts', 'reminders', 'notifications', 'appearance', 'account', 'backup', 'abdo'];
const EXPECTED_MANAGER_STEPS = MANAGER_TABS.length + REPORT_TABS.length + SETTINGS_TABS.length + 7; // tabs + wizard open/next/next/close + apartment tile/sheet/apartment file
const EXPECTED_OWNER_STEPS = 3; // portal render + assistant open + answer

function installRecorder() {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', event => {
        window.__cspViolations.push({
            directive: event.violatedDirective,
            blockedURI: String(event.blockedURI || '').slice(0, 120),
            sample: String(event.sample || '').slice(0, 120),
            disposition: event.disposition
        });
    });
}

async function expectRecorderInstalled(page) {
    expect(await page.evaluate(() => Array.isArray(window.__cspViolations)),
        'the violation recorder is installed before the page scripts').toBe(true);
}

async function collectViolations(page) {
    return page.evaluate(() => window.__cspViolations || []);
}

async function seedManagerState(page) {
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الرصد';
        state.managerName = 'مدير الرصد';
        state.residents = [{
            id: 'csp-r1', name: 'أحمد علي', apartmentNumber: '3', floor: 1,
            phone: '01000000001', monthlyAmount: 100, billingStartMonth: '2026-01-01',
            createdAt: '2026-01-01T00:00:00.000Z'
        }];
        state.income = [{
            id: 'csp-i1', residentId: 'csp-r1', month: 'نوفمبر 2026', amount: 100,
            purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash',
            date: '2026-11-03T10:00:00.000Z'
        }];
        state.expenses = [{
            id: 'csp-e1', title: 'كهرباء', amount: 300, category: 'كهرباء',
            month: 'نوفمبر 2026', cashAccountCode: 'main', date: '2026-11-04T10:00:00.000Z'
        }];
        state.adjustments = [];
        state.notices = [{ id: 'csp-n1', text: 'إعلان تجريبي', date: '2026-11-01T10:00:00.000Z' }];
        state.ownerNotifications = [];
        state.auditLogs = [];
        renderAll();
    });
}

// The manager tour, shared by the enforcing-policy test and (in stage 3) the
// report-only run. Returns the number of steps actually executed so the test
// can prove the tour really ran.
async function runManagerTour(page) {
    let steps = 0;
    for (const tab of MANAGER_TABS) {
        await page.evaluate(name => switchTab(name), tab);
        steps += 1;
    }
    for (const tab of REPORT_TABS) {
        await page.evaluate(name => switchReportTab(name), tab);
        steps += 1;
    }

    // Real controls, clicked so the inline handlers actually execute: the
    // new-collection wizard (opened from the dashboard quick action) and the
    // resident profile, then closed again.
    await page.evaluate(() => switchTab('dashboard'));
    await page.locator('button[aria-label="تسجيل تحصيل جديد"]').click();
    await expect(page.locator('#incomeModal')).toBeVisible();
    await page.locator('#incomeResident').selectOption('csp-r1');
    await page.locator('#incomeWizardNext').click();
    await page.locator('#incomeWizardNext').click();
    await page.evaluate(() => closeModal('incomeModal'));
    steps += 4;

    await page.evaluate(() => switchTab('residents'));
    // An apartment is a tile on the building map; its sheet opens the apartment file.
    await page.locator('#residentsGrid .apt-tile').first().click();
    await expect(page.locator('#apartmentSheet')).toBeVisible();
    await page.locator('#apartmentSheetBody [data-action="openResidentProfile"]').click();
    await expect(page.locator('#residentProfileModal')).toBeVisible();
    await page.evaluate(() => closeModal('residentProfileModal'));
    steps += 3;

    await page.evaluate(() => openSettingsModal());
    await expect(page.locator('#settingsModal')).toBeVisible();
    for (const tab of SETTINGS_TABS) {
        await page.evaluate(name => switchSettingsTab(name), tab);
        steps += 1;
    }
    await page.evaluate(() => closeModal('settingsModal'));

    await page.evaluate(() => openAssistantModal());
    await expect(page.locator('#assistantModal')).toBeVisible();
    await page.locator('#assistantInput').fill('مين لسه مادفعش؟');
    await page.locator('#assistantInput').press('Enter');
    await expect(page.locator('#assistantLog .assistant-msg.is-bot').last()).toBeVisible();
    await page.evaluate(() => closeModal('assistantModal'));
    return steps;
}

test('manager tour reports zero CSP violations', async ({ page }) => {
    await page.addInitScript(installRecorder);
    await loadShell(page);
    await loadReports(page);
    await loadAssistant(page);
    await expectRecorderInstalled(page);
    await seedManagerState(page);
    const steps = await runManagerTour(page);
    expect(steps, 'the tour executed its full plan (no silent no-op)').toBe(EXPECTED_MANAGER_STEPS);
    expect(await collectViolations(page)).toEqual([]);
});

test('owner portal tour reports zero CSP violations', async ({ page }) => {
    await page.addInitScript(installRecorder);
    await loadShell(page);
    await loadAssistant(page);
    await expectRecorderInstalled(page);
    let steps = 0;
    await page.evaluate(() => {
        window.currentUserRole = 'owner';
        window.currentResidentId = 'csp-owner';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الرصد';
        state.residents = [{
            id: 'csp-owner', name: 'مالك الرصد', apartmentNumber: '12', floor: 2,
            monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00.000Z'
        }];
        state.income = [{
            id: 'csp-oi1', residentId: 'csp-owner', month: 'نوفمبر 2026', amount: 600,
            purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'instapay',
            date: '2026-11-02T10:00:00.000Z'
        }];
        state.expenses = [];
        state.adjustments = [];
        state.notices = [{ id: 'csp-on1', text: 'إعلان للملاك', date: '2026-11-01T10:00:00.000Z' }];
        state.ownerNotifications = [];
        state.auditLogs = [];
        renderOwnerPortal();
    });
    steps += 1;

    await page.evaluate(() => openAssistantModal());
    await expect(page.locator('#assistantModal')).toBeVisible();
    steps += 1;
    await page.locator('#assistantInput').fill('حسابي كام؟');
    await page.locator('#assistantInput').press('Enter');
    await expect(page.locator('#assistantLog .assistant-msg.is-bot').last()).toBeVisible();
    steps += 1;
    await page.evaluate(() => closeModal('assistantModal'));

    expect(steps, 'the owner tour executed its full plan').toBe(EXPECTED_OWNER_STEPS);
    expect(await collectViolations(page)).toEqual([]);
});

test.describe('recorder proof', () => {
    // No service worker here: the shell must load the rewritten policy below,
    // not a cached copy with the production one.
    test.use({ serviceWorkers: 'block' });

    test('a stricter policy makes the same clicks produce violations', async ({ page }) => {
        await page.addInitScript(installRecorder);
        await page.route('**/index.html', async route => {
            const response = await route.fetch();
            let body = await response.text();
            body = body.replace(
                "script-src 'self' 'unsafe-inline'",
                "script-src 'self'"
            );
            expect(body).not.toContain("script-src 'self' 'unsafe-inline'");
            // The app no longer ships inline handlers, so the proof plants one on purpose. It cannot rot as
            // more handlers are converted: the control exists only in this rewritten copy of the page.
            body = body.replace('</body>', '<button type="button" id="cspProofInline" onclick="window.__cspProof = 1">proof</button></body>');
            expect(body).toContain('id="cspProofInline"');
            await route.fulfill({ response, body });
        });
        await page.goto('/index.html');
        await page.waitForLoadState('load');
        await expectRecorderInstalled(page);
        await seedManagerState(page);
        await page.locator('#cspProofInline').evaluate(el => el.click());
        expect(await page.evaluate(() => window.__cspProof), 'the blocked inline handler must not run').toBeUndefined();

        const violations = await collectViolations(page);
        expect(violations.length,
            'the recorder must see the blocked inline handler under a policy without unsafe-inline'
        ).toBeGreaterThan(0);
        expect(violations.some(v => /script-src/.test(v.directive))).toBe(true);
    });
});
