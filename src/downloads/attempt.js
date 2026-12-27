const fs = require('fs')

const MB = 1024 * 1024
const MIN_CHUNK = MB
const MAX_CHUNK = 16 * MB
const SPLIT_FROM = 4 * MB       // smaller files gain nothing from extra connections
const CONNECTION_RETRIES = 3

const bytesLeft = (segments) => segments.reduce((sum, { pos, end }) => sum + end - pos, 0)

/** The unfinished parts of a file that was being fetched over several connections, or null. */
function savedSegments({ segments, total }) {
    if (!Array.isArray(segments) || !(total > 0)) return null
    const valid = segments.every((s) => Number.isInteger(s?.pos) && Number.isInteger(s?.end) && s.pos >= 0 && s.end <= total)
    return valid ? segments.filter((s) => s.pos < s.end).map(({ pos, end }) => ({ pos, end })).sort((a, b) => a.pos - b.pos) : null
}

const parseContentRange = (value) => {
    const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(value || '')
    return match && { start: Number(match[1]), end: Number(match[2]) + 1, total: Number(match[3]) || 0 }
}

const sleep = (ms, signal) => new Promise((resolve) => {
    const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve() }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done, { once: true })
})

/**
 * One attempt at `url`, continuing `part` when the server still has the same file.
 * `meta` ({ validator, segments, total }) is persisted by the caller. Without segments the size of the .part file
 * is the resume offset; with them, `segments` lists what is still missing.
 */
async function runAttempt(options) {
    const {
        request, url, part, meta, signal, connections = 1, plain = false,
        throttle = async () => {}, onStart = () => {}, onProgress = () => {}, onConnections = () => {}
    } = options
    const again = (changes) => runAttempt({ ...options, ...changes })
    const startOver = () => {
        fs.rmSync(part, { force: true })
        Object.assign(meta, { validator: null, segments: null })
        return again()
    }

    let size = 0
    try { size = fs.statSync(part).size } catch { /* nothing yet */ }
    const canResume = Boolean(size && meta.validator && !plain)
    let segments = canResume ? savedSegments(meta) : null
    if (segments && !segments.length) return { bytes: meta.total, total: meta.total, url }
    let offset = segments ? segments[0].pos : (canResume ? size : 0)
    const resuming = Boolean(segments) || offset > 0
    const headers = plain ? {} : { 'Accept-Encoding': 'identity' }
    if (resuming) Object.assign(headers, { Range: `bytes=${offset}-`, 'If-Range': meta.validator })

    let res
    try {
        res = await request(url, { headers, signal })
    } catch (err) {
        // The server compresses even when asked not to: take it decoded, without resume or size check
        if (!plain && /CONTENT_DECODING_FAILED/.test(err.message)) return again({ plain: true })
        throw err
    }
    const get = res.headers.get
    if (res.status === 416 && resuming) { res.cancel(); return startOver() }
    if (res.status !== 200 && res.status !== 206) {
        res.cancel()
        throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, retryAfter: get('retry-after') })
    }
    let total = Number(get('content-length')) || 0
    if (res.status === 206) {
        const range = parseContentRange(get('content-range'))
        if (!range || range.start !== offset) { res.cancel(); throw new Error('Server sent the wrong byte range') }
        total = range.total
        if (segments && total !== meta.total) { res.cancel(); return startOver() }
    } else {
        offset = 0
        segments = null
    }
    const encoded = get('content-encoding') && get('content-encoding') !== 'identity'
    if (encoded) total = 0
    const etag = get('etag')
    meta.validator = encoded ? null : (etag && !etag.startsWith('W/') ? etag : get('last-modified')) // If-Range needs a strong validator

    const resumable = Boolean(meta.validator) && (res.status === 206 || get('accept-ranges') === 'bytes')
    const canSplit = connections > 1 && !plain && meta.validator && get('accept-ranges') !== 'none' && total - offset >= SPLIT_FROM
    if (!segments && canSplit) segments = [{ pos: offset, end: total }]
    meta.segments = segments
    onStart({ url: res.url, total, offset: segments ? total - bytesLeft(segments) : offset, headers: res.headers, resumable })

    const file = await fs.promises.open(part, resuming && res.status === 206 ? 'r+' : 'w')
    try {
        if (segments) {
            await fetchSegments({ request, res, file, offset, segments, total, validator: meta.validator, signal, connections, throttle, onProgress, onConnections })
            return { bytes: total, total, url: res.url }
        }
        let pos = offset
        onConnections(1)
        // Sequential awaited writes give backpressure and keep the file size equal to the resume offset
        for await (const chunk of res.body) {
            await file.write(chunk, 0, chunk.length, pos)
            pos += chunk.length
            onProgress(pos, total)
            await throttle(chunk.length)
        }
        if (signal?.aborted) throw new Error('Aborted')
        if (total && pos !== total) throw new Error(`Connection closed early (${pos} of ${total} bytes)`)
        return { bytes: pos, total, url: res.url }
    } finally {
        await file.close()
    }
}

