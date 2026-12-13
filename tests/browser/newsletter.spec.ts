import { test, expect, offlineCases, formUrl, installNewsletterGuard, expectNewsletterState } from './newsletter-safety';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';

test.skip(!offlineCases.length, 'Run the offline test:newsletter harness; never exercise the real subscription service.');
const enabled = () => offlineCases.find(entry => entry.state === 'embed')!.url;
const output = () => process.env.QA_NEWSLETTER_OUTPUT!;
async function openForm(page: Page) {
  await page.goto(enabled() + '/alta-al-butlleti-de-noticies/');
  await expectNewsletterState(page, 'embed');
  await page.locator('[data-newsletter-open]').focus(); await page.keyboard.press('Enter');
  const frame = page.frameLocator('main iframe');
  await expect(frame.getByLabel('Correu electrònic de prova')).toBeVisible();
  await expect(page.locator('[data-newsletter-status]')).toBeEmpty();
  return frame;
}
async function showFrame(page: Page) {
  await page.locator('main iframe').evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 260));
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  const frame = page.frameLocator('main iframe');
  for (const control of [frame.getByLabel('Correu electrònic de prova'), frame.getByRole('button', { name: 'Subscriu-me (prova local)' })]) {
    await control.scrollIntoViewIfNeeded(); await expect(control).toBeInViewport({ ratio: 1 });
    const bounds = await control.boundingBox();
    const viewport = page.viewportSize()!;
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height + 1);
  }
  await frame.locator('body').evaluate(() => new Promise<void>(done => requestAnimationFrame(() => done())));
  return frame;
}

test('opt-in, keyboard order, visible desktop/mobile controls and useful footer help', async ({ page, newsletterSafety }) => {
  expect(newsletterSafety.formRequests).toBe(0);
  const frame = await openForm(page);
  expect(newsletterSafety.formRequests).toBe(1);
  await expect(page.locator('main iframe')).toHaveAttribute('title', /Formulari oficial.*MailPoet/);
  await expect(page.locator('main iframe')).toHaveAttribute('referrerpolicy', 'no-referrer');
  await page.keyboard.press('Tab'); await expect(page.locator('[data-newsletter-direct]')).toBeFocused();
  await page.keyboard.press('Tab'); await expect(page.locator('[data-newsletter-help]')).toBeFocused();
  await page.keyboard.press('Tab'); await expect(frame.getByLabel('Correu electrònic de prova')).toBeFocused();
  await page.keyboard.press('Tab'); await expect(frame.getByRole('button', { name: 'Subscriu-me (prova local)' })).toBeFocused();
  await page.keyboard.press('Tab'); await expect(page.locator('main iframe')).not.toBeFocused();
  await page.setViewportSize({ width: 1280, height: 900 }); await showFrame(page);
  await page.screenshot({ path: resolve(output(), 'desktop.png'), fullPage: false });
  await page.setViewportSize({ width: 320, height: 900 }); await showFrame(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect(await frame.locator('html').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: resolve(output(), 'mobile.png'), fullPage: false });
  await expect(page.locator('main a[href^="mailto:"], main a[href^="tel:"]')).toHaveCount(0);
  await page.locator('[data-newsletter-help]').focus(); await page.keyboard.press('Enter');
  const phone = page.locator('#contacte a[href^="tel:"]');
  await expect(page).toHaveURL(/#contacte$/); await expect(phone).toBeFocused(); await expect(phone).toBeInViewport();
  await page.screenshot({ path: resolve(output(), 'help-jump.png'), fullPage: false });
  await page.locator('main iframe').evaluate(el => el.dispatchEvent(new Event('error')));
  await expect(page.locator('[data-newsletter-status]')).toHaveText('No s’ha pogut carregar el formulari aquí.');
  await expect(phone).toBeFocused();
});

test('frame failure recovers focus only while the visitor is still using the section', async ({ page }) => {
  const frame = await openForm(page); await showFrame(page);
  await frame.getByLabel('Correu electrònic de prova').focus();
  await page.locator('main iframe').evaluate(el => el.dispatchEvent(new Event('error')));
  await expect(page.locator('[data-newsletter-direct]')).toBeFocused();
  await expect(page.locator('[data-newsletter-frame-region]')).toBeHidden();
  await expect(page.locator('[data-newsletter-open]')).toHaveAttribute('aria-expanded', 'false');
});

test('JavaScript-disabled signup retains the direct form link and native footer jump', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 900 } });
  try {
    const safety = await installNewsletterGuard(context);
    const page = await context.newPage(); await page.goto(enabled() + '/alta-al-butlleti-de-noticies/');
    await expect(page.locator('[data-newsletter-direct]')).toHaveAttribute('href', formUrl);
    await expect(page.locator('[data-newsletter-direct]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mostra el formulari de subscripció' })).toHaveCount(0);
    await expect(page.locator('iframe')).toHaveCount(0); expect(safety.formRequests).toBe(0);
    await page.locator('[data-newsletter-help]').focus(); await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#contacte$/); await expect(page.locator('#contacte a[href^="tel:"]')).toBeInViewport();
    expect(safety.writes).toEqual([]);
  } finally { await context.close(); }
});
