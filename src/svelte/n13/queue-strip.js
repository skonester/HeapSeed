// Adapted from N13 Download Manager (https://github.com/SOHAYB-N13/n13-download), Copyright (c) 2026 SOHAYB N13, MIT License.
import { Utils } from './utils.js';
import { API } from './api.js';
import { I18N } from './i18n.js';
import { Components } from './components.js';
import { DownloadsView } from './downloads-view.js';

export const DownloadsQueue = {
  renderQueueStrip(app) {
    DownloadsView.syncEmptyChrome(app);
    const all = DownloadsView.taskArray(app);
    const failed = all.filter((t) => ["Failed", "Cancelled", "Stopped"].includes(t.state));

    const limit = (app.state.settings && app.state.settings.max_speed_bps) || 0;
    const limitBtn = Utils.$id("qsLimitBtn");
    if (limitBtn) {
      limitBtn.textContent = limit > 0 ? Utils.formatSpeed(limit) : I18N.t("dlg.unlimited", "Unlimited");
      limitBtn.classList.toggle("warn", limit > 0);
    }

    const sched = app.state.settings || {};
    const schedBtn = Utils.$id("qsSchedBtn");
    if (schedBtn) {
      const on = !!sched.scheduler_enabled;
      const label = app._scheduleLabel(sched);
      // The row keeps its static label; only the value line is rewritten.
      const schedValue = Utils.$id("qsSchedValue");
      if (schedValue) schedValue.textContent = label;
      else schedBtn.textContent = label;
      schedBtn.classList.toggle("good", on);
    }

    // The queue-gate banner is driven entirely by the runtime state too.  A
    // paused queue must never be invisible: nothing starting with no
    // explanation reads as a hung app.
    const strip = Utils.$id("queueStrip");
    if (strip) strip.classList.toggle("paused", !!app.state.queuePaused);
    const pausedBanner = Utils.$id("qsQueuePausedBanner");
    if (pausedBanner) pausedBanner.hidden = !app.state.queuePaused;

    const retryBtn = Utils.$id("qsRetryFailed");
    if (retryBtn) {
      retryBtn.hidden = failed.length === 0;
      const lbl = Utils.$id("qsRetryLabel");
      if (lbl) lbl.textContent = `${I18N.t("queue.retry_failed", "Retry failed")} (${failed.length})`;
    }

    if (strip) strip.hidden = DownloadsView.taskArray(app).length === 0;
  },

  /** Quick global bandwidth-cap editor driven from the queue strip. */
  async editGlobalLimit(app) {
    const current = (app.state.settings && app.state.settings.max_speed_bps) || 0;
    const bps = await Components.speedLimitDialog(current, I18N.t("queue.speed_limit", "Global limit"));
    if (bps === null) return;
    try {
      await API.updateSettings({ max_speed_bps: bps });
      app.state.settings = { ...(app.state.settings || {}), max_speed_bps: bps };
      app._renderQueueStrip();
      Components.toast(
        I18N.t("toast.speed_limit_set", "Speed limit updated"),
        bps > 0 ? Utils.formatSpeed(bps) : I18N.t("dlg.unlimited", "Unlimited"),
        "success", 2400);
    } catch (e) {
      API.logJs("global limit: " + String(e));
    }
  },

  /** Label for the current schedule, shared by the queue strip and toasts. */
  scheduleLabel(app, s = app.state.settings || {}) {
    if (!s.scheduler_enabled) return I18N.t("queue.off", "Off");
    const start = s.schedule_start_time || "";
    const stop = s.schedule_stop_time || "";
    // End time is optional — without it the window runs from the start time
    // onwards (days selection still applies).
    const win = (start && stop) ? `${start}–${stop}`
      : start ? I18N.fmt("queue.from_time", { t: start }, `from ${start}`)
      : I18N.t("queue.on", "On");
    const days = Array.isArray(s.schedule_days) ? s.schedule_days : [];
    // Only mention days when they actually narrow the window.
    return days.length ? `${win} · ${days.length}/7` : win;
  },

  /** Quick scheduler editor driven from the queue strip (never leaves the page). */
  async editScheduler(app) {
    const s = app.state.settings || {};
    const res = await Components.schedulerDialog(s);
    if (res === null) return;   // cancelled or closed — discard everything
    try {
      await API.updateSettings({
        scheduler_enabled: res.enabled,
        schedule_start_time: res.start,
        schedule_stop_time: res.stop,
        schedule_days: res.days,
      });
      app.state.settings = {
        ...s,
        scheduler_enabled: res.enabled,
        schedule_start_time: res.start,
        schedule_stop_time: res.stop,
        schedule_days: res.days,
      };
      app._renderQueueStrip();
      Components.toast(
        I18N.t("toast.scheduler_set", "Scheduler updated"),
        app._scheduleLabel(),
        "success", 2400);
    } catch (e) {
      API.logJs("scheduler: " + String(e));
    }
  },

};
