# Sign Plainchat for Firefox

Mozilla signs the file, and Firefox then keeps it installed after a restart. You need a free Mozilla account.

1. Download `plainchat-firefox.zip` and `plainchat-source.zip` from the `downloads` folder. Do not unzip them.
2. Open https://addons.mozilla.org/developers/addon/submit/ and sign in.
3. Choose **On your own**, then **Continue**.
4. Click **Select a file** and choose `plainchat-firefox.zip`. Warnings are fine. Errors are not.
5. Keep **Firefox** selected and leave **Firefox for Android** off. Click **Continue**.
6. When asked about source code, choose **Yes** and upload `plainchat-source.zip`. Click **Continue**.
7. If there is a box for reviewer notes, paste the text below.
8. Wait for Mozilla's email. Open the add-on, choose **View All** under the latest version, open the version, then right-click the file and save it.
9. Open the saved `.xpi` file in Firefox and click **Add**.

Each version number can be uploaded only once. For an update, open the same add-on in the Developer Hub and upload the new version there.

## Reviewer notes

Plainchat changes how claude.ai, gemini.google.com and Google AI Mode look, using CSS and data attributes. It collects and sends no data, makes no network requests and loads no remote code. Settings stay in storage.local.

Text is added to the message box only when the user clicks "Add to this chat" in the popup. It is never submitted automatically.

The popup and settings page use React, which causes the innerHTML warnings. The code is bundled with esbuild and the CSS is compiled with Tailwind. Build steps are in README.md under "Build": npm ci, then npm run build. The result is in dist/firefox.
