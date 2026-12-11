const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  const sheets = {};
  cdp.on('CSS.styleSheetAdded', (e) => { sheets[e.header.styleSheetId] = e.header.sourceURL || '(inline)'; });
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  await p.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(1500);
  const count = await p.evaluate(() => {
    let n = 0;
    const walk = (el) => {
      for (const c of el.children) {
        if (getComputedStyle(c).display === 'none') continue;
        c.setAttribute('data-vis', '1'); n++; walk(c);
      }
    };
    walk(document.body);
    return n;
  });
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-vis]' });
  const used = {};
  let hits = 0;
  for (const nodeId of nodeIds) {
    let ms;
    try { ms = await cdp.send('CSS.getMatchedStylesForNode', { nodeId }); } catch (e) { continue; }
    for (const m of ms.matchedCSSRules || []) {
      const r = m.rule;
      if (!r.styleSheetId) continue;
      if (!/style\.css/.test(sheets[r.styleSheetId] || '')) continue;
      const rg = r.style && r.style.range;
      if (rg) { used[rg.startOffset + '-' + rg.endOffset] = 1; hits++; }
    }
  }
  console.log('visible=' + count + ' queried=' + nodeIds.length + ' sheetHits=' + hits + ' uniqueRanges=' + Object.keys(used).length);
  console.log('sheetsSeen=' + JSON.stringify(Object.values(sheets).slice(0, 12)));
  fs.writeFileSync('/tmp/matched-ranges.json', JSON.stringify(Object.keys(used)));
  await b.close();
})();
