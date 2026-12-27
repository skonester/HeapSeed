# HeapSeed 1.3.0: direct downloads and a new player

HeapSeed is an Electron 45 + Svelte 5 + WebTorrent desktop app. Release 1.3.0 does two things:

1. Replaces Plyr with **Video.js 10**, plus **mpegts.js** and a **WASM** audio decoder for files that do not play today.
2. Adds ordinary URL downloads, batch downloads, history and a full Settings page, modelled on N13 Download Manager 1.6.0.

N13 source, read-only: `C:\Users\admin\Downloads\n13-download-main\n13-download-main` (called `N13/` below).

## Rules from the user

- **Work directly on `main`.** No feature branch. Every commit must leave the app working.
- **Never convert Python to JavaScript.** Do not port, translate or paraphrase N13's `.py` files or its Python tests.
- **No Python in the app**, embedded or as a sidecar.
- Do not push or tag without the user's explicit go-ahead. Pushing a `v*` tag builds **and publishes** a public release.

## How N13 is used without its Python

N13's engine is Python; only its interface and Chrome extension are JavaScript. HeapSeed takes N13's
**features and design**, and builds them on Electron, Node and maintained npm packages.

Python cannot run inside Electron's own process with normal network access, so using it would always mean a second
process. Measured: about 33 MB of private memory with the engine loaded and nothing downloading, plus a bundled
Python runtime for each platform. Nothing in this release needs it.

| Need | Build it with |
| --- | --- |
| Download, resume, redirects, speed limit | `docs/1.3.0-reference/transport.js` and `attempt.js` (written for HeapSeed, tested) |
| Parse, normalise and compare URLs | Built-in `URL` |
| Filename from response headers | `content-disposition` 3.1.0 |
| Safe Windows and Linux filenames | `sanitize-filename` 1.6.5. It empties reserved names such as `CON.txt`; when that happens, prefix `_` and sanitise again |
| Refuse private addresses | `dns.lookup` with `all: true`, then `ipaddr.js` 2.5.0: `process(address).range()` must be `unicast` |
| File categories | N13's own JS tables in `N13/extension/shared/url-analyzer.js` and `mime-analyzer.js` |
| Queue, schedule, retries, batch scan | New code, written from the behaviour specified in this file |

For screens and wording, look at `N13/ui/frontend/index.html`, `css/` and `js/features/`. Rebuild them in Svelte.
Those files depend on page globals, `innerHTML` and `window.pywebview.api`, so they cannot be pasted in.
Do not use N13's `filename-resolver.js` or `header-analyzer.js`: in testing they left `CON.txt` and `NUL` unchanged
and cut `filename="a;b.zip"` to `"a`.

## Scope

| N13 toolbar item | HeapSeed 1.3.0 |
| --- | --- |
| Downloads, Queue | New **Downloads** view: category and state filters, download limit, reorder, pause/resume all |
| Batch Download | New **Batch** view: URL list, import from file, numbered pattern scan |
| History | New **History** view for direct downloads |
| Settings | Full **Settings** page replacing the dialog |
| Dashboard | Covered by Telemetry; add direct-download speed to its totals |

**Not in 1.3.0**

- **Tools > Browser**: a Chrome extension that sends links from the user's everyday Chrome to N13 through a local
  server. Electron does not replace it, because it cannot see links in Chrome. Paste, clipboard watching and batch
  cover most of the need. Do not bring over the extension, `browser/`, the `dldm://` protocol or the local server.
- **Tools > Logs**: N13's own log viewer.
- Multiple connections per file, Multi-Internet Boost, groups, rules, auto-shutdown, one-off schedules, themes,
  translations, N13's updater, and any option to turn off TLS certificate checks.

## Player

### What plays (tested in this repo's Electron with its GPL FFmpeg, Windows)

| File | 1.2.5 | 1.3.0 route |
| --- | --- | --- |
| MP4, MKV, WebM with AAC or Opus | Plays | Native `<video>` |
| MKV with AC3 or E-AC3 (Dolby) | **Picture, no sound, no error** | WASM audio |
| TS, FLV with AAC | Fails | mpegts.js |
| TS, M2TS with AC3 | Fails | WASM audio |
| MKV with DTS | Picture, no sound | Still no sound: say so clearly |
| AVI (Xvid) | Fails | Not supported: say so clearly |

