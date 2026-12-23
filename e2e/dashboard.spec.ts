import { expect, test } from '@playwright/test';

test('anonymous visit to dashboard redirects to login', async ({ page }) => {
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});

test('anonymous visit to predict redirects to login', async ({ page }) => {
  await page.goto('/predict', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/login\?next=%2Fpredict/);
});

test('anonymous visit to crop-advisor redirects to login', async ({ page }) => {
  await page.goto('/crop-advisor', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/login\?next=%2Fcrop-advisor/);
});

test('landing page leads an anonymous visitor to login', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await page.locator('main a[href="/dashboard"]').first().click();
  await expect(page).toHaveURL(/\/login/);
  expect(errors).toEqual([]);
});

test('admin area and admin API refuse anonymous visitors', async ({ page, request }) => {
  await page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);
  expect((await request.get('/api/admin/users')).status()).toBe(403);
});
