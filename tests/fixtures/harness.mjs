// Shared browser harness: a synthetic page driven by the TEST-ONLY adapter.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export const { chromium } = createRequire(import.meta.url)('playwright');
export const path = (fromTests) => fileURLToPath(new URL(`../${fromTests}`, import.meta.url));

export const FIXTURE = `<!doctype html>
<html lang="en" class="app" data-build="7">
<head><style>
  body { background: #ffffff; }
  html.dark body { background: oklch(0.2 0 0); }
</style></head>
<body style="margin: 0"><div class="shell">
  <nav class="side"><a href="#one">One</a><button>New</button></nav>
  <main><div class="turns">
    <div class="user">question</div>
    <div class="bot">answer<pre><code>x = 1</code></pre></div>
  </div></main>
  <div class="box" id="composer"><textarea placeholder="Ask"></textarea><button class="send">Send</button><button class="attach">Add</button></div>
  <div class="box" id="late"></div>
</div></body></html>`;

export let page;
export let css;
let browser;
let bundle;

export const frames = () =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
export const enable = () => page.evaluate(() => window.engine.enable());
export const disable = () => page.evaluate(() => window.engine.disable());
export const rootAttr = (name) =>
  page.evaluate((n) => document.documentElement.getAttribute(n), name);
export const waitTheme = (theme) =>
  page.waitForFunction(
    (t) => document.documentElement.getAttribute('data-plainchat-theme') === t,
    theme,
    { timeout: 2000 },
  );

export async function load(html = FIXTURE) {
  await page.setContent(html);
  // evaluate() runs the bundle without adding a <script> node to the DOM.
  await page.evaluate(bundle);
}

/** Call once per test file. */
export function useBrowser() {
  before(async () => {
    const result = await build({
      entryPoints: [path('fixtures/test-adapter.ts')],
      bundle: true,
      format: 'iife',
      write: false,
    });
    bundle = result.outputFiles[0].text;
    css =
      (await readFile(path('../src/styles/tokens.css'), 'utf8')) +
      (await readFile(path('../src/styles/theme.css'), 'utf8'));
    browser = await chromium.launch({ channel: 'chromium' });
    page = await browser.newPage();
  });
  after(() => browser?.close());
}