All 1.3.0 routes were tested with real audio output and seeking inside the Video.js 10 player, loaded from disk with
the app's current security policy (CSP), **which needs no change**. HEVC also played, but depends on the computer's hardware.
**Not yet tested:** a torrent that is still downloading, Linux, and real films.

### Packages

`@videojs/html` 10.10.0, `mpegts.js` 1.8.2, `mediabunny` 1.66.8, `@mediabunny/ac3` 1.66.8. Remove `plyr`.

- **Do not install `video.js`.** Version 10 of that package is an empty stub that throws errors. Version 10 is a
  rewrite using web components, so `videojs()`, plugins and `video-js.css` from version 8 do not exist. Read the bundled docs in
  `node_modules/@videojs/html/docs/` (`guides/installation-svelte.md`, `guides/migrate-from-plyr.md`), not memory.
- Do not use `ffmpeg.wasm`: 125 MB unpacked, and not built for streaming from a torrent.

### How it fits together

```html
<video-player><video-skin><video playsinline crossorigin="anonymous"></video></video-skin></video-player>
```

All three routes drive that same plain `<video>` element; Video.js supplies the controls.

1. `.ts`, `.m2ts`, `.flv`: mpegts.js. If its audio is AC3, or it errors, use the WASM route.
2. Everything else: read the audio codec with mediabunny first. AC3 or E-AC3 uses the WASM route; otherwise native.
3. Audio or container not supported: explain what is wrong and offer to open the file in the default app.

`docs/1.3.0-reference/player-prototype.js` is the working test page. Things it took testing to find:

- mpegts.js: use `enableWorker: false`; its worker loads from a `blob:` URL that the CSP does not allow.
- WASM route: mediabunny copies the video, decodes the audio and re-encodes it as Opus into a `MediaSource`.
  Opus must be **48 kHz stereo** or Chromium rejects it.
- Ship `mediabunny-ac3.worker.js` as a file and set `globalThis[Symbol.for('@mediabunny/ac3:workerUrl')]` before use.
- On seek, only call `SourceBuffer.abort()` while `readyState === 'open'`, or seeking back after the end hangs.
- Load mediabunny and the decoder with dynamic `import()`, so they do not slow startup.
- Destroy the previous route fully before starting the next stream.

### Existing code to change

- `src/app.js`, `open-torrent`: add `.ts`, `.m2ts` and `.flv` to the video extensions and MIME types. The same list is repeated
  in `updateTorrents` and `TransfersHub.svelte`; share one.
- Its stream server answers `OPTIONS` and `HEAD` by sending the whole video, never stops reading when the player disconnects,
  and `listen(0)` exposes it to the local network. Handle those methods, destroy the read stream on `close`, reject invalid
  ranges, and listen on `localhost`.
- Rename `start-plyr-stream` / `onStartPlyrStream` to `start-stream` / `onStartStream`.
- Delete `plyr.svg`, `player-placeholder.mp4` (in `src/assets` and `src/view/assets`), `player-assets.md` and the `plyr.css` import.

## Download engine

| Option tested | Result |
| --- | --- |
| Electron's `session.downloadURL` | Rejected. Quitting deletes the partial file, and speed limits have no effect. |
| `net.fetch` | Rejected. Hides the final URL after redirects. |
| `net.request` plus our own file writer | **Use this.** Passed resume, changed file, redirects, blocked redirect target, 404, 416, forced gzip, unknown size, dropped connection, speed limit and backpressure. |

Start from the two reference files. Still to write, and not yet tested: retries, stall timeout, shared speed limiter, queue.

- `followRedirect()` must be called synchronously, so the transport re-issues the request for each hop instead.
- After an abort the error's name is `Error`, not `AbortError`. Check `signal.aborted`.
- `request` is injected, so unit tests can run in plain Node with a small `fetch` adapter
  (`{ status, headers: { get }, body, url, cancel }`; bind `get` to its headers object).

### Files, in `src/downloads/`

CommonJS, 4-space indent, no semicolons, like `src/settings.js`.

| File | Job |
| --- | --- |
| `transport.js`, `attempt.js` | From the reference files |
| `inputs.js` | Find links in text; decide torrent or direct download |
| `filenames.js`, `categories.js`, `addressPolicy.js` | As in the table above |
| `limiter.js`, `schedule.js` | One speed limit shared by all downloads; is the queue open, and which limit applies now |
| `queue.js` | Tasks, states, concurrency, retries, saving. No Electron imports |
| `batch.js` | Import and pattern scan |
| `index.js` | Electron wiring: session, IPC, notifications |

