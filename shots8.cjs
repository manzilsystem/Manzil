const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');

function srv(root, port) { return spawn(process.execPath, ['/tmp/serve2.cjs'], { env: { ...process.env, ROOT: root, PORT: String(port) }, stdio: 'ignore' }); }

const COMBOS = (process.env.COMBOS ? process.env.COMBOS.split(',') : ['390:dark', '390:light', '768:dark', '768:light', '1440:dark', '1440:light', '2560:dark', '2560:light']).map((x) => x.split(':'));

async function shot(browser, url, theme, w, mode, name, log) {
  const ctx = await browser.newContext({ viewport: { width: +w, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.addInitScript((t) => {
    try { localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: t, updatedAt: Date.now() })); localStorage.setItem('manzil:platform:theme', t); } catch (e) {}
  }, theme);
  const isBranch = url.includes('8123');
  if (isBranch && mode === 'blockstyle') {
    await p.route('**/css/style.css*', (r) => { log.push({ url: r.request().url(), action: 'aborted' }); r.abort(); });
  }
  if (isBranch && mode === 'blockswap') {
    await p.route('**/js/ui-prefs.js*', async (route) => {
      const resp = await route.fetch(); const body = await resp.text();
      const patched = body.replace(/\nif \(typeof document !== 'undefined' && typeof document\.addEventListener[\s\S]*$/, '\n');
      log.push({ url: route.request().url(), action: 'served without the swap call', removed: body.length - patched.length });
      await route.fulfill({ response: resp, body: patched });
    });
  }
  const responses = [];
  p.on('response', (r) => { if (/style\.css|style-critical/.test(r.url())) responses.push({ url: r.url(), status: r.status(), media: null }); });
  p.on('requestfailed', (r) => { if (/style\.css|style-critical/.test(r.url())) responses.push({ url: r.url(), failed: r.failure() ? r.failure().errorText : 'unknown' }); });
  await p.goto(url, { waitUntil: 'load', timeout: 90000 });
  // the splash covers the login screen until boot finishes: wait for it to go away, or the shot compares splashes
  await p.waitForFunction(() => {
    const vis = (el) => !!el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().height > 0;
    const splash = document.getElementById('appSplash');
    const shell = document.querySelector('.auth-shell');
    return !vis(splash) && vis(shell);
  }, null, { timeout: 25000 }).catch(() => {});
  await p.waitForTimeout(600);
  await p.evaluate(() => { const st = document.createElement('style'); st.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}'; document.head.appendChild(st); });
  await p.waitForTimeout(200);
  await p.screenshot({ path: '/downloads/shots/m-' + name + '.png' });
  const state = await p.evaluate(() => {
    const l = document.querySelector('link[data-defer-media]');
    const shell = document.querySelector('.auth-shell');
    const splash = document.getElementById('appSplash');
    const splashVisible = !!splash && getComputedStyle(splash).display !== 'none' && splash.getBoundingClientRect().height > 0;
    return { media: l ? l.media : 'none', splashVisible, shell: shell ? [shell.scrollWidth, shell.clientWidth, shell.scrollHeight, shell.clientHeight] : null };
  });
  await ctx.close();
  log.push({ shot: name, ...state, stylesheetRequests: responses });
}

(async () => {
  const s1 = srv('/downloads/manzil', 8123), s2 = srv('/tmp/manzil-main', 8124);
  await new Promise(r => setTimeout(r, 2500));
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const all = [];
  for (const [w, theme] of COMBOS) {
    for (const [mode, suffix] of [['plain', 'base'], ['blockstyle', 'crit'], ['blockswap', 'swap']]) {
      const log = [];
      const url = mode === 'plain' ? 'http://127.0.0.1:8124/index.html' : 'http://127.0.0.1:8123/index.html';
      await shot(b, url, theme, w, mode, `${w}-${theme}-${suffix}`, log);
      all.push({ width: w, theme, mode, log });
      console.log(`${w} ${theme} ${suffix} done`);
    }
  }
  fs.writeFileSync('/downloads/manzil/proof/shots-log.json', JSON.stringify(all, null, 1));
  await b.close(); s1.kill(); s2.kill();
})();
