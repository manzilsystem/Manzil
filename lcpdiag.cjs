const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 562, downloadThroughput: 1638.4 * 1024 / 8, uploadThroughput: 675 * 1024 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.addInitScript(() => {
    window.__lcp = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp.push({ t: Math.round(e.startTime), size: e.size, url: e.url || null, el: e.element ? (e.element.tagName + '.' + (e.element.className || '')).slice(0, 80) : null }); }).observe({ type: 'largest-contentful-paint', buffered: true });
    window.__fcp = null;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__fcp = Math.round(e.startTime); }).observe({ type: 'paint', buffered: true });
  });
  await p.goto('https://manzilsystem.github.io/Manzil/index.html', { waitUntil: 'load', timeout: 120000 });
  await p.waitForTimeout(3000);
  const out = await p.evaluate(() => {
    const res = performance.getEntriesByType('resource').map(r => ({ n: r.name.split('/').slice(-1)[0].split('?')[0], start: Math.round(r.startTime), end: Math.round(r.responseEnd), size: r.transferSize, type: r.initiatorType }));
    const nav = performance.getEntriesByType('navigation')[0];
    return { lcp: window.__lcp, fcp: window.__fcp, ttfb: Math.round(nav.responseStart), domContentLoaded: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), resources: res };
  });
  console.log('FCP=' + out.fcp + ' TTFB=' + out.ttfb + ' DCL=' + out.domContentLoaded + ' LOAD=' + out.load);
  console.log('LCP_CANDIDATES=' + JSON.stringify(out.lcp));
  const css = out.resources.filter(r => /\.css$/.test(r.n)).sort((a,b)=>b.end-a.end).slice(0, 6);
  console.log('CSS_SLOWEST=' + JSON.stringify(css));
  const brand = out.resources.filter(r => /manzil-brand|logo/.test(r.n));
  console.log('LOGO=' + JSON.stringify(brand));
  const fonts = out.resources.filter(r => /\.woff2$/.test(r.n)).sort((a,b)=>b.end-a.end).slice(0,5);
  console.log('FONTS=' + JSON.stringify(fonts));
  await b.close();
})();
