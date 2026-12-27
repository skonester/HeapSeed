// Video files HeapSeed can stream, and the types the player uses to pick a playback route.
const path = require('path')

const VIDEO_TYPES = {
    '.mp4': 'video/mp4',
    '.mov': 'video/mp4',
    '.mkv': 'video/x-matroska',
    '.webm': 'video/webm',
    '.ts': 'video/mp2t',
    '.m2ts': 'video/mp2t',
    '.flv': 'video/x-flv',
    '.avi': 'video/x-msvideo'
}

// TypeScript source files also end in .ts; no real video is this small
const MIN_TS_VIDEO_BYTES = 1048576

/** The video type of a torrent file, or null when it is not a video. */
function videoType(file) {
    const ext = path.extname(file.path || file.name || '').toLowerCase()
    if (ext === '.ts' && !(file.length >= MIN_TS_VIDEO_BYTES)) return null
    return VIDEO_TYPES[ext] || null
}

module.exports = { videoType }
