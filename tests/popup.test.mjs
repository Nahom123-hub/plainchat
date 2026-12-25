// Drives the built popup as part of the unpacked extension. No network is used.
// Set SCREENSHOT_DIR to also write popup-light.png and popup-dark.png.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = fileURLToPath(new URL('../dist', import.meta.url));

/** Chrome derives an unpacked extension's ID from its directory path. */
const extensionId = [...createHash('sha256').update(dist).digest('hex').slice(0, 32)]
  .map((hex) => String.fromCharCode(97 + Number.parseInt(hex, 16)))
  .join('');

let context;
let profile;
let popup;
const errors = [];

const toggle = () => popup.getByRole('switch', { name: 'Restyle claude.ai' });
const ready = () => popup.waitForSelector('[role="switch"]:not([disabled])');
const checked = () => toggle().getAttribute('aria-checked');
const reload = async () => {
  await popup.reload();
  await ready();
};

before(async () => {
  profile = await mkdtemp(join(tmpdir(), 'plainchat-popup-'));
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    deviceScaleFactor: 2,
    viewport: { width: 280, height: 200 },
    args: [
      `--disable-extensions-except=${dist}`,
      `--load-extension=${dist}`,
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND',
    ],
  });
  popup = await context.newPage();
  popup.on('pageerror', (e) => errors.push(e.message));
  popup.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await popup.goto(`chrome-extension://${extensionId}/popup/popup.html`);
  await ready();
});

after(async () => {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
});

describe('popup', () => {
  test('switch defaults to on, toggles and persists across reload', async () => {
    assert.equal(await checked(), 'true');
    await toggle().click();
    assert.equal(await checked(), 'false');
    await reload();
    assert.equal(await checked(), 'false');
    await popup.getByText('Restyle claude.ai').click(); // the label toggles too
    assert.equal(await checked(), 'true');
    await reload();
    assert.equal(await checked(), 'true');
  });

  test('switch and button work by keyboard', async () => {
    await reload();
    await popup.keyboard.press('Tab');
    assert.equal(await popup.evaluate(() => document.activeElement.id), 'enabled');
    assert.notEqual(await toggle().evaluate((e) => getComputedStyle(e).boxShadow), 'none');
    await popup.keyboard.press('Space');
    assert.equal(await checked(), 'false');
    await popup.keyboard.press('Enter');
    assert.equal(await checked(), 'true');
    await popup.keyboard.press('Tab');
    assert.equal(await popup.evaluate(() => document.activeElement.id), 'copy');
  });

  test('a failed save reverts the switch and says so', async () => {
    await reload();
    await popup.evaluate(() => {
      chrome.storage.local.set = () => Promise.reject(new Error('denied'));
    });
    await toggle().click();
    await popup.getByRole('status').filter({ hasText: "Couldn't save" }).waitFor();
    assert.equal(await checked(), 'true');
  });

  test('copy puts the preset on the clipboard and reports the result', async () => {
    await reload();
    const source = await readFile(new URL('../src/preset.ts', import.meta.url), 'utf8');
    const preset = source.slice(source.indexOf('`') + 1, source.lastIndexOf('`'));
    const copy = popup.getByRole('button', { name: 'Copy answer style' });
    await copy.click();
    await popup.getByRole('status').filter({ hasText: 'Copied' }).waitFor();
    // Paste to read it back: clipboard-read cannot be granted to an extension origin.
    await popup.evaluate(() => document.body.append(document.createElement('textarea')));
    await popup.locator('textarea').press('ControlOrMeta+V');
    assert.equal(await popup.locator('textarea').inputValue(), preset);

    await popup.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('denied'));
    });
    await copy.click();
    await popup.getByRole('status').filter({ hasText: "Couldn't copy" }).waitFor();
  });

  test('follows the system theme', async () => {
    for (const [scheme, background] of [['light', 'rgb(252, 252, 252)'], ['dark', 'rgb(0, 0, 0)']]) {
      await popup.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await reload();
      await popup.mouse.move(0, 0);
      assert.equal(await popup.evaluate(() => getComputedStyle(document.body).backgroundColor), background);
      assert.equal(await popup.evaluate(() => document.body.offsetWidth), 280);
      const dir = process.env.SCREENSHOT_DIR;
      if (dir) await popup.locator('body').screenshot({ path: join(dir, `popup-${scheme}.png`) });
    }
  });

  test('raised no errors', () => {
    assert.deepEqual(errors, []);
  });
});
