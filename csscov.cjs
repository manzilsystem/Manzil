const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  await cdp.send('CSS.startRuleUsageTracking');
  await p.goto('https://manzilsystem.github.io/Manzil/index.html', { waitUntil: 'networkidle', timeout: 120000 });
  await p.waitForTimeout(2500);
  const { ruleUsage } = await cdp.send('CSS.stopRuleUsageTracking');
  const agg = {};
  for (const r of ruleUsage) {
    const k = r.styleSheetId;
    agg[k] = agg[k] || { used: 0, unused: 0 };
    if (r.used) agg[k].used += r.endOffset - r.startOffset; else agg[k].unused += r.endOffset - r.startOffset;
  }
  const out = Object.entries(agg).map(([k,v]) => ({ k, usedKB: +(v.used/1024).toFixed(1), unusedKB: +(v.unused/1024).toFixed(1) })).sort((a,b)=>b.unusedKB-a.unusedKB).slice(0,8);
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
