import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { addWebsite, deleteWebsite, loginPage } from './helpers';

test.describe('Website tests', () => {
  test('opens a populated dashboard and zooms and pans its map', async ({ page, request }) => {
    const auth = await loginPage(page, request);
    const suffix = randomUUID().slice(0, 8);
    const websiteId = await addWebsite(request, auth, `Map test ${suffix}`, 'map-fixture.example');
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    try {
      await page.route(
        url =>
          url.pathname.endsWith(`/websites/${websiteId}/metrics`) &&
          url.searchParams.get('type') === 'country',
        route => route.fulfill({ json: [{ x: 'US', y: 11, metricProvenance: 'observed' }] }),
      );
      await page.goto(`/websites/${websiteId}`);
      const map = page.locator('svg.rsm-svg');
      const group = map.locator('.rsm-zoomable-group');
      await expect(map.locator('path.rsm-geography').first()).toBeAttached();
      await expect(page.getByText('United States', { exact: true }).first()).toBeVisible();
      await expect(group).toHaveAttribute('transform', /scale/);
      const initial = await group.getAttribute('transform');
      await map.hover();
      await page.mouse.wheel(0, -220);
      await expect.poll(() => group.getAttribute('transform')).not.toBe(initial);
      const zoomed = await group.getAttribute('transform');
      const bounds = await map.boundingBox();
      expect(bounds).toBeTruthy();
      if (!bounds) throw new Error('The geographic map is not visible');
      const centerX = bounds.x + bounds.width / 2;
      const centerY = bounds.y + bounds.height / 2;
      await page.mouse.move(centerX, centerY);
      await page.mouse.down();
      await page.mouse.move(centerX + 75, centerY + 35, { steps: 5 });
      await page.mouse.up();
      await expect.poll(() => group.getAttribute('transform')).not.toBe(zoomed);
      expect(pageErrors).toEqual([]);
    } finally {
      await deleteWebsite(request, auth, websiteId);
    }
  });

  test('adds a website', async ({ page, request }) => {
    const auth = await loginPage(page, request);
    const suffix = randomUUID().slice(0, 8);
    const websiteName = `Add test ${suffix}`;
    const websiteDomain = `addtest-${suffix}.com`;

    await page.goto('/websites');
    await page.getByRole('button', { name: /Add website/i }).click();
    await expect(page.getByRole('heading', { name: /Add website/i })).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill(websiteName);
    await page.getByLabel('Domain', { exact: true }).fill(websiteDomain);
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    const websiteRow = page.getByRole('row').filter({ hasText: websiteName });
    await expect(websiteRow).toContainText(websiteDomain);

    await websiteRow.getByTestId('link-button-edit').click();
    await expect(page.getByTestId('text-field-websiteId')).toBeVisible();

    const websiteId = await page.getByTestId('text-field-websiteId').inputValue();

    await deleteWebsite(request, auth, websiteId);
    await page.goto('/websites');
    await expect(page.getByText(websiteName, { exact: true })).toHaveCount(0);
  });

  test('edits a website', async ({ page, request }) => {
    const auth = await loginPage(page, request);
    const suffix = randomUUID().slice(0, 8);
    const websiteName = `Update test ${suffix}`;
    const updatedName = `Updated website ${suffix}`;

    await addWebsite(request, auth, websiteName, `updatetest-${suffix}.com`);
    await page.goto('/websites');

    await page
      .getByRole('row')
      .filter({ hasText: websiteName })
      .getByTestId('link-button-edit')
      .click();
    await expect(page.getByTestId('text-field-websiteId')).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill(updatedName);
    await page.getByLabel('Domain', { exact: true }).fill(`updatedwebsite-${suffix}.com`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(/Saved/i).first()).toBeVisible();

    await page.reload();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(updatedName);
    await expect(page.getByLabel('Domain', { exact: true })).toHaveValue(
      `updatedwebsite-${suffix}.com`,
    );

    await expect(page.locator('textarea')).toContainText('/script.js');

    const websiteId = await page.getByTestId('text-field-websiteId').inputValue();

    await deleteWebsite(request, auth, websiteId);
    await page.goto('/websites');
    await expect(page.getByText(updatedName, { exact: true })).toHaveCount(0);
  });

  test('deletes a website', async ({ page, request }, testInfo) => {
    const auth = await loginPage(page, request);
    const websiteName = `Delete test ${testInfo.retry}`;
    const websiteId = await addWebsite(
      request,
      auth,
      websiteName,
      `deletetest-${testInfo.retry}.com`,
    );

    await page.goto(`/websites/${websiteId}/settings`);
    await expect(page.getByText(/All website data will be deleted./i)).toBeVisible();
    await page.getByTestId('button-delete').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/Type DELETE in the box below to confirm./i)).toBeVisible();
    await dialog.getByRole('textbox', { name: /^Confirm$/i }).fill('DELETE');
    await dialog.getByRole('button', { name: /^Delete$/i }).click();

    await expect(page).toHaveURL(/\/websites$/);
    await expect(page.getByText(websiteName, { exact: true })).toHaveCount(0);
  });
});
