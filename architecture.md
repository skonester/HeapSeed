# HeapSeed architecture

HeapSeed 1.3.0 is a desktop app built with Electron 45, Svelte 5 and WebTorrent. It streams video from torrents while they
download, and downloads ordinary files from web links.

```
Window (src/svelte, built into src/view)
    |  window.api, defined in src/preload.js
Main process (src/app.js)
    |-- WebTorrent                torrents
    |-- src/streamServer.js       serves the playing torrent file on localhost
    |-- src/downloads/            direct downloads
    `-- main.js                   torrent search
```

The window has no Node access. Everything it asks for goes through `src/preload.js`.

## Main process

`boot.js` is the entry point. It loads `src/app.js` and the root `main.js`.

| File | Job |
|------|-----|
| `src/app.js` | Window, menus, settings, WebTorrent, updates, crash log |
| `src/settings.js` | Defaults and validation for every setting |
| `src/selection.js`, `src/pause.js`, `src/removal.js` | Choosing files, pausing and removing torrents |
| `src/launchArgs.js`, `src/association.js`, `src/tray.js` | Opening links and files, default torrent app, tray icon |
| `src/streamServer.js`, `src/media.js` | Streaming to the player, video types |
| `main.js`, `src/torrentSearch.js` | Search on YTS, Nyaa, LimeTorrents and TorrentDownloads |

`src/main.js`, the root `torrentSearch.js` and `src/renderer.js` are not used.

### Startup

The window opens first. WebTorrent takes longest to load, so `startTorrents()` runs once the page is visible, then restores the
saved torrents. Links opened before that wait in `pendingLaunch`. The search libraries, the updater, `trash` and the video
player load when they are first needed.

### Torrents

WebTorrent runs in the main process with DHT and local peer discovery. Peers connect over TCP and WebRTC. uTP is off: with
it on, the app crashed on closing after running a torrent (see [the native module notes](docs/electron-and-codecs.md)).

When the app quits, `finish()` saves the session, stops direct downloads, and waits up to five seconds for WebTorrent to
close.

### Direct downloads (`src/downloads/`)

| File | Job |
|------|-----|
| `index.js` | Connects the queue to Electron: network sessions, IPC, notifications, saved files |
| `queue.js` | Tasks, order, priority, retries, saving |
| `attempt.js` | Downloads one file, over several connections when the server allows it, and resumes it |
| `transport.js` | One HTTP request, checking the address of every redirect |
| `batch.js` | Finds links in text and numbered files |
| `inputs.js` | Decides whether something is a torrent or a direct download; also used by the window |
| `schedule.js`, `limiter.js`, `addressPolicy.js`, `filenames.js`, `categories.js` | One job each |

Each extra connection uses its own Electron session. A file is written to a `.part` file and renamed when complete. A server
that does not support ranges gets one connection.

### Saved data

Stored in Electron's user data folder (`%APPDATA%\HeapSeed` on Windows):

| File | Contents |
|------|----------|
| `Settings.json` | Settings |
| `History.json` | The torrent session |
| `Downloads.json` | Direct downloads |
| `DownloadHistory.json` | Finished torrents, and finished, failed and cancelled direct downloads |
| `crash.log` | One line for each crash of the window or a helper process |
| `Crashpad/` | Crash dumps, including those of the main process; never uploaded |

The window keeps only the search history and player volume, in local storage.

## Window (`src/svelte/`)

`App.svelte` holds the shared state and shows one page at a time:

| Page | Component |
|------|-----------|
| Transfers | `TransfersHub.svelte` |
| Dashboard | `DashboardView.svelte` |
| Downloads | `DownloadsView.svelte` |
| Batch | `BatchView.svelte` |
| History | `HistoryView.svelte` |
| Discover | `SearchPane.svelte` |
| Cinema | `Player.svelte` |
| Telemetry | `TelemetryHub.svelte` |
| Settings | `SettingsView.svelte`, drawn from `settingsSchema.js` |

`src/view/` is the built output. It is committed, so rebuild it with `npm run build:renderer` after changing `src/svelte/`.

### N13 interface code (`src/svelte/n13/`)

The Dashboard, Downloads and History pages use JavaScript, CSS and markup from
[N13 Download Manager](https://github.com/SOHAYB-N13/n13-download) (MIT), adapted to HeapSeed.

- The Dashboard counts from `DownloadHistory.json`, so anything that finishes must be recorded there.
- `app.js` is the link between the two: `App.svelte` passes it downloads, torrents, history and settings.
- `api.js` turns N13's calls into calls to `window.api`.
- `N13Host.svelte` holds the shared right-click menu, windows, drop target and keyboard shortcuts.
- `n13.css` applies only inside elements with the class `n13` and uses HeapSeed's theme colours.

N13's download engine is Python and is not used. HeapSeed's engine in `src/downloads/` was written separately.

### Playback (`src/svelte/player/`)

`Player.svelte` is a separate file loaded when the player is first opened. Video.js 10 provides the controls over one `<video>` element. `playback.js` picks how to play the file:

| Route | Used for |
|-------|----------|
| Native | What Chromium plays by itself, such as MP4, MKV and WebM |
| `remux.js` (mediabunny and WASM) | TS and M2TS, and sound Chromium cannot decode, such as AC3 and E-AC3 |
| mpegts.js | FLV, and TS that mediabunny cannot read |

The player requests the parts it needs from `streamServer.js`, which waits for those torrent pieces to arrive. DTS sound and
AVI files are not supported; they can be opened in the default video player.

## Build and release

```bash
npm ci                   # Install locked dependencies
npm start                # Build the window and run the app
npm run build:renderer   # Build only the window
npm run build            # Windows installer and portable, in dist/
npm run build:linux      # Linux AppImage, in dist/
```

`.github/workflows/build.yml` builds the Windows packages and the Linux AppImage, DEB and RPM, then publishes them as one
release. It runs when a `v*` tag is pushed or when it is started by hand; both publish. The tag must match the version in
`package.json`.

Native modules use Node-API prebuilds, so no compiler is needed. Packaging replaces Electron's FFmpeg with a GPL build; see
[docs/electron-and-codecs.md](docs/electron-and-codecs.md).
