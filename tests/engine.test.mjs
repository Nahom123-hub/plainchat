import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { build } from 'esbuild';
import { chromium, disable, enable, frames, load, page, path, rootAttr, useBrowser } from './fixtures/harness.mjs';

useBrowser();

const snapshot = () => page.evaluate(() => document.documentElement.outerHTML);
const region = (selector) =>
  page.evaluate((s) => document.querySelector(s).getAttribute('data-pc-region'), selector);

describe('engine', () => {
  beforeEach(async () => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    await load();
  });

  test('tags matching elements, more specific regions winning', async () => {
    await enable();
    assert.equal(await rootAttr('data-plainchat'), 'on');
    assert.equal(await region('.shell'), 'page');
    assert.equal(await region('nav.side'), 'sidebar');
    assert.equal(await region('nav.side a'), 'sidebarItem');
    assert.equal(await region('nav.side button'), 'sidebarItem');
    assert.equal(await region('main'), 'chatColumn');
    assert.equal(await region('.user'), 'userMessage');
    assert.equal(await region('.bot'), 'assistantMessage');
    assert.equal(await region('#composer'), 'composer');
    assert.equal(await region('textarea'), 'composerInput');
    assert.equal(await region('button.send'), 'primaryButton');
    assert.equal(await region('button.attach'), 'button');
    assert.equal(await region('#late'), null);
  });

  test('never tags html, head or body, even if a selector matches them', async () => {
    await enable();
    assert.equal(await region('body'), null);
    assert.equal(await region('head'), null);
    assert.equal(await region('html'), null);
  });

  test('broken selectors only disable themselves', async () => {
    const errors = [];
    const onError = (error) => errors.push(error);
    page.on('pageerror', onError);
    await enable();
    assert.equal(await region('.user'), 'userMessage', 'valid fallback after a broken one');
    assert.equal(await region('pre'), null, 'region with only broken selectors stays unstyled');
    assert.equal(await region('textarea'), 'composerInput', 'later regions unaffected');
    assert.deepEqual(errors, []);
    page.off('pageerror', onError);
  });

  test('tags nodes added later, including ancestors that start matching', async () => {
    await enable();
    await page.evaluate(() => {
      const turns = document.querySelector('.turns');
      turns.insertAdjacentHTML('beforeend', '<div class="user" id="u2">more</div>');
      turns.insertAdjacentHTML('beforeend', '<section><button id="b2">Copy</button></section>');
      document.querySelector('#late').append(document.createElement('textarea'));
    });
    await frames();
    assert.equal(await region('#u2'), 'userMessage');
    assert.equal(await region('#b2'), 'button');
    assert.equal(await region('#late textarea'), 'composerInput');
    assert.equal(await region('#late'), 'composer');
  });

  test('untags removed nodes and keeps moved ones tagged', async () => {
    await enable();
    const removed = await page.evaluateHandle(() => {
      const user = document.querySelector('.user');
      user.remove();
      document.body.append(document.querySelector('.bot'));
      return user;
    });
    await frames();
    assert.equal(await removed.evaluate((el) => el.hasAttribute('data-pc-region')), false);
    assert.equal(await region('.bot'), 'assistantMessage');
  });

  test('disable restores the document exactly', async () => {
    const original = await snapshot();
    await enable();
    await frames();
    assert.notEqual(await snapshot(), original);
    await disable();
    assert.equal(await snapshot(), original);
    await enable();
    await enable();
    await disable();
    await disable();
    assert.equal(await snapshot(), original, 'repeated calls are harmless');
  });

  test('disable after page changes matches a page that never ran the engine', async () => {
    const mutate = () => {
      const turns = document.querySelector('.turns');
      turns.insertAdjacentHTML('beforeend', '<div class="bot"><button>Retry</button></div>');
      turns.append(turns.querySelector('.user').cloneNode(true));
      document.querySelector('nav.side a').remove();
    };
    await page.evaluate(mutate);
    const control = await snapshot();
    await load();
    await enable();
    await page.evaluate(mutate);
    await frames();
    await disable();
    assert.equal(await snapshot(), control);
  });

  test('disable cancels pending work and stops observing', async () => {
    await enable();
    const detached = await page.evaluateHandle(() => {
      const user = document.querySelector('.user');
      user.remove(); // still pending when disable() runs
      document.querySelector('.turns').insertAdjacentHTML('beforeend', '<div class="user" id="u3"></div>');
      window.engine.disable();
      return user;
    });
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button id="b3"></button>'));
    await frames();
    assert.equal(await detached.evaluate((el) => el.hasAttribute('data-pc-region')), false);
    assert.equal(await region('#u3'), null);
    assert.equal(await region('#b3'), null);
    assert.equal(await rootAttr('data-plainchat'), null);
    await page.evaluate(() => (document.documentElement.className = 'app dark'));
    await page.waitForTimeout(500);
    assert.equal(await rootAttr('data-plainchat-theme'), null);
  });

  test('does not loop: an idle page sees no further mutations or frames', async () => {
    await enable();
    await frames();
    await page.waitForTimeout(600); // past the theme settle re-read
    const counts = await page.evaluate(async () => {
      let mutations = 0;
      let requested = 0;
      const observer = new MutationObserver((records) => (mutations += records.length));
      observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true });
      const original = window.requestAnimationFrame;
      window.requestAnimationFrame = (callback) => (requested++, original(callback));
      await new Promise((done) => setTimeout(done, 500));
      const idle = { mutations, requested };
      // One insertion must cause one batch, not a chain of them.
      document.body.insertAdjacentHTML('beforeend', '<button></button>');
      await new Promise((done) => setTimeout(done, 500));
      window.requestAnimationFrame = original;
      observer.disconnect();
      return { idle, mutations, requested };
    });
    assert.deepEqual(counts.idle, { mutations: 0, requested: 0 });
    assert.equal(counts.requested, 1);
    assert.equal(counts.mutations, 2, 'the insertion and its one tag');
  });
});

