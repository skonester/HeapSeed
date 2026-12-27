const test = require('node:test')
const assert = require('node:assert')
const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { DownloadQueue } = require('../src/downloads/queue')
const { classify, findLinks } = require('../src/downloads/inputs')
const { safeName } = require('../src/downloads/filenames')
const { createCheckUrl } = require('../src/downloads/addressPolicy')
const { inWindow } = require('../src/downloads/schedule')
const { scanPattern } = require('../src/downloads/batch')
const { DEFAULT_SETTINGS, mergeSettings } = require('../src/settings')

const body = crypto.randomBytes(3 * 1024 * 1024)
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex')
const until = async (check) => {
    for (let i = 0; i < 400; i++) { if (check()) return; await new Promise((r) => setTimeout(r, 25)) }
    throw new Error('Timed out')
}
// The Electron transport's shape, on top of Node's fetch
const request = async (url, { headers, signal }) => {
    const res = await fetch(url, { headers, signal })
    return { status: res.status, headers: { get: (name) => res.headers.get(name) }, body: res.body, url: res.url, cancel: () => res.body?.cancel() }
}

async function setup(t, settings = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heapseed-dl-'))
    const seen = []
    let failures = 1
    const server = http.createServer((req, res) => {
        seen.push(`${req.url} ${req.headers.range || ''}`.trim())
        if (req.url.startsWith('/missing') || /\/n([4-9]|\d\d)/.test(req.url)) return res.writeHead(404).end()
        if (req.url === '/flaky.bin' && failures-- > 0) return res.writeHead(503).end()
        const start = Number(/bytes=(\d+)-/.exec(req.headers.range || '')?.[1] || 0)
        res.writeHead(start ? 206 : 200, {
            ETag: '"v1"', 'Content-Length': body.length - start,
            ...(start && { 'Content-Range': `bytes ${start}-${body.length - 1}/${body.length}` })
        })
        if (!req.url.startsWith('/slow')) return res.end(body.subarray(start))
        let at = start
        const timer = setInterval(() => {
            res.write(body.subarray(at, at += 65536))
            if (at >= body.length) { clearInterval(timer); res.end() }
        }, 5)
        res.on('close', () => clearInterval(timer))
    }).listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    t.after(() => { server.close(); server.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }) })
    const state = { saved: [] }
    const create = () => {
        const queue = new DownloadQueue({
            request, save: (tasks) => { state.saved = JSON.parse(JSON.stringify(tasks)) },
            getSettings: () => ({ ...DEFAULT_SETTINGS, download_path: dir, retry_delay_s: 0.05, ...settings })
        })
        t.after(() => queue.shutdown())
        return queue
    }
    return { dir, seen, state, create, base: `http://127.0.0.1:${server.address().port}` }
}

test('a download stopped by quitting continues after a restart and is intact', async (t) => {
    const { create, base, state, seen, dir } = await setup(t)
    const first = create()
    const task = await first.add(`${base}/slow.bin`)
    await until(() => task.received > 300000)
    await first.shutdown()
    assert.strictEqual(state.saved[0].status, 'queued')
    const partial = fs.statSync(state.saved[0].partPath).size
    assert.ok(partial > 0 && partial < body.length)

    const second = create()
    second.load(state.saved, true)
    await until(() => second.tasks[0].status === 'completed')
    assert.strictEqual(seen.at(-1), `/slow.bin bytes=${partial}-`)
    assert.strictEqual(sha(fs.readFileSync(path.join(dir, 'slow.bin'))), sha(body))
    assert.deepStrictEqual(fs.readdirSync(dir), ['slow.bin'])
})

test('pauses, resumes, retries server errors, and does not retry a missing file', async (t) => {
    const { create, base, dir } = await setup(t)
    const queue = create()
    const slow = await queue.add(`${base}/slow.bin`)
    await until(() => slow.received > 100000)
    await queue.pause(slow.id)
    assert.strictEqual(slow.status, 'paused')
    queue.resume(slow.id)
    const flaky = await queue.add(`${base}/flaky.bin`)
    const missing = await queue.add(`${base}/missing.bin`)
    await until(() => slow.status === 'completed' && flaky.status === 'completed' && missing.status === 'failed')
    assert.strictEqual(sha(fs.readFileSync(path.join(dir, 'flaky.bin'))), sha(body))
    assert.match(missing.error, /not found/)
})

