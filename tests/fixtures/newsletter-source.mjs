// Offline build double. Never imported by a normal build and never forwards requests.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const source = new URL('../../', import.meta.url);
const pages = JSON.parse(readFileSync(new URL('tests/unit/association-pages.fixtures.json', source), 'utf8'));
pages.push({ id: 543, path: '/', slug: 'trana-esclerosis-multiple-andorra', title: 'TRANA', html: '<p>Contingut local de prova.</p>' });
const posts = ['mes-enlla-del-dolor', 'comunicat-de-premsa-dia-mundial-em', 'em-line-ajudeu-nos-a-la-seva-implantancio']
  .map((slug, i) => ({ id: 5000 + i, slug, path: `/2026/12/${slug}/`, title: `Notícia local ${i + 1}`, html: '<p>Contingut local de prova.</p>' }));
function record(p) {
  return { id: p.id, slug: p.slug, status: 'publish', link: 'https://newsletter-fixture.invalid' + p.path,
    date: '2026-12-01T09:00:00', modified: '2026-12-01T09:00:00', title: { rendered: p.title },
    excerpt: { rendered: '' }, content: { rendered: p.html } };
}
globalThis.fetch = async (input, options) => {
  assert.equal(options?.method, 'GET');
  const url = new URL(input);
  if (url.origin === 'https://newsletter-fixture.invalid') {
    assert.equal(url.searchParams.get('status'), 'publish');
    assert.equal(url.searchParams.get('context'), 'view');
    assert.ok(['/wp-json/wp/v2/posts', '/wp-json/wp/v2/pages'].includes(url.pathname));
    const items = url.pathname.endsWith('/posts') ? posts : pages;
    return Response.json(items.map(record), { headers: { 'X-WP-Total': String(items.length), 'X-WP-TotalPages': '1' } });
  }
  assert.equal(url.href, 'https://www.tranandorra.org/?mailpoet_form_iframe=2');
  assert.equal(options?.credentials, 'omit');
  assert.equal(options?.redirect, 'error');
  if (process.env.TRANA_NEWSLETTER_TEST_MODE === 'unavailable') return new Response('', { status: 503 });
  return new Response('<form method="post" class="mailpoet_form_iframe"><input type="email"><button>Alta</button></form>', { headers: { 'Content-Type': 'text/html' } });
};
