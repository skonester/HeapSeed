// The download queue: states, concurrency, retries and saving. No Electron here.
const fs = require('fs')
const path = require('path')
const { randomUUID } = require('crypto')
const { runAttempt } = require('./attempt')
const { categorize } = require('./categories')
const { safeName, nameFromUrl, nameFromResponse, uniquePath } = require('./filenames')
const { createLimiter } = require('./limiter')
const { queueOpen } = require('./schedule')

const STALL_MS = 60000
const SAVE_MS = 5000
const MAX_RETRY_MS = 300000
const RETRY_STATUS = [408, 429]
const MAX_TORRENT_BYTES = 10 * 1024 * 1024
const DEFAULT_PRIORITY = 5 // 0 starts first, 10 last
const SAVED_FIELDS = ['id', 'url', 'finalUrl', 'name', 'renamed', 'dir', 'partPath', 'file', 'total', 'received', 'segments', 'status', 'error', 'category',
    'validator', 'replace', 'priority', 'speedLimit', 'contentType', 'resumable', 'activeMs', 'addedAt', 'finishedAt']

const samePath = (a, b) => a && b && (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b)

/** The contents of a .torrent file, or null. Servers often mislabel them, so only the contents count. */
async function readTorrent(file, size) {
    if (size > MAX_TORRENT_BYTES) return null
    const data = await fs.promises.readFile(file)
    return /^d\d/.test(data.toString('latin1', 0, 2)) && data.includes('4:infod') ? data : null
}

/** Seconds or a date, in milliseconds from now. */
function retryAfterMs(value) {
    if (!value) return 0
    const seconds = Number(value)
    const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now()
    return ms > 0 ? ms : 0
}

function canRetry(err) {
    if (err.permanent || /ERR_CERT|ERR_SSL|ERR_UNSAFE_PORT|Too many redirects/.test(err.message)) return false
    if (['ENOSPC', 'EACCES', 'EPERM', 'EROFS', 'ENOENT', 'ENAMETOOLONG'].includes(err.code)) return false
    return !err.status || err.status >= 500 || RETRY_STATUS.includes(err.status)
}

function describe(err) {
    if (err.status === 401 || err.status === 403) return `The server refused access (${err.status}).`
    if (err.status === 404 || err.status === 410) return `The file was not found on the server (${err.status}).`
    if (err.status) return `The server answered with an error (${err.status}).`
    if (err.code === 'ENOSPC') return 'The disk is full.'
    if (['EACCES', 'EPERM', 'EROFS'].includes(err.code)) return 'HeapSeed is not allowed to write to the download folder.'
    if (/ERR_NAME_NOT_RESOLVED|ENOTFOUND/.test(err.message)) return 'The server could not be found.'
    if (/ERR_INTERNET_DISCONNECTED/.test(err.message)) return 'There is no internet connection.'
    if (/ERR_CERT/.test(err.message)) return 'The server\'s security certificate is not valid.'
    return err.message
}

/** Rename, or copy when the folder is on another drive. */
async function moveFile(from, to) {
    try {
        await fs.promises.rename(from, to)
    } catch (err) {
        if (err.code !== 'EXDEV') throw err
        await fs.promises.copyFile(from, to)
        await fs.promises.rm(from, { force: true })
    }
}

class DownloadQueue {
    /**
     * @param {object} deps
     * @param {Function} deps.request transport, see transport.js
     * @param {() => object} deps.getSettings
     * @param {(bytes: number, signal: AbortSignal) => Promise<void>} deps.throttle
     * @param {(tasks: object[]) => void} deps.save
     * @param {{ onChange?, onFinish?, onTorrent? }} deps.hooks
     */
    constructor({ request, getSettings, throttle = async () => {}, save = () => {}, hooks = {}, stallMs = STALL_MS }) {
        Object.assign(this, { request, getSettings, throttle, save, hooks, stallMs })
        this.tasks = []
        this.active = new Map() // id -> { controller, stop, last, speed, mark, connections, forced, done }
        this.sessionBytes = 0
        this.closed = false
        this.savedAt = 0
        this.timer = setInterval(() => this.tick(), 1000)
        this.timer.unref?.()
    }

