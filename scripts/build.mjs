import { execFile } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'esbuild';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

await rm('dist', { recursive: true, force: true });
const pages = ['popup', 'options'];
for (const page of pages) await mkdir(`dist/chromium/${page}`, { recursive: true });

const shared = {
  bundle: true,
  format: 'iife',
  target: ['chrome120', 'firefox128'],
  charset: 'utf8',
  legalComments: 'none',
  logLevel: 'info',
};
await build({ ...shared, entryPoints: ['src/content.ts'], outfile: 'dist/chromium/content.js' });

const tailwind = createRequire(import.meta.url).resolve('@tailwindcss/cli/package.json');

for (const page of pages) {
  await build({
    ...shared,
    entryPoints: [`src/${page}/main.tsx`],
    outfile: `dist/chromium/${page}/${page}.js`,
    jsx: 'automatic',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const output = `dist/chromium/${page}/${page}.css`;
  await promisify(execFile)(process.execPath, [
    join(dirname(tailwind), 'dist/index.mjs'),
    '--input', `src/${page}/${page}.css`,
    '--output', output,
    '--minify',
  ]);
  const css = await readFile(output, 'utf8');
  await writeFile(output, css.replace(/\/\*![\s\S]*?\*\/\n?/g, ''));
}

await cp('public', 'dist/chromium', { recursive: true });
await cp('src/styles', 'dist/chromium/styles', { recursive: true });
for (const page of pages) await cp(`src/${page}/${page}.html`, `dist/chromium/${page}/${page}.html`);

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
