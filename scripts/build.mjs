import { execFile } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'esbuild';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

await rm('dist', { recursive: true, force: true });
await mkdir('dist/popup', { recursive: true });

const shared = {
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  charset: 'utf8',
  legalComments: 'none',
  logLevel: 'info',
};

// The content script stays free of React and Tailwind.
await build({ ...shared, entryPoints: ['src/content.ts'], outfile: 'dist/content.js' });

await build({
  ...shared,
  entryPoints: ['src/popup/main.tsx'],
  outfile: 'dist/popup/popup.js',
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});

const tailwind = createRequire(import.meta.url).resolve('@tailwindcss/cli/package.json');
await promisify(execFile)(process.execPath, [
  join(dirname(tailwind), 'dist/index.mjs'),
  '--input', 'src/popup/popup.css',
  '--output', 'dist/popup/popup.css',
  '--minify',
]);
// Drop the licence banner, as legalComments does for the scripts.
const css = await readFile('dist/popup/popup.css', 'utf8');
await writeFile('dist/popup/popup.css', css.replace(/\/\*![\s\S]*?\*\/\n?/g, ''));

await cp('public', 'dist', { recursive: true });
await cp('src/styles', 'dist/styles', { recursive: true });
await cp('src/popup/popup.html', 'dist/popup/popup.html');
