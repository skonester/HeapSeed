const { parseHttp } = require('./inputs')
const { nameFromResponse } = require('./filenames')

const MAX_MISSES = 5
const MAX_ERRORS = 10
const MAX_ATTEMPTS = 200

/**
 * Look for numbered files, such as https://example.com/part*.zip. Nothing is downloaded.
 * @returns {Promise<{ items: { url: string, name: string, size: number }[], checked: number, reason: string }>}
 */
async function scanPattern({ pattern, start = 1, padding = 1 }, { request, signal, onProgress = () => {} }) {
    const text = String(pattern ?? '').trim()
    if (text.split('*').length !== 2 || !parseHttp(text.replace('*', '1'))) {
        throw new Error('Enter an http or https address with one * where the number goes.')
    }
    const wantsPage = /\.(html?|php|aspx?)([?#]|$)/i.test(text)
    const items = []
    let misses = 0
    let errors = 0
    let checked = 0
    let reason = `Stopped after ${MAX_ATTEMPTS} numbers.`
    while (checked < MAX_ATTEMPTS) {
        if (signal.aborted) { reason = 'Cancelled.'; break }
        const number = String(start + checked).padStart(padding, '0')
        const url = text.replace('*', number)
        checked++
        try {
            const res = await request(url, { signal, headers: { 'Accept-Encoding': 'identity' } })
            res.cancel()
            const isPage = !wantsPage && /^text\/html/i.test(res.headers.get('content-type') || '')
            if (res.status === 200 && !isPage) {
                items.push({ url, name: nameFromResponse(res.headers, res.url), size: Number(res.headers.get('content-length')) || 0 })
                misses = 0
            } else if (res.status >= 500 || res.status === 429) {
                errors++
            } else {
                misses++
            }
        } catch (err) {
            if (signal.aborted) continue
            if (err.permanent) throw err
            errors++
        }
        onProgress({ checked, found: items.length })
        if (misses >= MAX_MISSES) { reason = `Stopped after ${MAX_MISSES} missing files in a row.`; break }
        if (errors >= MAX_ERRORS) { reason = `Stopped after ${MAX_ERRORS} server errors.`; break }
    }
    return { items, checked, reason }
}

module.exports = { scanPattern }
