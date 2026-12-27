// What N13's interface code calls to act on downloads, connected to HeapSeed's downloader through the preload script.
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

let deps = {};

/** @param {{ showToast, addDownloads }} host functions from App.svelte */
export function connectApi(host) { deps = host; }

async function run(promise) {
  const result = await promise;
  if (result?.ok) return result;
  deps.showToast(result?.error || "Something went wrong.", "error");
  return { ok: false, error: result?.error };
}

const downloads = (name, ...args) => run(window.api.downloads[name](...args));

/** HeapSeed's settings under the names N13's code uses. */
export function toN13Settings(settings) {
  return {
    max_speed_bps: settings.http_limit_kb * 1024,
    scheduler_enabled: settings.schedule_enabled,
    schedule_start_time: settings.schedule_start,
    schedule_stop_time: settings.schedule_stop,
    schedule_days: settings.schedule_days.map((day) => DAYS[day]),
  };
}

function fromN13Settings(patch) {
  const next = {};
  if ("max_speed_bps" in patch) next.http_limit_kb = patch.max_speed_bps > 0 ? Math.max(1, Math.round(patch.max_speed_bps / 1024)) : 0;
  if ("scheduler_enabled" in patch) next.schedule_enabled = patch.scheduler_enabled;
  if (patch.schedule_start_time) next.schedule_start = patch.schedule_start_time;
  if (patch.schedule_stop_time) next.schedule_stop = patch.schedule_stop_time;
  if ("schedule_days" in patch) next.schedule_days = patch.schedule_days.map((day) => DAYS.indexOf(day));
  return next;
}

export const API = {
  pauseDownload: (id) => downloads("pause", id),
  resumeDownload: (id) => downloads("resume", id),
  startTask: (id) => downloads("start", id),
  retryDownload: (id) => downloads("resume", id),
  cancelDownload: (id) => downloads("cancel", id),
  removeDownload: (id) => downloads("remove", id),
  deleteFile: async (id) => (await downloads("remove", id, true)).ok,
  openFile: (id) => downloads("open", id),
  openFolder: (id) => downloads("show", id),
  moveTask: (id, delta) => downloads("move", id, delta),
  setPriority: (id, priority) => downloads("priority", id, priority),
  setTaskSpeedLimit: (id, bps) => downloads("limit", id, bps),
  pauseAll: () => downloads("pause-all"),
  resumeAll: () => downloads("resume-all"),
  clearFinished: () => downloads("clear-finished"),
  async retryFailed() {
    const { tasks } = (await downloads("list")).value;
    const ids = tasks.filter((task) => ["failed", "cancelled"].includes(task.status)).map((task) => task.id);
    for (const id of ids) await downloads("resume", id);
    return ids.length;
  },
  redownload: (url) => deps.addDownloads([url], "rename"),

  async renameDownload(id, name) {
    const result = await window.api.downloads.rename(id, name);
    return result.ok ? { ok: true, name: result.value } : result;
  },

  pauseQueue: () => window.api.setSettings({ queue_paused: true }),
  resumeQueue: () => window.api.setSettings({ queue_paused: false }),
  updateSettings: (patch) => window.api.setSettings(fromN13Settings(patch)),

  getStats: async () => (await window.api.downloads.stats()).value,
  removeHistoryEntry: (id) => run(window.api.history.remove(id)),
  clearHistory: () => run(window.api.history.clear()),

  logJs: (text) => console.warn("[Downloads]", text),
};
