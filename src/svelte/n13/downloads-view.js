// Adapted from N13 Download Manager (https://github.com/SOHAYB-N13/n13-download), Copyright (c) 2026 SOHAYB N13, MIT License.
import { Utils } from './utils.js';
import { I18N } from './i18n.js';
import { Components } from './components.js';
import { DownloadsSelection } from './selection.js';

export const DownloadsView = {
  /** Display order for the category filter; the names come from src/downloads/categories.js. */
  CAT_ORDER: ["Video", "Audio", "Images", "Documents", "Archives", "Programs", "Other"],

  taskArray(app) { return Object.values(app.state.downloads); },

  /**
   * Hide chrome that only operates on list rows while the app-wide list is
   * genuinely empty.
   *
   * This is deliberately based on the *whole* download set, never on the
   * active filter/search.  A filter that hides every row while
   * downloads still exist must keep its own controls visible, otherwise the
   * user cannot undo the filter.  The stats strip is part of the same rule:
   * with no downloads there is nothing for it to count, but its settings stay
   * reachable from Settings.
   */
  syncEmptyChrome(app) {
    const empty = this.taskArray(app).length === 0;
    const page = Utils.$id("page-downloads");
    if (page) page.classList.toggle("is-empty", empty);
    const toolbar = Utils.$q("#page-downloads .dl-filters");
    if (toolbar) toolbar.hidden = empty;
    const strip = Utils.$id("queueStrip");
    if (strip) strip.hidden = empty;
  },

  filteredTasks(app) {
    const { filter, search, sortKey, sortDir } = app.state;
    let list = this.taskArray(app);

    if (filter !== "all") {
      const map = {
        active: ["Downloading", "Analyzing", "Starting", "Merging", "Verifying", "Stopping"],
        queued: ["Queued"],
        paused: ["Paused"],
        completed: ["Complete"],
        failed: ["Failed", "Cancelled", "Stopped"],
      };
      const states = map[filter] || [];
      list = list.filter((t) => states.includes(t.state));
    }

    if (search) {
      list = list.filter((t) =>
        Utils.fileName(t).toLowerCase().includes(search) ||
        (t.url || "").toLowerCase().includes(search) ||
        Utils.hostOf(t.url).includes(search));
    }

    if (app.state.catFilter !== "all") {
      list = list.filter((t) => (t.category || "Other") === app.state.catFilter);
    }

    const key = {
      newest: (t) => t.created_at || 0,
      name: (t) => Utils.fileName(t).toLowerCase(),
      size: (t) => t.total || 0,
      progress: (t) => (t.total > 0 ? t.completed / t.total : 0),
      speed: (t) => t.speed_bps || 0,
      status: (t) => t.state,
      // Effective start order first — what the scheduler will really do — with
      // the manual position as a tiebreak for everything that is not waiting.
      // Sorting by `queue_index` alone was the lie: once priorities differ it
      // is not the order anything starts in.  See docs/QUEUE.md §2.
      queue: (t) => [
        t.queue_position > 0 ? t.queue_position : Number.MAX_SAFE_INTEGER,
        t.queue_index >= 0 ? t.queue_index : Number.MAX_SAFE_INTEGER,
      ],
    }[sortKey] || ((t) => t.created_at || 0);

    list = [...list].sort((a, b) => this.compareKeys(key(a), key(b)) * sortDir);
    return list;
  },

  /**
   * Compare two sort keys, which may be scalars or tuples.
   *
   * Tuple keys compare element by element so a secondary key can break a tie
   * without collapsing into a string comparison (`[10, 0] < [9, 0]` would be
   * true as strings and wrong as numbers).
   */
  compareKeys(a, b) {
    const aa = Array.isArray(a) ? a : [a];
    const bb = Array.isArray(b) ? b : [b];
    const n = Math.max(aa.length, bb.length);
    for (let i = 0; i < n; i++) {
      const x = aa[i];
      const y = bb[i];
      if (x < y) return -1;
      if (x > y) return 1;
    }
    return 0;
  },

  renderDownloads(app, structureChanged = false) {
    if (app.state.page !== "downloads" && !structureChanged) return;
    this.syncEmptyChrome(app);
    const listEl = Utils.$id("downloadList");
    const headEl = Utils.$id("downloadHead");
    const emptyEl = Utils.$id("downloadsEmpty");
    const tasks = this.filteredTasks(app);
    const sig = tasks.map((t) => t.id).join("|")
      + "::" + app.state.filter + app.state.sortKey + app.state.sortDir
      + app.state.search + "::" + app.state.catFilter;

    if (sig === app.state.listSig && !structureChanged) {
      tasks.forEach((t) => app._updateRow(t));
      // Task states may have changed, which changes the available actions.
      if (app.state.selectedIds.size) DownloadsSelection.syncBulkBar(app);
      return;
    }
    app.state.listSig = sig;
    this.updateCounts(app);

    if (!this.taskArray(app).length) {
      headEl.hidden = true;
      listEl.innerHTML = "";
      app._clearSelection();
      const opts = {
        icon: "download",
        title: I18N.t("empty.no_downloads", "No downloads yet"),
        desc: "Paste a link or drop it anywhere to start your first download. Torrents stay in Transfers.",
        actions: [
          { label: "Add a link", icon: "plus", primary: true, onClick: () => app.openNewDownload() },
          { label: "Batch download", icon: "batch", onClick: () => app.navigate("batch") },
        ],
      };
      emptyEl.replaceChildren(Components.emptyState(opts));
      emptyEl.hidden = false;
      return;
    }

    if (!tasks.length) {
      headEl.hidden = true;
      listEl.innerHTML = "";
      app._clearSelection();
      const reason = this.emptyReason(app.state);
      // "Nothing matches" must always come with the way out.  Whatever is
      // hiding the rows — the status chip, the category chip or the search
      // box — the one action offered is the one that undoes *all* of them,
      // so a user can never be left staring at an empty list with no exit.
      emptyEl.replaceChildren(Components.emptyState({
        icon: "search",
        title: I18N.t("empty.nothing_matches", "Nothing matches"),
        desc: reason.categoryOnly
          ? I18N.t("empty.nothing_in_category", "No downloads in this category yet.")
          : I18N.t("empty.nothing_matches_desc", "Try a different filter or search term."),
        actions: reason.resettable
          ? [{
            label: reason.categoryOnly
              ? I18N.t("cat.show_all", "Show all categories")
              : I18N.t("empty.show_all", "Show all downloads"),
            icon: "list",
            primary: true,
            onClick: () => this.resetListFilters(app),
          }]
          : undefined,
      }));
      emptyEl.hidden = false;
      return;
    }

    emptyEl.hidden = true;
    headEl.hidden = false;
    const frag = document.createDocumentFragment();
    tasks.forEach((t) => frag.appendChild(Components.renderRow(t, app.rowCallbacks, app._elapsedFor(t))));
    listEl.replaceChildren(frag);
    app._syncSelection();

    if (app.state.highlightId) {
      const row = listEl.querySelector(`[data-id="${app.state.highlightId}"]`);
      if (row) {
        row.classList.add("flash");
        row.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      app.state.highlightId = null;
    }
  },

  /**
   * Render the category filter strip above the list.
   *
   * Hidden unless the list actually spans more than one category: with a
   * single category (or none) the strip is pure noise and just eats a row.
   */
  renderCatStrip(app) {
    const strip = Utils.$id("catStrip");
    if (!strip) return;

    const all = this.taskArray(app);
    const counts = new Map();
    all.forEach((t) => {
      const c = t.category || "Other";
      counts.set(c, (counts.get(c) || 0) + 1);
    });

    if (counts.size < 2) {
      strip.hidden = true;
      this._catHtml = strip.innerHTML = "";
      // A filter pointing at a category that no longer exists would hide
      // every row with no way back — drop it.
      if (app.state.catFilter !== "all" && !counts.has(app.state.catFilter)) {
        app.state.catFilter = "all";
      }
      return;
    }

    const ordered = [
      ...this.CAT_ORDER.filter((c) => counts.has(c)),
      ...Array.from(counts.keys()).filter((c) => !this.CAT_ORDER.includes(c)).sort(),
    ];

    const chip = (key, label, n) => {
      const active = app.state.catFilter === key;
      // A toggle button, not a tab: the strip re-filters one list rather than
      // switching between panels, so `aria-pressed` states the truth.
      return `<button class="cat-chip${active ? " active" : ""}" data-cat="${Utils.escapeHtml(key)}" aria-pressed="${active}">`
        + `<span class="cat-t">${Utils.escapeHtml(label)}</span><span class="cat-n">${n}</span></button>`;
    };

    const html =
      chip("all", I18N.t("cat.all", "All categories"), all.length) +
      ordered.map((c) => chip(c, c, counts.get(c))).join("");
    strip.hidden = false;
    // Counts are refreshed twice a second; replacing unchanged buttons would swallow a click in progress.
    if (html === this._catHtml) return;
    this._catHtml = html;
    strip.innerHTML = html;

    Utils.$qa(".cat-chip", strip).forEach((el) => {
      el.addEventListener("click", () => app._setCatFilter(el.dataset.cat));
    });
  },

  setCatFilter(app, cat) {
    app.state.catFilter = cat || "all";
    app.state.listSig = "";
    app._clearSelection();
    app._renderDownloads(true);
  },

  /**
   * Why the visible list is empty, and whether a filter is responsible.
   *
   * Pure, so the "is the user stuck?" question is testable without a DOM.  The
   * view uses it for two decisions: which wording to show, and — the part that
   * matters — whether the empty state must offer a way back.  An empty list
   * with no exit is the failure this exists to prevent.
   */
  emptyReason(state) {
    const s = state || {};
    const filter = s.filter || "all";
    const catFilter = s.catFilter || "all";
    const search = String(s.search || "").trim();
    const byFilter = filter !== "all";
    const byCategory = catFilter !== "all";
    const bySearch = search.length > 0;
    return {
      filter,
      catFilter,
      search,
      byFilter,
      byCategory,
      bySearch,
      // Only the category chip is hiding things — the app already had precise
      // wording for that case, so keep it.
      categoryOnly: byCategory && !byFilter && !bySearch,
      resettable: byFilter || byCategory || bySearch,
    };
  },

  /**
   * Undo every filter that can hide a row, and put the controls back in sync.
   *
   * Clearing the state alone would leave the status chip and the search box
   * still looking active, so the widgets are reset too — otherwise the toolbar
   * and the list would disagree about what is being shown.
   */
  resetListFilters(app) {
    app.state.filter = "all";
    app.state.catFilter = "all";
    app.state.search = "";
    const search = Utils.$id("globalSearch");
    if (search) search.value = "";
    app._clearSelection();
    app.state.listSig = "";
    app._renderDownloads(true);
  },

  updateRow(app, task) {
    const row = Utils.$q(`#downloadList [data-id="${task.id}"]`);
    if (row) Components.updateRow(row, task, app._elapsedFor(task));
  },

  removeRow(app, id) {
    app.state.listSig = "";
    const row = Utils.$q(`#downloadList [data-id="${id}"]`);
    if (row) {
      row.classList.add("row-leave");
      setTimeout(() => app._renderDownloads(true), 180);
    } else {
      app._renderDownloads(true);
    }
  },

  updateCounts(app) {
    const cat = app.state.catFilter || "all";
    const all = this.taskArray(app).filter((t) => cat === "all" || (t.category || "Other") === cat);
    const count = (states) => all.filter((t) => states.includes(t.state)).length;
    const counts = {
      all: all.length,
      active: count(["Downloading", "Analyzing", "Starting", "Merging", "Verifying", "Stopping"]),
      queued: count(["Queued"]),
      paused: count(["Paused"]),
      completed: count(["Complete"]),
      failed: count(["Failed", "Cancelled", "Stopped"]),
    };
    // Summary cards read the same numbers as the filter chips.
    const sum = (id, v) => { const el = Utils.$id(id); if (el) el.textContent = v; };
    sum("dlSumActive", counts.active);
    sum("dlSumCompleted", counts.completed);
    sum("dlSumPaused", counts.paused);
    sum("dlSumFailed", counts.failed);
    const meter = (id, v) => {
      const el = Utils.$id(id);
      if (el) el.style.width = (v ? Math.max(6, Math.round((v / Math.max(all.length, 1)) * 100)) : 0) + "%";
    };
    meter("dlSumActiveBar", counts.active);
    meter("dlSumCompletedBar", counts.completed);
    meter("dlSumPausedBar", counts.paused);
    meter("dlSumFailedBar", counts.failed);
    const by = (states) => all.filter((t) => states.includes(t.state));
    const bars = (id, list) => {
      const host = Utils.$id(id);
      if (!host) return;
      host.innerHTML = list.slice(0, 8).map((t) => {
        const pct = t.total > 0 ? Math.round((t.completed / t.total) * 100) : 0;
        return `<i style="height:${Math.max(8, Math.min(100, pct))}%"></i>`;
      }).join("");
    };
    bars("dlSumActiveBars", by(["Downloading", "Analyzing", "Starting", "Merging", "Verifying", "Stopping"]));
    bars("dlSumCompletedBars", by(["Complete"]));
    bars("dlSumPausedBars", by(["Paused"]));
    bars("dlSumFailedBars", by(["Failed", "Cancelled", "Stopped"]));
    Utils.$qa("#dlSummary [data-sum-filter]").forEach((btn) => {
      const on = btn.dataset.sumFilter === app.state.filter;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    const stateSel = Utils.$id("stateFilterSelect");
    if (stateSel && stateSel.value !== app.state.filter) stateSel.value = app.state.filter;

    app._renderQueueStrip();
    this.renderCatStrip(app);
    DownloadsSelection.syncBulkBar(app);
  },

};
