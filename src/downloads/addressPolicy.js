// Keeps links from reaching the user's router, computer or local network.
const dns = require('dns')
const ipaddr = require('ipaddr.js')

const isPublic = (address) => ipaddr.process(address).range() === 'unicast'

/**
 * @param {() => { block: boolean, proxied: boolean }} options read for every request, redirects included
 * @returns {(url: string) => Promise<void>} throws when the address is not allowed
 */
function createCheckUrl(options, lookup = dns.promises.lookup) {
    return async (address) => {
        const url = new URL(address)
        if (!['http:', 'https:'].includes(url.protocol)) throw refuse('Only http and https links can be downloaded')
        const { block, proxied } = options()
        if (!block) return
        const host = url.hostname.replace(/^\[|\]$/g, '')
        if (ipaddr.isValid(host)) {
            if (!isPublic(host)) throw refuse()
        } else if (!proxied) { // with a proxy, looking the name up here would reveal it to the local network
            const found = await lookup(host, { all: true })
            if (!found.every((entry) => isPublic(entry.address))) throw refuse()
        } else if (host === 'localhost' || host.endsWith('.localhost')) {
            throw refuse()
        }
    }
}

const refuse = (message = 'This link points to a private network address. You can allow these in Settings > Network.') =>
    Object.assign(new Error(message), { permanent: true })

module.exports = { createCheckUrl }
