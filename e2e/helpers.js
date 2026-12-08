const path = require('path');
const fs = require('fs');
const { expect } = require('@playwright/test');

// The shell reloads itself once when the service worker first takes control.
// Wait for that handshake so tests never evaluate inside a navigating document.
// The fixtures name fixed months (Oct/Nov 2026), so the browser clock is frozen for every test.
// A spec that needs another moment calls freezeClock itself before loadShell.
const FIXTURE_NOW = new Date(2026, 10, 10, 12, 0, 0);
// For Node-side fixture builders: the same moment the browser clock is frozen at.
function fixtureNow() { return new Date(FIXTURE_NOW.getTime()); }

async function freezeClock(page, when = FIXTURE_NOW) {
    page.__clockFrozen = true;
    await page.clock.setFixedTime(when);
}

async function loadShell(page, options = {}) {
    if (!page.__clockFrozen) await freezeClock(page);
    await page.goto('/index.html');
    await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 15_000 })
        .catch(() => {});
    await page.waitForLoadState('load');
    // تست بيختبر ترتيب التحميل نفسه (بيانات قبل التقارير) بيسيب التحميل للتطبيق.
    if (options.loadReports === false) return;
    // التقارير بقت تتحمّل عند الطلب: أي تست بيلمس دوالها لازم يستنى التحميل الأول.
    await page.evaluate(() => (typeof manzilLoadReports === 'function' ? manzilLoadReports() : true));
    await page.waitForFunction(
        () => typeof window.renderSheetTable === 'function' && typeof window.runReportQualityCheck === 'function',
        undefined,
        { timeout: 30_000 }
    ).catch(() => {});
}

// Month/date fields are one Arabic control made of day/month/year lists. A user picks each part, so a
// test does the same; `.value` on the control is the ISO string the app reads.
async function setArDate(page, selector, iso) {
    const [year, month, day] = iso.split('-');
    const field = page.locator(selector);
    await field.locator('select[data-part="year"]').selectOption(String(Number(year)));
    await field.locator('select[data-part="month"]').selectOption(String(Number(month)));
    if (day) await field.locator('select[data-part="day"]').selectOption(String(Number(day)));
    await field.dispatchEvent('change');
}
async function arDateValue(page, selector) {
    return page.locator(selector).evaluate(el => /** @type {any} */ (el).value);
}

// The new collection dialog is a three-step wizard. Advancing runs the same
// validation the "التالي" button performs, then asserts the target step shows.
async function advanceIncomeStep(page, step) {
    await page.locator('#incomeWizardNext').click();
    await expect(page.locator(`#incomeWizardStep${step}`)).toBeVisible();
}

// On phones the secondary report filters sit behind a "more filters" control.
// A user opens it first, so a test that sets one of them does the same.
async function openReportFilters(page, selector) {
    const control = page.locator(selector);
    if (await control.isVisible()) return;
    const toggle = control.locator('xpath=ancestor::*[contains(@class,"report-toolbar")][1]').locator('[data-report-filters-toggle]');
    if (await toggle.isVisible()) await toggle.click();
}

// Chromium بيرمي اسم التحميل لـ«download» لو الاسم فيه حروف عربية، فبنسجّل
// الاسم اللي التطبيق طلبه من الـanchor نفسه ونتحقق منه.
async function trackDownloadNames(page) {
    await page.evaluate(() => {
        window.__downloadNames = [];
        if (window.__downloadHook) return;
        window.__downloadHook = true;
        const original = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
            if (this.download) window.__downloadNames.push(this.download);
            return original.call(this);
        };
    });
}

async function lastDownloadName(page) {
    return page.evaluate(() => (window.__downloadNames || []).slice(-1)[0] || '');
}

async function clickExportButton(page, buttonId) {
    await page.evaluate((id) => {
        const button = document.getElementById(id);
        const row = button && button.closest('.report-actions');
        const trigger = row && row.querySelector('.report-action-export');
        if (trigger) trigger.click();
    }, buttonId);
    await page.evaluate((id) => {
        const button = document.getElementById(id);
        const label = button.getAttribute('aria-label') || button.textContent.trim();
        const sheet = [...document.querySelectorAll('[data-report-export-sheet]')].find(node => !node.classList.contains('hidden'));
        if (!sheet) throw new Error('export sheet did not open for ' + id);
        // بالمُعرِّف أولًا: ممكن يكون في أكتر من اختيار بنفس النص (صورة لكشف الحساب
        // وصورة لتقرير الوحدة)، والمُعرِّف هو اللي بيحدد الزر المطلوب بالظبط.
        const option = sheet.querySelector(`.report-export-option[data-export-source-id="${id}"]`)
            || [...sheet.querySelectorAll('.report-export-option')].find(node => node.textContent.trim() === label);
        if (!option) throw new Error('no export option matching "' + label + '" for ' + id);
        option.click();
    }, buttonId);
}


// The doorman is a card on the home screen (and in the owner portal) and a named entry in the side
// rail on desktop, so a spec opens the assistant through whichever one the current layout offers.
// js/assistant.js بيتحمّل عند الطلب مش مع الـshell، فأي spec بيلمس دوال المساعد بيستنّاه الأول.
async function loadAssistant(page) {
    await page.evaluate(() => (typeof manzilLoadAssistant === 'function' ? manzilLoadAssistant() : true));
    await page.waitForFunction(() => typeof window.openAssistantModal === 'function');
}

async function loadReports(page) {
    await page.evaluate(() => (typeof manzilLoadReports === 'function' ? manzilLoadReports() : true));
    await page.waitForFunction(() => typeof window.renderSheetTable === 'function' && typeof window.runReportQualityCheck === 'function');
    await page.evaluate(() => (typeof manzilFinishReportsLoad === 'function' ? manzilFinishReportsLoad() : true));
}

async function openAssistant(page) {
    const rail = page.locator('#railAssistantBtn');
    if (await rail.isVisible()) {
        await rail.click();
    } else {
        await page.locator('.abdo-home:visible').first().click();
    }
    // المودال بيفتح بعد ما ملف المساعد يوصل، فالضغطة نفسها هي اللي بتحمّله.
    await page.waitForSelector('#assistantModal:not(.hidden)', { state: 'visible', timeout: 20_000 });
}

// مجلد صور آمن للـspecs: تحت test-results ومضمون إنه موجود على أي runner
// (عشان الـCI ميفشلش بـENOENT لما الـspec بيحفظ screenshot).
function shotDir(name) {
    const dir = path.join(__dirname, '..', 'test-results', name);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

module.exports = {
    shotDir,
    setArDate,
    arDateValue, fixtureNow, freezeClock, loadShell, loadAssistant, loadReports, advanceIncomeStep, openReportFilters, trackDownloadNames, clickExportButton, lastDownloadName, openAssistant };
