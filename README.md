# Plainchat

**For broke people who love how ChatGPT feels.**

You like ChatGPT's clean look. You don't like its limits or its price. And every other AI site feels wrong.

Plainchat is a free browser extension that gives **Gemini, Google AI Mode and Claude** the same calm, familiar feel. You keep using the AI you already have. It just stops looking like something else.

![Gemini with Plainchat on](docs/images/gemini-menu.png)

## Get it

| Browser | Download |
|---|---|
| Edge, Chrome | [plainchat-edge-chrome.zip](https://github.com/Nahom123-hub/plainchat/raw/main/downloads/plainchat-edge-chrome.zip) |
| Firefox 140 or newer | [plainchat-firefox.zip](https://github.com/Nahom123-hub/plainchat/raw/main/downloads/plainchat-firefox.zip) |

### Edge or Chrome

1. Unzip the file and put the folder somewhere you won't delete it.
2. Open `edge://extensions` or `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the `plainchat-edge-chrome` folder.
5. Reload your AI page, click the puzzle piece, then **Plainchat**, and turn on **Auto mode**.

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and choose the zip. Don't unzip it.
3. Reload your AI page, open **Plainchat** and turn on **Auto mode**.

Firefox removes it when you close the browser. To keep it, [get it signed](docs/firefox-signing.md).

## What it changes

- **The look:** black or white page, simple sidebar, blue message bubbles, clean icons.
- **The message box:** one slim row that grows when you type.
- **Answers:** readable text, roomy tables, clear headings and proper math.
- **The noise:** no glow, no rainbow, no holiday buttons.

<img src="docs/images/chat.png" alt="An answer with tables and a checklist" width="560">

## Extras

- **Answer styles:** pick *Full answers*, *Study helper* or *Short answers*, or write your own. **Add to this chat** puts the text in your message box, and you press send.
- **Settings:** change text size, spacing, width, tables and math with sliders.
- **Off switch:** one click brings the original page back.

<img src="docs/images/popup.png" alt="The Plainchat menu" width="240">

## What it doesn't do

- It doesn't give you ChatGPT, or unlock any paid plan or model.
- It doesn't make the AI smarter. Gemini is still Gemini.
- It doesn't remove the limits those sites have.

## Your privacy

- No account, no tracking and no ads.
- It sends nothing anywhere. Your settings stay in your browser.
- It runs only on claude.ai, gemini.google.com and www.google.com. Normal Google search results are left alone.
- **Save page layout** makes a file for bug reports with your text masked. It stays on your computer. Read through it before you share it.

## Something looks broken?

These sites change often, so parts can break. Click **Restore this page** to get the original back, then [open an issue](https://github.com/Nahom123-hub/plainchat/issues) with a screenshot. Hide your name and chats first, because issues are public.

## Build it yourself

Built on Linux x64 with Node.js 22.24.0 and npm 10.9.9, both from https://nodejs.org. All other tools are open source and pinned in `package-lock.json`.

1. `npm ci`
2. `npm run build`

This creates `dist/chromium` (Edge and Chrome) and `dist/firefox`. The files in `dist/firefox` are identical to those in the submitted add-on.

`npm run package` also refreshes the files in `downloads`. It needs git for the source file.

To add a site, copy a folder in `src/sites`, list it in `src/sites/index.ts`, and add its address to `public/manifest.json`.

## Credits

Icons are from [Lucide](https://lucide.dev). Math fonts are from [KaTeX](https://katex.org) and [Latin Modern Math](https://ctan.org/pkg/lm-math). Their licences are in `public/licenses`.

Plainchat is an independent project. It is not made, approved or supported by OpenAI, Google or Anthropic. ChatGPT, Gemini and Claude are trademarks of their owners.
