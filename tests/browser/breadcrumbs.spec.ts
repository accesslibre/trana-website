import { test, expect } from '@playwright/test';

for (const { path, current, intermediate } of [
  { path: '/noticies/2/', current: 'Notícies · pàgina 2', intermediate: 'Actualitat' },
  { path: '/memories-assemblea-general/', current: null, intermediate: 'Documents' },
  { path: '/cerca/', current: null, intermediate: null },
]) {
  test(`${path}: marks only the last breadcrumb item as current page`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const crumbs = page.locator('.pg-crumbs');
    await expect(crumbs.locator('ol > li').first()).toHaveText('Inici');
    await expect(crumbs.locator('ol > li').first().locator('a')).toHaveAttribute('href', '/');

    const currentItems = crumbs.locator('[aria-current="page"]');
    await expect(currentItems).toHaveCount(1);
    await expect(crumbs.locator('ol > li').last().locator('[aria-current="page"]')).toHaveCount(1);
    if (current) await expect(currentItems).toHaveText(current);

    if (intermediate) {
      const middle = crumbs.locator('ol > li').filter({ hasText: intermediate });
      await expect(middle).toHaveCount(1);
      await expect(middle.locator('[aria-current]')).toHaveCount(0);
    }
  });
}
