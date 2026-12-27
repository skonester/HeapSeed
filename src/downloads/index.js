// Connects the download queue to Electron: network session, IPC and notifications.
const { app, dialog, ipcMain, Notification, session, shell } = require('electron')
const fs = require('fs')
const path = require('path')
const { randomUUID } = require('crypto')
const createRequest = require('./transport')
const { createCheckUrl } = require('./addressPolicy')
const { createLimiter } = require('./limiter')
const { currentLimitKb, queueOpen } = require('./schedule')
const { DownloadQueue } = require('./queue')
const { classify, findLinks } = require('./inputs')
const { scanPattern } = require('./batch')
const { readJson, writeJsonAtomic } = require('../settings')

const MAX_HISTORY = 1000
const MAX_IMPORT_BYTES = 10 * 1024 * 1024
const UPDATE_MS = 500

/**
 * @param {{ userFile, getSettings, updateSettings, sendToWindow, getWindow, addTorrentFile, moveToTrash, torrentBytes }} deps
 * `addTorrentFile` receives a downloaded .torrent; `moveToTrash` takes a list of paths;
 * `torrentBytes` returns what torrents have downloaded since the app started.
 */
function startDownloads({ userFile, getSettings, updateSettings, sendToWindow, getWindow, addTorrentFile, moveToTrash, torrentBytes }) {
    const startedAt = Date.now()
    const checkUrl = createCheckUrl(() => ({ block: getSettings().block_private_urls, proxied: Boolean(getSettings().proxy_url) }))
    const proxyConfig = () => (getSettings().proxy_url ? { mode: 'fixed_servers', proxyRules: getSettings().proxy_url } : { mode: 'system' })

    // Sessions of their own, so the proxy never affects the app window. Each extra connection for a file has its own one:
    // Chromium shares a single HTTP/2 connection per server within a session, and opens at most six HTTP/1.1 ones.
    const lanes = []
    async function lane(slot) {
        if (!lanes[slot]) {
            const network = session.fromPartition(slot ? `http-downloads-${slot}` : 'persist:http-downloads')
            // Some servers refuse browsers they do not recognise
            network.setUserAgent(app.userAgentFallback.replace(/\s(HeapSeed|Electron)\/\S+/gi, ''))
            lanes[slot] = { network, request: createRequest({ session: network, checkUrl }), ready: network.setProxy(proxyConfig()) }
        }
        await lanes[slot].ready
        return lanes[slot]
    }
    const request = async (url, { slot = 0, ...options } = {}) => (await lane(slot)).request(url, options)
    const throttle = createLimiter(() => currentLimitKb(getSettings()) * 1024)

    let history = readJson(userFile('DownloadHistory.json'), [])
    if (!Array.isArray(history)) history = []
    const saveHistory = () => {
        writeJsonAtomic(userFile('DownloadHistory.json'), history)
        sendToWindow('history:update', history)
    }

    /** Add a finished torrent. One finished again (more files chosen, or downloaded again) replaces its earlier entry. */
    function recordTorrent(entry) {
        history = [{ id: randomUUID(), status: 'completed', error: '', ...entry }, ...history.filter((item) => item.infoHash !== entry.infoHash)]
            .sort((a, b) => b.finishedAt - a.finishedAt)
            .slice(0, MAX_HISTORY)
        saveHistory()
    }

    let updateTimer = null
    const snapshot = () => ({ tasks: queue.snapshot(), waitingForSchedule: !queueOpen(getSettings()), queuePaused: getSettings().queue_paused })
    const sendUpdate = () => {
        updateTimer ??= setTimeout(() => {
            updateTimer = null
            if (getWindow()) sendToWindow('downloads:update', snapshot())
        }, UPDATE_MS)
    }

    function notify(title, body, onClick) {
        const notification = new Notification({ title, body })
        if (onClick) notification.on('click', onClick)
        notification.show()
    }

    const queue = new DownloadQueue({
        request, getSettings, throttle,
        save: (tasks) => writeJsonAtomic(userFile('Downloads.json'), tasks),
        hooks: {
            onChange: sendUpdate,
            onTorrent: addTorrentFile,
            onFinish(task) {
                const { id: taskId, url, name, file, total, received, category, status, error, activeMs, finishedAt } = task
                history = [{
                    id: randomUUID(), taskId, url, name, file, dir: file ? path.dirname(file) : task.dir, size: total, received, category, status, error, activeMs, finishedAt
                }, ...history].slice(0, MAX_HISTORY)
                saveHistory()
                const settings = getSettings()
                if (status === 'completed' && settings.notify_download_done) notify('Download complete', name, () => shell.showItemInFolder(file))
                if (status === 'failed' && settings.notify_download_failed) notify('Download failed', `${name}: ${error}`)
            }
        }
    })

    function applySettings(previous = {}) {
        if (getSettings().proxy_url !== previous.proxy_url) {
            for (const entry of lanes) {
                if (!entry) continue
                entry.ready = entry.network.setProxy(proxyConfig())
                    .then(() => entry.network.closeAllConnections())
                    .catch((err) => console.log('[Downloads] Proxy failed:', err?.message || err))
            }
        }
        queue.pump()
        sendUpdate()
    }

    /** Add links. Ones already in the list are reported back when the user should choose what to do. */
    async function add(urls, policy) {
        const chosen = ['rename', 'replace', 'skip'].includes(policy) ? policy : getSettings().duplicate_policy
        const result = { added: 0, duplicates: [], invalid: 0 }
        for (const value of (Array.isArray(urls) ? urls : [urls]).slice(0, 5000)) {
            const url = typeof value === 'string' ? value.trim() : ''
            if (classify(url) !== 'download') { result.invalid++; continue }
            const existing = queue.findDuplicate(url)
            // Saved as a file by an earlier version: fetch it again so it starts as a torrent
            const isSavedTorrent = existing?.status === 'completed' && /\.torrent$/i.test(existing.name)
            if (chosen !== 'rename' && chosen !== 'replace' && existing && !isSavedTorrent) {
                if (chosen === 'ask') result.duplicates.push(url)
                continue
            }
            await queue.add(url, { replace: chosen === 'replace' || isSavedTorrent })
            result.added++
        }
        return result
    }

    function resumeAll() {
        if (getSettings().queue_paused) updateSettings({ queue_paused: false })
        queue.resumeAll()
    }

    async function rename(id, name) {
        const task = await queue.rename(id, name)
        const entry = task.status === 'completed' && history.find((item) => item.taskId === id)
        if (entry) { Object.assign(entry, { name: task.name, file: task.file }); saveHistory() }
        return task.name
    }

    /** Figures for the Dashboard. The disk is the one with the download folder; null when it cannot be read. */
    async function stats() {
        const disk = await fs.promises.statfs(getSettings().download_path).catch(() => null)
        return {
            startedAt,
            sessionBytes: queue.sessionBytes + torrentBytes(),
            disk: disk && { free: disk.bavail * disk.bsize, total: disk.blocks * disk.bsize }
        }
    }

    /** The finished file behind a queue task or history entry, if it is still there. */
    function finishedFile(id) {
        const file = (queue.get(id) || history.find((entry) => entry.id === id))?.file
        if (!file || !fs.existsSync(file)) throw new Error('This file has been moved or deleted.')
        return file
    }

    const handle = (channel, fn) => ipcMain.handle(channel, async (event, ...args) => {
        try { return { ok: true, value: await fn(...args) } } catch (err) { return { ok: false, error: err?.message || String(err) } }
    })

    handle('downloads:add', add)
    handle('downloads:list', snapshot)
    handle('downloads:pause', (id) => queue.pause(id))
    handle('downloads:resume', (id) => queue.resume(id))
    handle('downloads:start', (id) => queue.start(id))
    handle('downloads:cancel', (id) => queue.cancel(id))
    handle('downloads:move', (id, delta) => queue.move(id, delta))
    handle('downloads:rename', rename)
    handle('downloads:priority', (id, priority) => queue.setPriority(id, priority))
    handle('downloads:limit', (id, limit) => queue.setSpeedLimit(id, limit))
    handle('downloads:stats', stats)
    handle('downloads:pause-all', () => queue.pauseAll())
    handle('downloads:resume-all', resumeAll)
    handle('downloads:clear-finished', () => queue.clearFinished())
    handle('downloads:remove', async (id, trash) => {
        const task = await queue.remove(id)
        if (trash === true && task?.status === 'completed' && task.file && fs.existsSync(task.file)) await moveToTrash([task.file])
    })
    handle('downloads:open', async (id) => {
        const error = await shell.openPath(finishedFile(id))
        if (error) throw new Error(error)
    })
    handle('downloads:show', (id) => shell.showItemInFolder(finishedFile(id)))

    handle('history:list', () => history)
    handle('history:remove', (id) => { history = history.filter((entry) => entry.id !== id); saveHistory() })
    handle('history:clear', () => { history = []; saveHistory() })

    let scan = null
    handle('batch:parse', (text) => findLinks(text))
    handle('batch:import', async () => {
        const { canceled, filePaths } = await dialog.showOpenDialog(getWindow(), {
            properties: ['openFile'],
            filters: [{ name: 'Link lists', extensions: ['txt', 'csv', 'json', 'md', 'html'] }, { name: 'All files', extensions: ['*'] }]
        })
        if (canceled || !filePaths.length) return null
        if (fs.statSync(filePaths[0]).size > MAX_IMPORT_BYTES) throw new Error('This file is too large to import (10 MB at most).')
        return { name: path.basename(filePaths[0]), links: findLinks(await fs.promises.readFile(filePaths[0], 'utf8')) }
    })
    handle('batch:scan', async ({ pattern, start, padding } = {}) => {
        scan?.abort()
        const controller = scan = new AbortController()
        try {
            return await scanPattern({
                pattern,
                start: Math.min(1e9, Math.max(0, Math.floor(Number(start)) || 0)),
                padding: Math.min(10, Math.max(1, Math.floor(Number(padding)) || 1))
            }, { request, signal: controller.signal, onProgress: (progress) => sendToWindow('batch:progress', progress) })
        } finally {
            if (scan === controller) scan = null
        }
    })
    handle('batch:cancel-scan', () => scan?.abort())

    applySettings()
    queue.load(readJson(userFile('Downloads.json'), []), getSettings().resume_on_startup)

    return {
        add,
        applySettings,
        recordTorrent,
        pauseAll: () => queue.pauseAll(),
        resumeAll,
        isBusy: () => queue.active.size > 0,
        shutdown: () => { scan?.abort(); return queue.shutdown() }
    }
}

module.exports = { startDownloads }
