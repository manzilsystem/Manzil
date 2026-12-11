const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const blocks = JSON.parse(fs.readFileSync('/tmp/css-blocks2.json', 'utf8'));
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(1200);
  const keep = await p.evaluate((blocks) => {
    const PSEUDO = /::[a-zA-Z-]+(\([^)]*\))?/g;
    const STATES = /:(hover|focus|focus-visible|focus-within|active|visited|disabled|checked|placeholder-shown|first-line|first-letter|before|after)/g;
    // visible elements = the login screen at load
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
    const out = [];
    blocks.forEach((bl, i) => {
      if (bl.kind === 'rule') { if (hit(bl.sel)) out.push(i); }
      else if (bl.kind === 'at-cond') { if (bl.sels.some(hit)) out.push(i); }
      else out.push(i); // @font-face/@keyframes/@import: keep all
    });
    return out;
  }, blocks);
  const crit = keep.map(i => blocks[i].text).join('\n');
  fs.writeFileSync('/tmp/critical.css', crit);
  const noncrit = blocks.map((b2, i) => keep.includes(i) ? null : b2.text).filter(Boolean).join('\n');
  fs.writeFileSync('/tmp/noncritical.css', noncrit);
  console.log('blocks total=' + blocks.length + ' critical=' + keep.length + ' critBytes=' + crit.length + ' noncritBytes=' + noncrit.length);
  await b.close();
})();
