// the pixel size of a JPEG from its SOF header, without decoding. align.worker needs it to pick
// decode sizes before decoding (createImageBitmap can only downscale while decoding if told how far)

const SOI = 0xd8
const SOS = 0xda
const EOI = 0xd9
// start-of-frame markers c0–cf, minus c4 (huffman tables), c8 (reserved) and cc (arithmetic tables)
const NOT_SOF = new Set([0xc4, 0xc8, 0xcc])

export function jpegSize(jpeg: Uint8Array): { width: number; height: number } {
  if (jpeg[0] !== 0xff || jpeg[1] !== SOI) throw new Error('not a JPEG')
  let i = 2
  while (i + 4 <= jpeg.length) {
    if (jpeg[i] !== 0xff) throw new Error(`bad JPEG marker at ${i}`)
    const marker = jpeg[i + 1]
    // fill bytes before a marker
    if (marker === 0xff) {
      i++
      continue
    }
    if (marker === SOS || marker === EOI) break
    const length = (jpeg[i + 2] << 8) | jpeg[i + 3]
    if (marker >= 0xc0 && marker <= 0xcf && !NOT_SOF.has(marker)) {
      if (i + 9 > jpeg.length) break
      const height = (jpeg[i + 5] << 8) | jpeg[i + 6]
      const width = (jpeg[i + 7] << 8) | jpeg[i + 8]
      return { width, height }
    }
    i += 2 + length
  }
  throw new Error('no JPEG frame header')
}
