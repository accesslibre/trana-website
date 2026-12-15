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

test('one clear primary action, 48 px targets, visible focus and no overflow before and after opening', async ({ page }) => {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 700 }]) {
    await page.setViewportSize(viewport);
    await page.goto(enabled() + '/alta-al-butlleti-de-noticies/');
    await expectNewsletterState(page, 'embed');
    const open = page.locator('[data-newsletter-open]');
    const direct = page.locator('[data-newsletter-direct]');
    const help = page.locator('[data-newsletter-help]');
    // The main action is reachable without scrolling past the header on desktop and phones.
    const bounds = (await open.boundingBox())!;
    expect(bounds.height).toBeGreaterThanOrEqual(48);
    if (viewport.width >= 390) expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
    expect((await direct.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // Secondary while the embed button is offered; the link keeps its chevron; help is underlined text with a chevron.
    await expect(page.locator('[data-newsletter]')).toHaveAttribute('data-ready', '');
    expect(await direct.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
    await expect(direct.locator('svg')).toHaveCount(1);
    await expect(help.locator('svg')).toHaveCount(1);
    expect(await help.locator('span').evaluate(el => getComputedStyle(el).textDecorationLine)).toBe('underline');
    for (const control of [open, direct, help]) {
      await control.focus();
      const outline = await control.evaluate(el => { const s = getComputedStyle(el); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; });
      expect(outline.style).not.toBe('none'); expect(outline.width).toBeGreaterThanOrEqual(3);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await open.click();
    await expect(page.frameLocator('main iframe').getByLabel('Correu electrònic de prova')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const frame = (await page.locator('main iframe').boundingBox())!;
    expect(frame.width).toBeLessThanOrEqual(641); expect(frame.height).toBeGreaterThanOrEqual(640);
  }
});

test('opening by keyboard keeps the focused trigger visible; pointer shows the start of the form; the frame uses the narrow width', async ({ page }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 700 }]) {
    await page.setViewportSize(viewport);
    const visibleBelowHeader = async (selector: string) => page.evaluate((sel) => {
      const el = document.querySelector<HTMLElement>(sel)!; const r = el.getBoundingClientRect();
      const header = document.querySelector('header'); const top = header && getComputedStyle(header).position === 'fixed' ? header.getBoundingClientRect().bottom : 0;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
      return { top: r.top, bottom: r.bottom, headerBottom: top, inner: innerHeight, covered: !(hit && (hit === el || el.contains(hit))) };
    }, selector);
    // Keyboard: Enter on the trigger, measured before any Tab or scroll.
    await page.goto(enabled() + '/alta-al-butlleti-de-noticies/');
    await expectNewsletterState(page, 'embed');
    await page.locator('[data-newsletter-open]').focus();
    await page.keyboard.press('Enter');
    await expect(page.frameLocator('main iframe').getByLabel('Correu electrònic de prova')).toBeVisible();
    const trigger = await visibleBelowHeader('[data-newsletter-open]');
    expect(trigger.top).toBeGreaterThanOrEqual(trigger.headerBottom); expect(trigger.bottom).toBeLessThanOrEqual(trigger.inner); expect(trigger.covered).toBe(false);
    await expect(page.locator('[data-newsletter-open]')).toBeFocused();
    await expect(page.locator('[data-newsletter-open]')).toHaveText('Vés al formulari de subscripció');
    // Second activation goes to the form.
    await page.keyboard.press('Enter');
    await expect(page.locator('main iframe')).toBeFocused();
    const form = await visibleBelowHeader('main iframe');
    expect(form.top).toBeGreaterThanOrEqual(form.headerBottom - 1); expect(form.top).toBeLessThan(form.inner / 2);
    // Pointer or touch: the form start is visible and not covered by the header.
    await page.goto(enabled() + '/alta-al-butlleti-de-noticies/');
    await page.locator('[data-newsletter-open]').click();
    await expect(page.frameLocator('main iframe').getByLabel('Correu electrònic de prova')).toBeVisible();
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const pointer = await visibleBelowHeader('[data-newsletter-frame-region]');
    expect(pointer.top).toBeGreaterThanOrEqual(pointer.headerBottom - 1); expect(pointer.top).toBeLessThan(pointer.inner / 2);
    // Narrow screens: the region is full width, so the frame is not squeezed by nested margins.
    const widths = await page.evaluate(() => ({ region: document.querySelector('[data-newsletter-frame-region]')!.getBoundingClientRect().width, frame: document.querySelector('main iframe')!.getBoundingClientRect().width, inner: innerWidth }));
    expect(widths.region).toBeGreaterThanOrEqual(widths.inner - 1); expect(widths.frame).toBeGreaterThanOrEqual(widths.inner - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});

test('the direct link names its action, also without JavaScript', async ({ page, browser }, info) => {
  await page.goto(enabled() + '/alta-al-butlleti-de-noticies/');
  await expect(page.locator('[data-newsletter-direct]')).toHaveText('Obre el formulari en una pàgina completa');
  await expect(page.locator('#nls-direct-hint')).toContainText('utilitza la pàgina completa');
  await expect(page.locator('main')).not.toContainText('L’alta són tres passos');
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const safety = await installNewsletterGuard(context);
    const plain = await context.newPage();
    await plain.goto(enabled() + '/alta-al-butlleti-de-noticies/');
    await expect(plain.locator('[data-newsletter-direct]')).toHaveText('Obre el formulari en una pàgina completa');
    expect(safety.writes, 'No writes from the additional no-JavaScript context').toEqual([]);
    await info.attach('newsletter-network-safety-no-javascript', { body: Buffer.from(JSON.stringify(safety)), contentType: 'application/json' });
  } finally { await context.close(); }
  await page.goto(enabled() + '/alta-al-butlleti-de-noticies/');
  const card = page.locator('a[href="/alta-soci/"]');
  await expect(card).toContainText('Mira com associar-te');
  await expect(card).not.toContainText(/Més informació|voluntari/i);
});

test('frame failure recovers focus only while the visitor is still using the section', async ({ page }) => {
  const frame = await openForm(page); await showFrame(page);
  await frame.getByLabel('Correu electrònic de prova').focus();
  await page.locator('main iframe').evaluate(el => el.dispatchEvent(new Event('error')));
  await expect(page.locator('[data-newsletter-direct]')).toBeFocused();
  await expect(page.locator('[data-newsletter-frame-region]')).toBeHidden();
  await expect(page.locator('[data-newsletter-open]')).toHaveAttribute('aria-expanded', 'false');
  // The failure is announced with text and an error treatment, and the direct link becomes the main action again.
  await expect(page.locator('[data-newsletter-status]')).toHaveAttribute('data-tone', 'error');
  await expect(page.locator('[data-newsletter]')).not.toHaveAttribute('data-ready', '');
  expect(await page.locator('[data-newsletter-direct]').evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(23, 39, 54)');
});

test('JavaScript-disabled signup retains the direct form link and native footer jump', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 900 } });
  try {
    const safety = await installNewsletterGuard(context);
    const page = await context.newPage(); await page.goto(enabled() + '/alta-al-butlleti-de-noticies/');
    await expect(page.locator('[data-newsletter-direct]')).toHaveAttribute('href', formUrl);
    await expect(page.locator('[data-newsletter-direct]')).toBeVisible();
    // Without JavaScript the direct link is the primary action, at least 48 px tall.
    expect(await page.locator('[data-newsletter-direct]').evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(23, 39, 54)');
    expect((await page.locator('[data-newsletter-direct]').boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await expect(page.getByRole('button', { name: 'Mostra el formulari de subscripció' })).toHaveCount(0);
    await expect(page.locator('iframe')).toHaveCount(0); expect(safety.formRequests).toBe(0);
    await page.locator('[data-newsletter-help]').focus(); await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#contacte$/); await expect(page.locator('#contacte a[href^="tel:"]')).toBeInViewport();
    expect(safety.writes).toEqual([]);
  } finally { await context.close(); }
});
