import { expect, test } from '@playwright/test';

test('anonymous visit to dashboard redirects to login', async ({ page }) => {
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});