// The real content script as an unpacked extension, assembled from src/ in a
// temp dir (independent of the popup). No network: claude.ai is a synthetic
// page and every other request is refused.
describe('content script in an unpacked extension', () => {
  const FAKE_PAGE =
    '<!doctype html><html lang="en"><head><style>body{background:#111}</style></head><body><main>synthetic</main></body></html>';
  let root;
  let context;
  let control;

  before(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), 'plainchat-')));
    const extension = join(root, 'extension');
    await cp(path('../public'), extension, { recursive: true });
    await cp(path('../src/styles'), join(extension, 'styles'), { recursive: true });
    await writeFile(join(extension, 'control.html'), '<!doctype html><title>control</title>');
    await build({
      entryPoints: [path('../src/content.ts')],
      bundle: true,
      format: 'iife',
      outfile: join(extension, 'content.js'),
    });
    context = await chromium.launchPersistentContext(join(root, 'profile'), {
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
        '--no-proxy-server',
        '--host-resolver-rules=MAP * ~NOTFOUND',
      ],
    });
    await context.route(/^https?:/, (route) =>
      new URL(route.request().url()).origin === 'https://claude.ai'
        ? route.fulfill({ contentType: 'text/html', body: FAKE_PAGE })
        : route.abort(),
    );
    // Chrome derives an unpacked extension's ID from its directory path.
    const id = [...createHash('sha256').update(extension).digest('hex').slice(0, 32)]
      .map((hex) => String.fromCharCode(97 + Number.parseInt(hex, 16)))
      .join('');
    control = await context.newPage();
    await control.goto(`chrome-extension://${id}/control.html`);
  });

  after(async () => {
    await context?.close();
    await rm(root, { recursive: true, force: true });
  });

  const store = (enabled) =>
    control.evaluate((value) => chrome.storage.local.set({ enabled: value }), enabled);
  const waitState = (tab, on) =>
    tab.waitForFunction(
      (value) => document.documentElement.getAttribute('data-plainchat') === value,
      on ? 'on' : null,
      { timeout: 3000 },
    );

  test('is on by default, follows storage live, and off restores the page', async () => {
    const errors = [];
    const tab = await context.newPage();
    tab.on('pageerror', (error) => errors.push(error.message));
    await tab.goto('https://claude.ai/synthetic');
    await waitState(tab, true);
    const styled = await tab.evaluate(() => [
      document.documentElement.getAttribute('data-plainchat-theme'),
      getComputedStyle(document.documentElement).getPropertyValue('--pc-bg').trim(),
      document.querySelectorAll('[data-pc-region]').length,
    ]);
    assert.deepEqual(styled, ['dark', '#000000', 0], 'empty selectors tag nothing');

    await store(false);
    await waitState(tab, false);
    const restored = await tab.evaluate(() => document.documentElement.outerHTML);
    assert.equal(`<!doctype html>${restored}`, FAKE_PAGE);

    await tab.reload();
    await tab.waitForTimeout(500);
    assert.equal(await tab.evaluate(() => document.documentElement.hasAttribute('data-plainchat')), false);

    await store(true);
    await waitState(tab, true);
    assert.deepEqual(errors, []);
  });
});
