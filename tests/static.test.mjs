import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { contrast } from './fixtures/contrast.mjs';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const MATCH = 'https://claude.ai/*';

async function distTextFiles() {
  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  const files = entries.filter((e) => e.isFile() && !e.name.endsWith('.png'));
  return Promise.all(
    files.map(async (e) => {
      const file = join(e.parentPath, e.name);
      return { file, text: await readFile(file, 'utf8') };
    }),
  );
}

const manifest = async () => JSON.parse(await readFile(`${dist}manifest.json`, 'utf8'));
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

test('manifest asks for exactly storage and claude.ai', async () => {
  const m = await manifest();
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.permissions, ['storage']);
  for (const key of [
    'host_permissions',
    'optional_permissions',
    'optional_host_permissions',
    'background',
    'web_accessible_resources',
    'externally_connectable',
  ]) {
    assert.equal(m[key], undefined, key);
  }
  assert.equal(m.content_scripts.length, 1);
  assert.deepEqual(m.content_scripts[0].matches, [MATCH]);
  assert.equal(m.content_scripts[0].run_at, 'document_start');
  assert.equal(m.action.default_popup, 'popup/popup.html');
});

test('every file named by the manifest exists', async () => {
  const m = await manifest();
  const named = [
    ...Object.values(m.icons),
    ...Object.values(m.action.default_icon),
    m.action.default_popup,
    ...m.content_scripts.flatMap((c) => [...c.js, ...c.css]),
  ];
  for (const name of named) await readFile(dist + name);
});

test('dist has no network or cookie calls', async () => {
  const forbidden = [
    /\bfetch\s*\(/,
    /\bXMLHttpRequest\b/,
    /\bnew\s+(WebSocket|EventSource)\b/,
    /\bsendBeacon\b/,
    /document\.cookie/,
    /chrome\.cookies/,
    /\bimport\s*\(/,
    /@import\s+(url\(\s*)?["']?(https?:)?\/\//,
  ];
  for (const { file, text } of await distTextFiles()) {
    for (const pattern of forbidden) assert.doesNotMatch(text, pattern, file);
  }
});

test('dist has no remote URLs', async () => {
  // Strings React bundles into the popup that are never requested: XML
  // namespaces and error-message links.
  const inert = /https?:\/\/(www\.w3\.org|react\.dev)\//g;
  for (const { file, text } of await distTextFiles()) {
    let checked = text;
    if (file.endsWith('.css')) checked = withoutComments(text);
    if (file === `${dist}manifest.json`) checked = text.replaceAll(MATCH, '');
    if (file.startsWith(`${dist}popup/`) && file.endsWith('.js')) checked = text.replace(inert, '');
    const found = checked.match(/(https?|wss?):\/\/[^\s"'`)]*/i);
    assert.equal(found?.[0], undefined, file);
  }
});

test('the content script reads no page text or input values', async () => {
  const text = await readFile(`${dist}content.js`, 'utf8');
  assert.doesNotMatch(text, /textContent|innerText|innerHTML|outerHTML|\.value\b|localStorage|sessionStorage/);
});

test('every theme rule is scoped to an enabled, tagged region', async () => {
  const css = withoutComments(await readFile(`${dist}styles/theme.css`, 'utf8'));
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(','));
  assert.ok(selectors.length > 0);
  for (const selector of selectors) {
    assert.match(
      selector.trim(),
      /^html\[data-plainchat="on"\] \[data-pc-region="\w+"\](:[\w-]+|::placeholder)?$/,
    );
  }
});

test('colours are defined only in tokens.css', async () => {
  const css = withoutComments(await readFile(`${dist}styles/theme.css`, 'utf8'));
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch)\(/i);
});

test('the claude.ai selector lists are still empty (awaiting saved HTML)', async () => {
  const source = await readFile(new URL('../src/sites/claude/selectors.ts', import.meta.url), 'utf8');
  const lists = [...source.matchAll(/^\s+\w+: \[(.*)\],/gm)].map((m) => m[1]);
  assert.equal(lists.length, 11);
  assert.ok(lists.every((list) => list === ''));
});

for (const theme of ['light', 'dark']) {
  test(`${theme}: token text/background pairs reach 4.5:1`, async () => {
    const css = await readFile(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
    const block = css.split(`[data-plainchat-theme="${theme}"] {`)[1].split('}')[0];
    const tokens = Object.fromEntries(
      [...block.matchAll(/--pc-([\w-]+): (#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]),
    );
    const surfaces = ['bg', 'surface', 'subtle', 'hover', 'sidebar-bg', 'bubble-bg', 'code-bg'];
    const pairs = [
      ...surfaces.flatMap((bg) => [['text', bg], ['muted', bg]]),
      ['primary-text', 'primary-bg'],
    ];
    for (const [fg, bg] of pairs) {
      const ratio = contrast(tokens[fg], tokens[bg]);
      assert.ok(ratio >= 4.5, `${fg} on ${bg}: ${ratio.toFixed(2)}`);
    }
  });
}
