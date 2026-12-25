# Plainchat

A browser extension for Edge, Chrome and Firefox that gives Claude and Google AI a Gemini-style look.

## Status

Google's signed-out home page is restyled. Claude, signed-in Google and AI Mode are waiting for real page layouts to fill `src/sites/*/selectors.ts`.

## Build

1. `npm ci`
2. `npm run build`

This creates `dist/chromium` (Edge and Chrome) and `dist/firefox`.

## Install

**Edge or Chrome**

1. Open `edge://extensions` or `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `chromium` folder.
4. Reload open Claude and Google tabs.

**Firefox 140 or newer**

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and choose `manifest.json` in the `firefox` folder.

Firefox removes temporary add-ons when it closes. A permanent install needs a copy signed by Mozilla.

## Use

- **Restyle this page** changes the open tab. Click again to restore it.
- **Auto mode** restyles supported pages whenever they load.
- **Copy answer style** copies text for your custom instructions.
- **Save page layout** downloads the page's structure with its text masked. Look through the file before sharing it.

## Privacy

Plainchat runs only on claude.ai and www.google.com. It stores one setting, makes no network requests and does not read cookies. Page structure is read only to style it, or when you click **Save page layout**, and that file stays on your computer.

## Add a site

Copy a folder in `src/sites`, list it in `src/sites/index.ts`, and add its address to `public/manifest.json`.

## Font

Google Sans Flex is bundled under the SIL Open Font License. See `public/fonts/LICENSE.txt`.
