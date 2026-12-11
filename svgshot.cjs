const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  for (const [name, path] of [['orig', '/tmp/orig-brand.svg'], ['subset', '/tmp/manzil-brand.subset.svg']]) {
    const data = fs.readFileSync(path, 'utf8');
    const b64 = Buffer.from(data).toString('base64');
    for (const size of [768, 96]) {
      const ctx = await b.newContext({ viewport: { width: size, height: size }, deviceScaleFactor: size === 96 ? 3 : 1 });
      const p = await ctx.newPage();
      await p.setContent(`<html><body style="margin:0;background:#fff"><img src="data:image/svg+xml;base64,${b64}" width="${size}" height="${size}" style="display:block"></body></html>`);
      await p.waitForTimeout(700);
      await p.screenshot({ path: `/downloads/shots/svgcmp-${name}-${size}.png` });
      await ctx.close();
    }
  }
  await b.close();
})();
