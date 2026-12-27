const fs = require('fs')
const path = require('path')
const sanitize = require('sanitize-filename')
const contentDisposition = require('content-disposition')

const MAX_BASE = 150

/** A name that is safe on Windows and Linux, and never a path. */
function safeName(name) {
    const raw = String(name ?? '').split(/[\\/]/).pop().trim()
    const ext = path.extname(raw).slice(0, 20)
    const short = path.basename(raw, path.extname(raw)).slice(0, MAX_BASE).trim() + ext
    // Reserved names such as CON.txt come back empty
    const clean = sanitize(short) || (/[^.\s]/.test(short) ? sanitize(`_${short}`) : '')
    return clean.replace(/^\.+/, '').trim() || 'download'
}

function nameFromUrl(url) {
    try {
        const last = new URL(url).pathname.split('/').filter(Boolean).pop() || ''
        try { return safeName(decodeURIComponent(last)) } catch { return safeName(last) }
    } catch {
        return 'download'
    }
}

/** The server's own name for the file, else the last part of the address it came from. */
function nameFromResponse(headers, url) {
    try {
        const name = contentDisposition.parse(headers.get('content-disposition') || '').parameters.filename
        if (name) return safeName(name)
    } catch { /* no usable header */ }
    return nameFromUrl(url)
}

/** `name`, or `name (1)`, `name (2)`... when it is taken on disk or by another download. */
function uniquePath(dir, name, isTaken = () => false) {
    const ext = path.extname(name)
    const base = path.basename(name, ext)
    for (let n = 0; ; n++) {
        const file = path.join(dir, n ? `${base} (${n})${ext}` : name)
        if (!fs.existsSync(file) && !isTaken(file)) return file
    }
}

module.exports = { safeName, nameFromUrl, nameFromResponse, uniquePath }
