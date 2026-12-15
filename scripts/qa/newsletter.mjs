// Run under the workspace's local scheduling policy, with one worker/thread. Entirely offline.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, readdir, mkdir, stat, writeFile, rm } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { once } from 'node:events';
import { cpus } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';

const root = resolve(import.meta.dirname, '../..');
const output = resolve(root, '.cache/newsletter-qa');
await mkdir(output, { recursive: true });
const metadata = JSON.parse(await readFile(resolve(root, 'node_modules/astro/package.json'), 'utf8'));
const astro = resolve(root, 'node_modules/astro', typeof metadata.bin === 'string' ? metadata.bin : metadata.bin.astro);
const target = 'https://www.tranandorra.org/?mailpoet_form_iframe=2';
const env = { ...process.env, OMP_NUM_THREADS: '1', UV_THREADPOOL_SIZE: '1', CI: '' };
for (const key of ['WORDPRESS_API_URL', 'WORDPRESS_ORIGIN', 'SITE_URL', 'TRANA_NEWSLETTER_FORM_URL', 'TRANA_MEMBERSHIP_FORM_URL', 'QA_NEWSLETTER_CASES']) delete env[key];
const buildEnv = { WORDPRESS_API_URL: 'https://newsletter-fixture.invalid/wp-json/wp/v2',
  WORDPRESS_ORIGIN: 'https://newsletter-fixture.invalid', SITE_URL: 'http://localhost:4188', TRANA_MEMBERSHIP_FORM_URL: '' };
const run = (args, extra = {}) => new Promise((done, reject) => {
  const child = spawn(process.execPath, args, { cwd: root, env: { ...env, ...extra }, stdio: 'inherit' });
  child.once('error', reject); child.once('exit', (code, signal) => done(signal ? 1 : code ?? 1));
});
const cpuTotals = () => cpus().reduce((sum, cpu) => ({
  idle: sum.idle + cpu.times.idle, total: sum.total + Object.values(cpu.times).reduce((a, b) => a + b, 0),
}), { idle: 0, total: 0 });
async function cpuSample() {
  const before = cpuTotals(); await delay(1000); const after = cpuTotals();
  const elapsed = after.total - before.total;
  assert.ok(elapsed > 0, 'Global CPU counters are unavailable; verify headroom before running QA.');
  const idle = (after.idle - before.idle) / elapsed;
  console.log(`Global CPU: ${(100 * (1 - idle)).toFixed(1)}% busy (${cpus().length} logical CPUs).`);
  assert.ok(idle >= 0.25, 'Less than 25% global CPU is free; defer QA until there is headroom.');
}
await cpuSample();
const units = (await readdir(resolve(root, 'tests/unit'))).filter(n => n.endsWith('.test.ts')).sort().map(n => 'tests/unit/' + n);
assert.equal(await run(['--import', 'tsx', '--test', '--test-concurrency=1', ...units]), 0, 'Unit tests');
assert.equal(await run([astro, 'check']), 0, 'Astro check');

for (const mode of ['enabled', 'disabled', 'unavailable']) {
  await cpuSample();
  const dotenvMode = 'newsletter-qa-' + process.pid;
  const dotenvPath = resolve(root, '.env.' + dotenvMode);
  if (mode === 'enabled') await writeFile(dotenvPath, 'TRANA_NEWSLETTER_FORM_URL=' + target + '\n', { flag: 'wx' });
  try {
    assert.equal(await run(['--import', './tests/fixtures/newsletter-source.mjs', astro, 'build', '--mode', dotenvMode, '--outDir', resolve(output, mode)], {
      ...buildEnv, TRANA_NEWSLETTER_FORM_URL: mode === 'enabled' ? undefined : mode === 'disabled' ? '' : target, TRANA_NEWSLETTER_TEST_MODE: mode,
    }), 0, 'Offline build: ' + mode);
  } finally { if (mode === 'enabled') await rm(dotenvPath); }
}
await cpuSample();
assert.notEqual(await run(['--import', './tests/fixtures/newsletter-source.mjs', astro, 'build', '--outDir', resolve(output, 'invalid')], {
  ...buildEnv, TRANA_NEWSLETTER_FORM_URL: target + '&next=invalid',
}), 0, 'Invalid configuration must fail the build');

const servers = [];
const cases = [];
const contentType = file => ({ '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.ttf': 'font/ttf' }[extname(file)] || 'application/octet-stream');
try {
  for (const mode of ['enabled', 'disabled', 'unavailable']) {
    const serving = resolve(output, mode);
    const server = createServer(async (req, res) => {
      try {
        let file = resolve(serving, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
        if (!file.startsWith(serving + sep) && file !== serving) throw Error('Invalid path');
        if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
        const body = await readFile(file);
        res.writeHead(200, { 'Content-Type': contentType(file), 'X-Robots-Tag': 'noindex, nofollow, noarchive' }); res.end(body);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/html', 'X-Robots-Tag': 'noindex, nofollow, noarchive' });
        res.end(await readFile(resolve(serving, '404.html')));
      }
    });
    server.listen(0, '127.0.0.1'); await once(server, 'listening'); server.unref(); servers.push(server);
    cases.push({ mode, state: mode === 'enabled' ? 'embed' : mode, url: `http://127.0.0.1:${server.address().port}` });
  }
  await cpuSample();
  const config = resolve(output, 'playwright.config.mjs');
  const report = resolve(output, 'browser-results.json');
  const channel = process.env.QA_BROWSER_CHANNEL === 'chromium' ? undefined : process.env.QA_BROWSER_CHANNEL || 'chrome';
  await writeFile(config, `import { defineConfig } from '@playwright/test';\nexport default defineConfig(${JSON.stringify({
    testDir: resolve(root, 'tests/browser'), testMatch: ['content-routes.spec.ts', 'newsletter.spec.ts'],
    fullyParallel: false, workers: 1, retries: 0, maxFailures: 1, forbidOnly: true,
    reporter: [['list'], ['json', { outputFile: report }]], outputDir: resolve(output, 'browser-artifacts'),
    use: { baseURL: cases[0].url, channel, headless: true, trace: 'off', screenshot: 'off',
      launchOptions: { args: ['--renderer-process-limit=1', '--disable-background-networking'] } },
  })});\n`);
  const playwright = resolve(root, 'node_modules/@playwright/test/cli.js');
  assert.equal(await run([playwright, 'test', '--config', config, '--workers=1', '--retries=0', '--max-failures=1'], {
    QA_NEWSLETTER_CASES: JSON.stringify(cases), QA_NEWSLETTER_OUTPUT: output,
  }), 0, 'Navigation and newsletter browser regressions');
  await cpuSample();
  const browserResults = JSON.parse(await readFile(report, 'utf8'));
  assert.ok(browserResults.stats.expected > 0);
  assert.equal(browserResults.stats.unexpected, 0);
  await writeFile(resolve(output, 'results.json'), JSON.stringify({
    modes: cases.map(({ mode, state }) => ({ mode, state })), browserTests: browserResults.stats.expected,
    invalidConfigurationRejected: true, browserWrites: 0,
    safety: 'Each browser context asserts zero write requests; external requests are intercepted or aborted.',
    screenshots: ['desktop.png', 'mobile.png', 'help-jump.png'],
  }, null, 2));
  console.log('Newsletter QA passed, including the actual content-routes navigation tests, visible frame captures and footer help jump.');
} finally { for (const server of servers) server.close(); }
