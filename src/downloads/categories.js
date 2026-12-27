// Portions adapted from N13 Download Manager (https://github.com/SOHAYB-N13/n13-download), Copyright (c) 2026 SOHAYB N13, MIT License.
const path = require('path')

const CATEGORIES = ['Video', 'Audio', 'Images', 'Documents', 'Archives', 'Programs', 'Other']

const EXTENSIONS = {
    Archives: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'lz', 'lzma', 'zst', 'iso', 'img', 'vmdk', 'vhd'],
    Programs: ['exe', 'msi', 'dmg', 'apk', 'deb', 'rpm', 'pkg', 'app', 'bin', 'dll', 'so', 'dylib', 'appimage'],
    Documents: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'csv',
        'epub', 'mobi', 'azw', 'azw3', 'txt', 'md', 'json', 'xml', 'yaml', 'yml', 'log', 'ini', 'cfg'],
    Video: ['mp4', 'webm', 'mkv', 'avi', 'mov', 'flv', 'wmv', 'm4v', 'mpg', 'mpeg', '3gp', 'ts', 'm2ts'],
    Audio: ['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'wma', 'opus', 'aiff'],
    Images: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico', 'tiff', 'tif', 'avif', 'heic', 'heif', 'raw', 'cr2', 'nef', 'psd', 'ai']
}

const MIME_PATTERNS = [
    ['Video', /^video\//],
    ['Audio', /^audio\//],
    ['Images', /^image\//],
    ['Archives', /^application\/(zip|gzip|vnd\.rar|x-(zip-compressed|7z-compressed|rar-compressed|gzip|tar|bzip2|xz|iso9660-image|apple-diskimage))$/],
    ['Programs', /^application\/(x-(msdownload|msdos-program|executable|mach-binary|dmg|sharedlib|debian-package|rpm)|vnd\.android\.package-archive)$/],
    ['Documents', /^(text\/|application\/(pdf|msword|rtf|epub\+zip|x-mobipocket-ebook|vnd\.(ms-|oasis\.opendocument|openxmlformats|amazon\.mobi8)))/]
]

const BY_EXTENSION = new Map(Object.entries(EXTENSIONS).flatMap(([category, list]) => list.map((ext) => [ext, category])))

function categorize(name, mime = '') {
    const type = String(mime || '').split(';')[0].trim().toLowerCase()
    return BY_EXTENSION.get(path.extname(name).slice(1).toLowerCase())
        || MIME_PATTERNS.find(([, pattern]) => pattern.test(type))?.[0]
        || 'Other'
}

module.exports = { CATEGORIES, categorize }
