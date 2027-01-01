import { test, expect } from '@playwright/test';
// With large text the three menu links stay on one row, and the name stays beside Log out.
for (const width of [320, 390]) for (const font of ['own font', 'wide font']) test.describe(`${width} wide, ${font}`, () => {
  test.use({ bypassCSP: true, viewport: { width, height: 800 } });
  test('the menu keeps one tidy row at twice the text size', async ({ page }) => {
    await page.goto('/?demo#/');
    await page.addStyleTag({ content: 'html{font-size:200%!important}' });
    if (font === 'wide font') await page.addStyleTag({ content: ':root{--font-body:Verdana,"DejaVu Sans",sans-serif!important}' });
    await expect(page.locator('.topbar nav a')).toHaveCount(3);
    const tops = (s) => page.locator(s).evaluateAll((els) => [...new Set(els.map((e) => { const r = e.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 2); }))]);
    expect(await tops('.topbar nav a')).toHaveLength(1);
    const [brand, out] = [(await tops('.topbar .brand'))[0], (await tops('.topbar .logout'))[0]];
    expect(Math.abs(brand - out)).toBeLessThanOrEqual(2);
  });
});
