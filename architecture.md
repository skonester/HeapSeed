# HeapSeed Architecture Documentation

## Overview

HeapSeed is a desktop BitTorrent client built with **Electron**, **Svelte 5**, and **WebTorrent**, specifically engineered for real-time MP4 video previewing during downloads. The application combines a modern Svelte frontend with a Node.js/Electron backend to provide a seamless streaming experience.

---

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    HeapSeed Desktop Application                 │
│                                                                 │
│  +----------------------+    +----------------------------+│
│  |  Electron Main       |    |  Svelte Renderer           ││
│  |  Process (Node.js)   |──▶ |  (Vite + Svelte 5)         ││
│  |  ├─ IPC Communication├─▶ │  ├─ Video.js Player        ││
│  |  │  ├─ Torrent Engine││  │  ├─ Sequential Prioritization││
│  |  │  └─ Window Mgmt   ││  │  └─ Dashboard UI          ││
│  +----------------------+    +----------------------------+│
│           │                       │                     │
│           ▼                       ▼                     ▼
│  +----------------------+    +----------------------------+│
│  |  WebTorrent Engine   |    |  IndexedDB / Local Storage ││
│  |  (Sequential Prioritization)││  │  │  (Settings, State)     ││
│  +----------------------+    +----------------------------+│
└─────────────────────────────────────────────────────────────────┘
```

---

## Component Breakdown

### 1. Electron Main Process (`src/app.js`)

**Role:** Backend logic, IPC communication, window management

- **Pure backend operations** – No GUI rendering
- **IPC Handler** – `ipcMain.handle('search-torrents')` for torrent search functionality
- **WebTorrent Client** – Core torrent engine with sequential piece prioritization
- **Window Management** – Creates and manages the BrowserWindow
- **Auto-updater** – GitHub Actions-based release publishing
- **Native dependencies** – Visual Studio Build Tools 2022 required for native module compilation

**Key Functions:**
- Torrent client initialization and management
- IPC channel communication with renderer
- Window creation and event handling
- Error handling (unhandledRejection, uncaughtException)

### 3. Svelte Frontend (`src/svelte/`)

**Role:** Modern, responsive UI component library

**Structure:**
```
src/svelte/
├── App.svelte          ← Main application component
├── components/
│   ├── Player.svelte   ← Video.js player
│   ├── DownloadsView, BatchView, HistoryView, SettingsView
│   ├── SearchPane.svelte ← Torrent search interface
│   ├── Sidebar.svelte  ← Navigation sidebar
│   └── Topbar.svelte   ← Application topbar
├── main.js             ← Svelte entry point
├── styles.css          ← Global CSS styles
└── index.html          ← HTML template
```

**App.svelte Key Elements:**
- Category filtering (movies, TV, music, software, all)
- Sort modes (seeders, size, name)
- Source selection (YTS, Nyaa, LimeTorrents, TorrentDownloads)
- Theme modes (system, light, dark)
- BYTE constant definitions for data size formatting

### Direct downloads (`src/downloads/`)

- `index.js` connects the queue to Electron: network session, IPC, notifications, `Downloads.json` and `DownloadHistory.json`
- `queue.js` holds tasks, concurrency, retries and saving; `attempt.js` and `transport.js` fetch and resume one file
- `batch.js`, `schedule.js`, `limiter.js`, `addressPolicy.js`, `filenames.js`, `categories.js` and `inputs.js` do one job each

### Video playback

- `src/streamServer.js` serves the torrent file on `localhost`
- `src/svelte/player/playback.js` picks a route: native `<video>`, `remux.js` (mediabunny and WASM, for TS and Dolby sound) or mpegts.js (FLV)

### 4. WebTorrent Engine

**Role:** Core torrent downloading and sequential prioritization

- **Sequential piece prioritization** – Prioritizes metadata/moov atoms (beginning/end of MP4) followed by sequential blocks
- **Optimized data piping** – Reduced stuttering during high-bitrate playback
- **Backend buffer optimization** – Improved data piping between torrent engine and render process

### 5. Build & Distribution Pipeline

```
npm run build:renderer   → Vite build (ESM/CSS)
npm run build            → electron-builder (Windows NSIS + Portable / Linux)
npm run build:linux      → electron-builder --linux (AppImage, DEB, RPM)
```

**Build Configuration (`package.json`):**
- `electron-builder` for packaging
- NSIS installer for Windows (one-click disabled)
- Portable executable option
- Linux: AppImage, DEB, and RPM packages
- `afterPack` script: `./scripts/fix-codecs.js`
- `asar` packing with `build-assets/**` unpacked
- Versioned GPL FFmpeg replacements for Windows/Linux x64, with source and license in `resources/ffmpeg`

---

## Data Flow

1. **User initiates search** → Renderer sends IPC to Main
2. **Main process** → WebTorrent client starts download with sequential prioritization
3. **Pieces received** → Main process streams data via IPC to Renderer
4. **Video.js player** → Consumes streaming data for immediate playback
5. **User watches** → Video plays while download continues in background

---

## Prerequisites

- **Node.js** v24 or later (Node 24 LTS in CI)
- **Native modules:** Node-API prebuilds, tested with both Node and Electron
- **Cross-platform:** Node.js environment for build scripts

---

## Development Commands

```bash
npm ci               # Install locked dependencies
npm start            # Run in development mode (electron .)
npm run build:renderer  # Build Svelte/Vite frontend
npm run build        # Build installers (Windows + Linux)
```

---

## Key Design Decisions

1. **Electron + Svelte 5** – Modern stack with reactive UI and native desktop capabilities
2. **Sequential prioritization** – Core differentiator enabling real-time MP4 previewing
3. **IPC separation** – Main process handles backend, renderer handles UI
4. **Video.js 10** – Controls over one `<video>` element, whichever playback route is used
5. **Cross-platform builds** – Single codebase, multiple installer formats
