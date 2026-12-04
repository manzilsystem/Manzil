const { test } = require('@playwright/test');
const { loadShell } = require('./helpers');
test('diag bottom', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof renderAll === 'function');
    const out = await page.evaluate(async () => {
        window.currentUserRole = 'manager';
        document.body.dataset.theme = 'dark';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal')?.classList.add('hidden');
        switchTab('reports');
        await new Promise(r => setTimeout(r, 400));
        window.scrollTo({ top: 99999, behavior: 'instant' });
        await new Promise(r => setTimeout(r, 200));
        const de = document.documentElement;
        const nav = document.querySelector('nav[aria-label="التنقل الرئيسي"]');
        const bar = nav ? nav.getBoundingClientRect() : null;
        const footer = document.getElementById('appCopyright');
        const f = footer ? footer.getBoundingClientRect() : null;
        const main = document.querySelector('main#printableArea');
        const bodyKids = [...document.body.children].map(el => { const r = el.getBoundingClientRect(); return { t: (el.id || el.className || el.tagName).toString().slice(0, 40), top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), pos: getComputedStyle(el).position }; }).filter(k => k.bottom > 700);
        return {
            scrollY: Math.round(scrollY), docH: de.scrollHeight, bodyH: document.body.scrollHeight,
            bodyPadBottom: getComputedStyle(document.body).paddingBottom, mainPadBottom: main ? getComputedStyle(main).paddingBottom : null,
            barTop: bar ? Math.round(bar.top) : null, barH: bar ? Math.round(bar.height) : null,
            footerBottom: f ? Math.round(f.bottom) : null,
            below: Math.round(de.scrollHeight - ((f ? f.bottom : 0) + scrollY)),
            bodyKids
        };
    });
    console.log('DIAG ' + JSON.stringify(out, null, 1));
});
