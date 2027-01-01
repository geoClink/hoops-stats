// Large text (checklist section 7): with the reader's text doubled, on the smallest phones, a normal phone and a laptop, every screen
// rearranges: nothing off the side, no word split in the middle, and the words really grow. Wide tables scroll inside their own region.
import { test, expect } from '@playwright/test';
import { PAGES } from './pages.js';
import { hiddenByBox, untidyFooter, ignoresTextSize, splitWords, textSizes } from './largeText.js';
import { faintWords } from './wordContrast.js';

// A <style> tag would be blocked by the site's policy, so the size is set on the page itself
const textSize = (page, size) => page.evaluate((s) => document.documentElement.style.setProperty('font-size', `${s}%`, 'important'), size);

for (const [name, path] of Object.entries(PAGES)) {
  test(`${name} rearranges with doubled text`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'networkidle' });
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await textSize(page, 100);
      await page.waitForTimeout(100);
      const normal = await textSizes(page);
      expect(normal.length, 'found no text to check').toBeGreaterThan(3);
      await textSize(page, 200);
      await page.waitForTimeout(100);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sideways scroll at ${width}`).toBeLessThanOrEqual(1);
      expect(await splitWords(page), `words split in the middle at ${width}`).toEqual([]);
      expect(await hiddenByBox(page), `buttons pushed out of their box at ${width}`).toEqual([]);
      if (width < 700) expect(await untidyFooter(page), `untidy footer at ${width}`).toEqual([]);
      expect(ignoresTextSize(normal, await textSizes(page)), `text that stays small at ${width}`).toEqual([]);
    }
  });
}

// Every word against the real pixels behind it: 4.5:1, or 3:1 for large text
test.describe('contrast of every word', () => {
  test.use({ bypassCSP: true, contextOptions: { reducedMotion: 'reduce' } });
  for (const [name, path] of Object.entries(PAGES)) for (const [width, size] of [[1280, 100], [390, 100], [390, 200]]) {
    test(`${name} at ${width}, text ${size}%`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(path, { waitUntil: 'networkidle' });
      await textSize(page, size);
      await page.waitForTimeout(200);
      expect(await faintWords(page)).toEqual([]);
    });
  }
});
