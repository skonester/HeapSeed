// Adapted from N13 Download Manager (https://github.com/SOHAYB-N13/n13-download), Copyright (c) 2026 SOHAYB N13, MIT License.
import { Utils } from './utils.js';
import { I18N } from './i18n.js';
import { Components } from './components.js';
import { DownloadsView } from './downloads-view.js';

export const Dashboard = {
  renderLists(app) {
    if (app.state.page !== "dashboard") return;
    // Torrents are listed with the direct downloads; both are downloads to the user.
    const active = [...DownloadsView.taskArray(app), ...app.state.torrents]
      .filter((t) => ["Downloading", "Paused", "Queued"].includes(t.state))
      .sort((a, b) => (b.created_at || 0) - (a.created_at || 0));

    const body = Utils.$q("#dashActive .panel-body");
    const sig = active.length ? active.slice(0, 5).map((t) => t.id).join("|") : "empty";
    if (body.dataset.sig === sig) {
      active.slice(0, 5).forEach((t, i) => this.updateMiniRow(body.children[i], t));
    } else if (!active.length) {
      body.replaceChildren(Components.emptyState({
        icon: "bolt",
        title: I18N.t("dash.all_quiet", "All quiet"),
        desc: I18N.t("dash.all_quiet_desc", "Active downloads will show up here in real time."),
        actionLabel: I18N.t("title.new_download", "New download"),
        onAction: () => app.openNewDownload(),
      }));
    } else {
      body.replaceChildren(...active.slice(0, 5).map((t) => this.miniRow(app, t)));
    }
    body.dataset.sig = sig;
    Utils.$id("dashActiveCount").textContent = active.length || "";
  },

  renderRecent(app) {
    const rbody = Utils.$q("#dashRecent .panel-body");
    const recent = app.state.history.slice(0, 6);
    if (!recent.length) {
      rbody.replaceChildren(Components.emptyState({
        icon: "history", title: I18N.t("dash.no_history", "No history yet"),
        desc: I18N.t("dash.no_history_desc", "Finished downloads appear here."),
      }));
      return;
    }
    rbody.replaceChildren(...recent.map((h) => {
      const row = document.createElement("div");
      row.className = "mini-row";
      const ok = h.status === "Complete";
      row.innerHTML = `
        <span class="mini-ico" data-type="${Utils.fileType(h.file_name)}">${Utils.fileIcon(h.file_name, 16)}</span>
        <div class="mini-main">
          <span class="mini-name" title="${Utils.escapeHtml(h.name)}">${Utils.escapeHtml(h.name)}</span>
          <span class="mini-sub">${Utils.escapeHtml(h.size || "")} · ${Utils.formatDateTime(h.finished)}</span>
        </div>
        <span class="mini-status ${ok ? "ok" : "bad"}" title="${Utils.escapeHtml(Utils.statusLabel(h.status))}">${Utils.icon(ok ? "check" : "x", 13)}</span>`;
      row.addEventListener("click", () => app.navigate("history"));
      return row;
    }));
  },

  miniRow(app, t) {
    const row = document.createElement("div");
    row.className = "mini-row";
    const type = t.icon || Utils.fileType(Utils.fileName(t));
    row.innerHTML = `
      <span class="mini-ico" data-type="${type}">${Utils.icon(type, 16)}</span>
      <div class="mini-main">
        <span class="mini-name"></span>
        <span class="mini-progress"><span class="mini-fill"></span></span>
      </div>
      <span class="mini-speed"></span>`;
    this.updateMiniRow(row, t);
    row.addEventListener("click", () => {
      if (t.torrent) { app.navigate("transfers"); return; }
      app.state.highlightId = t.id;
      app.state.listSig = "";
      app.navigate("downloads");
    });
    return row;
  },

  updateMiniRow(row, t) {
    const pct = t.total > 0 ? Utils.clamp((t.completed / t.total) * 100, 0, 100) : 0;
    const name = row.querySelector(".mini-name");
    name.textContent = name.title = Utils.fileName(t);
    const fill = row.querySelector(".mini-fill");
    fill.className = `mini-fill p-${Utils.statusClass(t.state)}`;
    fill.style.width = pct + "%";
    row.querySelector(".mini-speed").textContent = t.state === "Downloading" ? Utils.formatSpeed(t.speed_bps) : Utils.statusLabel(t.state);
  },
};
