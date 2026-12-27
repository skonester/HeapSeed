# HeapSeed

An open-source BitTorrent client and download manager that plays videos while they download.

<p align="center">
  <a href="https://github.com/skonester/heapseed/releases/latest">
    <img src="https://img.shields.io/github/v/release/skonester/heapseed?style=for-the-badge&color=7289da" alt="Latest Release">
  </a>
  <a href="https://github.com/skonester/heapseed/stargazers">
    <img src="https://img.shields.io/github/stars/skonester/heapseed?style=for-the-badge&color=7289da&label=stars" alt="Stars">
  </a>
  <a href="https://github.com/skonester/heapseed/releases/latest">
    <img src="https://img.shields.io/badge/Download-Latest%20Release-blue?style=for-the-badge" alt="Download Latest Release">
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Windows-0078D6?style=for-the-badge&logo=windows" alt="Windows">
  <img src="https://img.shields.io/badge/Platform-Ubuntu-E95420?style=for-the-badge&logo=ubuntu" alt="Ubuntu">
  <img src="https://img.shields.io/badge/Architecture-x64-555555?style=for-the-badge" alt="x64">
</p>

<p align="center">
  <img src="build/icon.png" alt="HeapSeed Logo" width="128">
</p>

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [New in 1.3.0](#new-in-130)
- [Downloads & Releases](#downloads--releases)
- [Testing Playback](#testing-playback)
- [Cloud Building](#cloud-building-no-local-terminal-needed)
- [Local Development](#local-development)
- [Credits and License](#credits-and-license)

## Overview

HeapSeed leverages sequential piece prioritization and optimized data piping to let you watch videos while they download. The built-in Video.js player reads directly from the WebTorrent stream, so there is no need to wait for the full download. HeapSeed also downloads ordinary files from web links.

## Key Features

- **Sequential Piece Prioritization** -- Prioritizes metadata/moov atoms (beginning/end of MP4) followed by sequential blocks for continuous streaming
- **Zero-Wait Playback** -- The Video.js player reads directly from the WebTorrent stream
- **More Formats** -- MP4, MKV, WebM, TS, M2TS and FLV, including Dolby AC3 and E-AC3 sound. DTS sound and AVI files are not supported
- **Direct Downloads** -- Download files from web links with several connections per file, pause, resume, retries, priorities, speed limits, a schedule and history
- **Download Tools** -- Search, sort, filter, select several at once, right-click for more actions, and drag in links or `.torrent` files
- **Dashboard** -- Current torrents and direct downloads, speed, free disk space and recent activity on one page
- **Batch Downloads** -- Paste or import a list of links, or find numbered files
- **Backend Buffer Optimization** -- Reduced stuttering and memory overhead during high-bitrate playback
- **Modern Svelte 5 Front-End** -- Clean, high-contrast dashboard optimized for real-time streaming management
- **Cross-Platform Setup** -- Windows NSIS Installer, Portable executable, and Linux AppImage/DEB/RPM packages

## New in 1.3.0

- Direct downloads from web links, with up to 64 connections per file (8 by default)
- Dashboard, Downloads, Batch, History and Settings pages
- Video.js 10 replaces Plyr, and TS, M2TS, FLV, AC3 and E-AC3 now play
- Finished torrents appear in the Dashboard and History with direct downloads
- The window opens sooner: torrents, search and the video player load after it
- Finished torrents no longer play the completion sound again at every start
- Fixed a crash when closing the app after running a torrent. The uTP peer protocol is now off, so the few peers that accept only uTP cannot connect
- Crash details are saved on your computer to help find problems, and are never uploaded

## Downloads & Releases

| Platform | Options |
|----------|---------|
| **Windows** | NSIS Installer (`.exe`) or Portable (`.exe`) |
| **Ubuntu** | AppImage, DEB, and RPM packages |
| **Linux** | AppImage, DEB, and RPM packages |

[View latest releases on GitHub](https://github.com/skonester/heapseed/releases/latest)

## Testing Playback

Test the previewing feature using free magnet links or `.torrent` files from the [WebTorrent Free Torrents](https://webtorrent.io/free-torrents) page. Sintel is a good first choice.

## Cloud Building (No Local Terminal Needed)

Generate the latest installers automatically using GitHub Actions. This publishes a public release:

1. Navigate to the **Actions** tab of the repository
2. Select **Cloud Build & Release** in the left sidebar
3. Click the **Run workflow** dropdown and select **Run workflow**
4. Keep the branch as `main`
5. Both platform builds finish, then all packages are uploaded to one regular release

## Local Development

### Prerequisites

- **Node.js** v24 or later (CI uses Node 24 LTS)
- **Windows:** x64 Windows 10 or later
- **Linux:** x64 with glibc 2.35 or later (for example Ubuntu 22.04+)
- Native dependencies use Node-API prebuilds, verified with `npm run test:electron`.

### Available Scripts

```bash
# Install dependencies
npm ci

# Verify the GPL codec libraries and cache their corresponding source
npm run codecs:prepare

# Run the app in development mode
npm start

# Build Windows installer and portable packages
npm run build

# Build a Linux AppImage
npm run build:linux

# Run backend tests with Node and with Electron's bundled Node
npm test
npm run test:electron
```

### Electron and GPL FFmpeg

HeapSeed pins Electron 45.3.2 and ships custom **GPL-2.0-or-later** FFmpeg
libraries for Windows x64 and Linux x64. Both are built from Electron's exact
Chromium FFmpeg revision, with H.264/AAC decoding enabled. Development startup
and packaging overwrite Electron's stock library with the verified GPL build.
An Electron version mismatch, unsupported architecture, or incorrect library
checksum stops the build.

Each package includes the corresponding FFmpeg source archive, GPL license,
manifest, notice, and complete build recipe under `resources/ffmpeg`. Application
source is licensed under GPL-3.0-only. See
[the upgrade and codec build notes](docs/electron-and-codecs.md) for rebuilding,
validation, and dependency audit details.

See [architecture.md](architecture.md) for how the app is put together.

## Credits and License

HeapSeed is licensed under [GPL-3.0-only](LICENSE).

The Dashboard, Downloads and History pages use interface code from
[N13 Download Manager](https://github.com/SOHAYB-N13/n13-download) by SOHAYB N13, under the MIT License. See
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for this and other included software.
