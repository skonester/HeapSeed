// Decides what a pasted link is. Shared by the app and its window, so it must not need Node.
const isMagnet = (text) => /^magnet:\?xt=urn:btih:/i.test(text)
const isInfoHash = (text) => /^[0-9a-f]{40}$/i.test(text)

function parseHttp(text) {
    try {
        const url = new URL(text)
        return url.protocol === 'http:' || url.protocol === 'https:' ? url : null
    } catch {
        return null
    }
}

/** 'torrent', 'download', or null when the text is neither. */
function classify(value) {
    const text = String(value ?? '').trim()
    if (isMagnet(text) || isInfoHash(text)) return 'torrent'
    if (/\s/.test(text)) return null
    const url = parseHttp(text)
    if (!url) return null
    return /\.torrent$/i.test(url.pathname) ? 'torrent' : 'download'
}

/** Every distinct http(s) link in any text: a list, CSV, JSON or a page of notes. */
function findLinks(text) {
    const found = new Set()
    for (const [match] of String(text ?? '').matchAll(/https?:\/\/[^\s"'<>\\^`{|}]+/gi)) {
        let link = match.replace(/[.,;:!?\]]+$/, '')
        if (link.endsWith(')') && !link.includes('(')) link = link.replace(/\)+$/, '')
        const url = parseHttp(link)
        if (url) found.add(url.href)
    }
    return [...found]
}

module.exports = { classify, findLinks, parseHttp }