`src/app.js` keeps its state private, so pass `index.js` what it needs: `userFile`, `getSettings`, `sendToWindow`, `addTorrent`,
`moveToTrash`. Limit edits in `app.js` to startup, settings changes, `finish()`, the close warning and input routing.

### Behaviour

- Task: `{ id, url, finalUrl, name, dir, partPath, total, received, status, error, category, validator, addedAt, finishedAt }`.
  Status: `queued`, `downloading`, `paused`, `retrying`, `completed`, `failed`.
- Download to `<name>.part`, then rename. Reserve names so two tasks cannot share one; add ` (1)` when a file exists.
- The `.part` size is the resume offset. Save state on status changes and at most every few seconds, not per chunk.
- Save to `Downloads.json` and `DownloadHistory.json` with `readJson` / `writeJsonAtomic`.
  **`History.json` is already the torrent session file. Never write to it from here.**
- On quit: abort, wait for files to close, save, then let `finish()` continue.
- Retry network errors, 408, 429 and 5xx with increasing delays, honouring `Retry-After`. Other 4xx fail at once.
- Use a separate session, `persist:http-downloads`, so proxy settings do not affect the app window.
- Send one `downloads:update` snapshot at most twice a second, only while a window is open.
- Batch import: read any text, CSV or JSON file, find every `http(s)` link, remove duplicates.
- Pattern scan: `*` marks the number, with start and zero padding. Stop after 5 missing files in a row, 10 server errors or
  200 attempts. It only lists results; the user confirms before anything downloads.

**IPC:** `downloads:add`, `:list`, `:pause`, `:resume`, `:retry`, `:remove` (optional trash), `:move`, `:open`, `:show`,
`:pause-all`, `:resume-all`; `batch:parse`, `:import`, `:scan`, `:cancel-scan`; `history:list`, `:remove`, `:clear`.
Validate every argument in the main process. Open and show take a task id, never a path from the renderer.

### Torrent or direct download?

Any `http(s)` input is treated as a torrent today, in `add-torrent` (`src/app.js`, which loads the whole response into
memory), `handleSearch` (`App.svelte`) and `isTorrentIdentifier` (`AddTorrentModal.svelte`). Use one rule in all three:

1. Magnet link, info hash, or URL whose **path** ends in `.torrent`: torrent engine, with the fetch capped at 10 MB.
2. Any other `http(s)` URL: direct download. If it turns out to be `application/x-bittorrent`, hand it to the torrent engine.
3. Other text in Discover: search, as now.

## Settings

Render the page from a schema (groups of fields) with one component per field type. The rail button, `Ctrl+,` and the
`open-settings` event all open it. Remove `SettingsDialog.svelte` once every existing setting works on the page.

| Group | Existing | New (default) |
| --- | --- | --- |
| General | appearance, download folder, seed after done | `resume_on_startup` (true), `clipboard_monitor` (false; offers the link, never auto-starts) |
| Downloads | | `max_concurrent` (3, 1-10), `duplicate_policy` (`ask`, `rename`, `replace`), `auto_categorize` (false), `category_dirs` ({}) |
| Bandwidth | torrent down, up and seeding limits | `http_limit_kb` (0 = unlimited), quick presets |
| Schedule | | `schedule_enabled` (false), `schedule_start`, `schedule_stop`, `schedule_days` ([] = every day), `night_limit_kb` (0), `night_start` (23:00), `night_end` (07:00) |
| Network | | `proxy_url` (''), `max_retries` (5), `retry_delay_s` (3), `block_private_urls` (true) |
| Notifications | on torrent done | `notify_download_done` (true), `notify_download_failed` (true) |
| System | tray, login, default handler, updates at startup | "Check for updates now", version |

- `mergeSettings` in `src/settings.js` **silently drops unknown keys**. Each new key needs a default, validation and a test there.
- Schedule, night limit, proxy and `http_limit_kb` apply to direct downloads only. Say so in the interface, above all for
  the proxy, because people use proxies for privacy. Relabel "Global Download Limit" as the torrent limit.

## Repository facts that will bite

