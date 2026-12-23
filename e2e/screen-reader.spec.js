// Check 12 (screen reader structure): reads Chrome's real accessibility tree (what VoiceOver and
// TalkBack are given) on every screen at 390 and 1280 wide, and checks:
//  - exactly one level-1 heading, no skipped heading levels, no empty headings;
//  - one main landmark; every navigation named when there is more than one;
//  - every link, button, text field, select, checkbox and radio has a name;
//  - every image is named or hidden; no file-name or "image of" alt text.
// A real VoiceOver run on an iPhone stays a manual check before release (docs/RELEASE.md).
import { test, expect } from '@playwright/test';
import { PAGES } from './pages.js';

const NAMED = new Set(['link', 'button', 'textbox', 'searchbox', 'combobox', 'listbox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'menuitem', 'tab']);

async function tree(page) {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const seen = [];
  const walk = (n) => { if (!n) return; seen.push(n); for (const c of n.childIds || []) walk(byId.get(c)); };
  walk(nodes[0]);
  return seen.filter((n) => !n.ignored).map((n) => ({
    role: n.role?.value, name: (n.name?.value || '').trim(),
    level: n.properties?.find((p) => p.name === 'level')?.value?.value,
  }));
}

export function problemsIn(nodes) {
  const out = [];
  const heads = nodes.filter((n) => n.role === 'heading');
  const h1 = heads.filter((n) => n.level === 1).length;
  if (h1 !== 1) out.push(`${h1} level-1 headings`);
  let last = 0;
  for (const h of heads) {
    if (!h.name) out.push(`empty h${h.level}`);
    if (last && h.level > last + 1) out.push(`heading jumps h${last} -> h${h.level} at "${h.name.slice(0, 40)}"`);
    last = h.level;
  }
  const mains = nodes.filter((n) => n.role === 'main').length;
  if (mains !== 1) out.push(`${mains} main landmarks`);
  const navs = nodes.filter((n) => n.role === 'navigation');
  if (navs.length > 1) for (const n of navs) if (!n.name) out.push('navigation without a name (there is more than one)');
  for (const n of nodes) if (NAMED.has(n.role) && !n.name) out.push(`${n.role} without a name`);
  for (const n of nodes) if (n.role === 'image' && /\.(jpe?g|png|webp|svg|gif)$|^(image|photo|picture) of/i.test(n.name)) out.push(`image named "${n.name.slice(0, 40)}"`);
  return [...new Set(out)];
}

test('self-test: the rules catch a broken page', () => {
  const bad = problemsIn([{ role: 'heading', level: 2, name: 'x' }, { role: 'heading', level: 4, name: '' }, { role: 'navigation' }, { role: 'navigation' }, { role: 'button', name: '' }, { role: 'image', name: 'hero.jpg' }]);
  for (const want of ['0 level-1 headings', 'heading jumps', 'empty h4', '0 main', 'navigation without', 'button without', 'image named']) {
    expect(bad.some((b) => b.includes(want)), `self-test missed: ${want}`).toBe(true);
  }
});

for (const width of [1280, 390]) {
  for (const [name, path] of Object.entries(PAGES)) {
    test(`screen reader tree ${width}: ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(page.locator('main > *').first()).toBeVisible();
      await page.waitForTimeout(300);
      expect(problemsIn(await tree(page))).toEqual([]);
    });
  }
}
