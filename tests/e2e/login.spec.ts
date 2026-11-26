import { expect, test } from '@playwright/test';
import { logout, umamiUser } from './helpers';

test.describe('Login tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
  });

  test('logs user in with correct credentials and logs user out', async ({ page }) => {
    test.setTimeout(60_000);
    await page.getByLabel('Username', { exact: true }).fill(umamiUser.username);
    await page.getByLabel('Password', { exact: true }).fill(umamiUser.password);
    await page.getByRole('button', { name: 'Login', exact: true }).click();

    await expect(page).toHaveURL(/\/websites$/, { timeout: 20_000 });

    await logout(page);
  });

  test('shows validation for blank inputs or incorrect credentials', async ({ page }) => {
    const submit = page.getByRole('button', { name: 'Login', exact: true });
    await submit.click();
    await expect(page.getByText(/^Required$/i)).toHaveCount(2);

    await page.getByLabel('Username', { exact: true }).fill(umamiUser.username);
    await page.getByLabel('Password', { exact: true }).fill('wrongpassword');
    await submit.click();

    await expect(page.getByText(/Incorrect username and\/or password./i)).toBeVisible();
  });
});
