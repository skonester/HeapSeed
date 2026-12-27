const { net } = require('electron')
const MAX_REDIRECTS = 10

/** One request, no redirect following: resolves to { redirect } or to a response. */
function requestOnce(url, { headers, signal, session }) {
    return new Promise((resolve, reject) => {
        const req = net.request({ url, session, redirect: 'manual' })
        for (const [k, v] of Object.entries(headers)) req.setHeader(k, v)
        const onAbort = () => { req.abort(); reject(new Error('Aborted')) }
        const settle = () => signal?.removeEventListener('abort', onAbort)
        if (signal?.aborted) return onAbort()
        signal?.addEventListener('abort', onAbort, { once: true })
        // Not calling followRedirect() synchronously cancels the request; the caller re-issues it.
        req.on('redirect', (status, method, next) => { settle(); resolve({ redirect: next }) })
        req.on('error', (err) => { settle(); reject(err) })   // after a redirect this is a harmless no-op on a settled promise
        req.on('response', (res) => {
            // The request itself reports 'close' once it is sent, long before the file has arrived
            res.once('close', settle)
            const get = (n) => { const v = res.headers[n.toLowerCase()]; return v === undefined ? null : (Array.isArray(v) ? v[0] : v) }
            resolve({ status: res.statusCode, headers: { get }, body: res, url, cancel: () => { settle(); req.abort() } })
        })
        req.end()
    })
}

/** fetch-shaped transport. `checkUrl(url)` throws to refuse a hop; it runs on the first URL and every redirect. */
module.exports = ({ session, checkUrl = async () => {} } = {}) => async (url, { headers = {}, signal } = {}) => {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        await checkUrl(url)
        const res = await requestOnce(url, { headers, signal, session })
        if (!res.redirect) return { ...res, redirected: hop > 0 }
        url = new URL(res.redirect, url).href
    }
    throw new Error('Too many redirects')
}
