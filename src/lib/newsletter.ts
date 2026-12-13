import sanitizeHtml from 'sanitize-html';

// This one public signup form is approved for the newsletter only.
export const MAILPOET_NEWSLETTER_URL = 'https://www.tranandorra.org/?mailpoet_form_iframe=2';
type Config = Record<string, string | undefined>;
const configuration = (): Config => ({
  TRANA_NEWSLETTER_FORM_URL: process.env.TRANA_NEWSLETTER_FORM_URL ?? import.meta.env?.TRANA_NEWSLETTER_FORM_URL,
  SITE_URL: process.env.SITE_URL ?? import.meta.env?.SITE_URL,
});
export type NewsletterState =
  | { kind: 'disabled' }
  | { kind: 'embed' | 'handoff' | 'unavailable'; url: string };

export function newsletterFormUrl(env: Config = configuration()): string | undefined {
  const value = env.TRANA_NEWSLETTER_FORM_URL?.trim();
  if (!value) return;
  if (value !== MAILPOET_NEWSLETTER_URL) throw new Error('Invalid TRANA_NEWSLETTER_FORM_URL: use the approved MailPoet newsletter form.');
  if (env.SITE_URL) {
    let site: URL;
    try { site = new URL(env.SITE_URL); }
    catch { throw new Error('Invalid SITE_URL for the newsletter integration.'); }
    // Both production aliases can resolve to Astro after a future migration.
    if (['tranandorra.org', 'www.tranandorra.org'].includes(site.hostname.replace(/\.$/u, ''))) {
      throw new Error('Disable the newsletter integration before moving Astro to the WordPress domain.');
    }
  }
  return MAILPOET_NEWSLETTER_URL;
}

function hasNewsletterForm(source: string): boolean {
  const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  const ancestors: { tag: string; excluded: boolean }[] = [];
  let current: { ids: string[]; email: boolean; submit: boolean } | undefined;
  let found = false;
  sanitizeHtml(source, {
    allowedTags: [], allowedAttributes: {},
    onOpenTag(tag, attrs) {
      const excluded = !!ancestors.at(-1)?.excluded || 'hidden' in attrs || 'disabled' in attrs
        || attrs['aria-hidden']?.toLowerCase() === 'true' || attrs['aria-disabled']?.toLowerCase() === 'true'
        || (attrs.class ?? '').split(/\s+/u).includes('mailpoet_hp_email_label')
        || /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\b/iu.test(attrs.style ?? '');
      if (!voidTags.has(tag)) ancestors.push({ tag, excluded });
      if (tag === 'form') {
        current = undefined;
        if (!excluded && attrs.method?.toLowerCase() === 'post' && (attrs.class ?? '').split(/\s+/u).includes('mailpoet_form_iframe')) {
          try {
            const action = new URL(attrs.action || MAILPOET_NEWSLETTER_URL, MAILPOET_NEWSLETTER_URL);
            if (action.origin === new URL(MAILPOET_NEWSLETTER_URL).origin && !action.username && !action.password) {
              current = { ids: [], email: false, submit: false };
            }
          } catch { /* Not a usable form. */ }
        }
      }
      if (!current) return;
      const type = attrs.type?.toLowerCase();
      // The public form identifier is inspected only; no hidden field is rendered or submitted by Astro.
      if (tag === 'input' && type === 'hidden' && attrs.name === 'data[form_id]' && !('disabled' in attrs)) current.ids.push(attrs.value ?? '');
      if (excluded) return;
      if (tag === 'input' && type === 'email' && attrs.name?.trim() && attrs.name !== 'data[email]'
        && attrs['data-automation-id'] === 'form_email' && !('readonly' in attrs)) current.email = true;
      if ((tag === 'input' && type === 'submit') || (tag === 'button' && (!type || type === 'submit'))) current.submit = true;
    },
    onCloseTag(tag) {
      if (tag === 'form') {
        found ||= !!current && current.ids.length === 1 && current.ids[0] === '2' && current.email && current.submit;
        current = undefined;
      }
      const index = ancestors.findLastIndex(entry => entry.tag === tag);
      if (index >= 0) ancestors.length = index;
    },
  });
  return found;
}

// Build-time GET only. No form fields, tokens, response HTML or personal data are published by Astro.
export async function checkNewsletter(env: Config = configuration(), request: typeof fetch = fetch): Promise<NewsletterState> {
  const url = newsletterFormUrl(env); // Invalid configuration fails closed, rather than advertising another service.
  if (!url) return { kind: 'disabled' };
  try {
    const response = await request(url, {
      method: 'GET', credentials: 'omit', redirect: 'error',
      signal: AbortSignal.timeout(8_000), headers: { Accept: 'text/html' },
    });
    if (!response.ok || response.redirected || (response.url && response.url !== url)
      || !/^text\/html\b/iu.test(response.headers.get('content-type') ?? '') || !hasNewsletterForm(await response.text())) {
      return { kind: 'unavailable', url };
    }
    // When embedding is restricted, keep a usable direct handoff instead of an empty frame.
    const restricted = response.headers.has('x-frame-options')
      || /(?:^|;)\s*frame-ancestors\b/iu.test(response.headers.get('content-security-policy') ?? '');
    return { kind: restricted ? 'handoff' : 'embed', url };
  } catch {
    return { kind: 'unavailable', url };
  }
}
