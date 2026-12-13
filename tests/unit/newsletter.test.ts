import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkNewsletter, newsletterFormUrl, MAILPOET_NEWSLETTER_URL as url } from '../../src/lib/newsletter';

const configured = { TRANA_NEWSLETTER_FORM_URL: url, SITE_URL: 'https://preview.example.invalid' };
const form = readFileSync(new URL('../fixtures/newsletter-form.html', import.meta.url), 'utf8');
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
    response('[wpforms id="1"]'), response(form.replace('method="post"', 'method="get"')), response(form.replace('/newsletter-test-double', 'https://example.invalid')),
    response(form.replaceAll('type="email"', 'type="search"')), response(form, { 'Content-Type': 'application/json' })]) {
    assert.deepEqual(await checkNewsletter(configured, async () => result), { kind: 'unavailable', url });
  }
  for (const error of [new Error('network'), new DOMException('timeout', 'TimeoutError')]) {
    assert.deepEqual(await checkNewsletter(configured, async () => { throw error; }), { kind: 'unavailable', url });
  }
});

test('only the antispam email plus submit is not a usable signup form', async () => {
  const antispamOnly = '<form class="mailpoet_form_iframe" method="post"><input type="hidden" name="data[form_id]" value="2"><label class="mailpoet_hp_email_label" style="display:none !important">Deixa aquest camp buit<input type="email" name="data[email]"></label><input type="submit" value="Alta"></form>';
  assert.deepEqual(await checkNewsletter(configured, async () => response(antispamOnly)), { kind: 'unavailable', url });
});

test('signup requires form 2 and an identifiable named user email, not hidden or disabled controls', async () => {
  const userEmail = '<input id="fixture-email" name="data[form_field_fixture_email]" type="email" data-automation-id="form_email" required>';
  for (const source of [
    form.replace('name="data[form_id]" value="2"', 'name="data[form_id]" value="3"'),
    form.replace('<input type="hidden" name="data[form_id]" value="2">', ''),
    form.replace('name="data[form_id]" value="2"', 'name="data[form_id]" value="2"><input type="hidden" name="data[form_id]" value="3"'),
    form.replace('name="data[form_field_fixture_email]"', ''),
    form.replace('name="data[form_field_fixture_email]"', 'name="data[email]"'),
    form.replace('data-automation-id="form_email"', 'data-automation-id="other_email"'),
    ...['hidden', 'disabled', 'readonly', 'aria-hidden="true"', 'aria-disabled="true"', 'style="display:none"', 'style="visibility:hidden"'].map(attr => form.replace(userEmail, userEmail.replace('<input ', '<input ' + attr + ' '))),
    ...['<div hidden>', '<div style="display:none">', '<fieldset disabled>', '<label class="mailpoet_hp_email_label">'].map(wrapper => form.replace(userEmail, wrapper + userEmail + '</' + wrapper.slice(1).split(/[ >]/u)[0] + '>')),
    form.replace('<button type="submit">', '<button type="submit" disabled>'),
  ]) assert.deepEqual(await checkNewsletter(configured, async () => response(source)), { kind: 'unavailable', url });
  assert.deepEqual(await checkNewsletter(configured, async () => response(form)), { kind: 'embed', url });
});
