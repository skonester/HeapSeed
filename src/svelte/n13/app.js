// Adapted from N13 Download Manager (https://github.com/SOHAYB-N13/n13-download), Copyright (c) 2026 SOHAYB N13, MIT License.
import { Utils } from './utils.js';
import { API, connectApi, toN13Settings } from './api.js';
import { Components, connectToast } from './components.js';
import { DownloadsView } from './downloads-view.js';
import { DownloadsActions } from './downloads-actions.js';
import { DownloadsSelection } from './selection.js';
import { DownloadsQueue } from './queue-strip.js';
import { RuntimeStatus } from './runtime-status.js';
import { Dashboard } from './dashboard.js';
import { HistoryPage } from './history.js';
import { classify, findLinks } from '../../downloads/inputs.js';

const STATES = {
  downloading: "Downloading", queued: "Queued", retrying: "Queued", paused: "Paused",
  completed: "Complete", failed: "Failed", cancelled: "Cancelled",
};
const TORRENT_ICONS = { video: "video", audio: "audio", program: "app", archive: "archive" };
const STATS_MS = 4000;

function hostOf(url) {
  try { return new URL(url).host; } catch { return ""; }
}

/** A download from HeapSeed's queue in the form N13's code reads. */
function toTask(d) {
  const seconds = d.activeMs / 1000;
  return {
    id: d.id, url: d.url, label: d.name, filename: d.name, directory: d.dir || "", path: d.file || "",
    state: STATES[d.status], completed: d.received, total: d.total || 0, speed_bps: d.speed, eta_seconds: d.eta || null,
    error: d.status === "retrying" ? `${d.error} Trying again at ${new Date(d.retryAt).toLocaleTimeString()}.` : d.error || "",
    category: d.category || "Other", created_at: d.addedAt / 1000, queue_index: d.index, queue_position: d.position,
    priority: d.priority, speed_limit_bps: d.speedLimit, connections: d.connections, retry_count: d.tries,
    server: hostOf(d.url), content_type: d.contentType, supports_range: d.resumable,
    average_speed: seconds >= 1 ? d.received / seconds : 0, active_ms: d.activeMs,
  };
}

function toHistoryItem(h) {
  const bytes = (h.status === "completed" ? h.size : h.received) || 0;
  const duration = (h.activeMs || 0) / 1000;
  return {
    task_id: h.id, url: h.url, name: h.name, torrent: h.infoHash || "", file_name: h.mainFile || h.name, path: h.file || "", directory: h.dir || String(h.file || "").replace(/[\\/][^\\/]*$/, ""),
    size_bytes: bytes, size: Utils.formatSize(bytes), status: STATES[h.status], error: h.error,
    category: h.category || "Other", finished: new Date(h.finishedAt).toISOString(), finished_ms: h.finishedAt,
    duration, avg_speed: duration >= 1 ? bytes / duration : 0,
  };
}

let host = {};

/**
 * The object N13's modules are written against. It holds what they show and forwards their calls,
 * the way N13's own app.js does. HeapSeed's App.svelte feeds it through the set* functions.
 */