/**
 * Fetch `segments` over up to `connections` requests at once, updating them in place as data is written.
 * The first request is already open as `res`. If the server refuses more, that one simply carries on alone.
 */
async function fetchSegments({ request, res, file, offset, segments, total, validator, signal, connections, throttle, onProgress, onConnections }) {
    // Chunks are handed out in order: writing far past the end of a file makes Windows fill the gap with zeros first
    const chunkSize = Math.min(MAX_CHUNK, Math.max(MIN_CHUNK, Math.ceil(total / (connections * 4))))
    const owned = new Set()
    const startedWith = total - bytesLeft(segments)
    let received = startedWith
    let lastError = null
    let fatal = null

    /** The next part to work on: `at` when it is free, else the earliest one, else half of the largest still running. */
    function claim(at) {
        for (let i = segments.length - 1; i >= 0; i--) if (segments[i].pos >= segments[i].end && !owned.has(segments[i])) segments.splice(i, 1)
        const free = segments.filter((s) => !owned.has(s)).sort((a, b) => a.pos - b.pos)
        let segment = free.find((s) => s.pos === at) || free[0]
        if (segment && segment.end - segment.pos > chunkSize + MIN_CHUNK) {
            segments.push({ pos: segment.pos + chunkSize, end: segment.end })
            segment.end = segment.pos + chunkSize
        } else if (!segment) {
            const largest = [...owned].sort((a, b) => (b.end - b.pos) - (a.end - a.pos))[0]
            if (!largest || largest.end - largest.pos < 2 * MIN_CHUNK) return null
            const middle = Math.floor((largest.pos + largest.end) / 2)
            segment = { pos: middle, end: largest.end }
            largest.end = middle
            segments.push(segment)
        }
        owned.add(segment)
        onConnections(owned.size)
        return segment
    }

    function release(segment) {
        owned.delete(segment)
        onConnections(owned.size)
    }

    const openStream = (response, at, limit) => ({ chunks: response.body[Symbol.asyncIterator](), rest: null, at, limit, cancel: response.cancel })

    async function closeStream(stream) {
        if (!stream) return
        try { await stream.chunks.return?.() } catch { /* already closed */ }
        stream.cancel()
    }

    async function connect({ pos, end }, slot) {
        const response = await request(res.url, {
            headers: { 'Accept-Encoding': 'identity', Range: `bytes=${pos}-${end - 1}`, 'If-Range': validator }, signal, slot
        })
        const range = response.status === 206 && parseContentRange(response.headers.get('content-range'))
        if (range && range.start === pos && range.total === total) return openStream(response, pos, range.end)
        response.cancel()
        throw Object.assign(new Error(response.status < 300 ? 'The server does not send parts of this file' : `HTTP ${response.status}`), { refused: true })
    }

    async function work(slot, stream, onAccepted) {
        let accepted = Boolean(stream)
        let failures = 0
        let segment
        while (!signal?.aborted && !fatal && (segment = claim(stream?.at))) {
            try {
                while (segment.pos < segment.end && !fatal && !signal?.aborted) {
                    if (!stream || stream.at !== segment.pos || stream.at >= stream.limit) {
                        await closeStream(stream)
                        stream = null
                        stream = await connect(segment, slot)
                        if (!accepted) onAccepted?.()
                        accepted = true
                    }
                    let data = stream.rest
                    if (!data) {
                        const { done, value } = await stream.chunks.next()
                        if (done) throw new Error('Connection closed early')
                        data = value
                    }
                    const length = Math.min(data.length, segment.end - segment.pos)
                    stream.rest = length < data.length ? data.subarray(length) : null
                    try { await file.write(data, 0, length, segment.pos) } catch (err) { fatal = err; throw err }
                    stream.at += length
                    // Another connection may have taken over the end of this part during the write
                    const pos = Math.min(segment.pos + length, segment.end)
                    received += pos - segment.pos
                    segment.pos = pos
                    failures = 0
                    onProgress(received, total)
                    await throttle(length)
                }
                release(segment)
            } catch (err) {
                release(segment)
                await closeStream(stream)
                stream = null
                if (signal?.aborted || fatal) return
                lastError = err
                if ((err.refused && !accepted) || ++failures > CONNECTION_RETRIES) return
                await sleep(1000 * failures, signal)
            }
        }
        await closeStream(stream)
    }

    const workers = [work(0, openStream(res, offset, total))]
    // Try one extra connection first, and the others only when the server accepts it
    if (connections > 1) {
        workers.push(work(1, null, () => {
            for (let slot = 2; slot < connections; slot++) workers.push(work(slot))
        }))
    }
    for (let i = 0; i < workers.length; i++) await workers[i]
    onConnections(0)

    if (signal?.aborted) throw new Error('Aborted')
    if (fatal) throw fatal
    if (bytesLeft(segments) === 0) return
    // After some progress the queue simply tries again; a link that expired halfway gets a fresh address that way
    throw received > startedWith ? new Error('The server closed the connections') : lastError || new Error('Connection closed early')
}

module.exports = { runAttempt }