    load(saved, resume) {
        for (const entry of Array.isArray(saved) ? saved : []) {
            if (!entry?.id || !entry.url || !entry.dir || !entry.partPath) continue
            const task = Object.fromEntries(SAVED_FIELDS.map((key) => [key, entry[key]]))
            if (['downloading', 'retrying', 'queued'].includes(task.status)) task.status = resume ? 'queued' : 'paused'
            this.tasks.push(task)
        }
        this.pump()
    }

    get(id) { return this.tasks.find((task) => task.id === id) }

    findDuplicate(url) { return this.tasks.find((task) => task.url === url || task.finalUrl === url) }

    async add(url, { replace = false, paused = false } = {}) {
        const { download_path: dir } = this.getSettings()
        if (replace) {
            const old = this.findDuplicate(url)
            if (old) await this.remove(old.id)
        }
        const name = nameFromUrl(url)
        const task = {
            id: randomUUID(), url, finalUrl: '', name, dir, file: '',
            partPath: uniquePath(dir, `${name}.part`, (file) => this.tasks.some((t) => samePath(t.partPath, file))),
            total: 0, received: 0, status: paused ? 'paused' : 'queued', error: '', category: categorize(name),
            validator: null, segments: null, priority: DEFAULT_PRIORITY, speedLimit: 0, activeMs: 0, replace, addedAt: Date.now(), finishedAt: 0
        }
        this.tasks.push(task)
        this.changed()
        this.pump()
        return task
    }

    pump() {
        if (this.closed) return
        const settings = this.getSettings()
        const open = queueOpen(settings)
        if (!open) {
            for (const [id, run] of this.active) if (!run.forced) this.stop(id, 'queued')
            return
        }
        if (settings.queue_paused) return
        const now = Date.now()
        for (const task of this.waiting()) {
            if (this.active.size >= settings.max_concurrent) break
            if (task.status === 'queued' || now >= (task.retryAt || 0)) this.run(task)
        }
    }

    /** Tasks waiting for their turn, in the order they will start. */
    waiting() {
        return this.tasks
            .filter((task) => ['queued', 'retrying'].includes(task.status) && !this.active.has(task.id))
            .sort((a, b) => (a.priority ?? DEFAULT_PRIORITY) - (b.priority ?? DEFAULT_PRIORITY))
    }

    /** Start now, whatever the queue limit, a paused queue or the schedule say. */
    start(id) {
        const task = this.get(id)
        if (this.closed || !task || this.active.has(id) || task.status === 'completed') return
        Object.assign(task, { tries: 0, retryAt: 0, finishedAt: 0 })
        this.run(task, true)
    }

    /** End a running attempt; the task takes `status` once its file is closed. */
    stop(id, status) {
        const run = this.active.get(id)
        if (!run) return Promise.resolve()
        run.stop = status
        run.controller.abort()
        return run.done
    }

    run(task, forced = false) {
        const run = { controller: new AbortController(), stop: '', last: Date.now(), speed: 0, mark: task.received, connections: 0, forced }
        this.active.set(task.id, run)
        task.status = 'downloading'
        task.error = ''
        run.done = this.attempt(task, run)
            .catch((err) => this.failed(task, run, err))
            .finally(() => {
                this.active.delete(task.id)
                this.changed()
                this.pump()
            })
        this.changed()
    }

