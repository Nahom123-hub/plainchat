# Plainchat

Plainchat is a Chrome extension for personal use. It restyles claude.ai into a plain, familiar chat layout, and it can give Claude a short "answer style" to paste into your settings.

## What it does

- Adds a light or dark look to claude.ai that follows the page's own theme.
- Styles the sidebar, messages, input box, buttons and code blocks.
- Has an on/off switch. Turning it off puts the page back the way it was.
- Has a "Copy answer style" button that copies a ready-made instruction for Claude.

## Status

The page itself is not restyled yet. The claude.ai selectors in `src/sites/claude/selectors.ts` are still empty. They need to be filled from a page capture (`tools/capture-page.js`) before any region gets styled. Until then, the switch and the copy button are present, but the chat should look the same as usual.

## Build

You need Node.js and npm.

1. Install the exact locked dependencies: `npm ci`
2. Build the extension into the `dist` folder: `npm run build`
3. Run the tests: `npm test` (this also runs the build)

## Load in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `dist` folder inside this project.
4. Reload any claude.ai tabs that were open.

After you rebuild, click the **reload** icon on the Plainchat card in `chrome://extensions`, then reload the claude.ai tabs.

## Use

- **Switch:** Click the Plainchat icon in the toolbar and turn the switch on or off. The setting is saved and kept after you reload.
- **Answer style:** Click **Copy answer style**. Then open claude.ai, go to **Settings**, find the custom instructions section, and paste the text there.

## Manual test checklist

Run this after a build, once the selectors are filled in.

- [ ] Light theme: the page looks light and text is easy to read.
- [ ] Dark theme: the page looks dark and text is easy to read.
- [ ] Sidebar: the list of chats is styled and clickable.
- [ ] Messages: your messages and Claude's messages are easy to tell apart.
- [ ] Input box: it is styled and you can type in it.
- [ ] Code blocks: they are styled and readable.
- [ ] Sending a message: you can send a message and the reply appears.
- [ ] Off restores the page: turning the switch off returns claude.ai to its normal look.
- [ ] Setting kept after reload: the switch keeps its state after you reload the tab.
- [ ] Copy button: it copies the answer style, and the status text says so.

## Privacy

- The extension asks for one permission, **storage**, and uses it only to save the on/off switch.
- It runs only on `https://claude.ai/*`.
- It makes no network requests and has no analytics.
- It does not store, send or read your chats, and it does not read or send cookies. It reads page layout and colours in the browser only to style the page.

## Fixing a broken selector

When a part of the page stops being styled, Claude has probably changed its HTML.

1. With the broken part visible, paste `tools/capture-page.js` into the Chrome console on claude.ai. It saves the page's structure with the text masked. Look through the file before sharing it.
2. Find a stable class name, attribute or element for that part.
3. Add it to the matching list in `src/sites/claude/selectors.ts`. Each entry is tried on its own, so you can add more than one.
4. Run `npm run build`, reload Plainchat in `chrome://extensions`, and reload the claude.ai tab.

## Adding Gemini later

Plainchat is built so that each site has its own folder.

1. Create a new folder `src/sites/gemini/` with its own selectors file and an adapter, following `src/sites/claude/`.
2. Register the adapter in the list in `src/sites/index.ts`.
3. Add the site's address to the `matches` list of the content script in `public/manifest.json`, for example `https://gemini.google.com/*`.
4. Fill in the selectors from a page capture, then build and test as above.
