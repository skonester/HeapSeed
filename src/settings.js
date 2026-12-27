// Portions adapted from Tern (https://github.com/by-sonic/tern-torrent-client), Copyright (c) 2026 by-sonic, MIT License.
const fs = require('fs')
const path = require('path')
const { CATEGORIES } = require('./downloads/categories')

const APPEARANCES = ['system', 'light', 'dark']
const ON_DONE_ACTIONS = ['nothing', 'mag_sound', 'mag_notification', 'system_notification', 'silent_notification']
const MAX_LIMIT_KB = 10000000

const DEFAULT_SETTINGS = Object.freeze({
    appearance: 'system',
    download_path: '',
    on_torrent_done: 'mag_sound',
    down_limit_kb: 0,       // 0 = unlimited
    up_limit_kb: 0,         // upload limit while anything is downloading
    seed_up_limit_kb: 20,   // upload limit while only seeding (HeapSeed's long-standing 20 KB/s cap)
    seed_after_done: true,  // off: finished torrents are paused and their peers disconnected
    close_to_tray: false,
    launch_at_login: false,
    auto_update: true,
    resume_on_startup: true,
    clipboard_monitor: false,
    // Everything below applies to direct downloads only, not torrents
    max_concurrent: 3,
    connections_per_file: 8,
    queue_paused: false,    // running downloads carry on, nothing new starts
    duplicate_policy: 'ask',
    auto_categorize: false,
    category_dirs: {},      // category -> folder; missing ones use a folder named after the category
    http_limit_kb: 0,
    schedule_enabled: false,
    schedule_start: '00:00',
    schedule_stop: '06:00',
    schedule_days: [],      // 0 = Sunday; empty = every day
    night_limit_kb: 0,      // 0 = no separate night limit
    night_start: '23:00',
    night_end: '07:00',
    proxy_url: '',
    max_retries: 5,
    retry_delay_s: 3,
    block_private_urls: true,
    notify_download_done: true,
    notify_download_failed: true
})

const DUPLICATE_POLICIES = ['ask', 'rename', 'replace']
const INT_RANGES = {
    down_limit_kb: [0, MAX_LIMIT_KB], up_limit_kb: [0, MAX_LIMIT_KB], seed_up_limit_kb: [0, MAX_LIMIT_KB],
    http_limit_kb: [0, MAX_LIMIT_KB], night_limit_kb: [0, MAX_LIMIT_KB],
    max_concurrent: [1, 10], connections_per_file: [1, 64], max_retries: [0, 50], retry_delay_s: [1, 600]
}
const BOOLEANS = ['seed_after_done', 'close_to_tray', 'launch_at_login', 'auto_update', 'resume_on_startup', 'clipboard_monitor',
    'auto_categorize', 'queue_paused', 'schedule_enabled', 'block_private_urls', 'notify_download_done', 'notify_download_failed']
const TIMES = ['schedule_start', 'schedule_stop', 'night_start', 'night_end']

/** scheme://host:port, or '' for no proxy; null when it is not usable. */
function cleanProxy(value) {
    if (typeof value !== 'string') return null
    if (!value.trim()) return ''
    const match = /^(https?|socks4|socks5):\/\/([a-z0-9.-]+|\[[0-9a-f:]+\]):(\d{1,5})\/?$/i.exec(value.trim())
    return match && Number(match[3]) <= 65535 ? `${match[1].toLowerCase()}://${match[2]}:${match[3]}` : null
}

const clampInt = (value, min, max) => Math.min(max, Math.max(min, Math.floor(Number(value)) || 0))

/**
 * Merge an untrusted patch (renderer or Settings.json) into a valid settings object.
 * Unknown keys and wrongly typed values are dropped.
 */
function mergeSettings(base, patch) {
    const next = { ...base }
    if (!patch || typeof patch !== 'object') return next

    if (APPEARANCES.includes(patch.appearance)) next.appearance = patch.appearance
    if (ON_DONE_ACTIONS.includes(patch.on_torrent_done)) next.on_torrent_done = patch.on_torrent_done
    if (typeof patch.download_path === 'string' && path.isAbsolute(patch.download_path)) {
        next.download_path = path.resolve(patch.download_path)
    }
    for (const [key, [min, max]] of Object.entries(INT_RANGES)) {
        if (patch[key] !== undefined) next[key] = clampInt(patch[key], min, max)
    }
    for (const key of BOOLEANS) {
        if (typeof patch[key] === 'boolean') next[key] = patch[key]
    }
    for (const key of TIMES) {
        if (/^([01]\d|2[0-3]):[0-5]\d$/.test(patch[key])) next[key] = patch[key]
    }
    if (DUPLICATE_POLICIES.includes(patch.duplicate_policy)) next.duplicate_policy = patch.duplicate_policy
    if (Array.isArray(patch.schedule_days)) {
        next.schedule_days = [...new Set(patch.schedule_days)].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort()
    }
    if (patch.category_dirs && typeof patch.category_dirs === 'object') {
        next.category_dirs = Object.fromEntries(CATEGORIES
            .map((name) => [name, patch.category_dirs[name]])
            .filter(([, dir]) => typeof dir === 'string' && path.isAbsolute(dir)))
    }
    const proxy = cleanProxy(patch.proxy_url)
    if (proxy !== null) next.proxy_url = proxy
    return next
}

/**
 * Read a JSON file. A missing file returns the fallback; an unreadable one is moved
 * aside to `<file>.corrupt-<time>` so it can be inspected instead of silently lost.
 */
function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (err) {
        if (err.code !== 'ENOENT') {
            try { fs.renameSync(file, `${file}.corrupt-${Date.now()}`) } catch (e) { /* nothing to keep */ }
            console.log('[System] Unreadable JSON moved aside:', file, err?.message || err)
        }
        return fallback
    }
}

/** Write through a temp file and rename, so a crash mid-write never leaves a half-written file. */
function writeJsonAtomic(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data))
    fs.renameSync(tmp, file)
}

/** Bytes per second for WebTorrent's throttle, where -1 disables throttling. */
function limitToRate(kb) {
    return kb > 0 ? kb * 1024 : -1
}

/** Upload rate: the seeding cap applies only while nothing is downloading. */
function uploadRate(settings, { anyActiveDownload, anySeeding }) {
    if (!anyActiveDownload && anySeeding) return limitToRate(settings.seed_up_limit_kb)
    return limitToRate(settings.up_limit_kb)
}

module.exports = { DEFAULT_SETTINGS, APPEARANCES, ON_DONE_ACTIONS, mergeSettings, readJson, writeJsonAtomic, limitToRate, uploadRate }
