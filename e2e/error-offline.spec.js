// Standard 8: every screen that loads data says what went wrong and offers Try again, with the network off or the
// server failing. Never a blank screen, a stuck skeleton or a raw error like "Failed to fetch".
import { test, expect } from '@playwright/test';

const coach = { user: { username: 'coach', role: 'admin' }, needsSetup: false };
const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

test('first load with the network off: offline message, then Try again loads the sign-in page', async ({ page }) => {
  await page.route('**/api/**', (r) => r.abort('internetdisconnected'));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /offline|Couldn’t load/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Failed to fetch');
  await page.unroute('**/api/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: /Log in|Create account/ })).toBeVisible();
});

test('server error on first load: a plain message and Try again', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill(json({}, 500)));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Couldn’t load this page' })).toBeVisible();
  await expect(page.getByText('The server had a problem. Try again in a moment.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('signed in, the season fails to load: message and Try again, which recovers', async ({ page }) => {
  let fail = true;
  await page.route('**/api/me', (r) => r.fulfill(json(coach)));
  await page.route('**/api/seasons', (r) => fail ? r.fulfill(json({}, 503)) : r.fulfill(json([])));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(page.locator('main h1')).toBeVisible();
});

test('losing the connection shows the offline banner; getting it back hides it', async ({ page, context }) => {
  await page.goto('/?demo#/', { waitUntil: 'networkidle' });
  const bar = page.locator('#netBar');
  await expect(bar).toBeHidden();
  await context.setOffline(true);
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('offline');
  await context.setOffline(false);
  await expect(bar).toBeHidden();
});

test('a failed save shows a message, not a raw error', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill(json({ user: null, needsSetup: false })));
  await page.route('**/api/login', (r) => r.abort('internetdisconnected'));
  await page.goto('/');
  await page.getByLabel('Username').fill('coach');
  await page.getByLabel('Password').fill('longpassword');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.locator('#err')).toHaveText('No connection. Check your signal, then try again.');
});
