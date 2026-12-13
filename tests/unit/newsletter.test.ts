import test from 'node:test';
import assert from 'node:assert/strict';
import { checkNewsletter, newsletterFormUrl, MAILPOET_NEWSLETTER_URL as url } from '../../src/lib/newsletter';

const configured = { TRANA_NEWSLETTER_FORM_URL: url, SITE_URL: 'https://preview.example.invalid' };
const form = '<form class="mailpoet_form_iframe" method="POST" action="/signup"><input type="email"><button>Alta</button></form>';
const response = (body = form, headers: Record<string, string> = {}) => new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers } });

test('disabled is independent of membership and performs no request', async () => {
  let calls = 0;
  const env = { TRANA_MEMBERSHIP_FORM_URL: url };
  assert.equal(newsletterFormUrl(env), undefined);
  assert.deepEqual(await checkNewsletter(env, async () => { calls++; throw Error(); }), { kind: 'disabled' });
  assert.equal(calls, 0);
  assert.equal(newsletterFormUrl({ TRANA_NEWSLETTER_FORM_URL: '  ' }), undefined);
});

test('only the exact newsletter URL is accepted; management and membership destinations stay separate', () => {
  assert.equal(newsletterFormUrl(configured), url);
  for (const target of [
    'http://www.tranandorra.org/?mailpoet_form_iframe=2',
    'https://tranandorra.org/?mailpoet_form_iframe=2',
    'https://www.tranandorra.org:443/?mailpoet_form_iframe=2',
    'https://forms.tranandorra.org/newsletter/',
    'https://www.tranandorra.org/alta-soci/',
    'https://www.tranandorra.org/?mailpoet_page=subscriptions',
    url.replace('=2', '=1'), url + '&next=https://example.invalid', url + '#form',
    url.replace('=2', '=%32'), url.replace('www.', 'user@www.'), url.replace('org/', 'org./'),
    '/?mailpoet_form_iframe=2', 'https://example.invalid/',
  ]) assert.throws(() => newsletterFormUrl({ TRANA_NEWSLETTER_FORM_URL: target }), /Invalid TRANA_NEWSLETTER_FORM_URL/);
});

test('both future Astro production aliases, including canonical variants, fail closed', () => {
  for (const site of ['https://www.tranandorra.org', 'https://tranandorra.org', 'https://TRANANDORRA.ORG./']) {
    assert.throws(() => newsletterFormUrl({ ...configured, SITE_URL: site }), /Disable/);
  }
  assert.throws(() => newsletterFormUrl({ ...configured, SITE_URL: 'invalid' }), /Invalid SITE_URL/);
});

test('availability uses only a bounded credential-free GET and never follows redirects', async () => {
  assert.deepEqual(await checkNewsletter(configured, async (input, options) => {
    assert.equal(input, url);
    assert.equal(options?.method, 'GET');
    assert.equal(options?.body, undefined);
    assert.equal(options?.credentials, 'omit');
    assert.equal(options?.redirect, 'error');
    assert.ok(options?.signal);
    return response();
  }), { kind: 'embed', url });
});

test('framing restrictions offer a direct handoff', async () => {
  const restrictions: Record<string, string>[] = [{ 'X-Frame-Options': 'SAMEORIGIN' }, { 'Content-Security-Policy': "frame-ancestors 'self'" }];
  for (const headers of restrictions) {
    assert.deepEqual(await checkNewsletter(configured, async () => response(form, headers)), { kind: 'handoff', url });
  }
});

test('unavailable, redirected and misleading pages retain only the approved direct fallback', async () => {
  for (const result of [new Response('', { status: 503 }), Response.redirect('https://example.invalid', 302),
    response('[wpforms id="1"]'), response(form.replace('POST', 'GET')), response(form.replace('/signup', 'https://example.invalid')),
    response(form.replace('type="email"', 'type="search"')), response(form, { 'Content-Type': 'application/json' })]) {
    assert.deepEqual(await checkNewsletter(configured, async () => result), { kind: 'unavailable', url });
  }
  for (const error of [new Error('network'), new DOMException('timeout', 'TimeoutError')]) {
    assert.deepEqual(await checkNewsletter(configured, async () => { throw error; }), { kind: 'unavailable', url });
  }
});
