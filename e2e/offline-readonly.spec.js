const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Offline (audit M6): data already on screen stays readable, a banner says so, and a change is
// refused up front (no retries, no device storage) and rolled back.
test.describe('offline read-only', () => {
    test('banner shows offline, save is refused without touching the network, and it clears when back online', async ({ page, context }) => {
        await loadShell(page);
        await page.waitForFunction(() => typeof saveState === 'function' && typeof updateOfflineBanner === 'function');
        await page.evaluate(() => {
            currentUserRole = 'manager';
            activeSession = { user: { id: 'u1' } };
            activeBuildingId = 'b1';
            supabaseStateLoaded = true;
            document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
            setAuthModal(false);
            document.getElementById('pinLockModal').classList.add('hidden');
            window.__rpcCalls = 0;
            supabaseClient.rpc = async () => { window.__rpcCalls += 1; return { data: null, error: new Error('should not be called') }; };
        });
        await context.setOffline(true);
        await expect(page.locator('#offlineBanner')).toBeVisible();
        await expect(page.locator('#offlineBanner')).toContainText('غير متصل');
        const saved = await page.evaluate(() => saveState());
        expect(saved).toBe(false);
        expect(await page.evaluate(() => window.__rpcCalls)).toBe(0);
        await expect(page.locator('#toastContainer')).toContainText('لا يوجد اتصال بالإنترنت');
        const banner = await page.locator('#offlineBanner').boundingBox();
        const toastBox = await page.locator('#toastContainer .toast').first().boundingBox();
        expect(toastBox.y).toBeGreaterThanOrEqual(banner.y + banner.height);
        await page.screenshot({ path: test.info().outputPath('offline-banner.png') });
        await context.setOffline(false);
        await expect(page.locator('#offlineBanner')).toHaveCount(0);
    });

    test('banner reserves its own height: header and controls stay uncovered at every width, scrolled or not', async ({ page, context }) => {
        test.setTimeout(120000);
        for (const width of [320, 390, 768, 1024, 1280]) {
            await page.setViewportSize({ width, height: 800 });
            await loadShell(page);
            await page.waitForFunction(() => typeof updateOfflineBanner === 'function');
            await page.evaluate(() => {
                currentUserRole = 'manager'; activeSession = { user: { id: 'u1' } }; activeBuildingId = 'b1'; supabaseStateLoaded = true;
                document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
                setAuthModal(false);
                document.getElementById('pinLockModal').classList.add('hidden');
            });
            await context.setOffline(true);
            await expect(page.locator('#offlineBanner')).toBeVisible();
            for (const scrollY of [0, 400]) {
                // Natural page height only: no forced min-height. Scroll only if the page is tall enough.
                if (scrollY) await page.evaluate(() => { const f = document.createElement('div'); f.style.height = '3000px'; document.getElementById('printableArea').appendChild(f); });
                await page.evaluate(y => window.scrollTo(0, y), scrollY);
                const r = await page.evaluate(() => {
                    const b = document.getElementById('offlineBanner').getBoundingClientRect();
                    const h = document.querySelector('header.sticky').getBoundingClientRect();
                    const covered = [...document.querySelectorAll('header.sticky button, header.sticky h1, header.sticky img')]
                        .filter(e => e.offsetParent !== null).map(e => e.getBoundingClientRect())
                        .filter(x => x.width > 0 && x.bottom > b.top && x.top < b.bottom).length;
                    const nav = document.querySelector('nav[aria-label="التنقل الرئيسي"]').getBoundingClientRect();
                    const navCovered = getComputedStyle(document.querySelector('nav[aria-label="التنقل الرئيسي"]')).top !== 'auto'
                        && nav.top < b.bottom - 1 && nav.bottom > b.top && nav.right > b.left && nav.left < b.right;
                    return { navCovered, bannerTop: b.top, scrollY: window.scrollY, docH: document.documentElement.scrollHeight, bannerBottom: b.bottom, headerTop: h.top, covered, bannerH: b.height, scrollW: document.documentElement.scrollWidth, vw: innerWidth };
                });
                expect(r.covered, `width ${width} scroll ${scrollY}`).toBe(0);
                expect(r.headerTop, `width ${width} scroll ${scrollY}`).toBeGreaterThanOrEqual(r.bannerBottom - 1);
                expect(r.navCovered, `nav rail under banner at ${width}`).toBe(false);
                expect(r.scrollW).toBeLessThanOrEqual(r.vw);
                // No blank band: the banner stays at the very top and the header sits right under it.
                if (scrollY) expect(r.scrollY, 'tall page really scrolled').toBeGreaterThan(300);
                expect(r.bannerTop, `width ${width} scroll ${scrollY}`).toBe(0);
                expect(r.headerTop, `width ${width} scroll ${scrollY}`).toBeLessThanOrEqual(r.bannerBottom + 1);
            }
            await page.screenshot({ path: test.info().outputPath(`offline-${width}.png`) });
            await context.setOffline(false);
            await expect(page.locator('#offlineBanner')).toHaveCount(0);
            expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--offline-banner-h').trim())).toBe('0px');
        }
    });

    test('a failed offline change is rolled back in memory', async ({ page, context }) => {
        await loadShell(page);
        await page.waitForFunction(() => typeof saveWithRollback === 'function');
        await page.evaluate(() => {
            currentUserRole = 'manager';
            activeSession = { user: { id: 'u1' } };
            activeBuildingId = 'b1';
            supabaseStateLoaded = true;
            state.buildingName = 'قبل';
        });
        await context.setOffline(true);
        const after = await page.evaluate(async () => {
            const previous = cloneStateSnapshot();
            state.buildingName = 'بعد';
            const ok = await saveWithRollback(previous);
            return { ok, name: state.buildingName };
        });
        expect(after).toEqual({ ok: false, name: 'قبل' });
    });

    test('the banner needs a loaded building and sign-out clears both banner and private state', async ({ page, context }) => {
        await loadShell(page);
        await page.waitForFunction(() => typeof clearAuthenticatedState === 'function');
        await context.setOffline(true);
        // Login screen (nothing loaded): offline alone shows no banner.
        await page.evaluate(() => updateOfflineBanner());
        await expect(page.locator('#offlineBanner')).toHaveCount(0);
        await page.evaluate(() => {
            supabaseStateLoaded = true;
            state.buildingName = 'اسم خاص';
            state.residents = [{ id: 'r1', name: 'ساكن خاص', apartmentNumber: '1', monthlyAmount: 100 }];
            updateOfflineBanner();
        });
        await expect(page.locator('#offlineBanner')).toBeVisible();
        await page.evaluate(() => clearAuthenticatedState());
        await expect(page.locator('#offlineBanner')).toHaveCount(0);
        const left = await page.evaluate(() => ({ name: state.buildingName, residents: state.residents.length, loaded: supabaseStateLoaded }));
        expect(left).toEqual({ name: '', residents: 0, loaded: false });
        expect(await page.evaluate(() => JSON.stringify(Object.keys(localStorage)))).not.toContain('resident');
    });
});