export const App = {
  state: {
    page: "", downloads: {}, torrents: [], torrentIds: new Set(), history: [], settings: {}, queuePaused: false,
    filter: "all", catFilter: "all", sortKey: "newest", sortDir: -1, search: "", hFilter: "all", hSearch: "",
    highlightId: null, listSig: null, selectedIds: new Set(), selAnchor: null,
  },
  peers: 0,

  /** @param {{ showToast, addDownloads, addInputs, addTorrentFiles, openAddModal, setview }} functions from App.svelte */
  connect(functions) {
    host = functions;
    connectApi(functions);
    connectToast(functions.showToast);
    this.rowCallbacks = DownloadsActions.rowCallbacks(this);
  },

  // ── Fed by App.svelte ─────────────────────────────────────────────
  setPage(page) {
    this.state.page = page;
    clearInterval(this.statsTimer);
    if (page === "downloads") this._refreshDownloads();
    else if (page === "history") HistoryPage.render(this);
    else if (page === "dashboard") {
      Dashboard.renderLists(this);
      Dashboard.renderRecent(this);
      this._loadStats();
      this.statsTimer = setInterval(() => this._loadStats(), STATS_MS);
    }
  },

  setDownloads({ tasks, queuePaused }) {
    this.state.downloads = Object.fromEntries(tasks.map((d) => [d.id, toTask(d)]));
    this.state.queuePaused = Boolean(queuePaused);
    if (this.state.page === "downloads") this._refreshDownloads();
    this._refreshDashboard();
  },

  setTorrents(torrents) {
    this.peers = torrents.reduce((sum, t) => sum + (Number(t.numPeers) || 0), 0);
    this.state.torrentIds = new Set(torrents.map((t) => t.infoHash));
    // Finished torrents are in the history; one with a problem stays listed so it is counted as failed.
    this.state.torrents = torrents.filter((t) => !t.done || t.error).map((t) => ({
      id: t.infoHash, torrent: true, label: t.name || "Fetching details", icon: TORRENT_ICONS[t.fileType],
      state: t.error ? "Failed" : t.paused ? "Paused" : t.pickPending ? "Queued" : "Downloading",
      completed: (Number(t.progress) || 0) * (Number(t.length) || 0), total: Number(t.length) || 0, speed_bps: Number(t.downloadSpeed) || 0,
    }));
    this._refreshDashboard();
  },

  setHistory(entries) {
    this.state.history = entries.map(toHistoryItem);
    HistoryPage.render(this);
    if (this.state.page === "dashboard") { Dashboard.renderRecent(this); this._paintStats(); }
  },

  setSettings(settings) {
    this.state.settings = toN13Settings(settings);
    if (this.state.page === "downloads") this._renderQueueStrip();
  },

  themeChanged() { this._spark?.redraw(); },

  _refreshDownloads() {
    this._renderDownloads();
    DownloadsView.updateCounts(this);
  },

  _refreshDashboard() {
    if (this.state.page !== "dashboard") return;
    Dashboard.renderLists(this);
    RuntimeStatus.renderLiveSpeed(this);
    this._paintStats();
  },

  async _loadStats() {
    this.systemStats = await API.getStats();
    if (this.state.page === "dashboard") this._paintStats();
  },

  _paintStats() {
    if (!this.systemStats) return;
    const { startedAt, sessionBytes, disk } = this.systemStats;
    const all = [...DownloadsView.taskArray(this), ...this.state.torrents];
    const count = (state) => all.filter((t) => t.state === state).length;
    const used = disk ? disk.total - disk.free : 0;
    RuntimeStatus.renderStats(this, {
      running: count("Downloading"), queued: count("Queued"), failed: count("Failed"),
      completed: this.state.history.filter((h) => h.status === "Complete" && h.finished_ms >= startedAt).length,
      connections: all.reduce((sum, t) => sum + (t.connections || 0), 0) + this.peers,
    }, {
      session_downloaded_display: Utils.formatSize(sessionBytes),
      disk_total: disk?.total, disk_total_display: Utils.formatSize(disk?.total), disk_free_display: Utils.formatSize(disk?.free),
      disk_used_display: Utils.formatSize(used), disk_percent: disk ? (used / disk.total) * 100 : 0,
    });
  },

  // ── Used by N13's modules ─────────────────────────────────────────
  _selectedTasks() { return DownloadsSelection.selectedTasks(this); },
  _onRowSelect(id, e) { DownloadsSelection.onRowSelect(this, id, e); },
  _syncSelection() { DownloadsSelection.syncSelection(this); },
  _clearSelection() { DownloadsSelection.clearSelection(this); },
  _bulkSelectAll(on) { DownloadsSelection.bulkSelectAll(this, on); },
  _bulkRun(kind) { DownloadsSelection.bulkRun(this, kind); },
  _bulkClear(kind) { DownloadsSelection.bulkClear(this, kind); },
  _actionTargetIds(id) { return DownloadsSelection.actionTargetIds(this, id); },
  _asIds(x) { return DownloadsSelection.asIds(this, x); },
  _forEachId(ids, fn) { return DownloadsSelection.forEachId(this, ids, fn); },

  renameTask(id) { return DownloadsActions.renameTask(this, id); },
  openSpeedLimit(id) { return DownloadsActions.openSpeedLimit(this, id); },
  showProperties(x) { DownloadsActions.showProperties(this, x); },
  openPriority(x) { return DownloadsActions.openPriority(this, x); },
  _ensureQueueOrder() { DownloadsActions.ensureQueueOrder(this); },
  _pauseQueue() { return DownloadsActions.pauseQueue(this); },
  _resumeQueue() { return DownloadsActions.resumeQueue(this); },

  _filteredTasks() { return DownloadsView.filteredTasks(this); },
  _renderDownloads(structureChanged = false) { DownloadsView.renderDownloads(this, structureChanged); },
  _setCatFilter(cat) { DownloadsView.setCatFilter(this, cat); },
  _updateRow(task) { DownloadsView.updateRow(this, task); },
  _elapsedFor(task) { return task.active_ms; },

  _renderQueueStrip() { DownloadsQueue.renderQueueStrip(this); },
  _editGlobalLimit() { return DownloadsQueue.editGlobalLimit(this); },
  _scheduleLabel(s) { return DownloadsQueue.scheduleLabel(this, s); },
  _editScheduler() { return DownloadsQueue.editScheduler(this); },

  navigate(page) { host.setview(page); },
  /** Where the current downloads are: torrents have their own page. */
  showActive() {
    const direct = DownloadsView.taskArray(this).some((t) => ["Downloading", "Paused", "Queued"].includes(t.state));
    host.setview(!direct && this.state.torrents.length ? "transfers" : "downloads");
  },
  openNewDownload() { host.openAddModal(); },
  // The Add dialog fills in the link on the clipboard by itself
  pasteFromClipboard() { host.openAddModal(); },
  addInputs(values) { host.addInputs(values); },
  addDownloads(urls) { return host.addDownloads(urls); },
  searchBox() { return Utils.$id({ downloads: "globalSearch", history: "historySearch" }[this.state.page] || ""); },

  /** Links in whatever was dropped on the window. Dropped .torrent files are opened straight away. */
  async _extractDroppedUrls(dt) {
    const text = [dt.getData("text/uri-list"), dt.getData("text/plain")].map((t) => (t || "").trim()).find(Boolean) || "";
    const files = Array.from(dt.files || []);
    const torrents = files.filter((f) => /\.torrent$/i.test(f.name));
    if (torrents.length) host.addTorrentFiles(torrents);
    const extract = (value) => [...value.split(/\s+/).filter((word) => classify(word) === "torrent" && !/^http/i.test(word)), ...findLinks(value)];
    let urls = extract(text);
    // Local text files containing links (e.g. a .txt/.csv/.url dropped from Explorer).
    const list = files.find((f) => /\.(txt|csv|list|url)$/i.test(f.name));
    if (!urls.length && list) urls = extract(await list.text());
    if (!urls.length && !torrents.length) Components.toast("There is no link in what you dropped.");
    return [...new Set(urls)];
  },
};
