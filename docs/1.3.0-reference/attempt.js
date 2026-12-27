const fs = require('fs')

/**
 * One attempt at `url`, continuing `part` when the server still has the same file.
 * `meta` ({ validator }) is persisted by the caller. Sequential awaited writes give backpressure,
 * and make the size of the .part file the resume offset.
 */
async function runAttempt({ request, url, part, meta, signal, throttle = async () => {}, onStart = () => {}, onProgress = () => {}, plain = false }) {
    let offset = 0
    try { offset = fs.statSync(part).size } catch { /* nothing yet */ }
    if (!meta.validator || plain) offset = 0
    const headers = plain ? {} : { 'Accept-Encoding': 'identity' }
    if (offset) Object.assign(headers, { Range: `bytes=${offset}-`, 'If-Range': meta.validator })

    let res
    try {
        res = await request(url, { headers, signal })
    } catch (err) {
        // The server compresses even when asked not to: take it decoded, without resume or size check
        if (!plain && /CONTENT_DECODING_FAILED/.test(err.message)) return runAttempt({ request, url, part, meta, signal, throttle, onStart, onProgress, plain: true })
        throw err
    }
    const get = res.headers.get
    if (res.status === 416 && offset) { res.cancel(); fs.rmSync(part); return runAttempt({ request, url, part, meta: Object.assign(meta, { validator: null }), signal, throttle, onStart, onProgress }) }
    if (res.status !== 200 && res.status !== 206) {
        res.cancel()
        throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, retryAfter: get('retry-after') })
    }
    let total = Number(get('content-length')) || 0
    if (res.status === 206) {
        const m = /^bytes (\d+)-\d+\/(\d+|\*)$/.exec(get('content-range') || '')
        if (!m || Number(m[1]) !== offset) { res.cancel(); throw new Error('Server sent the wrong byte range') }
        total = Number(m[2]) || 0
    } else offset = 0
    const encoded = get('content-encoding') && get('content-encoding') !== 'identity'
    if (encoded) total = 0
    const etag = get('etag')
    meta.validator = encoded ? null : (etag && !etag.startsWith('W/') ? etag : get('last-modified')) // If-Range needs a strong validator
    onStart({ url: res.url, total, offset, headers: res.headers })

    const file = await fs.promises.open(part, offset ? 'r+' : 'w')
    let pos = offset
    try {
        for await (const chunk of res.body) {
            await file.write(chunk, 0, chunk.length, pos)
            pos += chunk.length
            onProgress(pos, total)
            await throttle(chunk.length)
        }
    } finally { await file.close() }
    if (signal?.aborted) throw new Error('Aborted')
    if (total && pos !== total) throw new Error(`Connection closed early (${pos} of ${total} bytes)`)
    return { bytes: pos, total, url: res.url }
}
module.exports = { runAttempt }
