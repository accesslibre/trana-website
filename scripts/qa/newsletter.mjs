// Run through the shared local-run.py queue, with one worker/thread. Entirely offline.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, readdir, mkdir, stat, writeFile, rm } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { once } from 'node:events';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '../..');
const output = resolve(root, '.cache/newsletter-qa');
await mkdir(output, { recursive: true });
const metadata = JSON.parse(await readFile(resolve(root, 'node_modules/astro/package.json'), 'utf8'));
const astro = resolve(root, 'node_modules/astro', typeof metadata.bin === 'string' ? metadata.bin : metadata.bin.astro);
const target = 'https://www.tranandorra.org/?mailpoet_form_iframe=2';
const env = { ...process.env, OMP_NUM_THREADS: '1', UV_THREADPOOL_SIZE: '1' };
for (const key of ['WORDPRESS_API_URL', 'WORDPRESS_ORIGIN', 'SITE_URL', 'TRANA_NEWSLETTER_FORM_URL', 'TRANA_MEMBERSHIP_FORM_URL']) delete env[key];
const buildEnv = { WORDPRESS_API_URL: 'https://newsletter-fixture.invalid/wp-json/wp/v2',
  WORDPRESS_ORIGIN: 'https://newsletter-fixture.invalid', SITE_URL: 'http://localhost:4188',
  TRANA_MEMBERSHIP_FORM_URL: '' };
const run = (args, extra = {}) => new Promise((done, reject) => {
  const child = spawn(process.execPath, args, { cwd: root, env: { ...env, ...extra }, stdio: 'inherit' });
  child.once('error', reject); child.once('exit', (code, signal) => done(signal ? 1 : code ?? 1));
});
// Lightweight global CPU sample at each substantial phase, rather than a monitoring loop.
const cpuSample = () => new Promise((done, reject) => {
  let sample = '';
  const child = spawn('/usr/sbin/iostat', ['-c', '2', '-w', '1'], { stdio: ['ignore', 'pipe', 'inherit'] });
  child.stdout.on('data', data => { sample += data; process.stdout.write(data); });
  child.once('error', reject);
  child.once('exit', code => {
    if (code) { reject(Error('CPU sample failed')); return; }
    const row = sample.trim().split('\n').at(-1).trim().split(/\s+/u);
    const idle = Number(row.at(-4));
    if (!Number.isFinite(idle) || idle < 25) { reject(Error('Less than 25% global CPU is free; defer this QA run until there is headroom.')); return; }
    done();
  });
});
await cpuSample();
const units = (await readdir(resolve(root, 'tests/unit'))).filter(n => n.endsWith('.test.ts')).sort().map(n => 'tests/unit/' + n);
assert.equal(await run(['--import', 'tsx', '--test', '--test-concurrency=1', ...units]), 0, 'Unit tests');
assert.equal(await run([astro, 'check']), 0, 'Astro check');

