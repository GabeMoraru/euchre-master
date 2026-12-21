// Run with Playwright. A new deploy reaches an open app (src/app/update.ts, adapted from forma's): each return from the
// background asks the server for the live page and, when it names another build, reloads, but never under a tap since
// the return or with a sheet open (the next return tries again). Boots the production bundle as published, service
// worker included (the other tests use the test build): the first return after a deploy must get past the worker's
// cached page.
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {extname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {build} from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
// two deploys: the same app, its scripts under new names (as any code change gives them)
const currentDir = mkdtempSync(join(tmpdir(), 'euchre-dist-')),
  nextDir = mkdtempSync(join(tmpdir(), 'euchre-dist-next-'));
const nextNames = 'assets/[name]-next-[hash].js';
await Promise.all([
  build({root, logLevel: 'error', build: {outDir: currentDir, emptyOutDir: true}}),
  build({
    root,
    logLevel: 'error',
    build: {
      outDir: nextDir,
      emptyOutDir: true,
      rolldownOptions: {output: {entryFileNames: nextNames, chunkFileNames: nextNames}},
    },
  }),
]);

// a static host like GitHub Pages, under the app's sub-path: a missing file is a 404, a deploy swaps every file at once
const BASE = '/euchre-master/';
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/json'};
let servedDir = currentDir;
const server = createServer((request, response) => {
  let path = decodeURIComponent(new URL(request.url, 'http://host').pathname);
  if (!path.startsWith(BASE)) return response.writeHead(404).end();
  path = path.slice(BASE.length) || 'index.html';
  const file = join(servedDir, path);
  if (!existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
  response.writeHead(200, {'content-type': TYPES[extname(path)] ?? 'application/octet-stream'}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const appUrl = `http://127.0.0.1:${server.address().port}${BASE}`;

const browser = await chromium.launch();
try {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  /** the entry script the open page loaded: its name tells the two deploys apart */
  const entryScript = () => page.locator('script[type="module"][src]').getAttribute('src');
  await page.goto(appUrl);
  await page.waitForSelector('#deal');
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, {timeout: 10000});

  // back from the background (and, with `tap`, a tap right after)
  const comeBack = (tap) =>
    page.evaluate((tap) => {
      window.stillHere = true;
      document.dispatchEvent(new Event('visibilitychange'));
      if (tap) document.body.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    }, tap);
  const stays = async (why) => {
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => window.stillHere), true, why);
  };
  const reloadsOnto = async (next) => {
    await Promise.all([page.waitForEvent('load'), comeBack(false)]);
    (next ? assert.match : assert.doesNotMatch)(await entryScript(), /-next-/);
    await page.waitForSelector('#deal', {timeout: 5000});
  };

  await comeBack(false);
  await stays('no new deploy: no reload');
  servedDir = nextDir;
  await reloadsOnto(true);
  console.log('Passed a return after a deploy reloads onto it');

  servedDir = currentDir;
  await comeBack(true);
  await stays('a tap since the return: no reload under the finger');
  await page.locator('#howTo').tap();
  await page.locator('#sheet').waitFor();
  await comeBack(false);
  await stays('a sheet is open: no reload');
  await page.keyboard.press('Escape');
  await page.locator('#sheet').waitFor({state: 'detached'});
  await reloadsOnto(false);
  console.log('Passed no reload under a tap or an open sheet; the next return reloads');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
  rmSync(currentDir, {recursive: true, force: true});
  rmSync(nextDir, {recursive: true, force: true});
}