// Real mutation entry points, not just saveState: each must refuse with no server call and no
// pending-storage side effect while the browser is offline.
test('real handlers refuse offline: cash transfer, settings, owner access, manager removal, backup', async ({ page, context }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof submitCashTransfer === 'function' && typeof saveSettings === 'function' && typeof provisionOwnerAccess === 'function');
    await page.evaluate(() => {
        currentUserRole = 'manager';
        activeSession = { user: { id: 'u1' } };
        activeBuildingId = 'b1';
        supabaseStateLoaded = true;
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        setAuthModal(false);
        window.__calls = [];
        const record = name => async () => { window.__calls.push(name); return { data: null, error: new Error('must not be called') }; };
        supabaseClient.rpc = record('rpc');
        Object.defineProperty(supabaseClient, 'functions', { value: { invoke: record('invoke') }, configurable: true });
        supabaseClient.from = () => ({ update: record('update'), upsert: record('upsert'), insert: record('insert'), delete: record('delete') });
        window.__toasts = [];
        const realToast = toast;
        toast = (message, ...rest) => { window.__toasts.push(String(message)); return realToast(message, ...rest); };
        window.confirm = () => true;
        const form = document.createElement('form');
        form.innerHTML = '<select id="cashTransferFrom"><option value="main" selected>main</option></select><select id="cashTransferTo"><option value="development" selected>development</option></select><input id="cashTransferAmount" value="10"><textarea id="cashTransferNotes">سبب</textarea>';
        document.body.appendChild(form);
    });
    await context.setOffline(true);
    const outcome = await page.evaluate(async () => {
        await submitCashTransfer({ preventDefault() {} });
        await saveSettings();
        await provisionOwnerAccess('00000000-0000-4000-8000-000000000001');
        await removeBuildingManager('u2');
        await decideSignupRequest('u3', 'activate');
        await requestDatabaseBackup();
        const pendingKeys = Object.keys(sessionStorage).filter(k => /cash|transfer|pending/i.test(k));
        const refusals = window.__toasts.filter(m => m.includes('لا يوجد اتصال بالإنترنت')).length;
        return { calls: window.__calls, pendingKeys, refusals };
    });
    // Six handlers were called; each one must have been stopped by the offline gate itself.
    expect(outcome).toEqual({ calls: [], pendingKeys: [], refusals: 6 });
    // Control: the same handlers do reach the server once the browser is online, so the empty
    // result above comes from the offline gate and not from an earlier return.
    await context.setOffline(false);
    const online = await page.evaluate(async () => {
        window.__calls = [];
        await provisionOwnerAccess('00000000-0000-4000-8000-000000000001');
        await decideSignupRequest('u3', 'activate');
        return window.__calls;
    });
    expect(online).toContain('invoke');
    expect(online).toContain('rpc');

});

test('connection lost between the first save attempt and its retry stops and says it is unconfirmed', async ({ page, context }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof saveState === 'function');
    await page.evaluate(() => {
        currentUserRole = 'manager';
        activeSession = { user: { id: 'u1' } };
        activeBuildingId = 'b1';
        supabaseStateLoaded = true;
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        setAuthModal(false);
        window.__attempts = 0;
        supabaseClient.rpc = async () => { window.__attempts += 1; window.__goOffline(); return { data: null, error: new Error('network') }; };
    });
    await page.exposeFunction('__goOfflineNode', async () => { await context.setOffline(true); });
    await page.evaluate(() => { window.__goOffline = () => { Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }); }; });
    const saved = await page.evaluate(() => saveState());
    expect(saved).toBe(false);
    expect(await page.evaluate(() => window.__attempts)).toBe(1);
    await expect(page.locator('#toastContainer')).toContainText('لم نتأكد منه');
});

test('online browser with a failing backend keeps the existing two-attempt behavior', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof saveState === 'function');
    await page.evaluate(() => {
        currentUserRole = 'manager';
        activeSession = { user: { id: 'u1' } };
        activeBuildingId = 'b1';
        supabaseStateLoaded = true;
        window.__attempts = 0;
        supabaseClient.rpc = async () => { window.__attempts += 1; return { data: null, error: new Error('server down') }; };
    });
    expect(await page.evaluate(() => saveState())).toBe(false);
    expect(await page.evaluate(() => window.__attempts)).toBe(2);
});
