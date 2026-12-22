// packs square PNGs into a windows .ico, each stored as png (windows vista and later read png
// entries; no bitmap conversion, no dependencies). sizes come from the PNG headers. used by
// scripts/icon.sh for build/icon.ico.
//
//   node scripts/ico.mjs build/icon.ico icon-16.png icon-32.png ... icon-256.png

import { readFileSync, writeFileSync } from 'node:fs'

const [out, ...inputs] = process.argv.slice(2)
if (!out || !inputs.length) {
  console.error('usage: node scripts/ico.mjs out.ico in.png...')
  process.exit(1)
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const images = inputs
  .map((path) => {
    const data = readFileSync(path)
    if (!data.subarray(0, 8).equals(PNG)) throw new Error(`${path} is not a png`)
    // IHDR is the first chunk: width and height are big-endian at bytes 16 and 20
    const width = data.readUInt32BE(16)
    const height = data.readUInt32BE(20)
    if (width !== height || width > 256) throw new Error(`${path}: ${width}x${height}, want square, at most 256`)
    return { width, data }
  })
  .sort((a, b) => a.width - b.width)

const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0) // reserved
header.writeUInt16LE(1, 2) // type: icon
header.writeUInt16LE(images.length, 4)

let offset = header.length + 16 * images.length
const entries = images.map(({ width, data }) => {
  const entry = Buffer.alloc(16)
  entry.writeUInt8(width === 256 ? 0 : width, 0) // 0 means 256
  entry.writeUInt8(width === 256 ? 0 : width, 1)
  entry.writeUInt8(0, 2) // no palette
  entry.writeUInt8(0, 3) // reserved
  entry.writeUInt16LE(1, 4) // color planes
  entry.writeUInt16LE(32, 6) // bits per pixel
  entry.writeUInt32LE(data.length, 8)
  entry.writeUInt32LE(offset, 12)
  offset += data.length
  return entry
})

writeFileSync(out, Buffer.concat([header, ...entries, ...images.map((image) => image.data)]))
console.log(`wrote ${out} (${images.map((image) => image.width).join(', ')} px)`)
