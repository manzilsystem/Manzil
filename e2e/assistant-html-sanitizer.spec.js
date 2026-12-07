const { test, expect } = require('@playwright/test');
const { loadShell, loadAssistant } = require('./helpers');

// Stored assistant history is re-checked before it renders. The check parses like the browser, so quoting
// tricks cannot hide an event handler (audit M4). Rendered for real: nothing may run.
test('hostile stored assistant html is neutralized and never runs', async ({ page }) => {
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof assistantStorableHtml === 'function');
    const out = await page.evaluate(async () => {
        const battery = {
            quotedGt: `<img alt='>' src=x onerror="window.__xss=1">`,
            doubleQuotedGt: `<img alt=">" src=x onerror="window.__xss=2">`,
            titleGt: `<p title=">" onclick="window.__xss=3">x</p>`,
            plain: `<img src=x onerror="window.__xss=4">`,
            svg: `<svg onload="window.__xss=5"></svg>`,
            entityHref: `<a href="&#106;avascript:window.__xss=6">x</a>`
        };
        const res = {};
        for (const [name, html] of Object.entries(battery)) {
            window.__xss = 0;
            const host = document.createElement('div');
            host.innerHTML = assistantStorableHtml(html);
            document.body.appendChild(host);
            host.querySelectorAll('[onclick]').forEach(node => node.click());
            await new Promise(resolve => setTimeout(resolve, 150));
            res[name] = { xss: window.__xss, handlers: host.querySelectorAll('[onerror],[onclick],[onload]').length, scripts: host.querySelectorAll('script').length,
                jsHref: [...host.querySelectorAll('a')].filter(a => /^\s*javascript:/i.test(a.getAttribute('href') || '')).length };
            host.remove();
        }
        window.__xss = 0;
        const clean = assistantStorableHtml('<p class="assistant-note">مرحبا</p><img src="./icons/assistant-abbah.webp" alt="عم عبده">');
        // A user's own words are stored untouched, even when they contain one of the legacy handler strings.
        const userText = 'onclick="assistantVoiceSpeakLast()" و onclick="assistantShareArrearsWhatsApp()"';
        const userHtml = formatAssistantUserText(userText);
        const userStored = assistantStorableHtml(userHtml, 'user');
        return {
            res,
            cleanKept: clean.includes('assistant-note') && clean.includes('<img'),
            userRoundTrip: { same: userStored === userHtml, hasTypedWords: userStored.includes('assistantVoiceSpeakLast()'), hasAction: userStored.includes('data-action') }
        };
    });
    for (const [name, r] of Object.entries(out.res)) expect(r, name).toEqual({ xss: 0, handlers: 0, scripts: 0, jsHref: 0 });
    expect(out.cleanKept).toBe(true);
    expect(out.userRoundTrip).toEqual({ same: true, hasTypedWords: true, hasAction: false });
});
