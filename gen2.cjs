const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const blocks = JSON.parse(fs.readFileSync('/tmp/css-blocks2.json', 'utf8'));
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8124/index.html', { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(1200);
  const keep = await p.evaluate((blocks) => {
    const PSEUDO = /::[a-zA-Z-]+(\([^)]*\))?/g;
    const STATES = /:(hover|focus|focus-visible|focus-within|active|visited|disabled|checked|placeholder-shown|first-line|first-letter|before|after)/g;
    const vis = [];
    const walk = (el) => { for (const c of el.children) { if (getComputedStyle(c).display === 'none') continue; vis.push(c); walk(c); } };
    walk(document.body);
    const hit = (sel) => {
      for (const part of sel.split(',').map(s => s.trim()).filter(Boolean)) {
        const clean = part.replace(PSEUDO, '').replace(STATES, '');
        if (!clean.trim()) return true;
        for (const el of vis) { try { if (el.matches(clean)) return true; } catch (e) { return true; } }
      }
      return false;
    };
    const isToken = (sel) => /(^|,)\s*(:root|html|body)\b/.test(sel) || /\[data-(theme|palette|mode)/.test(sel);
    const out = [];
    blocks.forEach((bl, i) => {
      if (bl.kind === 'rule') { if (hit(bl.sel) || isToken(bl.sel)) out.push(i); }
      else if (bl.kind === 'at-cond') { if (bl.sels.some(hit) || bl.sels.some(isToken)) out.push(i); }
      else out.push(i);
    });
    return out;
  }, blocks);
  const crit = keep.map(i => blocks[i].text).join('\n');
  fs.writeFileSync('css/style-critical.css', crit);
  console.log('critical blocks=' + keep.length + ' bytes=' + crit.length + ' (was 56412)');
  await b.close();
})();
