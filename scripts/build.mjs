import { execFile } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'esbuild';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

await rm('dist', { recursive: true, force: true });
await mkdir('dist/chromium/popup', { recursive: true });

const shared = {
  bundle: true,
  format: 'iife',
  target: ['chrome120', 'firefox128'],
  charset: 'utf8',
  legalComments: 'none',
  logLevel: 'info',
  external: ['*.woff2'],
};
await build({ ...shared, entryPoints: ['src/content.ts'], outfile: 'dist/chromium/content.js' });

await build({
  ...shared,
  entryPoints: ['src/popup/main.tsx'],
  outfile: 'dist/chromium/popup/popup.js',
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});

const tailwind = createRequire(import.meta.url).resolve('@tailwindcss/cli/package.json');
await promisify(execFile)(process.execPath, [
  join(dirname(tailwind), 'dist/index.mjs'),
  '--input', 'src/popup/popup.css',
  '--output', 'dist/chromium/popup/popup.css',
  '--minify',
]);
const css = await readFile('dist/chromium/popup/popup.css', 'utf8');
await writeFile('dist/chromium/popup/popup.css', css.replace(/\/\*![\s\S]*?\*\/\n?/g, ''));

await cp('public', 'dist/chromium', { recursive: true });
await cp('src/styles', 'dist/chromium/styles', { recursive: true });
await cp('src/popup/popup.html', 'dist/chromium/popup/popup.html');

await cp('dist/chromium', 'dist/firefox', { recursive: true });
const manifest = JSON.parse(await readFile('public/manifest.json', 'utf8'));
manifest.browser_specific_settings = {
  gecko: {
    id: 'plainchat@nahom123-hub.github.io',
    strict_min_version: '140.0',
    data_collection_permissions: { required: ['none'] },
  },
};
await writeFile('dist/firefox/manifest.json', JSON.stringify(manifest, null, 2));
