// Every page fits seven widths (320 to 1440) in Chrome's, Safari's and Firefox's engines (screenSizes.js).
import { test, expect } from '@playwright/test';
import { PAGES as SCREENS } from './pages.js';
import { ENGINES, sizeProblems } from './screenSizes.js';

const PAGES = Object.values(SCREENS);

for (const engine of Object.keys(ENGINES)) {
  test(`every page fits every screen size in ${engine}`, async ({ baseURL }) => {
    test.setTimeout(180_000);
    const problems = await sizeProblems(engine, PAGES, async (context, path) => {
      const page = await context.newPage();
      await page.goto(baseURL + path, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);
      return page;
    });
    expect(problems).toEqual([]);
  });
}
