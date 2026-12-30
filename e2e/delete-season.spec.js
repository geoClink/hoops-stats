// Deleting a season asks for its name first, then removes it. Runs in the demo (a made-up team).
import { test, expect } from '@playwright/test';

test('a season is deleted only after typing its name', async ({ page }) => {
  await page.goto('/?demo#/settings', { waitUntil: 'networkidle' });
  const card = page.locator('#deleteSeason');
  await expect(card).toContainText("It can't be undone");
  await expect(card.getByRole('link', { name: 'open the year-end report' })).toHaveAttribute('href', '#/report');
  await page.evaluate(() => { localStorage['hoops-live-9019'] = '{}'; localStorage['hoops-live-1'] = '{}'; });

  const box = card.getByLabel(/^Type "/);
  const name = (await card.locator('label').first().innerText()).match(/"(.+)"/)[1];
  await box.fill('something else');
  await card.getByRole('button', { name: 'Delete season' }).click();
  await expect(page.getByText(`Type "${name}" to delete this season`, { exact: true })).toBeVisible();
  await expect(card).toBeVisible();

  await box.fill(` ${name.toUpperCase()} `);
  await card.getByRole('button', { name: 'Delete season' }).click();
  await expect(page.getByText('Season deleted')).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Start a new season' })).toBeVisible();
  // This device's unsaved live entry for that season goes; anything else stays.
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('hoops-live-')))).toEqual(['hoops-live-1']);
});
