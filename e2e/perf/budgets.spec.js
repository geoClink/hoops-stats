// Standard 2: speed budgets. Each page on a throttled phone (slow 4G: 150 ms round trip, 1.6 Mbps down; CPU 4×
// slower), the same profile Lighthouse uses for mobile. Fails when a page goes over its download budget (total,
// JavaScript, CSS, images) or misses LCP under 2.5 s, CLS under 0.1, or Total Blocking Time under 200 ms (the lab
// stand-in for INP, as in Lighthouse). Run with: npm run test:perf
import { test, expect } from '@playwright/test';
import { PAGES } from '../pages.js';

const KB = 1024;
// Ceilings per page. The app is one HTML page + one script; demo.js only loads in the demo.
const BUDGET = { total: 100 * KB, js: 50 * KB, css: 20 * KB, image: 80 * KB, lcp: 2500, cls: 0.1, tbt: 200 };

for (const [name, path] of Object.entries(PAGES)) {
  test(`${name} stays in budget on a slow phone`, async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const types = new Map(), size = { total: 0, js: 0, css: 0, image: 0 };
    cdp.on('Network.responseReceived', (e) => types.set(e.requestId, e.type));
    cdp.on('Network.loadingFinished', (e) => {
      const t = types.get(e.requestId), n = e.encodedDataLength;
      size.total += n;
      if (t === 'Script') size.js += n; else if (t === 'Stylesheet') size.css += n; else if (t === 'Image') size.image += n;
    });
    await page.addInitScript(() => {
      window.__perf = { lcp: 0, cls: 0, tbt: 0 };
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.tbt += Math.max(0, e.duration - 50); }).observe({ type: 'longtask', buffered: true });
    });
    await page.goto(path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    const m = await page.evaluate(() => window.__perf);
    const report = { ...Object.fromEntries(Object.entries(size).map(([k, v]) => [k, Math.round(v / KB) + ' KB'])), lcp: Math.round(m.lcp) + ' ms', cls: m.cls.toFixed(3), tbt: Math.round(m.tbt) + ' ms' };
    console.log(name, JSON.stringify(report));
    const over = [];
    for (const k of ['total', 'js', 'css', 'image']) if (size[k] > BUDGET[k]) over.push(`${k} ${Math.round(size[k] / KB)} KB > ${BUDGET[k] / KB} KB`);
    if (m.lcp > BUDGET.lcp) over.push(`LCP ${Math.round(m.lcp)} ms > ${BUDGET.lcp} ms`);
    if (m.cls > BUDGET.cls) over.push(`CLS ${m.cls.toFixed(3)} > ${BUDGET.cls}`);
    if (m.tbt > BUDGET.tbt) over.push(`TBT ${Math.round(m.tbt)} ms > ${BUDGET.tbt} ms`);
    expect(over).toEqual([]);
  });
}
