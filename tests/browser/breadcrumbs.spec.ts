import { test, expect } from '@playwright/test';

// Trails can hold unlinked group labels ("Actualitat", "Documents") before the
// page itself. Only the final item may be announced as the current page.
for (const path of ['/noticies/2/', '/memories-assemblea-general/', '/cerca/']) {
  test(`${path}: only the last breadcrumb is the current page`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const crumbs = page.getByRole('navigation', { name: 'Ets aquí' });
    await expect(crumbs.locator('[aria-current]')).toHaveCount(1);
    await expect(crumbs.getByRole('listitem').last().locator('[aria-current="page"]')).toHaveCount(1);
  });
}
