// Large text (checklist section 7): at 200% text size on a 320px-wide window nothing spills off the side.
// Wide tables scroll inside their own labelled region, so they are allowed to be wider.
import { test, expect } from '@playwright/test';
import { PAGES } from './pages.js';

for (const [name, path] of Object.entries(PAGES)) {
  test(`${name} reflows at 200% text on a 320px window`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%', 'important')); // a <style> tag would be blocked by the site's policy
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(1);
  });
}
