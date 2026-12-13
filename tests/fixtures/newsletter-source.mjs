// Offline build double. Never imported by a normal build and never forwards requests.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const source = new URL('../../', import.meta.url);
const pages = JSON.parse(readFileSync(new URL('tests/unit/association-pages.fixtures.json', source), 'utf8'));
pages.push({ id: 543, path: '/', slug: 'trana-esclerosis-multiple-andorra', title: 'TRANA', html: '<p>Contingut local de prova.</p>' });
// Every implemented page path is available to the existing navigation regression tests.
// Association content uses the existing local fixtures; other bodies are explicitly synthetic.
const registry = readFileSync(new URL('src/lib/page-presentations.ts', source), 'utf8').split('} as const;')[0];
const slugs = [...registry.matchAll(/'([^']+)'/gu)].map(match => match[1]);
const ids = { 'que-es-lem': 213, 'trana-home': 61, imatges: 622, 'slide-portada': 639 };
for (const [i, slug] of slugs.entries()) {
  if (pages.some(page => page.slug === slug)) continue;
  pages.push({ id: ids[slug] ?? 6000 + i, path: `/${slug}/`, slug, title: `Pàgina local: ${slug}`,
    html: ['trana-home', 'imatges', 'slide-portada'].includes(slug) ? '' : '<p>Contingut local de prova sobre EM-LINE.</p>' });
}
const posts = [
  { slug: 'mes-enlla-del-dolor', path: '/2026/11/mes-enlla-del-dolor/' },
  { slug: 'comunicat-de-premsa-dia-mundial-em', path: '/2025/05/comunicat-de-premsa-dia-mundial-em/' },
  { slug: 'em-line-ajudeu-nos-a-la-seva-implantancio', path: '/2026/06/em-line-ajudeu-nos-a-la-seva-implantancio/' },
  { slug: 'els-tallers-neurocognitius-de-tranaem', path: '/2024/05/els-tallers-neurocognitius-de-tranaem/' },
  ...Array.from({ length: 21 }, (_, i) => ({ slug: `prova-local-${i + 1}`, path: `/2026/12/prova-local-${i + 1}/` })),
].map((post, i) => ({ ...post, id: 5000 + i, title: i === 2 ? 'EM-LINE: prova local' : `Notícia local ${i + 1}`,
  html: '<p>Prova local dels tallers neurocognitius telemàtics.</p>' }));
const form = readFileSync(new URL('tests/fixtures/newsletter-form.html', source), 'utf8');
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
  return new Response(form, { headers: { 'Content-Type': 'text/html' } });
};