    async attempt(task, run) {
        const { signal } = run.controller
        const throttleTask = createLimiter(() => task.speedLimit || 0)
        fs.mkdirSync(path.dirname(task.partPath), { recursive: true })
        const result = await runAttempt({
            request: this.request, url: task.url, part: task.partPath, meta: task, signal,
            connections: this.getSettings().connections_per_file,
            onConnections: (count) => { run.connections = count },
            throttle: async (bytes) => {
                this.sessionBytes += bytes
                await Promise.all([this.throttle(bytes, signal), throttleTask(bytes, signal)])
                run.last = Date.now()
            },
            onStart: ({ url, total, offset, headers, resumable }) => {
                const mime = (headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
                Object.assign(task, { finalUrl: url, total, received: offset, contentType: mime, resumable })
                if (!task.renamed) task.name = nameFromResponse(headers, url)
                task.category = categorize(task.name, mime)
                run.last = Date.now()
                run.mark = offset
                this.changed()
            },
            onProgress: (received) => {
                task.received = received
                run.last = Date.now()
                if (received > (task.best || 0)) { task.best = received; task.tries = 0 }
            }
        })
        task.received = result.bytes
        task.total = result.bytes
        const torrent = this.hooks.onTorrent ? await readTorrent(task.partPath, result.bytes) : null
        if (torrent) {
            await fs.promises.rm(task.partPath, { force: true })
            this.tasks.splice(this.tasks.indexOf(task), 1)
            this.hooks.onTorrent(torrent)
            return
        }
        await this.finish(task)
    }

    async finish(task) {
        const settings = this.getSettings()
        const dir = settings.auto_categorize
            ? settings.category_dirs[task.category] || path.join(task.dir, task.category)
            : task.dir
        fs.mkdirSync(dir, { recursive: true })
        const wanted = path.join(dir, task.name)
        const inUse = (file) => this.tasks.some((t) => t !== task && samePath(t.file, file))
        task.file = task.replace && !inUse(wanted) ? wanted : uniquePath(dir, task.name, inUse)
        try {
            await moveFile(task.partPath, task.file)
        } catch (err) {
            task.file = ''
            throw err
        }
        task.name = path.basename(task.file)
        task.status = 'completed'
        task.segments = null
        task.finishedAt = Date.now()
        this.hooks.onFinish?.(task)
    }

    failed(task, run, err) {
        if (run.stop && run.stop !== 'stalled') {
            task.status = run.stop
            return
        }
        const error = run.stop === 'stalled' ? new Error('The server stopped sending data') : err
        const { max_retries: maxRetries, retry_delay_s: delay } = this.getSettings()
        task.error = describe(error)
        task.tries = (task.tries || 0) + 1
        if (canRetry(error) && task.tries <= maxRetries) {
            task.status = 'retrying'
            task.retryAt = Date.now() + Math.min(MAX_RETRY_MS, Math.max(retryAfterMs(error.retryAfter), delay * 1000 * 2 ** (task.tries - 1)))
            return
        }
        task.status = 'failed'
        task.finishedAt = Date.now()
        this.hooks.onFinish?.(task)
    }

    async pause(id) {
        const task = this.get(id)
        if (!task || !['queued', 'retrying', 'downloading'].includes(task.status)) return
        if (this.active.has(id)) await this.stop(id, 'paused')
        else task.status = 'paused'
        this.changed()
        this.pump()
    }

    resume(id) {
        const task = this.get(id)
        if (!task || !['paused', 'failed', 'cancelled', 'retrying'].includes(task.status)) return
        Object.assign(task, { status: 'queued', error: '', tries: 0, retryAt: 0, finishedAt: 0 })
        this.changed()
        this.pump()
    }

    async pauseAll() { await Promise.all(this.tasks.map((task) => this.pause(task.id))) }

    resumeAll() { this.tasks.filter((task) => task.status === 'paused').forEach((task) => this.resume(task.id)) }

    /** Give up on a download but keep it in the list with what it has, so it can be tried again. */
    async cancel(id) {
        const task = this.get(id)
        if (!task || !['queued', 'retrying', 'downloading', 'paused'].includes(task.status)) return
        if (this.active.has(id)) await this.stop(id, 'cancelled')
        else task.status = 'cancelled'
        if (task.status !== 'cancelled') return // it finished first
        task.error = ''
        task.finishedAt = Date.now()
        this.hooks.onFinish?.(task)
        this.changed()
        this.pump()
    }

    setPriority(id, priority) {
        const task = this.get(id)
        if (!task) return
        task.priority = Math.min(10, Math.max(0, Math.round(Number(priority)) || 0))
        this.changed()
    }

    /** Bytes per second for one download, 0 for no limit of its own. */
    setSpeedLimit(id, limit) {
        const task = this.get(id)
        if (!task) return
        task.speedLimit = Math.max(0, Math.round(Number(limit)) || 0)
        this.changed()
    }

    async rename(id, wanted) {
        const task = this.get(id)
        if (!task) throw new Error('This download is no longer in the list.')
        if (this.active.has(id)) throw new Error('Pause the download first.')
        if (!String(wanted ?? '').trim()) throw new Error('That name is not valid.')
        const name = safeName(wanted)
        if (task.status === 'completed') {
            const target = path.join(path.dirname(task.file), name)
            if (!fs.existsSync(task.file)) throw new Error('This file has been moved or deleted.')
            if (!samePath(target, task.file) && fs.existsSync(target)) throw new Error('A file with that name already exists.')
            await fs.promises.rename(task.file, target)
            task.file = target
        }
        Object.assign(task, { name, renamed: true, category: categorize(name, task.contentType) })
        this.changed()
        return task
    }

    /** Take a task off the list and delete its unfinished part. The finished file is never touched here. */
    async remove(id) {
        const task = this.get(id)
        if (!task) return null
        await this.stop(id, 'paused')
        const index = this.tasks.indexOf(task)
        if (index >= 0) this.tasks.splice(index, 1)
        if (task.status !== 'completed') await fs.promises.rm(task.partPath, { force: true }).catch(() => {})
        this.changed()
        this.pump()
        return task
    }

    clearFinished() {
        this.tasks = this.tasks.filter((task) => task.status !== 'completed')
        this.changed()
    }

    /** Move a task by `delta` places in the whole list, finished downloads included. */
    move(id, delta) {
        const from = this.tasks.findIndex((task) => task.id === id)
        if (from < 0 || !Number.isInteger(delta)) return
        const to = Math.min(this.tasks.length - 1, Math.max(0, from + delta))
        const [task] = this.tasks.splice(from, 1)
        this.tasks.splice(to, 0, task)
        this.changed()
    }

    tick() {
        const now = Date.now()
        for (const [id, run] of this.active) {
            const task = this.get(id)
            if (!task) continue
            const sample = Math.max(0, task.received - run.mark)
            run.speed = run.speed ? run.speed * 0.6 + sample * 0.4 : sample
            run.mark = task.received
            task.activeMs = (task.activeMs || 0) + 1000
            if (now - run.last > this.stallMs && !run.stop) this.stop(id, 'stalled')
        }
        if (this.active.size && now - this.savedAt > SAVE_MS) this.persist()
        this.pump()
        if (this.active.size) this.hooks.onChange?.()
    }

    changed() {
        this.persist()
        this.hooks.onChange?.()
    }

    persist() {
        this.savedAt = Date.now()
        this.save(this.tasks.map((task) => Object.fromEntries(SAVED_FIELDS.map((key) => [key, task[key]]))))
    }

    snapshot() {
        const order = new Map(this.waiting().map((task, i) => [task.id, i + 1]))
        return this.tasks.map((task, index) => {
            const speed = Math.round(this.active.get(task.id)?.speed || 0)
            return {
                id: task.id, url: task.url, name: task.name, file: task.file, dir: task.file ? path.dirname(task.file) : task.dir, total: task.total, received: task.received,
                status: task.status, error: task.error, category: task.category, addedAt: task.addedAt, finishedAt: task.finishedAt,
                retryAt: task.status === 'retrying' ? task.retryAt : 0, speed,
                index, position: order.get(task.id) || 0, priority: task.priority ?? DEFAULT_PRIORITY, speedLimit: task.speedLimit || 0,
                connections: this.active.get(task.id)?.connections || 0, activeMs: task.activeMs || 0, tries: task.tries || 0,
                contentType: task.contentType || '', resumable: Boolean(task.resumable),
                eta: speed && task.total ? Math.max(0, (task.total - task.received) / speed) : 0
            }
        })
    }

    async shutdown() {
        this.closed = true
        clearInterval(this.timer)
        await Promise.all([...this.active.keys()].map((id) => this.stop(id, 'queued')))
        this.persist()
    }
}

module.exports = { DownloadQueue, canRetry, retryAfterMs }