test('runs no more than the limit and never shares a file name', async (t) => {
    const { create, base, dir } = await setup(t, { max_concurrent: 2 })
    const queue = create()
    for (let i = 0; i < 4; i++) await queue.add(`${base}/slow.bin?${i}`)
    assert.strictEqual(queue.active.size, 2)
    await until(() => queue.tasks.every((task) => task.status === 'completed'))
    assert.strictEqual(new Set(fs.readdirSync(dir)).size, 4)
    for (const name of fs.readdirSync(dir)) assert.strictEqual(sha(fs.readFileSync(path.join(dir, name))), sha(body))
})

test('pattern scan stops after five missing files and downloads nothing', async (t) => {
    const { base, dir } = await setup(t)
    const result = await scanPattern({ pattern: `${base}/n*.bin`, start: 1, padding: 1 }, { request, signal: new AbortController().signal })
    assert.deepStrictEqual(result.items.map((item) => item.name), ['n1.bin', 'n2.bin', 'n3.bin'])
    assert.strictEqual(result.checked, 8)
    assert.deepStrictEqual(fs.readdirSync(dir), [])
})

test('recognises links', () => {
    assert.strictEqual(classify('magnet:?xt=urn:btih:abc'), 'torrent')
    assert.strictEqual(classify('https://a.com/x.torrent?k=1'), 'torrent')
    assert.strictEqual(classify('https://a.com/get?file=x.torrent'), 'download')
    assert.strictEqual(classify('ubuntu iso'), null)
    assert.strictEqual(classify('file:///c:/x'), null)
    assert.deepStrictEqual(findLinks('a https://a.com/1.zip, "https://a.com/1.zip" (https://b.com/2)'), ['https://a.com/1.zip', 'https://b.com/2'])
})

test('file names cannot escape the folder or use reserved names', () => {
    assert.strictEqual(safeName('../../evil.exe'), 'evil.exe')
    assert.strictEqual(safeName('..\\..\\evil.exe'), 'evil.exe')
    assert.strictEqual(safeName('CON.txt'), '_CON.txt')
    assert.strictEqual(safeName('NUL'), '_NUL')
    assert.strictEqual(safeName('..'), 'download')
    assert.ok(safeName(`${'a'.repeat(300)}.zip`).length < 180)
    assert.ok(safeName(`${'a'.repeat(300)}.zip`).endsWith('.zip'))
})

test('private addresses are refused, directly or through DNS', async () => {
    const check = createCheckUrl(() => ({ block: true, proxied: false }), async (host) => [{ address: host === 'ok.com' ? '93.184.216.34' : '10.0.0.5' }])
    await check('https://ok.com/a')
    for (const url of ['http://127.0.0.1/', 'http://192.168.1.1/', 'http://[::1]/', 'http://[::ffff:10.0.0.1]/', 'http://2130706433/', 'http://sneaky.com/']) {
        await assert.rejects(check(url), /private/, url)
    }
})

test('schedules cross midnight and belong to the day they opened', () => {
    const sundayLate = new Date(2026, 0, 4, 23, 30)
    const mondayEarly = new Date(2026, 0, 5, 1, 0)
    assert.ok(inWindow(sundayLate, '23:00', '07:00', [0]))
    assert.ok(inWindow(mondayEarly, '23:00', '07:00', [0]))
    assert.ok(!inWindow(mondayEarly, '23:00', '07:00', [1]))
    assert.ok(!inWindow(new Date(2026, 0, 5, 12, 0), '23:00', '07:00'))
})

test('new settings are validated', () => {
    const next = mergeSettings(DEFAULT_SETTINGS, {
        max_concurrent: 99, night_start: '25:00', schedule_days: [6, 1, 1, 9], proxy_url: 'socks5://127.0.0.1:1080/', duplicate_policy: 'x', category_dirs: { Video: 'relative', Nope: os.tmpdir() }
    })
    assert.strictEqual(next.max_concurrent, 10)
    assert.strictEqual(next.night_start, '23:00')
    assert.deepStrictEqual(next.schedule_days, [1, 6])
    assert.strictEqual(next.proxy_url, 'socks5://127.0.0.1:1080')
    assert.strictEqual(next.duplicate_policy, 'ask')
    assert.deepStrictEqual(next.category_dirs, {})
    assert.strictEqual(mergeSettings(next, { proxy_url: 'nonsense' }).proxy_url, 'socks5://127.0.0.1:1080')
})
