const { chromium } = require('playwright');
async function snap(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(1500);
  const data = await p.evaluate(() => {
    document.querySelectorAll('template').forEach(t => {
      const frag = t.content.cloneNode(true);
      t.parentNode.insertBefore(frag, t);
    });
    const out = [];
    document.querySelectorAll('*').forEach((el, i) => {
      const cs = getComputedStyle(el);
      const pairs = [];
      for (let k = 0; k < cs.length; k++) {
        const prop = cs[k];
        pairs.push(prop + ':' + cs.getPropertyValue(prop));
      }
      pairs.sort();
      const sig = pairs.join(';');
      out.push({ i, tag: el.tagName, cls: (el.className || '').toString().slice(0, 40), sig });
    });
    return out;
  });
  await ctx.close();
  return data;
}
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const a = await snap(b, 'http://127.0.0.1:8124/index.html');
  const c = await snap(b, 'http://127.0.0.1:8123/index.html');
  console.log('elements baseline=' + a.length + ' split=' + c.length);
  let diffs = 0;
  const n = Math.min(a.length, c.length);
  for (let i = 0; i < n; i++) {
    if (a[i].sig !== c[i].sig) {
      diffs++;
      if (diffs <= 6) {
        const pa = a[i].sig.split(';'), pc = c[i].sig.split(';');
        const props = [];
        for (let j = 0; j < Math.max(pa.length, pc.length); j++) if (pa[j] !== pc[j]) props.push((pa[j]||'') + ' => ' + (pc[j]||''));
        console.log('DIFF <' + a[i].tag + ' class=' + a[i].cls + '> ' + props.slice(0, 5).join(' | '));
      }
    }
  }
  console.log('total_style_diffs=' + diffs + ' of ' + n);
  await b.close();
})();
