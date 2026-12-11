const { firefox } = require('playwright');
const { spawn } = require('child_process');

function srv(root, port) { return spawn(process.execPath, ['/tmp/serve2.cjs'], { env: { ...process.env, ROOT: root, PORT: String(port) }, stdio: 'ignore' }); }

async function snap(browser, url, block, w, theme) {
  const ctx = await browser.newContext({ viewport: { width: +w, height: 900 } });
  const p = await ctx.newPage();
  await p.addInitScript((t) => {
    try { localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: t, updatedAt: Date.now() })); localStorage.setItem('manzil:platform:theme', t); } catch (e) {}
  }, theme);
  if (block) await p.route('**/css/style.css*', r => r.abort());
  await p.goto(url, { waitUntil: 'load', timeout: 90000 });
  await p.waitForTimeout(1200);
  const data = await p.evaluate(() => {
    const st = document.createElement('style');
    st.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}';
    document.head.appendChild(st);
    const sig = (el) => { const cs = getComputedStyle(el); const a = []; for (let k = 0; k < cs.length; k++) a.push(cs[k] + ':' + cs.getPropertyValue(cs[k])); a.sort(); return a.join(';'); };
    const map = {};
    const walk = (el, path) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      if (!(r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth)) return;
      map[path] = sig(el);
      let i = 0;
      for (const c of el.children) { walk(c, path + '/' + i); i++; }
    };
    for (const c of document.body.children) walk(c, 'body/' + [...document.body.children].indexOf(c));
    return map;
  });
  await ctx.close();
  return data;
}

(async () => {
  const s1 = srv('/downloads/manzil', 8123);
  await new Promise(r => setTimeout(r, 2000));
  const b = await firefox.launch();
  const url = 'http://127.0.0.1:8123/index.html';
  const A = await snap(b, url, false, 390, 'dark');
  const B = await snap(b, url, true, 390, 'dark');
  const ka = Object.keys(A);
  let diff = 0; const samples = [];
  for (const k of ka) {
    if (!(k in B)) continue;
    if (A[k] === B[k]) continue;
    diff++;
    if (samples.length < 4) {
      const a = A[k].split(';'), bb = B[k].split(';');
      const sb = new Set(bb), sa = new Set(a);
      samples.push(k + ' full-only[' + a.filter(x => !sb.has(x)).slice(0, 3).join(' | ') + '] critical-only[' + bb.filter(x => !sa.has(x)).slice(0, 3).join(' | ') + ']');
    }
  }
  console.log('firefox 390 dark: visible elements ' + ka.length + '/' + Object.keys(B).length + ' differing between full and critical-only: ' + diff);
  samples.forEach(s => console.log('  ' + s));
  await b.close(); s1.kill();
})();