- `src/view/` is **built output, committed to git**. Edit `src/svelte/`, run `npm run build:renderer`, commit both.
- `boot.js` loads `src/app.js` and the root `main.js`. `src/main.js`, root `torrentSearch.js` and `src/renderer.js` are unused.
- `app.js` swallows uncaught exceptions and only logs them. Watch the console; a feature can fail silently.
- Tests must be `test/*.test.js`, directly in that folder.
- `scripts/smoke-electron.js` relies on `[aria-label="Add Transfer"]`, the dialog's `textarea`, "Paste from Clipboard" and
  `[aria-label="Close dialog"]`. Keep them.
- Seven rail items overflow at the default 800x600 window. Make `.nav-rail-top` scroll, and use shorter items below about 640px.
- Svelte runs in runes mode. Icons come from `@lucide/svelte/icons/<name>`.

## Work plan

Finish each phase, with its checks passing, before the next. Commit each phase to `main`. Show the user after phases 1, 3, 5 and 6.

**Phase 0: clean start.** Commit the uncommitted 1.2.5 work to `main` once the user agrees. Baseline: 31 tests and the smoke test pass.

**Phase 1: player.** Replace Plyr, add the two new routes, fix the stream server.
*Done when:* small generated samples of each supported row in the table play with sound and seek; DTS and AVI show a
clear message; and a partly downloaded torrent plays, waits for missing pieces, and stops cleanly when switching videos.

**Phase 2: building blocks.** Everything in `src/downloads/` except `queue.js`, `batch.js` and `index.js`, plus the new settings keys.
*Done when:* tests cover hostile names (`../../x`, `CON.txt`, 300 characters), private addresses, and schedules crossing midnight.

**Phase 3: one URL, end to end.** Queue, IPC, input routing, Add dialog, a basic Downloads view.
*Done when:* local-server tests, comparing SHA-256, cover pause/resume, restart and resume, changed file, 404, retry after 503,
stall, speed limit and concurrency; and a real file URL downloads in the app.

**Phase 4: Downloads and History views.** Filters, reorder, retry, remove, open, show in folder, duplicates, notifications, Telemetry totals.
*Done when:* 200 tasks stay responsive, and the rail works at 800x600 in light and dark.

**Phase 5: Settings page.** *Done when:* every old and new setting survives a restart and takes effect without one.

**Phase 6: Batch.** *Done when:* duplicates are removed, a scan can be cancelled, and nothing downloads before the user confirms.

**Phase 7: release preparation.** Version 1.3.0 in `package.json`, `package-lock.json` and `docs/electron-and-codecs.md`; `build_date` in
`app.js`; README and `architecture.md` (both describe Plyr); notices; packaged build. Remove `docs/1.3.0-reference/`. Then stop and hand over.

## Checks

```bash
npm test                 # every phase
npm run test:electron    # every phase
npm run build:renderer   # after any src/svelte change
npm run test:smoke       # every phase; extend it to open each new view
npm run build            # phase 7: Windows installer and portable
```

Tests use a local server, never public sites. `block_private_urls` refuses `127.0.0.1`, so tests must inject a permissive
policy, and one test must prove the real policy blocks both a direct address and a redirect.

Manual pass on the packaged build:

- [ ] Real MP4, MKV with Dolby audio, and TS torrents: play while downloading, seek, sound stays in sync
- [ ] Large file: pause, resume, quit halfway, reopen, finish, checksum matches
- [ ] Network off mid-download, then on again
- [ ] Torrent and direct download at once, each keeping its own limit
- [ ] Magnet link, `.torrent` URL and `.torrent` file still work
- [ ] Quit from the window and from the tray during a download
- [ ] Upgrade over 1.2.x keeps existing torrents and settings

## Licensing

- Create `THIRD-PARTY-NOTICES.md` and add it to `build.files` in `package.json` so it ships. Include the licence texts for
  N13 (MIT), Tern (MIT, currently only credited in file headers), Video.js and mpegts.js (Apache-2.0), mediabunny and its AC3
  package (MPL-2.0), and the FFmpeg code inside that decoder.
- Start any file that uses N13's JavaScript tables with:
  `// Portions adapted from N13 Download Manager (https://github.com/SOHAYB-N13/n13-download), Copyright (c) 2026 SOHAYB N13, MIT License.`
- Do not use N13's name, logo or icons in the interface.
