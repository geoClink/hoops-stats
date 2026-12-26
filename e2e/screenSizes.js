// Every page at seven widths, from a small phone to a desktop, in the engines behind Chrome, Safari
// and Firefox. Fails when a page scrolls sideways or a drop-down cuts off its own text.
// The same file in every one of George's sites; the page list lives in the test that uses it.
import { chromium, webkit, firefox } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const WIDTHS = [320, 360, 390, 430, 768, 1024, 1440];
export const ENGINES = { chromium, webkit, firefox };

// Runs in the page.
function problemsNow(width) {
  const out = [];
  // A page drawn without its styles says nothing about its layout.
  const missing = [...document.querySelectorAll('link[rel=stylesheet]')].filter((l) => l.href.startsWith(location.origin) && !l.disabled && !l.sheet?.cssRules.length);
  if (missing.length) return [`styles did not load: ${missing.map((l) => l.getAttribute('href')).join(', ')}`];
  const wide = document.documentElement.scrollWidth;
  if (wide > width + 1) out.push(`the page is ${wide} wide`);
  for (const el of document.querySelectorAll('select')) {
    const css = getComputedStyle(el);
    if (!el.clientHeight || css.appearance === 'auto') continue;   // the browser sizes its own
    // One line of the same text at its natural height. Losing up to 15% of it only trims empty space;
    // less room than that cuts the tails off letters like g and y. The text size sets a floor
    // too, because some tests block the site's web font and draw a smaller stand-in.
    const probe = document.createElement('span');
    Object.assign(probe.style, { font: css.font, lineHeight: 'normal', position: 'absolute', whiteSpace: 'nowrap' });
    probe.textContent = 'gy';
    document.body.append(probe);
    const line = probe.getBoundingClientRect().height;
    probe.remove();
    const room = el.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
    if (room < Math.max(line * 0.85, parseFloat(css.fontSize) * 1.05)) out.push(`the drop-down ${el.id || el.name} cuts off its text`);
  }
  return out;
}

// open(context, path) returns a loaded page. Returns a list of plain-words problems.
export async function sizeProblems(engine, paths, open, newContext = (browser, opts) => browser.newContext(opts)) {
  // On a Mac, Firefox looks for its settings folder in the real home folder and can fail to start: give it its own.
  const home = engine === 'firefox' && process.platform === 'darwin' ? mkdtempSync(join(tmpdir(), 'fx-')) : null;
  const browser = await ENGINES[engine].launch(home ? { env: { ...process.env, CFFIXED_USER_HOME: home } } : {});
  const problems = [];
  try {
    const context = await newContext(browser, { viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' });
    // Safari's engine obeys upgrade-insecure-requests even for localhost, asks the plain test server for https
    // styles and draws a bare page. The live site is https, so only the test drops that header.
    if (engine === 'webkit') await context.route('**/*', async (route) => {
      if (route.request().resourceType() !== 'document') return route.fallback();
      const res = await route.fetch();
      const { 'content-security-policy': _, ...headers } = res.headers();
      return route.fulfill({ response: res, headers });
    });
    const queue = [...paths];
    const worker = async () => {
      for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
        const page = await open(context, path);
        await page.evaluate(() => document.fonts.ready.then(() => {}));   // sizes depend on the site's own fonts
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 800 });
          await page.waitForTimeout(100);
          for (const p of await page.evaluate(problemsNow, width)) problems.push(`${path} at ${width}: ${p}`);
        }
        await page.close();
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    await browser.close();
    // Firefox can still be writing there as it closes; it is a temporary folder, so leaving it is fine.
    if (home) try { rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system clears it */ }
  }
  return problems.sort();
}
