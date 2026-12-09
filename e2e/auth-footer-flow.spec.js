const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

const viewports = [
    { width: 320, height: 800 },
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 1280, height: 800 }
];

for (const viewport of viewports) {
    test(`login legal footer stays in flex flow at ${viewport.width}px`, async ({ page }, testInfo) => {
        await page.setViewportSize(viewport);
        await loadShell(page);
        await page.waitForFunction(() => {
            const label = document.getElementById('authVersionLabel');
            return Boolean(label && label.textContent.trim());
        });
        await page.evaluate(() => document.fonts?.ready);

        const metrics = await page.evaluate(() => {
            const shell = document.querySelector('#pinLockModal .auth-shell');
            const stage = shell.querySelector('.auth-stage');
            const card = shell.querySelector('.auth-login-panel');
            const footer = shell.querySelector('.auth-page-foot');
            const shellRect = shell.getBoundingClientRect();
            const stageRect = stage.getBoundingClientRect();
            const cardRect = card.getBoundingClientRect();
            const footerRect = footer.getBoundingClientRect();
            const footerStyle = getComputedStyle(footer);
            const shellStyle = getComputedStyle(shell);
            return {
                viewportWidth: document.documentElement.clientWidth,
                documentWidth: document.documentElement.scrollWidth,
                shellHeight: shellRect.height,
                shellMinHeight: parseFloat(shellStyle.minHeight),
                shellDirection: shellStyle.flexDirection,
                stageBottom: stageRect.bottom,
                cardBottom: cardRect.bottom,
                footerTop: footerRect.top,
                footerBottom: footerRect.bottom,
                footerPosition: footerStyle.position,
                footerMarginTop: footerStyle.marginTop,
                footerScrollWidth: footer.scrollWidth,
                footerClientWidth: footer.clientWidth,
                releaseText: document.getElementById('authVersionLabel').textContent.trim()
            };
        });

        expect(metrics.shellDirection).toBe('column');
        expect(metrics.shellMinHeight).toBeGreaterThanOrEqual(viewport.height);
        expect(metrics.shellHeight).toBeGreaterThanOrEqual(viewport.height);
        expect(metrics.footerPosition).toBe('static');
        expect(metrics.footerBottom).toBeLessThanOrEqual(metrics.shellHeight + 1);
        expect(metrics.footerScrollWidth).toBeLessThanOrEqual(metrics.footerClientWidth + 1);
        expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewportWidth);
        expect(metrics.releaseText).toMatch(/الإصدار/);
        if (viewport.width <= 900) {
            expect(metrics.cardBottom).toBeLessThanOrEqual(metrics.footerTop + 1);
            expect(metrics.footerBottom).toBeGreaterThanOrEqual(metrics.stageBottom - 1);
        } else {
            expect(metrics.footerBottom).toBeGreaterThanOrEqual(metrics.shellHeight - 1);
        }

        if (viewport.width <= 900) {
            // Keep the initial 800px measurements above, but render the proof tall
            // enough to show the logo, full form, and in-flow footer together.
            await page.setViewportSize({ width: viewport.width, height: 1200 });
            await page.evaluate(() => { document.getElementById('pinLockModal').scrollTop = 0; });
        }
        await page.screenshot({ path: testInfo.outputPath(`login-footer-${viewport.width}.png`), fullPage: true });
        testInfo.attach(`login-footer-${viewport.width}-metrics`, {
            body: Buffer.from(JSON.stringify(metrics, null, 2)),
            contentType: 'application/json'
        });
    });
}
