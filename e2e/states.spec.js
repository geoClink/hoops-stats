// Every control you can reach with Tab shows a visible focus ring (outline or box-shadow).
import { test, expect } from '@playwright/test';
import { PAGES } from './pages.js';

for (const [name, path] of Object.entries(PAGES)) {
  test(`${name}: every Tab stop shows focus`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path, { waitUntil: 'networkidle' });
    const bad = [];
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      const r = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const ring = (e) => { const cs = getComputedStyle(e); return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none'; };
        const ok = ring(el) || (el.closest('label') && ring(el.closest('label')));
        return { ok, id: `${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}"` };
      });
      if (!r) break;
      if (!r.ok) bad.push(r.id);
    }
    expect([...new Set(bad)]).toEqual([]);
  });
}
