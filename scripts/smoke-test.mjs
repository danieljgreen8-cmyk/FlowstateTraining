// Browser smoke test of the PRODUCTION build (dist/) in the locally installed
// Google Chrome, emulating an iPhone-sized screen.
//
//   npm run build && npm run test:smoke
//   BASE_PATH=/FlowstateTraining/ npm run build && BASE_PATH=/FlowstateTraining/ npm run test:smoke
//
// Verifies: manifest + service worker, onboarding, logging a set, autosave
// across a full reload, offline reload of the installed app shell, and
// layout without horizontal overflow at 375px. Screenshots go to
// test-results/.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const OUT = join(ROOT, 'test-results');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('dist/ not found — run `npm run build` first.');
  process.exit(1);
}
await mkdir(OUT, { recursive: true });

// Serve under the same sub-path the build was made for (BASE_PATH), like GitHub Pages.
const PREFIX = (process.env.BASE_PATH ?? '/').replace(/\/$/, '');
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (PREFIX) {
    if (!path.startsWith(PREFIX)) return res.writeHead(404).end('not found');
    path = path.slice(PREFIX.length) || '/';
  }
  const file = join(DIST, path === '/' ? 'index.html' : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
// Trailing slash matters: the service worker's scope is the base path *with* slash.
const base = `http://127.0.0.1:${server.address().port}${PREFIX}/`;

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

setTimeout(() => { console.error('FAIL  smoke test timed out'); process.exit(1); }, 120_000).unref();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({
  viewport: { width: 375, height: 740 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

try {
  await page.goto(base, { waitUntil: 'networkidle' });

  // Manifest
  const manifestHref = await page.getAttribute('link[rel="manifest"]', 'href');
  const manifest = await (await page.request.get(new URL(manifestHref, page.url()).href)).json();
  check('manifest is linked and standalone', manifest.display === 'standalone' && manifest.icons.length >= 3, `${manifest.name}, ${manifest.icons.length} icons`);
  check('apple-touch-icon present', (await page.request.get(`${base}apple-touch-icon.png`)).ok());

  // Service worker controls the page
  await page.evaluate(() => Promise.race([navigator.serviceWorker.ready, new Promise((_, r) => setTimeout(() => r(new Error('service worker not ready after 15s')), 15000))]));
  await page.reload({ waitUntil: 'networkidle' });
  check('service worker controls the page', await page.evaluate(() => !!navigator.serviceWorker.controller));

  // Onboarding
  await page.screenshot({ path: join(OUT, '1a-welcome.png') });
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('radio', { name: /12-Week Squat Rebuild/ }).click();
  await page.screenshot({ path: join(OUT, '1b-choose-track.png') });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.screenshot({ path: join(OUT, '1c-track-intro.png'), fullPage: true });
  await page.getByLabel('I understand').check();
  await page.getByRole('button', { name: 'Start Squat Rebuild' }).click();
  await page.getByRole('button', { name: /Start workout/ }).waitFor();
  await page.screenshot({ path: join(OUT, '2-dashboard.png'), fullPage: true });
  check('onboarding: welcome → choose track → start', true);

  // Start workout and log a set
  await page.getByRole('button', { name: /Start workout/ }).click();
  await page.getByRole('button', { name: 'General readiness 4', exact: true }).click();
  await page.getByRole('button', { name: 'Left hip/groin discomfort 1', exact: true }).click();
  await page.getByRole('button', { name: /Primary squat/ }).click();
  await page.getByLabel('Set 1 weight kg').fill('80');
  await page.getByLabel('Set 1 RPE').fill('5.5');
  await page.getByRole('checkbox', { name: 'Set 1 complete' }).click();
  await page.getByText(/Saved/).first().waitFor({ timeout: 5000 });
  await page.screenshot({ path: join(OUT, '3-workout.png'), fullPage: false });
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.locator('#section-C').screenshot({ path: join(OUT, '3b-set-table.png') });
  check('set logged and autosaved', true);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal overflow at 375px', overflow <= 0, `overflow ${overflow}px`);

  // Persistence across a full reload (simulates closing the app)
  const url = page.url();
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Primary squat/ }).click();
  const restored = await page.getByLabel('Set 1 weight kg').inputValue();
  check('data restored after reload', restored === '80', `weight=${restored}`);

  // Offline: reload with the network disabled
  await context.setOffline(true);
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.getByText(/Resume Week 1/).waitFor({ timeout: 5000 });
  check('app opens offline (app shell from service worker)', true);
  await page.goto(url);
  await page.getByRole('button', { name: /Primary squat/ }).click();
  await page.getByLabel('Set 2 RPE').fill('6');
  await page.getByRole('checkbox', { name: 'Set 2 complete' }).click();
  await page.getByText(/Saved/).first().waitFor({ timeout: 5000 });
  check('logging works offline', true);
  await page.goto(`${base}#/progress`);
  await page.screenshot({ path: join(OUT, '4-offline-progress.png'), fullPage: true });
  await page.goto(`${base}#/programme`);
  await page.screenshot({ path: join(OUT, '5-programme.png'), fullPage: true });

  // Training tracks: list programmes, restart (cycle 2), switch back to cycle 1
  await page.goto(`${base}#/programme`);
  await page.screenshot({ path: join(OUT, '5b-programme-header.png') });
  await page.getByRole('link', { name: 'Change track or programme' }).click();
  await page.getByRole('heading', { name: 'Training tracks', level: 1 }).waitFor();
  check('Programme header opens the tracks screen', page.url().endsWith('#/tracks/programme'));
  await page.goto(`${base}#/settings`);
  await page.getByRole('link', { name: /Change track/ }).click();
  await page.getByRole('heading', { name: 'Training tracks', level: 1 }).waitFor();
  await page.screenshot({ path: join(OUT, '6a-tracks.png') });
  await page.goto(`${base}#/settings`);
  await page.getByRole('button', { name: 'Restart this track from Week 1' }).click();
  await page.getByRole('button', { name: 'Restart from Week 1' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.getByRole('link', { name: /Change track/ }).click();
  await page.getByText('2 programmes on this device').waitFor();
  const tracksOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('tracks screen lists both cycles without overflow', tracksOverflow <= 0, `overflow ${tracksOverflow}px`);
  await page.screenshot({ path: join(OUT, '6b-tracks-two-cycles.png'), fullPage: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Switch to this programme' }).click();
  await page.getByRole('dialog').waitFor();
  await page.waitForTimeout(700); // let the sheet animation finish
  await page.screenshot({ path: join(OUT, '6c-switch-confirm.png') });
  await page.getByRole('button', { name: 'Switch', exact: true }).click();
  await page.getByRole('heading', { name: 'Flowstate', level: 1 }).waitFor();
  await page.getByText(/Resume Week 1/).waitFor({ timeout: 5000 });
  check('switching back to cycle 1 restores its in-progress session', true);
  await page.screenshot({ path: join(OUT, '6d-after-switch.png'), fullPage: true });

  // Cross-track: start Hyrox Prep from the Programme header, then switch back
  await page.goto(`${base}#/programme`);
  await page.getByRole('link', { name: 'Change track or programme' }).click();
  await page.getByRole('button', { name: 'Start this track' }).click();
  await page.getByRole('dialog').waitFor();
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(OUT, '7a-start-hyrox.png') });
  await page.getByRole('button', { name: 'Start Hyrox Prep' }).click();
  await page.getByText('of 4', { exact: true }).waitFor();
  await page.screenshot({ path: join(OUT, '7b-hyrox-home.png'), fullPage: true });
  await page.goto(`${base}#/programme`);
  await page.getByText(/Placeholder Hyrox programme/).waitFor();
  check('Hyrox track starts with its own 4-week programme', (await page.locator('a[href^="#/week/"]').count()) === 4);
  await page.screenshot({ path: join(OUT, '7c-hyrox-programme.png'), fullPage: true });
  await page.getByRole('link', { name: 'Change track or programme' }).click();
  await page.screenshot({ path: join(OUT, '7d-tracks-both.png'), fullPage: true });
  await page.getByRole('button', { name: 'Switch to this track' }).click();
  await page.getByRole('button', { name: 'Switch', exact: true }).click();
  await page.getByText(/Resume Week 1/).waitFor({ timeout: 5000 });
  check('switching back to the squat track restores its programme and session', (await page.getByText('of 12', { exact: true }).count()) === 1);
  await context.setOffline(false);

  check('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('smoke test ran to completion', false, e.message.split('\n')[0]);
  await page.screenshot({ path: join(OUT, 'failure.png'), fullPage: true }).catch(() => {});
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed. Screenshots: test-results/`);
process.exit(failed ? 1 : 0);
