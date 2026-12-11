const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const blocks = JSON.parse(fs.readFileSync('/tmp/css-blocks.json', 'utf8'));
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto('https://manzilsystem.github.io/Manzil/index.html', { waitUntil: 'networkidle', timeout: 120000 });
  await p.waitForTimeout(1500);
  const res = await p.evaluate((blocks) => {
    const PSEUDO = /::[a-zA-Z-]+(\([^)]*\))?/g;
    const STATES = /:(hover|focus|focus-visible|focus-within|active|visited|disabled|checked|placeholder-shown|first-line|first-letter|before|after)/g;
    const testSel = (sel) => {
      try {
        const parts = sel.split(',').map(s => s.trim()).filter(Boolean);
        for (const s of parts) {
          const clean = s.replace(PSEUDO, '').replace(STATES, '');
          if (!clean.trim()) continue;
          try { if (document.querySelector(clean)) return true; } catch (e) {}
        }
        return false;
      } catch (e) { return true; }
    };
    let usedB = 0, unusedB = 0, usedN = 0, unusedN = 0;
    const unusedSamples = [];
    for (const bl of blocks) {
      let used = false;
      if (bl.kind === 'rule') used = testSel(bl.sel);
      else {
        const inner = bl.text.replace(/^@(media|supports)[^{]*\{/, '').replace(/\}$/, '');
        const sels = [...inner.matchAll(/([^{}]+)\{/g)].map(m => m[1].trim());
        used = sels.some(testSel);
      }
      if (used) { usedB += bl.bytes; usedN++; } else { unusedB += bl.bytes; unusedN++; if (unusedSamples.length < 20 && bl.kind === 'rule') unusedSamples.push(bl.sel.slice(0, 90)); }
    }
    return { usedB, unusedB, usedN, unusedN, unusedSamples };
  }, blocks);
  console.log('usedKB=' + (res.usedB/1024).toFixed(1) + ' unusedKB=' + (res.unusedB/1024).toFixed(1) + ' usedBlocks=' + res.usedN + ' unusedBlocks=' + res.unusedN);
  console.log('sample unused:');
  res.unusedSamples.forEach(s => console.log('  ' + s));
  await b.close();
})();
