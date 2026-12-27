// Adapted from N13 Download Manager (https://github.com/SOHAYB-N13/n13-download), Copyright (c) 2026 SOHAYB N13, MIT License.
import { Utils } from './utils.js';
import { I18N } from './i18n.js';
import { Components } from './components.js';

export const RuntimeStatus = {

  /**
   * Combined throughput of everything currently transferring.
   *
   * Derived from the live task snapshots the event loop already receives
   * (~5 Hz), not from the 2 s statistics poll.
   */
  liveTotalSpeed(app) {
    let total = 0;
    const tasks = app.state.downloads || {};
    for (const id in tasks) {
      const t = tasks[id];
      if (t && t.state === "Downloading") total += t.speed_bps || 0;
    }
    for (const t of app.state.torrents) total += t.speed_bps;
    return total;
  },

  renderLiveSpeed(app) {
    const total = this.liveTotalSpeed(app);
    const set = (id, val) => {
      const el = Utils.$id(id);
      if (el && el.textContent !== String(val)) el.textContent = val;
    };
    set("stSpeed", Utils.formatSpeed(total));
    this.updateSpeedMeters(app, total, total > 0 ? "live" : (app.state.queuePaused ? "paused" : "idle"));
  },

  /**
   * Map an absolute real throughput (bytes/sec) to the visual ratio in [0, 1].
   *
   * Log scaling across 64 KB/s .. 256 MB/s preserves clearly visible
   * differences between very low, low, medium, high and very high transfers.
   * It intentionally ignores the session peak and speed limit so a new peak
   * never makes different real speeds look the same.
   */
  speedToRatio(bps) {
    const value = Math.max(0, Number(bps) || 0);
    if (value <= 0) return 0;
    const floor = 64 * 1024;
    const ceiling = 256 * 1024 * 1024;
    return Math.max(0, Math.min(1, Math.log1p(value / floor) / Math.log1p(ceiling / floor)));
  },

  /**
   * Paint the data-flow visualization from the live throughput value.
   *
   * The engine's per-task `speed_bps` (summed by liveTotalSpeed) is the only
   * input.  Each meter smooths/accelerates the mapped ratio internally so
   * speed bursts and drops feel alive without flicker or fake values.
   */
  updateSpeedMeters(app, bps, state) {
    const current = Math.max(0, Number(bps) || 0);
    const ratio = this.speedToRatio(current);
    this._paintSpeedFlow(app, "_spark", "dashSpeedFlow", ratio, state, current);
  },

  _paintSpeedFlow(app, key, id, ratio, state, bps) {
    let meter = app[key];
    if (!meter || typeof meter.set !== "function") {
      const el = Utils.$id(id);
      if (!el) return;
      meter = Components.speedMeter(el);
      app[key] = meter;
    }
    meter.set(ratio, state, bps);
  },

  renderStats(app, stats, sys) {
    app._lastSysStats = sys || {};
    const today = app.state.history.filter((h) => Utils.isToday(h.finished));
    const todayBytes = today.reduce((s, h) => s + (h.size_bytes || 0), 0);
    const set = (id, val) => { const el = Utils.$id(id); if (el && el.textContent !== String(val)) el.textContent = val; };

    if (!app._statsAnimated) {
      app._statsAnimated = true;
      Components.countUp(Utils.$id("stToday"), today.length);
      Components.countUp(Utils.$id("stActive"), stats.running || 0);
      Components.countUp(Utils.$id("stDone"), stats.completed || 0);
      Components.countUp(Utils.$id("stFailed"), stats.failed || 0);
    } else {
      set("stToday", today.length);
      set("stActive", stats.running || 0);
      set("stDone", stats.completed || 0);
      set("stFailed", stats.failed || 0);
    }
    set("stTodaySub", I18N.fmt("fmt.downloaded", { size: Utils.formatSize(todayBytes) }));
    set("stActiveSub", I18N.fmt("fmt.in_queue", { n: stats.queued || 0 }));
    // Combined speed comes from the live task snapshots rather than the polled
    // total, so it matches the per-row numbers instead of trailing them.
    set("stSpeed", Utils.formatSpeed(this.liveTotalSpeed(app)));
    set("stSpeedPeak", I18N.fmt("fmt.connections_live", { n: stats.connections, s: stats.connections === 1 ? "" : "s" }));
    set("stNetwork", sys.session_downloaded_display || "0 B");
    // A missing/unreachable download folder now reports "unknown" instead of
    // zero, so "0 B free" is never shown for a disk we could not query.
    set("stDisk", sys.disk_total ? sys.disk_free_display : I18N.t("fmt.unknown", "-"));
    set("stDiskSub", sys.disk_total ? I18N.fmt("fmt.of_used", { used: sys.disk_used_display, total: sys.disk_total_display }) : "");

    const ring = Utils.$id("diskRing");
    if (ring && sys.disk_total) {
      const pct = Utils.clamp(sys.disk_percent || 0, 0, 100);
      ring.style.setProperty("--p", pct);
      ring.classList.toggle("warn", pct > 90);
    }
  },

};
