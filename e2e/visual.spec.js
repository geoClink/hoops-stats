// Standard 1: visual regression. Every page at phone (390) and desktop (1280) width, light only (no dark mode),
// compared with the saved baselines in e2e/visual.spec.js-snapshots/. Fails on any change over a small threshold.
// The clock is fixed so the demo team's dates never move. Update baselines only on purpose, with the reason in the
// commit: npx playwright test e2e/visual.spec.js --update-snapshots
import { test, expect } from '@playwright/test';
import { PAGES } from './pages.js';

const SIZES = [{ name: 'phone', width: 390, height: 844 }, { name: 'desktop', width: 1280, height: 800 }];

for (const [name, path] of Object.entries(PAGES)) {
  for (const size of SIZES) {
    test(`${name} at ${size.name} looks the same @visual`, async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-12-21T12:00:00'));
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await page.goto(path, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`${name.replace(/\s+/g, '-')}-${size.name}.png`, {
        fullPage: true, animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.002,
      });
    });
  }
}
