// src/preload.js
const { contextBridge, ipcRenderer, webUtils } = require('electron');

/** Listen for a message from the app; the returned function stops listening. */
const listen = (channel) => (cb) => {
  const listener = (e, value) => cb(value);
  ipcRenderer.on(channel, listener);
  return () => { ipcRenderer.removeListener(channel, listener); };
};

contextBridge.exposeInMainWorld('api', {
  // --- SEARCH ENGINE SUPPORT ---
  // We use invoke here because searching is an asynchronous request-response pattern
  searchTorrents: (query, category) => ipcRenderer.invoke('search-torrents', query, category),

  // --- EXISTING METHODS ---
  addTorrent: (uri) => ipcRenderer.send('add-torrent', uri),
  openTorrentFiles: (files) => ipcRenderer.send('open-torrent-files', files.map((file) => webUtils.getPathForFile(file))),
  openDownloadsFolder: () => ipcRenderer.send('open-downloads-folder'),
  minimize: () => ipcRenderer.send('minimize:main-window'),
  maximize: () => ipcRenderer.send('maximize:main-window'),
  closeWindow: () => ipcRenderer.send('close:main-window'),
  showAppOptions: (coords) => ipcRenderer.send('show-app-options', coords),
  showTorrentOptions: (torrentData, coords) => ipcRenderer.send('show-torrent-options', torrentData, coords),
  openTorrent: (torrentData) => ipcRenderer.send('open-torrent', torrentData),
  openExternal: (infoHash) => ipcRenderer.invoke('video:open-external', infoHash),
  setAppearance: (appearance) => ipcRenderer.send('set-appearance', appearance),

  // --- SETTINGS ---
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  pickFolder: () => ipcRenderer.invoke('settings:pick-folder'),
  registerDefaultHandler: () => ipcRenderer.invoke('handler:register'),

  // --- FILE CHOICE & REMOVAL ---
  selectFiles: (infoHash, selected) => ipcRenderer.invoke('torrent:select', infoHash, selected),
  cancelPick: (infoHash) => ipcRenderer.invoke('torrent:cancel-pick', infoHash),
  removeTorrents: (infoHashes, options) => ipcRenderer.invoke('torrent:remove', infoHashes, options),

  // --- DIRECT DOWNLOADS ---
  // Every call resolves to { ok, value } or { ok: false, error }
  downloads: Object.fromEntries(
    ['add', 'list', 'pause', 'resume', 'start', 'cancel', 'move', 'rename', 'priority', 'limit', 'stats', 'pause-all', 'resume-all', 'clear-finished', 'remove', 'open', 'show']
      .map((name) => [name, (...args) => ipcRenderer.invoke(`downloads:${name}`, ...args)])
  ),
  history: Object.fromEntries(
    ['list', 'remove', 'clear'].map((name) => [name, (...args) => ipcRenderer.invoke(`history:${name}`, ...args)])
  ),
  batch: Object.fromEntries(
    ['parse', 'import', 'scan', 'cancel-scan'].map((name) => [name, (...args) => ipcRenderer.invoke(`batch:${name}`, ...args)])
  ),
  onDownloads: listen('downloads:update'),
  onHistory: listen('history:update'),
  onScanProgress: listen('batch:progress'),
  onClipboardLink: (cb) => ipcRenderer.on('clipboard-link', () => cb()),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),

  readClipboard: () => ipcRenderer.invoke('clipboard:read-text'),

  // --- EVENT LISTENERS ---
  onPlatform: (cb) => ipcRenderer.on('platform', (e, osPlatform, isDarkMode, appearance) => cb({ osPlatform, isDarkMode, appearance })),
  onStartStream: (cb) => ipcRenderer.on('start-stream', (e, stream) => cb(stream)),
  onUpdateTorrents: (cb) => ipcRenderer.on('update-torrents', (e, data) => cb(data)),
  onRemoveTorrent: (cb) => ipcRenderer.on('remove-torrent', (e, infoHash) => cb(infoHash)),
  onAddingTorrent: (cb) => ipcRenderer.on('adding-torrent', cb),
  onOptionsClosed: (cb) => ipcRenderer.on('options-menu-closed', cb),
  onTorrentError: (cb) => ipcRenderer.on('torrent-error', (e, infoHash, error) => cb({ infoHash, error })),
  onPauseTorrent: (cb) => ipcRenderer.on('pause-torrent', (e, infoHash) => cb(infoHash)),
  onResumeTorrent: (cb) => ipcRenderer.on('resume-torrent', (e, infoHash) => cb(infoHash)),
  onTorrentDone: (cb) => ipcRenderer.on('torrent-done', (e, infoHash, length) => cb({ infoHash, length })),
  onSettings: listen('settings'),
  onOpenSettings: (cb) => ipcRenderer.on('open-settings', () => cb()),
  onPickFiles: (cb) => ipcRenderer.on('pick-files', (e, payload) => cb(payload)),
  onConfirmRemove: (cb) => ipcRenderer.on('confirm-remove', (e, torrents) => cb(torrents))
});
