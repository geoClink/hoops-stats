// Strict accessibility: axe WCAG 2.0–2.2 A/AA, 44px touch targets, 12px text, no sideways scroll,
// at phone and desktop width, light and dark. No baseline: every problem fails.
// Rules live in strictA11y.js (the same file in every one of George's sites).
import { test, expect } from '@playwright/test';
import { PAGES } from './pages.js';
import { strictProblems, SIZES } from './strictA11y.js';

for (const [name, path] of Object.entries(PAGES)) {
  for (const size of SIZES) {
    for (const scheme of ['light', 'dark']) {
      test(`${name} at ${size.name} ${scheme} meets strict accessibility`, async ({ page }) => {
        await page.setViewportSize(size);
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.goto(path, { waitUntil: 'networkidle' });
        await expect(page.locator('main > *').first()).toBeVisible();
        expect(await strictProblems(page)).toEqual([]);
      });
    }
  }
}
