# Plainchat

A browser extension for Edge, Chrome and Firefox that gives Claude, Gemini and Google AI one familiar chat look.

## Status

Gemini, Google's home page, Google AI Mode and Claude are restyled. Claude is a first version, tested only on local copies of its pages.

## Download

These files always hold the latest version. Sign in to GitHub first, because the project is private.

- [Firefox](https://github.com/Nahom123-hub/plainchat/raw/main/downloads/plainchat-firefox.zip)
- [Edge and Chrome](https://github.com/Nahom123-hub/plainchat/raw/main/downloads/plainchat-edge-chrome.zip)
- [Source code for Mozilla's review](https://github.com/Nahom123-hub/plainchat/raw/main/downloads/plainchat-source.zip)

## Build

Built on Linux x64 with Node.js 22.24.0 and npm 10.9.9, both from https://nodejs.org. All other tools are open source and pinned in `package-lock.json`.

1. `npm ci`
2. `npm run build`

This creates `dist/chromium` (Edge and Chrome) and `dist/firefox`. The files in `dist/firefox` are identical to those in the submitted add-on.

`npm run package` also refreshes the files in `downloads`. It needs git for the source file.

## Install

**Edge or Chrome**

1. Open `edge://extensions` or `chrome://extensions`.
2. Turn on **Developer mode**.
3. Unzip the download, click **Load unpacked** and choose the `plainchat-edge-chrome` folder.
4. Reload open Claude, Gemini and Google tabs.

**Firefox 140 or newer**

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and choose `plainchat-firefox.zip`. You do not need to unzip it.

Firefox removes temporary add-ons when it closes. For a permanent install, follow `docs/firefox-signing.md`.

## Use

- **Restyle this page** changes the open tab. Click again to restore it.
- **Auto mode** restyles supported pages whenever they load.
- **Add to this chat** puts the chosen answer style in the message box. You press send. **Copy** copies it instead.
- **Settings** opens a page for spacing, math, prompts, and saving or loading your settings.
- **Save page layout** downloads the page's structure with its text masked. Look through the file before sharing it.

## Privacy

Plainchat runs only on claude.ai, gemini.google.com and www.google.com. It stores only your settings and prompts, makes no network requests and does not read cookies. Page structure is read only to style it, or when you click **Save page layout**, and that file stays on your computer.

## Add a site

Copy a folder in `src/sites`, list it in `src/sites/index.ts`, and add its address to `public/manifest.json`.

## Icons

Replacement icons are from Lucide, under the ISC licence. See `public/licenses/lucide.txt`.

## Math fonts

KaTeX fonts are used under the MIT licence, and Latin Modern Math under the GUST Font License. See `public/licenses`.
