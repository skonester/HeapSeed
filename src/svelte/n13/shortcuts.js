// Adapted from N13 Download Manager (https://github.com/SOHAYB-N13/n13-download), Copyright (c) 2026 SOHAYB N13, MIT License.
import { Utils } from './utils.js';
import { API } from './api.js';
import { Components } from './components.js';

export const Shortcuts = {
  /**
   * Shortcuts for direct downloads. Ctrl+N, Ctrl+K and Ctrl+, belong to App.svelte.
   *   Ctrl+V        add the link on the clipboard
   *   / or Ctrl+F   focus the search box of Downloads or History
   *   Space         pause/resume the current downloads selection
   *   Delete        remove selected tasks (Shift+Delete also moves files to the trash)
   *   Escape        close the context menu / clear the downloads selection
   *   Ctrl+A        select all visible downloads
   */
  bind(app) {
    document.addEventListener("keydown", (e) => this.onKeydown(app, e));
  },

  onKeydown(app, e) {
    // A dialog owns the keyboard while it is open: the modal shell handles
    // Escape/Tab, and its own controls handle the rest.  Global shortcuts here
    // could otherwise replace the dialog and discard everything typed in it.
    const overlay = Utils.$id("modalOverlay");
    if ((overlay && overlay.classList.contains("open")) || document.querySelector("dialog[open]")) return;
    const ae = document.activeElement;
    const typing = !!(ae && (
      /^(input|textarea|select)$/i.test(ae.tagName || "") ||
      ae.isContentEditable ||
      ae.getAttribute?.("contenteditable") === "true"));
    // Never hijack a shortcut while the user is typing in a field — Ctrl+V
    // in particular must keep its normal "paste into this input" meaning.
    if (e.ctrlKey && !e.shiftKey && (e.key === "v" || e.key === "V") && !typing) {
      // Paste a URL from the clipboard straight into a new download.
      e.preventDefault(); app.pasteFromClipboard();
    } else if (app.searchBox() && ((e.key === "/" && !typing) || (e.ctrlKey && (e.key === "f" || e.key === "F")))) {
      e.preventDefault(); app.searchBox().focus();
    } else if (e.key === " " && !typing && app.state.page === "downloads") {
      // Space toggles pause/resume for the current selection.
      const tasks = app._selectedTasks();
      if (tasks.length) {
        e.preventDefault();
        const anyRunning = tasks.some((t) => t.state === "Downloading");
        const ids = tasks.map((t) => t.id);
        if (anyRunning) app._forEachId(ids, (id) => API.pauseDownload(id));
        else app._forEachId(ids, (id) => API.resumeDownload(id));
      }
    } else if (e.key === "Delete" && !typing && app.state.page === "downloads") {
      const tasks = app._selectedTasks();
      if (tasks.length) {
        e.preventDefault();
        // Shift+Delete also removes the file on disk; Delete only removes
        // the task, matching the confirm copy shown by onRemove.
        if (e.shiftKey) {
          const done = tasks.filter((t) => t.state === "Complete");
          if (done.length) {
            done.forEach((t) => app.rowCallbacks.onDeleteFile(t.id, t.filename || Utils.fileName(t)));
          } else {
            app.rowCallbacks.onRemove(tasks.map((t) => t.id));
          }
        } else {
          app.rowCallbacks.onRemove(tasks.map((t) => t.id));
        }
      }
    } else if (e.key === "Escape" && !typing) {
      Components.hideContextMenu();
      if (app.state.page === "downloads" && app.state.selectedIds.size) {
        app.state.selectedIds.clear();
        app.state.selAnchor = null;
        app._syncSelection();
      }
    } else if (e.ctrlKey && (e.key === "a" || e.key === "A") && !typing && app.state.page === "downloads") {
      e.preventDefault();
      const vis = app._filteredTasks();
      app.state.selectedIds.clear();
      vis.forEach((t) => app.state.selectedIds.add(t.id));
      app.state.selAnchor = vis.length ? vis[0].id : null;
      app._syncSelection();
    }
  },

  /** Hide the shared context menu on outside click / blur / resize. */
  bindContextMenuDismissal() {
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#contextMenu")) Components.hideContextMenu();
    });
    window.addEventListener("blur", () => Components.hideContextMenu());
    window.addEventListener("resize", () => Components.hideContextMenu());
  },

  /** Drag & drop a link anywhere on the window. */
  bindLinkDnd(app) {
    let depth = 0;
    const overlay = Utils.$id("dropOverlay");
    window.addEventListener("dragenter", (e) => {
      if (![...(e.dataTransfer?.types || [])].some((t) => t.includes("text") || t === "Files")) return;
      depth++;
      overlay.classList.add("open");
    });
    window.addEventListener("dragleave", () => {
      depth = Math.max(0, depth - 1);
      if (!depth) overlay.classList.remove("open");
    });
    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("drop", async (e) => {
      e.preventDefault();
      depth = 0;
      overlay.classList.remove("open");
      const urls = await app._extractDroppedUrls(e.dataTransfer);
      if (!urls.length) return;
      app.addInputs(urls);
    });
  },

};
