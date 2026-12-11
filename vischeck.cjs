const { chromium } = require('playwright');
const { spawn } = require('child_process');

const PATHS = ['host/0/0/1/3', 'host/0/0/1/6/0', 'host/0/0/1/6/0/0', 'host/0/0/1/6/0/1', 'host/0/0/1/6/1', 'host/0/0/1/6/2', 'host/0/0/1/6/7'];

function srv(root, port) { return spawn(process.execPath, ['/tmp/serve2.cjs'], { env: { ...process.env, ROOT: root, PORT: String(port) }, stdio: 'ignore' }); }

async function probe(browser, url, block) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    try { localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: 'dark', updatedAt: Date.now() })); localStorage.setItem('manzil:platform:theme', 'dark'); } catch (e) {}
  });
  if (block) await p.route('**/css/style.css*', r => r.abort());
  await p.goto(url, { waitUntil: 'load', timeout: 90000 });
  await p.waitForTimeout(1500);
  const res = await p.evaluate((paths) => {
    const host = document.querySelector('.auth-shell').parentElement;
    const out = {};
    for (const path of paths) {
      let el = host;
      const parts = path.split('/').slice(1);
      for (const i of parts) el = el ? el.children[+i] : null;
      if (!el) { out[path] = 'MISSING'; continue; }
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const chainOpacity = (() => { let o = 1, n = el; while (n && n !== document.body) { o *= parseFloat(getComputedStyle(n).opacity); n = n.parentElement; } return o; })();
      out[path] = {
        tag: el.tagName, cls: (el.className || '').toString().slice(0, 40), text: (el.textContent || '').trim().slice(0, 30),
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        display: cs.display, visibility: cs.visibility, opacity: chainOpacity,
        inViewport: r.bottom > 0 && r.top < innerHeight && r.width > 0 && r.height > 0 && chainOpacity > 0.01,
        lineHeight: cs.lineHeight, userSelect: cs.userSelect, color: cs.webkitTextFillColor
      };
    }
    return out;
  }, PATHS);
  await ctx.close();
  return res;
}

(async () => {
  const s1 = srv('/downloads/manzil', 8123), s2 = srv('/tmp/manzil-main', 8124);
  await new Promise(r => setTimeout(r, 2500));
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const A = await probe(b, 'http://127.0.0.1:8124/index.html', false);
  const B = await probe(b, 'http://127.0.0.1:8123/index.html', true);
  for (const path of PATHS) {
    console.log('== ' + path);
    console.log('  base    ' + JSON.stringify(A[path]));
    console.log('  blocked ' + JSON.stringify(B[path]));
  }
  await b.close(); s1.kill(); s2.kill();
})();
