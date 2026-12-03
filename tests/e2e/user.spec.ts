import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { confirmFixtureLoginRecovery } from './fixtures/login-recovery';
import { deleteUser, loginPage, loginViaApi, logout } from './helpers';

test.describe('User tests', () => {
  test.describe.configure({ mode: 'serial' });

  const username = `Test-user-${randomUUID()}`;
  let userId: string | undefined;

  test.beforeEach(async ({ page, request }) => {
    await loginPage(page, request);
    await page.goto('/admin/users');
  });

  test.afterAll(async ({ request }) => {
    if (userId) {
      await deleteUser(request, await loginViaApi(request), userId);
    }
  });

  test('adds a user', async ({ page }) => {
    await page.getByTestId('button-create-user').click();
    await page.getByLabel(/^Username$/i).fill(username);
    await page.getByLabel(/^Password$/i).fill('testPasswordPlaywright');
    await page.getByRole('combobox', { name: /^Role$/i }).click();
    await page.getByRole('option', { name: /^User$/i }).click();
    const [created] = await Promise.all([
      page.waitForResponse(
        response =>
          new URL(response.url()).pathname === '/api/users' &&
          response.request().method() === 'POST',
      ),
      page.getByTestId('button-submit').click(),
    ]);
    expect(created.ok()).toBe(true);
    const user = await created.json();
    userId = user.id;

    await expect(page.getByRole('row').filter({ hasText: username })).toContainText('User');
  });

  test('edits a user role and password', async ({ page }) => {
    const userRow = page.getByRole('row').filter({ hasText: username });

    await userRow.getByRole('link', { name: username }).click();
    await page.getByLabel(/^Password$/i).fill('New-test-password-2026-A9');
    await page.getByRole('combobox', { name: /^Role$/i }).click();
    await page.getByRole('option', { name: /^View only$/i }).click();
    await page.getByTestId('button-submit').click();
    await expect(page.getByText(/Saved/i).first()).toBeVisible();

    await page.goto('/admin/users');
    await expect(page.getByRole('row').filter({ hasText: username })).toContainText('View only');

    if (!userId) throw new Error('The browser test did not create the fixture user.');
    await confirmFixtureLoginRecovery(userId);
    await logout(page);
    await page.getByLabel(/^Username$/i).fill(username);
    await page.getByLabel(/^Password$/i).fill('New-test-password-2026-A9');
    await page.getByTestId('button-submit').click();

    await expect(page).toHaveURL(/\/websites$/);
  });

  test('deletes a user', async ({ page }) => {
    const userRow = page.getByRole('row').filter({ hasText: username });

    await userRow.getByRole('button', { name: /Actions/i }).click();
    await page.getByTestId('link-button-delete').click();
    await expect(page.getByText(`Are you sure you want to delete ${username}?`)).toBeVisible();
    await page.getByRole('button', { name: /^Delete$/i }).click();
    await expect(userRow).toHaveCount(0);
    userId = undefined;
  });
});
