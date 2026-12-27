/** One speed limit shared by every download. `getRate` returns bytes per second, 0 for unlimited. */
function createLimiter(getRate) {
    let nextFree = 0
    return async function take(bytes, signal) {
        const rate = getRate()
        if (!(rate > 0)) { nextFree = 0; return }
        const now = Date.now()
        nextFree = Math.max(nextFree, now) + (bytes / rate) * 1000
        const delay = nextFree - now
        if (delay < 5 || signal?.aborted) return
        await new Promise((resolve) => {
            const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve() }
            const timer = setTimeout(done, delay)
            signal?.addEventListener('abort', done, { once: true })
        })
    }
}

module.exports = { createLimiter }
