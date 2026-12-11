const { chromium } = require('playwright');
async function sigs(b, url, block) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  if (block === 'style') await p.route('**/css/style.css*', r => r.abort());
  if (block === 'script') await p.route('**/js/ui-prefs.js*', r => r.abort());
  await p.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await p.waitForTimeout(1200);
  const out = await p.evaluate(() => {
    const el = document.querySelector('.auth-shell') || document.querySelector('.auth-card') || document.body;
    const cs = getComputedStyle(el);
    return { color: cs.color, bg: cs.backgroundColor, border: cs.borderColor, ff: cs.fontFamily.slice(0,20) };
  });
  await ctx.close();
  return out;
}
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const base = await sigs(b, 'http://127.0.0.1:8124/index.html', null);
  const normal = await sigs(b, 'http://127.0.0.1:8123/index.html', null);
  const noStyle = await sigs(b, 'http://127.0.0.1:8123/index.html', 'style');
  const noScript = await sigs(b, 'http://127.0.0.1:8123/index.html', 'script');
  console.log('baseline      ', JSON.stringify(base));
  console.log('split normal  ', JSON.stringify(normal));
  console.log('split noStyle ', JSON.stringify(noStyle));
  console.log('split noScript', JSON.stringify(noScript));
  await b.close();
})();
