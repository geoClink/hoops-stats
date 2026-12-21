// Standard 9: keyboard-only use. Tab and Shift+Tab walk the same stops in opposite order with no trap,
// the skip link moves focus to the content, Enter follows links and presses buttons, Space ticks boxes,
// and Escape closes the open "Change players" panel. (Every Tab stop showing focus is in states.spec.js.)
import { test, expect } from '@playwright/test';
import { PAGES } from './pages.js';

const stop = (page) => page.evaluate(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const all = [...document.querySelectorAll('*')];
  return `${el.tagName}#${all.indexOf(el)}`;
});

for (const [name, path] of Object.entries(PAGES)) {
  test(`${name}: Tab and Shift+Tab reach the same stops in reverse, and focus leaves the page (no trap)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path, { waitUntil: 'networkidle' });
    const forward = [];
    for (let i = 0; i < 150; i++) {
      await page.keyboard.press('Tab');
      const s = await stop(page);
      if (!s || s === forward[0]) break; // left the page or came back round: not trapped
      forward.push(s);
    }
    expect(forward.length, 'nothing reachable with Tab').toBeGreaterThan(0);
    expect(forward.length, 'Tab never left the page: a focus trap').toBeLessThan(150);
    // Focus has left the page (or wrapped to the first stop): Shift+Tab now walks back from the last stop.
    const back = [];
    for (let i = 0; i < forward.length; i++) { await page.keyboard.press('Shift+Tab'); back.push(await stop(page)); }
    expect(back.reverse()).toEqual(forward);
  });
}

test('skip link: Enter moves focus to the content', async ({ page }) => {
  await page.goto('/?demo#/', { waitUntil: 'networkidle' });
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toBeFocused();
});

test('Enter follows the main menu and moves focus to the new page heading', async ({ page }) => {
  await page.goto('/?demo#/', { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: 'Settings' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/settings/);
  await expect(page.locator('main h1')).toBeFocused();
});

test('Escape closes "Change players" and returns focus to it; Space ticks a player', async ({ page }) => {
  await page.goto('/?demo#/settings', { waitUntil: 'networkidle' });
  const summary = page.locator('details.kids-edit summary').first();
  await summary.focus();
  await page.keyboard.press('Enter');
  const details = page.locator('details.kids-edit').first();
  await expect(details).toHaveAttribute('open', '');
  await page.keyboard.press('Tab');
  const box = page.locator(':focus');
  await expect(box).toHaveAttribute('type', 'checkbox');
  const was = await box.isChecked();
  await page.keyboard.press('Space');
  expect(await box.isChecked()).toBe(!was);
  await page.keyboard.press('Escape');
  await expect(details).not.toHaveAttribute('open', '');
  await expect(summary).toBeFocused();
});

test('the sign-in form works with the keyboard alone', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ contentType: 'application/json', body: '{"user":null,"needsSetup":false}' }));
  await page.route('**/api/login', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"Wrong username or password"}' }));
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByLabel('Username').focus();
  await page.keyboard.type('coach');
  await page.keyboard.press('Tab');
  await page.keyboard.type('wrongpassword');
  await page.keyboard.press('Enter');
  await expect(page.locator('#err')).toHaveText('Wrong username or password');
});