let serving;
const server = createServer(async (req, res) => {
  try {
    let file = resolve(serving, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    if (!file.startsWith(serving + sep) && file !== serving) throw Error('Invalid path');
    if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.ttf': 'font/ttf' };
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.listen(0, '127.0.0.1'); await once(server, 'listening');
server.unref();
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--renderer-process-limit=1', '--disable-background-networking'] });
const results = [];
const fakeForm = '<!doctype html><html lang="ca"><meta name="viewport" content="width=device-width"><style>body{margin:16px;font:16px sans-serif}input,button{box-sizing:border-box;max-width:100%;display:block;margin:16px 0}*:focus{outline:3px solid blue}</style><form><label for="test-email">Correu de prova</label><input id="test-email" type="email"><button type="button">Final de la prova</button></form></html>';
try {
  const context = await browser.newContext();
  let frameRequests = 0, writes = 0;
  await context.route('**/*', route => {
    const request = route.request();
    if (!['GET', 'HEAD'].includes(request.method())) { writes++; return route.abort(); }
    if (request.url().startsWith(base + '/')) return route.continue();
    if (request.url() === target) { frameRequests++; return route.fulfill({ contentType: 'text/html', body: fakeForm }); }
    return route.abort();
  });
  const page = await context.newPage();
  for (const mode of ['enabled', 'disabled', 'unavailable']) {
    await cpuSample();
    serving = resolve(output, mode);
    // Exercise Astro's dotenv loading too, without replacing an operator's existing .env file.
    const dotenvMode = 'newsletter-qa-' + process.pid;
    const dotenvPath = resolve(root, '.env.' + dotenvMode);
    if (mode === 'enabled') await writeFile(dotenvPath, 'TRANA_NEWSLETTER_FORM_URL=' + target + '\n', { flag: 'wx' });
    try {
      assert.equal(await run(['--import', './tests/fixtures/newsletter-source.mjs', astro, 'build', '--mode', dotenvMode, '--outDir', serving], {
        ...buildEnv, TRANA_NEWSLETTER_FORM_URL: mode === 'enabled' ? undefined : mode === 'disabled' ? '' : target, TRANA_NEWSLETTER_TEST_MODE: mode,
      }), 0, 'Offline build: ' + mode);
    } finally { if (mode === 'enabled') await rm(dotenvPath); }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(base + '/noticies/');
    await page.getByRole('link', { name: mode === 'disabled' ? 'Com rebre el butlletí' : 'Subscriu-te al butlletí', exact: true }).click();
    assert.ok(page.url().endsWith('/alta-al-butlleti-de-noticies/'));
    assert.equal(await page.locator('main iframe').count(), 0);
    assert.equal(await page.locator('main form').count(), 0, 'Astro never owns a subscription POST form');
    assert.ok(await page.getByRole('heading', { name: 'Necessites ajuda amb el butlletí?' }).isVisible());
    assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex, nofollow, noarchive');
    if (mode === 'disabled') {
      assert.equal(await page.locator('[data-newsletter-direct]').count(), 0);
      assert.ok(await page.getByRole('heading', { name: 'La subscripció des del web encara no està activada' }).isVisible());
    } else {
      const direct = page.locator('[data-newsletter-direct]');
      assert.equal(await direct.getAttribute('href'), target);
      assert.ok(await direct.isVisible());
      if (mode === 'enabled') {
        const before = frameRequests;
        assert.equal(before, 0, 'The visitor makes no form request before choosing to load it');
        const button = page.getByRole('button', { name: 'Mostra el formulari de subscripció' });
        await button.focus(); await page.keyboard.press('Enter');
        const frame = page.frameLocator('main iframe');
        await frame.getByLabel('Correu de prova').waitFor();
        assert.equal(frameRequests, before + 1, 'One opt-in frame request');
        assert.match(await page.locator('main iframe').getAttribute('title'), /Formulari oficial.*MailPoet/);
        assert.equal(await page.locator('main iframe').getAttribute('referrerpolicy'), 'no-referrer');
        await page.keyboard.press('Tab');
        assert.ok(await direct.evaluate(el => el === document.activeElement), 'Direct fallback is next in keyboard order');
        await page.keyboard.press('Tab');
        assert.ok(await page.getByRole('link', { name: 'Continua amb les alternatives de contacte', exact: true }).evaluate(el => el === document.activeElement), 'Keyboard can skip the external frame');
        await page.keyboard.press('Tab');
        assert.ok(await frame.getByLabel('Correu de prova').evaluate(el => el === el.ownerDocument.activeElement), 'Keyboard enters the frame');
        await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
        assert.equal(await page.locator('main iframe').evaluate(el => el === document.activeElement), false, 'Keyboard leaves the frame');
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.evaluate(() => new Promise(requestAnimationFrame));
        await page.screenshot({ path: resolve(output, 'desktop.png'), fullPage: true });
        await page.setViewportSize({ width: 320, height: 900 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '320px page reflow');
        assert.ok(await frame.locator('html').evaluate(el => el.scrollWidth <= el.clientWidth + 1), '320px frame reflow');
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.evaluate(() => new Promise(requestAnimationFrame));
        await page.screenshot({ path: resolve(output, 'mobile.png'), fullPage: true });
        await page.locator('main iframe').evaluate(el => el.dispatchEvent(new Event('error')));
        assert.ok(await page.locator('[data-newsletter-status]').textContent().then(t => t.includes('No s’ha pogut carregar')));
        assert.ok(await direct.evaluate(el => el === document.activeElement), 'Error focuses the direct alternative');
        // Reuse the browser; a separate context disables JavaScript without touching the real service.
        const nojs = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 900 } });
        await nojs.route('**/*', r => r.request().url().startsWith(base + '/') ? r.continue() : r.abort());
        const plain = await nojs.newPage(); await plain.goto(base + '/alta-al-butlleti-de-noticies/');
        assert.ok(await plain.locator('[data-newsletter-direct]').isVisible());
        assert.equal(await plain.getByRole('button', { name: 'Mostra el formulari de subscripció' }).count(), 0);
        assert.equal(await plain.locator('iframe').count(), 0);
        await nojs.close();
      } else {
        assert.equal(await page.locator('[data-newsletter-open]').count(), 0);
        assert.match(await page.locator('[data-newsletter]').textContent(), /No s’ha pogut comprovar/);
      }
    }
    results.push({ mode, passed: true });
  }
  await cpuSample();
  const invalid = await run(['--import', './tests/fixtures/newsletter-source.mjs', astro, 'build', '--outDir', resolve(output, 'invalid')], { ...buildEnv, TRANA_NEWSLETTER_FORM_URL: target + '&next=invalid' });
  assert.notEqual(invalid, 0, 'Invalid configuration must fail the build');
  assert.equal(writes, 0, 'No browser writes, including local or external POSTs');
  await writeFile(resolve(output, 'results.json'), JSON.stringify({ results, invalidConfigurationRejected: true, browserWrites: writes, frameRequests, externalNetwork: 'intercepted or aborted' }, null, 2));
  console.log('Newsletter QA passed: active, disabled, unavailable, invalid URL, keyboard, 320px and no JavaScript; no subscriptions sent.');
  await context.close();
} finally {
  await browser.close(); server.close();
}
