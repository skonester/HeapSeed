// Adapted from N13 Download Manager (https://github.com/SOHAYB-N13/n13-download), Copyright (c) 2026 SOHAYB N13, MIT License.
import { Utils } from './utils.js';
import { API } from './api.js';
import { I18N } from './i18n.js';
import { Components } from './components.js';

export const HistoryPage = {
  bind(app) {
    Utils.$qa("#historyFilterChips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        Utils.syncChipGroup("#historyFilterChips .chip", chip);
        app.state.hFilter = chip.dataset.hfilter;
        this.render(app);
      });
    });
    Utils.$id("historySearch").addEventListener("input", (e) => {
      app.state.hSearch = e.target.value.trim().toLowerCase();
      this.render(app);
    });
    Utils.$id("btnClearHistory").addEventListener("click", async () => {
      const ok = await Components.confirm({
        title: I18N.t("confirm.clear_history", "Clear history"),
        message: I18N.t("confirm.clear_history_msg", "Remove all history entries? Downloaded files are not affected."),
        okText: I18N.t("history.clear", "Clear history"), cancelText: I18N.t("confirm.keep", "Keep"), danger: true,
      });
      if (ok && (await API.clearHistory()).ok) Components.toast(I18N.t("toast.history_cleared", "History cleared"));
    });
  },

  statusClass(status) {
    if (status === "Complete") return "complete";
    if (status === "Cancelled") return "cancelled";
    return "failed";
  },

  async action(app, action, h) {
    if (action === "folder") await API.openFolder(h.task_id);
    else if (action === "file") await API.openFile(h.task_id);
    else if (action === "redownload") {
      if (!h.torrent) await app.addDownloads([h.url]);
      else if (app.state.torrentIds.has(h.torrent)) Components.toast("This torrent is still in Transfers.");
      else app.addInputs([h.url]);
    }
    else if (action === "remove") await API.removeHistoryEntry(h.task_id);
    else if (action === "copypath") {
      try {
        await navigator.clipboard.writeText(h.path);
        Components.toast(I18N.t("toast.copied", "Copied"), I18N.t("toast.copied_path", "File path copied to clipboard"));
      } catch {
        Components.toast(I18N.t("toast.copy_failed", "Copy failed"), I18N.t("toast.copy_failed_msg", "Clipboard is unavailable"), "error");
      }
    }
  },

  render(app) {
    if (app.state.page !== "history") return;
    const body = Utils.$id("historyBody");
    const empty = Utils.$id("historyEmpty");
    const table = Utils.$id("historyTable");
    this.renderStats(app);
    Utils.$id("btnClearHistory").disabled = !app.state.history.length;
    const q = app.state.hSearch;
    const hf = app.state.hFilter;
    let items = app.state.history;
    if (q) items = items.filter((h) => (h.name || "").toLowerCase().includes(q) || (h.url || "").toLowerCase().includes(q));
    if (hf !== "all") items = items.filter((h) => (h.status || "") === hf);

    if (!items.length) {
      table.hidden = true;
      empty.hidden = false;
      empty.replaceChildren(Components.emptyState({
        icon: "history",
        title: app.state.history.length ? I18N.t("empty.nothing_matches", "Nothing matches")
                                        : I18N.t("empty.no_history", "No history yet"),
        desc: app.state.history.length ? I18N.t("empty.nothing_matches_desc", "Try a different filter or search term.")
                                        : I18N.t("empty.no_history_desc", "Completed and failed downloads are listed here."),
      }));
      return;
    }
    empty.hidden = true;
    table.hidden = false;
    items = items.slice(0, 300);
    const button = (act, label, icon) =>
      `<button class="icon-btn btn-xs" data-hact="${act}" title="${label}" aria-label="${label}">${Utils.icon(icon, 13)}</button>`;
    body.innerHTML = items.map((h) => {
      const done = h.status === "Complete";
      const metaBits = [];
      if (h.duration >= 1) metaBits.push(Utils.formatDuration(h.duration));
      if (h.avg_speed) metaBits.push(`~${Utils.formatSpeed(h.avg_speed)}`);
      const meta = metaBits.length ? `<span class="h-meta">${metaBits.join(" · ")}</span>` : "";
      const dir = h.directory || "";
      // The folder name is what differs between rows; the full path stays in the tooltip.
      const folder = dir.split(/[\\/]+/).filter(Boolean).pop() || dir;
      return `
      <tr>
        <td class="h-date">${Utils.formatDateTime(h.finished)}</td>
        <td class="h-name">
          <span class="h-ico" data-type="${Utils.fileType(h.file_name)}">${Utils.fileIcon(h.file_name, 15)}</span>
          <span class="h-name-t" title="${Utils.escapeHtml(h.name || "")}">${Utils.escapeHtml(h.name || "")}</span>
        </td>
        <td class="h-size">${Utils.escapeHtml(h.size || "")}${meta}</td>
        <td class="h-cat"><span class="cat-pill">${Utils.escapeHtml(Utils.categoryLabel(h.category))}</span></td>
        <td class="h-status" title="${Utils.escapeHtml(h.error || "")}"><span class="badge badge-${this.statusClass(h.status)}"><i class="badge-dot"></i>${Utils.statusLabel(h.status || "Failed")}</span></td>
        <td class="h-dir">
          <span class="h-dir-t" title="${Utils.escapeHtml(dir)}">${Utils.escapeHtml(folder)}</span>
        </td>
        <td class="h-actions">
          ${done ? button("file", I18N.t("act.open_file", "Open file"), "external") + button("folder", I18N.t("act.open_folder", "Open folder"), "folderOpen") + button("copypath", I18N.t("act.copy_path", "Copy path"), "copy") : ""}
          ${button("redownload", I18N.t("act.redownload", "Redownload"), "retry")}
          ${button("remove", I18N.t("act.remove", "Remove"), "x")}
        </td>
      </tr>`;
    }).join("");

    Utils.$qa("[data-hact]", body).forEach((btn) =>
      btn.addEventListener("click", () => {
        const h = items[Array.from(body.children).indexOf(btn.closest("tr"))];
        if (h) this.action(app, btn.dataset.hact, h);
      }));
  },

  /** Totals over the whole history, counted here rather than asked from the downloader. */
  renderStats(app) {
    const box = Utils.$id("historyStats");
    const all = app.state.history;
    if (!all.length) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    const count = (status) => all.filter((h) => h.status === status).length;
    const sum = (key) => all.reduce((total, h) => total + (h[key] || 0), 0);
    const tally = (keyOf) => {
      const counts = new Map();
      all.forEach((h) => { const k = keyOf(h); if (k) counts.set(k, (counts.get(k) || 0) + 1); });
      return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8);
    };
    const fmtDur = (s) => {
      if (!s) return "0s";
      s = Math.round(s);
      const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
      return h ? I18N.fmt("fmt.duration", { h, m }) : I18N.fmt("fmt.duration_short", { m, s: sec });
    };
    const timed = all.filter((h) => h.duration > 0);
    const duration = timed.reduce((total, h) => total + h.duration, 0);
    const cards = [
      [I18N.t("analytics.downloads", "Downloads"), String(all.length)],
      [I18N.t("analytics.completed", "Completed"), String(count("Complete"))],
      [I18N.t("analytics.failed", "Failed"), String(count("Failed"))],
      [I18N.t("analytics.cancelled", "Cancelled"), String(count("Cancelled"))],
      [I18N.t("analytics.data", "Data"), Utils.formatSize(sum("size_bytes"))],
      [I18N.t("analytics.avg_speed", "Avg speed"), Utils.formatSpeed(duration ? timed.reduce((total, h) => total + h.size_bytes, 0) / duration : 0)],
      [I18N.t("analytics.time", "Time"), fmtDur(duration)],
    ];
    const pills = (list) => list.map(([k, v]) => `<span class="an-pill">${Utils.escapeHtml(k)} ${v}</span>`).join("");
    const cats = pills(tally((h) => h.category));
    const types = pills(tally((h) => (/\.([a-z0-9]{1,8})$/i.exec(h.file_name || "")?.[0] || "").toLowerCase()));
    box.innerHTML = `
      <div class="an-cards">${cards.map(([l, v]) =>
        `<div class="an-card"><div class="an-val">${Utils.escapeHtml(v)}</div><div class="an-lbl">${Utils.escapeHtml(l)}</div></div>`).join("")}</div>
      <div class="an-rows">
        ${cats ? `<div class="an-row"><span class="an-lbl">${I18N.t("analytics.categories", "Categories")}</span><div class="an-pills">${cats}</div></div>` : ""}
        ${types ? `<div class="an-row"><span class="an-lbl">${I18N.t("analytics.types", "Types")}</span><div class="an-pills">${types}</div></div>` : ""}
      </div>`;
  },
};
