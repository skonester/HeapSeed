# HeapSeed

Electron 45 + Svelte 5 + WebTorrent desktop app. 1.3.0 added direct downloads, with an interface from N13 Download Manager,
and replaced Plyr with Video.js 10. See `architecture.md` for the layout.

## Where 1.3.0 stands (27 December 2026)

Update or delete this section once 1.3.0 is released.

- The code is finished and built locally. It is not pushed, tagged or released. Check `git status` for uncommitted work; the
  new files are `src/svelte/n13/`, `DashboardView.svelte` and `N13Host.svelte`.
- Checked with the user's torrents, run from the project folder: both torrents, direct downloads over 8 connections, pause,
  resume, streaming while downloading, the Dashboard and History, restarting, and closing the app.
- Not checked: the built `.exe`, every N13 menu and window, and Linux. `npm test` last passed before the final pause and
  crash fixes. `npm run test:smoke` has not been run since the N13 pages were added.
- Open: the app crashed once when the player went full screen while a torrent downloaded. The cause is unknown. uTP is a
  suspect and is now off, but full screen has not been retested.
- To release, with the user's go-ahead: commit, push `main`, then push the tag `v1.3.0`.

## Rules from the user

- Work directly on `main`. No feature branch.
- Never convert N13's Python to JavaScript, and no Python in the app. Its JavaScript, CSS and markup are MIT: reuse them. They
  live in `src/svelte/n13/`.
- Test with the user's real files, `docs/sintel.torrent` and `docs/wired-cd.torrent`, never made-up data. Their contents are
  also at `https://webtorrent.io/torrents/<path>`, for direct downloads. Keep it short, then a build the user can try.
- Do not commit without being asked.
- Do not push or tag without the user's go-ahead. Pushing a `v*` tag builds **and publishes** a public release, and so
  does running the workflow by hand.
- `claudetestvideo.mp4` and the two torrents in `docs/` are local test files. Do not commit them.

## Things that will bite

- `src/view/` is built output, committed to git. Edit `src/svelte/`, run `npm run build:renderer`, commit both.
- `boot.js` loads `src/app.js` and the root `main.js`. `src/main.js`, root `torrentSearch.js` and `src/renderer.js` are unused.
- `app.js` swallows uncaught exceptions and only logs them.
- `mergeSettings` in `src/settings.js` drops unknown keys. A new setting needs a default and validation there, and a row in
  `src/svelte/settingsSchema.js`.
- `History.json` is the torrent session. Direct downloads use `Downloads.json`. `DownloadHistory.json` holds finished torrents and
  direct downloads; the Dashboard and History pages count from it.
- The window opens before WebTorrent is loaded. `webTorrentClient` can be undefined: use `allTorrents()`, `openLaunchInputs()` or
  `await torrentsReady`. Do not write `History.json` before `sessionRestored`, or the user's torrents are lost.
- Do not add a top-level `require` of a large package to the main process; it delays the window.
- WebTorrent emits `ready` before it marks files already on disk as done. Check completion one tick later.
- `trash` needs `{ glob: false }`, or brackets in file names match other files.
- `scripts/smoke-electron.js` relies on `[aria-label="Add Transfer"]`, the dialog's `textarea`, "Paste from Clipboard" and
  `[aria-label="Close dialog"]`.
- Keep `utp: false`: with uTP on, the app crashed on closing after running a torrent (`docs/electron-and-codecs.md`).
- `crash.log` in the user data folder records window and helper crashes. A main process crash leaves only a dump in `Crashpad`.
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
- A request's `close` event fires long before the file has arrived. Do not remove the abort listener there, or pausing stops
  cutting connections.
- `src/downloads/inputs.js` decides torrent or direct download. The window imports it too, so keep Node out of it.

## Checks

```bash
npm test
npm run build:renderer
npm run test:smoke
npm run build            # Windows installer and portable, in dist/
```
