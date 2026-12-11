const { chromium } = require('playwright');
const { spawn } = require('child_process');

function srv(root, port) { return spawn(process.execPath, ['/tmp/serve2.cjs'], { env: { ...process.env, ROOT: root, PORT: String(port) }, stdio: 'ignore' }); }

(async () => {
  const s1 = srv('/downloads/manzil', 8123), s2 = srv('/tmp/manzil-main', 8124);
  await new Promise(r => setTimeout(r, 2500));
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const cases = [
    ['base-390-dark', 'http://127.0.0.1:8124/index.html', 'plain'],
    ['critical-only-390-dark', 'http://127.0.0.1:8123/index.html', 'blockstyle'],
    ['swap-blocked-390-dark', 'http://127.0.0.1:8123/index.html', 'blockswap']
  ];
  for (const [name, url, mode] of cases) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await p.addInitScript(() => {
      try { localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: 'dark', updatedAt: Date.now() })); localStorage.setItem('manzil:platform:theme', 'dark'); } catch (e) {}
    });
    if (url.includes('8123') && mode === 'blockstyle') await p.route('**/css/style.css*', r => r.abort());
    if (url.includes('8123') && mode === 'blockswap') {
      await p.route('**/js/ui-prefs.js*', async (route) => {
        const resp = await route.fetch(); const body = await resp.text();
        const patched = body.replace(/\nif \(typeof document !== 'undefined' && typeof document\.addEventListener[\s\S]*$/, '\n');
        await route.fulfill({ response: resp, body: patched });
      });
    }
    await p.goto(url, { waitUntil: 'load', timeout: 90000 });
    await p.waitForTimeout(1200);
    await p.evaluate(() => { const st = document.createElement('style'); st.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}'; document.head.appendChild(st); });
    await p.waitForTimeout(200);
    await p.screenshot({ path: '/downloads/shots/crit-' + name + '.png' });
    const m = await p.evaluate(() => {
      const l = document.querySelector('link[data-defer-media]');
      const shell = document.querySelector('.auth-shell');
      const card = document.querySelector('.auth-shell .glass, .auth-shell [class*=card]');
      const cs = card ? getComputedStyle(card) : null;
      return { media: l ? l.media : 'none', sheets: [...document.styleSheets].map(s => (s.href || 'inline').split('/').pop()), shell: shell ? [shell.scrollWidth, shell.clientWidth, shell.scrollHeight, shell.clientHeight] : null, cardBg: cs ? cs.backgroundColor : null, cardRadius: cs ? cs.borderRadius : null, cardBackdrop: cs ? cs.backdropFilter : null };
    });
    console.log(name + ' ' + JSON.stringify(m));
    await ctx.close();
  }
  await b.close(); s1.kill(); s2.kill();
})();
