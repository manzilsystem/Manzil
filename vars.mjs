import { chromium } from '@playwright/test';
import fs from 'node:fs';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'load' });
await p.waitForTimeout(800);
const vars = await p.evaluate(() => {
  const cs = getComputedStyle(document.documentElement);
  const out = {};
  for (let i = 0; i < cs.length; i++) {
    const n = cs[i];
    if (n.startsWith('--')) out[n] = cs.getPropertyValue(n).trim();
  }
  return out;
});
fs.writeFileSync(process.argv[2], JSON.stringify(vars, null, 1));
console.log('vars', Object.keys(vars).length);
await b.close();
