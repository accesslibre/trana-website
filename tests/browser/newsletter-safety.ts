import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const formUrl = 'https://www.tranandorra.org/?mailpoet_form_iframe=2';
export type NewsletterCase = { mode: string; url: string; state: 'embed' | 'disabled' | 'unavailable' | 'handoff' };
export const offlineCases: NewsletterCase[] = process.env.QA_NEWSLETTER_CASES ? JSON.parse(process.env.QA_NEWSLETTER_CASES) : [];
for (const entry of offlineCases) {
  const url = new URL(entry.url);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') throw new Error('Newsletter QA servers must be local loopback origins.');
}
export const newsletterCases: NewsletterCase[] = offlineCases.length ? offlineCases : [{
  mode: 'configured site', url: '', state: process.env.QA_NEWSLETTER_STATE as NewsletterCase['state'] | undefined
    ?? (process.env.TRANA_NEWSLETTER_FORM_URL?.trim() ? 'embed' : 'disabled'),
}];

export async function installNewsletterGuard(context: BrowserContext) {
  const counts = { formRequests: 0, writes: [] as string[] };
  if (!offlineCases.length) return counts;
  const local = new Set(offlineCases.map(entry => new URL(entry.url).origin));
  const form = readFileSync(new URL('../fixtures/newsletter-form.html', import.meta.url), 'utf8');
  await context.route('**/*', route => {
    const request = route.request();
    if (!['GET', 'HEAD'].includes(request.method())) { counts.writes.push(request.method()); return route.abort(); }
    if (local.has(new URL(request.url()).origin)) return route.continue();
    if (request.url() === formUrl) { counts.formRequests++; return route.fulfill({ contentType: 'text/html', body: form }); }
    return route.abort();
  });
  return counts;
}

export const test = base.extend<{ newsletterSafety: Awaited<ReturnType<typeof installNewsletterGuard>> }>({
  newsletterSafety: [async ({ context }, use, info) => {
    const counts = await installNewsletterGuard(context);
    await use(counts);
    expect(counts.writes, 'No local or external browser writes').toEqual([]);
    await info.attach('newsletter-network-safety', { body: Buffer.from(JSON.stringify(counts)), contentType: 'application/json' });
  }, { auto: true }],
});
export { expect };

export async function expectNewsletterState(page: Page, state: NewsletterCase['state']) {
  expect(['embed', 'disabled', 'unavailable', 'handoff']).toContain(state);
  await expect(page.locator('[data-newsletter]')).toHaveAttribute('data-newsletter-state', state);
  await expect(page.locator('main form, main iframe')).toHaveCount(0);
  await expect(page.locator('[data-newsletter-help]')).toHaveAttribute('href', '#contacte');
  if (state === 'disabled') {
    await expect(page.getByRole('heading', { name: 'La subscripció des del web encara no està activada' })).toBeVisible();
    await expect(page.locator('[data-newsletter-direct], [data-newsletter-open]')).toHaveCount(0);
  } else {
    await expect(page.getByRole('heading', { name: 'Rep el butlletí de TRANA' })).toBeVisible();
    await expect(page.locator('[data-newsletter-direct]')).toHaveAttribute('href', formUrl);
    await expect(page.locator('[data-newsletter-direct]')).toBeVisible();
    if (state === 'embed') await expect(page.locator('[data-newsletter-open]')).toBeVisible();
    else await expect(page.locator('[data-newsletter-open]')).toHaveCount(0);
    if (state === 'unavailable') await expect(page.locator('[data-newsletter]')).toContainText('No s’ha pogut comprovar el formulari');
  }
}
