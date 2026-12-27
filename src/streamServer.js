// Serves one torrent file to the player over HTTP. Reads wait until the pieces they need have arrived.
const http = require('http')

/**
 * @returns {{ start: number, end: number } | null | false} the requested bytes, null for the whole file,
 * or false when the range cannot be satisfied
 */
function parseRange(header, size) {
    if (!header) return null
    const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
    if (!match || (!match[1] && !match[2])) return false
    // "bytes=-500" means the last 500 bytes
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
    const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
    return start <= end && start < size ? { start, end } : false
}

function createStreamServer(file, mime) {
    return http.createServer((req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Range')
        res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges')

        if (req.method === 'OPTIONS') return res.writeHead(204).end()
        if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()

        const range = parseRange(req.headers.range, file.length)
        if (range === false) return res.writeHead(416, { 'Content-Range': `bytes */${file.length}` }).end()

        const { start, end } = range || { start: 0, end: file.length - 1 }
        res.writeHead(range ? 206 : 200, {
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': mime,
            ...(range && { 'Content-Range': `bytes ${start}-${end}/${file.length}` })
        })
        if (req.method === 'HEAD') return res.end()
        res.flushHeaders() // the first piece may take a while

        const stream = file.createReadStream({ start, end })
        // Without this, the engine keeps fetching pieces for a position the viewer has left.
        // No error argument: WebTorrent releases those pieces only on a clean destroy.
        res.on('close', () => stream.destroy())
        stream.on('error', () => res.destroy())
        stream.pipe(res)
    })
}

module.exports = { createStreamServer, parseRange }
