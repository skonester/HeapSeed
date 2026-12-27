// Adapted from N13 Download Manager (https://github.com/SOHAYB-N13/n13-download), Copyright (c) 2026 SOHAYB N13, MIT License.
import { ContextMenuUI } from './context-menu.js';
import { DialogsUI } from './dialogs.js';
import { DownloadRowUI } from './download-row.js';
import { EmptyStateUI, VisualFX } from './empty-state.js';

let showToast = () => {};

/** Messages use HeapSeed's own toast. */
export function connectToast(fn) { showToast = fn; }

export const Components = {
  toast: (title, message, type = "info") => showToast(message ? `${title}: ${message}` : title, type),

  confirm: (...a) => DialogsUI.confirm(...a),
  renameDialog: (...a) => DialogsUI.renameDialog(...a),
  speedLimitDialog: (...a) => DialogsUI.speedLimitDialog(...a),
  schedulerDialog: (...a) => DialogsUI.schedulerDialog(...a),
  priorityDialog: (...a) => DialogsUI.priorityDialog(...a),
  propertiesDialog: (...a) => DialogsUI.propertiesDialog(...a),

  hideContextMenu: () => ContextMenuUI.hideContextMenu(),

  renderRow: (...a) => DownloadRowUI.renderRow(...a),
  updateRow: (...a) => DownloadRowUI.updateRow(...a),

  emptyState: (...a) => EmptyStateUI.emptyState(...a),
  countUp: (...a) => VisualFX.countUp(...a),
  speedMeter: (...a) => VisualFX.speedMeter(...a),
};
