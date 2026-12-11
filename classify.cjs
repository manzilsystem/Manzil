const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const blocks = JSON.parse(fs.readFileSync('/tmp/css-blocks2.json', 'utf8'));
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'networkidle', timeout: 90000 }).catch(async () => {
    await p.goto('https://manzilsystem.github.io/Manzil/index.html', { waitUntil: 'networkidle', timeout: 90000 });
  });
  await p.waitForTimeout(1200);
  const res = await p.evaluate((blocks) => {
    // login screen = elements inside #authScreen or its ancestors; app = rest
    const PSEUDO = /::[a-zA-Z-]+(\([^)]*\))?/g;
    const STATES = /:(hover|focus|focus-visible|focus-within|active|visited|disabled|checked|placeholder-shown|first-line|first-letter|before|after|user-invalid|is-field-error|not\([^)]*\))/g;
    const isLogin = (el) => {
      let n = el;
      while (n && n !== document.documentElement) {
        const id = (n.id || '') + ' ' + (n.className || '');
        if (/auth|login|splash/i.test(id)) return true;
        n = n.parentElement;
      }
      return false;
    };
    const test = (sel, scope) => {
      const parts = sel.split(',').map(s => s.trim()).filter(Boolean);
      for (const s of parts) {
        const clean = s.replace(PSEUDO, '').replace(STATES, '');
        if (!clean.trim()) return 'unknown';
        let els;
        try { els = document.querySelectorAll(clean); } catch (e) { return 'unknown'; }
        for (const el of els) {
          if (scope === 'any') return 'match';
          if (isLogin(el)) return 'login';
        }
      }
      return 'none';
    };
    const out = [];
    for (const bl of blocks) {
      if (bl.kind === 'rule') out.push({ cls: test(bl.sel, 'login'), n: bl.text.length });
      else if (bl.kind === 'at-cond') {
        const r = bl.sels.map(s => test(s, 'login'));
        const cls = r.includes('login') ? 'login' : (r.includes('match') ? 'match' : (r.includes('unknown') ? 'unknown' : 'none'));
        out.push({ cls, n: bl.text.length });
      } else out.push({ cls: 'static', n: bl.text.length });
    }
    const agg = {};
    for (const o of out) { agg[o.cls] = agg[o.cls] || { blocks: 0, chars: 0 }; agg[o.cls].blocks++; agg[o.cls].chars += o.n; }
    return { agg, out };
  }, blocks);
  console.log(JSON.stringify(res.agg, null, 1));
  fs.writeFileSync('/tmp/css-classes.json', JSON.stringify(res.out));
  await b.close();
})();
