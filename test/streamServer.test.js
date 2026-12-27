const test = require('node:test')
const assert = require('node:assert')
const http = require('node:http')
const { Readable } = require('node:stream')
const { once } = require('node:events')
const { createStreamServer, parseRange } = require('../src/streamServer')

const body = Buffer.from('0123456789')
const file = {
    length: body.length,
    createReadStream: ({ start, end }) => Readable.from([body.subarray(start, end + 1)])
}

async function serve(t, served = file) {
    const server = createStreamServer(served, 'video/mp4')
    server.listen(0, 'localhost')
    await once(server, 'listening')
    t.after(() => { server.close(); server.closeAllConnections() })
    return { server, url: `http://localhost:${server.address().port}/` }
}

test('parses ranges and refuses ones that cannot be satisfied', () => {
    assert.strictEqual(parseRange(undefined, 10), null)
    assert.deepStrictEqual(parseRange('bytes=2-5', 10), { start: 2, end: 5 })
    assert.deepStrictEqual(parseRange('bytes=2-', 10), { start: 2, end: 9 })
    assert.deepStrictEqual(parseRange('bytes=2-99', 10), { start: 2, end: 9 })
    assert.deepStrictEqual(parseRange('bytes=-3', 10), { start: 7, end: 9 })
    for (const bad of ['bytes=10-', 'bytes=5-2', 'bytes=-', 'bytes=-0', 'bytes=a-b', 'bytes=0-1,4-5']) {
        assert.strictEqual(parseRange(bad, 10), false, bad)
    }
})

test('serves whole files and ranges', async (t) => {
    const { url } = await serve(t)
    const whole = await fetch(url)
    assert.strictEqual(whole.status, 200)
    assert.strictEqual(await whole.text(), '0123456789')
    const part = await fetch(url, { headers: { Range: 'bytes=3-5' } })
    assert.strictEqual(part.status, 206)
    assert.strictEqual(part.headers.get('content-range'), 'bytes 3-5/10')
    assert.strictEqual(await part.text(), '345')
    assert.strictEqual((await fetch(url, { headers: { Range: 'bytes=50-' } })).status, 416)
})

test('HEAD, OPTIONS and other methods never read the file', async (t) => {
    const { url } = await serve(t, { length: 10, createReadStream: () => assert.fail('file was read') })
    const head = await fetch(url, { method: 'HEAD' })
    assert.strictEqual(head.headers.get('content-length'), '10')
    assert.strictEqual((await fetch(url, { method: 'OPTIONS' })).status, 204)
    assert.strictEqual((await fetch(url, { method: 'POST' })).status, 405)
})

test('stops reading when the player disconnects', async (t) => {
    const stream = new Readable({ read() {} }) // waiting for a piece that never arrives
    const { url } = await serve(t, { length: 10, createReadStream: () => stream })
    const request = http.get(url)
    const [response] = await once(request, 'response')
    response.on('error', () => {})
    request.destroy()
    await once(stream, 'close')
    assert.strictEqual(stream.errored, null)
})

test('listens on this computer only', async (t) => {
    const { server } = await serve(t)
    assert.ok(['127.0.0.1', '::1'].includes(server.address().address))
})
