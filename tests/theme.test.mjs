import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { contrast } from './fixtures/contrast.mjs';
import { css, disable, enable, FIXTURE, load, page, useBrowser, waitTheme } from './fixtures/harness.mjs';

useBrowser();

describe('theme detection', () => {
  beforeEach(async () => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    await load();
  });

  test('follows the page background as html class, style and data attributes change', async () => {
    await enable();
    await waitTheme('light');
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await waitTheme('dark'); // oklch background
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    await waitTheme('light');
    await page.evaluate(() => (document.body.style.background = 'hsl(60 3% 14%)'));
    await waitTheme('dark');
    await page.evaluate(() => {
      document.body.removeAttribute('style');
      document.head.insertAdjacentHTML('beforeend', '<style>[data-mode=night] body{background:#111}</style>');
    });
    await waitTheme('light');
    await page.evaluate(() => document.documentElement.setAttribute('data-mode', 'night'));
    await waitTheme('dark');
  });

  test('uses html when body is transparent', async () => {
    await load('<!doctype html><html style="background:#101010"><body>hi</body></html>');
    await enable();
    await waitTheme('dark');
  });

  test('falls back to prefers-color-scheme when both are transparent', async () => {
    await load('<!doctype html><html><body>hi</body></html>');
    await page.emulateMedia({ colorScheme: 'dark' });
    await enable();
    await waitTheme('dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await waitTheme('light');
  });

  test('re-reads after a background transition finishes', async () => {
    await load(`<!doctype html><html><head><style>
      body { background: #fff; transition: background-color .2s linear; }
      html.dark body { background: #000; }</style></head><body>hi</body></html>`);
    await enable();
    await waitTheme('light');
    await page.evaluate(() => (document.documentElement.className = 'dark'));
    await waitTheme('dark');
  });

  test('is not influenced by our own stylesheet', async () => {
    await page.addStyleTag({ content: css });
    await enable();
    await waitTheme('light');
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await waitTheme('dark');
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    await waitTheme('light');
  });
});

describe('stylesheet', () => {
  async function show(theme, html = FIXTURE) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await load(html);
    if (theme === 'dark') await page.evaluate(() => document.documentElement.classList.add('dark'));
    await page.addStyleTag({ content: css });
    await enable();
    await waitTheme(theme);
  }

  test('applies only while enabled', async () => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    await load();
    await page.addStyleTag({ content: css });
    const look = () =>
      page.evaluate(() => {
        const style = getComputedStyle(document.querySelector('.user'));
        return [style.backgroundColor, style.borderRadius, style.paddingLeft];
      });
    const off = await look();
    await enable();
    assert.deepEqual(await look(), ['rgb(243, 243, 243)', '18px', '16px']);
    await disable();
    assert.deepEqual(await look(), off);
  });

  test('turns transitions off under reduced motion', async () => {
    const duration = () =>
      page.$eval('button.send', (el) => getComputedStyle(el).transitionDuration);
    await show('light');
    assert.equal(await duration(), '0s');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    assert.match(await duration(), /0\.15s/);
  });

  for (const theme of ['light', 'dark']) {
    test(`${theme}: rendered regions reach 4.5:1, at rest and hovered`, async () => {
      await show(theme);
      const colours = (selector) =>
        page.$eval(selector, (el) => {
          let surface = el;
          while (getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') {
            surface = surface.parentElement;
          }
          return [getComputedStyle(el).color, getComputedStyle(surface).backgroundColor];
        });
      const check = async (selector) => {
        const [fg, bg] = await colours(selector);
        const ratio = contrast(fg, bg);
        assert.ok(ratio >= 4.5, `${selector}: ${fg} on ${bg} is ${ratio.toFixed(2)}`);
      };
      for (const selector of ['.shell', 'nav.side', 'nav.side a', 'nav.side button', 'main', '.user', '.bot', 'textarea', 'button.send', 'button.attach']) {
        await check(selector);
      }
      for (const selector of ['nav.side a', 'button.attach']) {
        await page.hover(selector);
        await check(selector);
      }
    });
  }
});
