# HeapSeed

Electron 45 + Svelte 5 + WebTorrent desktop app. 1.3.0 added direct downloads modelled on N13 Download Manager and
replaced Plyr with Video.js 10. See `architecture.md` for the layout.

## Rules from the user

- Work directly on `main`. No feature branch.
- Never convert N13's Python to JavaScript, and no Python in the app. The only N13 code used is its file-type tables.
- Keep testing proportionate: a short check, then a build the user can try.
- Do not push or tag without the user's go-ahead. Pushing a `v*` tag builds **and publishes** a public release.
- `claudetestvideo.mp4` is a local test video. Do not commit it.

## Things that will bite

- `src/view/` is built output, committed to git. Edit `src/svelte/`, run `npm run build:renderer`, commit both.
- `boot.js` loads `src/app.js` and the root `main.js`. `src/main.js`, root `torrentSearch.js` and `src/renderer.js` are unused.
- `app.js` swallows uncaught exceptions and only logs them.
- `mergeSettings` in `src/settings.js` drops unknown keys. A new setting needs a default and validation there, and a row in
  `src/svelte/settingsSchema.js`.
- `History.json` is the torrent session. Direct downloads use `Downloads.json` and `DownloadHistory.json`.
- `trash` needs `{ glob: false }`, or brackets in file names match other files.
- `scripts/smoke-electron.js` relies on `[aria-label="Add Transfer"]`, the dialog's `textarea`, "Paste from Clipboard" and
  `[aria-label="Close dialog"]`.
- Do not name a Svelte variable `state`; it breaks `$state`.

## Player

- `video.js` on npm is an empty stub at version 10. Use `@videojs/html`, and read `node_modules/@videojs/html/docs/`.
- mpegts.js cannot seek past what is loaded in MPEG-TS, so TS and M2TS go through mediabunny (`remux.js`). mpegts.js plays FLV.
- TS clocks rarely start at zero; `remux.js` shifts the timeline by the first timestamp.
- Never `SourceBuffer.remove()` up to the current position to make room: it deletes frames still needed. Chromium evicts by itself.
- Opus in MP4 must be 48 kHz. Workers must be files, not `blob:` URLs, because of the CSP.
- Destroy a WebTorrent read stream without an error argument, or its pieces stay prioritised.

## Direct downloads

- `session.downloadURL` deletes partial files on quit and `net.fetch` hides redirects, so the engine uses `net.request`.
- `followRedirect()` must be called synchronously; `transport.js` re-issues each hop so every address is checked.
- `src/downloads/inputs.js` decides torrent or direct download. The window imports it too, so keep Node out of it.

## Checks

```bash
npm test
npm run build:renderer
npm run test:smoke
npm run build            # Windows installer and portable, in dist/
```
