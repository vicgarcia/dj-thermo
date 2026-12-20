// JPEG marker walking shared by rjpeg and exif. only the header segments are parsed; the
// entropy-coded scan is skipped byte by byte when the end of the image is needed.

export const MARKER_PREFIX = 0xff
export const SOI = 0xd8
export const EOI = 0xd9
export const SOS = 0xda
export const APP0 = 0xe0
export const APP1 = 0xe1
export const APP3 = 0xe3
export const APP4 = 0xe4
export const APP5 = 0xe5
export const APP15 = 0xef
export const COM = 0xfe
const DHT = 0xc4
const JPG = 0xc8
const DAC = 0xcc
const SOF0 = 0xc0
const SOF15 = 0xcf
const RST0 = 0xd0
const RST7 = 0xd7
const TEM = 0x01
const STUFFED_ZERO = 0x00

// a segment's length field counts itself, so the payload starts after marker (2) + length (2)
const MARKER_BYTES = 2
const LENGTH_BYTES = 2
export const MAX_SEGMENT_LENGTH = 0xffff

export type Segment = {
  marker: number // the byte after 0xff
  start: number // offset of the 0xff that starts the marker
  end: number // offset just past the segment
  payload: Uint8Array // the bytes after the length field
}

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === MARKER_PREFIX && bytes[1] === SOI
}

export function isAppOrCom(marker: number): boolean {
  return (marker >= APP0 && marker <= APP15) || marker === COM
}

// start-of-frame markers carry the picture size. c4, c8 and cc share the range but are not frames
export function isSof(marker: number): boolean {
  return marker >= SOF0 && marker <= SOF15 && marker !== DHT && marker !== JPG && marker !== DAC
}

function hasNoLength(marker: number): boolean {
  return marker === SOI || marker === TEM || (marker >= RST0 && marker <= RST7)
}

// the segments from SOI up to and including SOS. throws on a non-JPEG or a header that is cut
// short; a file cut inside the scan data still yields its full header
export function headerSegments(bytes: Uint8Array): Segment[] {
  if (!isJpeg(bytes)) throw new Error('not a JPEG (no SOI marker)')
  const segments: Segment[] = []
  let at = MARKER_BYTES
  for (;;) {
    if (at >= bytes.length) throw new Error('truncated JPEG: header ends before the image data')
    if (bytes[at] !== MARKER_PREFIX) throw new Error(`bad JPEG marker at offset ${at}`)
    const start = at
    // any number of 0xff fill bytes may precede a marker
    while (at < bytes.length && bytes[at] === MARKER_PREFIX) at++
    if (at >= bytes.length) throw new Error('truncated JPEG: header ends before the image data')
    const marker = bytes[at++]
    if (marker === EOI) throw new Error('JPEG has no image data (EOI before SOS)')
    if (hasNoLength(marker)) continue
    if (at + LENGTH_BYTES > bytes.length) throw new Error('truncated JPEG: segment length cut off')
    const length = (bytes[at] << 8) | bytes[at + 1]
    if (length < LENGTH_BYTES) throw new Error(`bad JPEG segment length ${length} at offset ${start}`)
    const end = at + length
    if (end > bytes.length) {
      throw new Error(`truncated JPEG: segment at offset ${start} runs past the end of the file`)
    }
    segments.push({ marker, start, end, payload: bytes.subarray(at + LENGTH_BYTES, end) })
    if (marker === SOS) return segments
    at = end
  }
}

export type JpegLayout = {
  head: number // offset of the first segment that is not APPn/COM (where the picture starts)
  end: number // offset just past the main image's EOI
}

// port of thermal.py _jpeg_layout. walks every scan (progressive files have several) to the EOI
export function jpegLayout(bytes: Uint8Array): JpegLayout {
  if (!isJpeg(bytes)) throw new Error('not a JPEG (no SOI marker)')
  let head: number | null = null
  let at = MARKER_BYTES
  while (at < bytes.length) {
    if (bytes[at] !== MARKER_PREFIX) throw new Error(`bad JPEG marker at offset ${at}`)
    const start = at
    while (at < bytes.length && bytes[at] === MARKER_PREFIX) at++
    if (at >= bytes.length) break
    const marker = bytes[at++]
    if (marker === EOI) {
      if (head === null) throw new Error('JPEG has no image data (EOI before SOS)')
      return { head, end: at }
    }
    if (head === null && !isAppOrCom(marker)) head = start
    if (hasNoLength(marker)) continue
    if (at + LENGTH_BYTES > bytes.length) break
    at += (bytes[at] << 8) | bytes[at + 1]
    if (marker === SOS) at = skipScan(bytes, at)
  }
  throw new Error('truncated JPEG: no EOI marker')
}

// entropy-coded data runs to the next 0xff that is neither a stuffed 0xff00 nor an RSTn
function skipScan(bytes: Uint8Array, from: number): number {
  let at = from
  while (at + 1 < bytes.length) {
    if (bytes[at] === MARKER_PREFIX) {
      const next = bytes[at + 1]
      if (next !== STUFFED_ZERO && next !== MARKER_PREFIX && !(next >= RST0 && next <= RST7)) {
        return at
      }
    }
    at++
  }
  return bytes.length
}

// one APPn segment with the given payload, length field included
export function segment(marker: number, payload: Uint8Array): Uint8Array {
  const length = payload.length + LENGTH_BYTES
  if (length > MAX_SEGMENT_LENGTH) {
    throw new Error(`segment payload of ${payload.length} bytes does not fit in one JPEG segment`)
  }
  const out = new Uint8Array(MARKER_BYTES + length)
  out[0] = MARKER_PREFIX
  out[1] = marker
  out[2] = length >> 8
  out[3] = length & 0xff
  out.set(payload, MARKER_BYTES + LENGTH_BYTES)
  return out
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}
