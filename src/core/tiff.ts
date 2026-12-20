// a small TIFF IFD reader and writer, enough for EXIF APP1 blocks and DJI's bare maker note IFD.
// the reader keeps each entry's raw value bytes in the source byte order; the writer always writes
// little-endian, so copying an entry from a big-endian file swaps it on the way

export const TYPE_BYTE = 1
export const TYPE_ASCII = 2
export const TYPE_SHORT = 3
export const TYPE_LONG = 4
export const TYPE_RATIONAL = 5
export const TYPE_SBYTE = 6
export const TYPE_UNDEFINED = 7
export const TYPE_SSHORT = 8
export const TYPE_SLONG = 9
export const TYPE_SRATIONAL = 10
export const TYPE_FLOAT = 11
export const TYPE_DOUBLE = 12

// bytes per value of each type
const TYPE_SIZES: Record<number, number> = {
  [TYPE_BYTE]: 1,
  [TYPE_ASCII]: 1,
  [TYPE_SHORT]: 2,
  [TYPE_LONG]: 4,
  [TYPE_RATIONAL]: 8,
  [TYPE_SBYTE]: 1,
  [TYPE_UNDEFINED]: 1,
  [TYPE_SSHORT]: 2,
  [TYPE_SLONG]: 4,
  [TYPE_SRATIONAL]: 8,
  [TYPE_FLOAT]: 4,
  [TYPE_DOUBLE]: 8,
}

// the byte-swap unit: a rational is two 4-byte integers, each swapped on its own
const SWAP_UNITS: Record<number, number> = { ...TYPE_SIZES, [TYPE_RATIONAL]: 4, [TYPE_SRATIONAL]: 4 }

const LITTLE_ENDIAN_MARK = 0x4949 // "II"
const BIG_ENDIAN_MARK = 0x4d4d // "MM"
const TIFF_MAGIC = 42
const TIFF_HEADER_BYTES = 8
const IFD_COUNT_BYTES = 2
const IFD_ENTRY_BYTES = 12
const IFD_NEXT_BYTES = 4
const INLINE_VALUE_BYTES = 4
// a sanity cap so a corrupt count cannot make us allocate or loop over garbage
const MAX_IFD_ENTRIES = 1000

export function typeSize(type: number): number | null {
  return TYPE_SIZES[type] ?? null
}

export type TiffEntry = {
  tag: number
  type: number
  count: number
  // the value bytes in the source byte order; null when the type is unknown or the value lies
  // outside the buffer (DJI maker note offsets point into the original file, not the note)
  value: Uint8Array | null
  // the 12 raw entry bytes as stored
  raw: Uint8Array
}

export type Ifd = {
  entries: Map<number, TiffEntry>
  next: number // offset of the next IFD, 0 when there is none
}

export type Tiff = {
  bytes: Uint8Array
  view: DataView
  littleEndian: boolean
  ifd0Offset: number
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

// a TIFF block that starts with the II*/MM* header
export function readTiff(bytes: Uint8Array): Tiff {
  if (bytes.length < TIFF_HEADER_BYTES) throw new Error('truncated TIFF header')
  const view = viewOf(bytes)
  const mark = view.getUint16(0)
  if (mark !== LITTLE_ENDIAN_MARK && mark !== BIG_ENDIAN_MARK) throw new Error('bad TIFF byte order')
  const littleEndian = mark === LITTLE_ENDIAN_MARK
  if (view.getUint16(2, littleEndian) !== TIFF_MAGIC) throw new Error('bad TIFF magic number')
  return { bytes, view, littleEndian, ifd0Offset: view.getUint32(4, littleEndian) }
}

// a headerless IFD (DJI's maker note) read with a fixed byte order
export function bareTiff(bytes: Uint8Array, littleEndian: boolean): Tiff {
  return { bytes, view: viewOf(bytes), littleEndian, ifd0Offset: 0 }
}

export function readIfd(tiff: Tiff, offset: number): Ifd {
  const { bytes, view, littleEndian } = tiff
  if (offset + IFD_COUNT_BYTES > bytes.length) throw new Error(`IFD offset ${offset} out of range`)
  const count = view.getUint16(offset, littleEndian)
  if (count > MAX_IFD_ENTRIES) throw new Error(`IFD at ${offset} claims ${count} entries`)
  const entriesEnd = offset + IFD_COUNT_BYTES + count * IFD_ENTRY_BYTES
  if (entriesEnd > bytes.length) throw new Error(`IFD at ${offset} runs past the end of the data`)
  const entries = new Map<number, TiffEntry>()
  for (let k = 0; k < count; k++) {
    const at = offset + IFD_COUNT_BYTES + k * IFD_ENTRY_BYTES
    const tag = view.getUint16(at, littleEndian)
    const type = view.getUint16(at + 2, littleEndian)
    const valueCount = view.getUint32(at + 4, littleEndian)
    const size = typeSize(type)
    let value: Uint8Array | null = null
    if (size !== null) {
      const sizeBytes = size * valueCount
      const valueAt = sizeBytes <= INLINE_VALUE_BYTES ? at + 8 : view.getUint32(at + 8, littleEndian)
      if (valueAt + sizeBytes <= bytes.length) value = bytes.subarray(valueAt, valueAt + sizeBytes)
    }
    entries.set(tag, {
      tag,
      type,
      count: valueCount,
      value,
      raw: bytes.subarray(at, at + IFD_ENTRY_BYTES),
    })
  }
  const next =
    entriesEnd + IFD_NEXT_BYTES <= bytes.length ? view.getUint32(entriesEnd, littleEndian) : 0
  return { entries, next }
}

// ---- value accessors. each returns null when the entry is missing or has the wrong shape ----

export function asciiValue(entry: TiffEntry | undefined): string | null {
  if (!entry?.value || (entry.type !== TYPE_ASCII && entry.type !== TYPE_UNDEFINED)) return null
  let text = ''
  for (const byte of entry.value) {
    if (byte === 0) break
    text += String.fromCharCode(byte)
  }
  return text.trim()
}

// the index-th value of an integer, rational or float entry as a number
export function numberValue(
  tiff: Tiff,
  entry: TiffEntry | undefined,
  index = 0,
): number | null {
  if (!entry?.value || index >= entry.count) return null
  const view = viewOf(entry.value)
  const le = tiff.littleEndian
  const size = typeSize(entry.type) ?? 0
  const at = index * size
  switch (entry.type) {
    case TYPE_BYTE:
    case TYPE_UNDEFINED:
      return view.getUint8(at)
    case TYPE_SBYTE:
      return view.getInt8(at)
    case TYPE_SHORT:
      return view.getUint16(at, le)
    case TYPE_SSHORT:
      return view.getInt16(at, le)
    case TYPE_LONG:
      return view.getUint32(at, le)
    case TYPE_SLONG:
      return view.getInt32(at, le)
    case TYPE_FLOAT:
      return view.getFloat32(at, le)
    case TYPE_DOUBLE:
      return view.getFloat64(at, le)
    case TYPE_RATIONAL:
    case TYPE_SRATIONAL: {
      const signed = entry.type === TYPE_SRATIONAL
      const num = signed ? view.getInt32(at, le) : view.getUint32(at, le)
      const den = signed ? view.getInt32(at + 4, le) : view.getUint32(at + 4, le)
      return den === 0 ? null : num / den
    }
    default:
      return null
  }
}

// ---- writing ----

export type WriteEntry = {
  tag: number
  type: number
  count: number
  value: Uint8Array // little-endian value bytes, size(type) * count long
}

// a sub-IFD written after its parent, linked by a LONG pointer entry with this tag
export type WriteIfd = {
  entries: WriteEntry[]
  subIfds?: { tag: number; ifd: WriteIfd }[]
}

// an entry copied from a parsed file, swapped to little-endian when the source was big-endian.
// null when its value could not be read
export function copyEntry(tiff: Tiff, entry: TiffEntry | undefined): WriteEntry | null {
  if (!entry?.value) return null
  const value = entry.value.slice()
  const unit = SWAP_UNITS[entry.type] ?? 1
  if (!tiff.littleEndian && unit > 1) {
    for (let at = 0; at + unit <= value.length; at += unit) value.subarray(at, at + unit).reverse()
  }
  return { tag: entry.tag, type: entry.type, count: entry.count, value }
}

export function asciiEntry(tag: number, text: string): WriteEntry {
  const value = new Uint8Array(text.length + 1) // nul terminated
  for (let i = 0; i < text.length; i++) value[i] = text.charCodeAt(i) & 0xff
  return { tag, type: TYPE_ASCII, count: value.length, value }
}

export function undefinedEntry(tag: number, value: Uint8Array): WriteEntry {
  return { tag, type: TYPE_UNDEFINED, count: value.length, value }
}

// out-of-line values start on a word boundary, as the TIFF spec asks
function padded(length: number): number {
  return length + (length & 1)
}

function outOfLine(entry: WriteEntry): boolean {
  return entry.value.length > INLINE_VALUE_BYTES
}

function ifdSize(ifd: WriteIfd): number {
  const entryCount = ifd.entries.length + (ifd.subIfds?.length ?? 0)
  let size = IFD_COUNT_BYTES + entryCount * IFD_ENTRY_BYTES + IFD_NEXT_BYTES
  for (const entry of ifd.entries) if (outOfLine(entry)) size += padded(entry.value.length)
  for (const sub of ifd.subIfds ?? []) size += ifdSize(sub.ifd)
  return size
}

// writes ifd at offset and returns the offset just past it and its sub-IFDs
function writeIfd(out: Uint8Array, view: DataView, ifd: WriteIfd, offset: number): number {
  const subs = ifd.subIfds ?? []
  const entryCount = ifd.entries.length + subs.length
  let dataAt = offset + IFD_COUNT_BYTES + entryCount * IFD_ENTRY_BYTES + IFD_NEXT_BYTES
  for (const entry of ifd.entries) if (outOfLine(entry)) dataAt += padded(entry.value.length)
  // sub-IFDs go after this IFD's own data, in order
  const subOffsets = new Map<number, number>()
  let subAt = dataAt
  for (const sub of subs) {
    subOffsets.set(sub.tag, subAt)
    subAt += ifdSize(sub.ifd)
  }
  const pointers: WriteEntry[] = subs.map((sub) => {
    const value = new Uint8Array(4)
    new DataView(value.buffer).setUint32(0, subOffsets.get(sub.tag) ?? 0, true)
    return { tag: sub.tag, type: TYPE_LONG, count: 1, value }
  })
  // readers expect entries in ascending tag order
  const all = [...ifd.entries, ...pointers].sort((a, b) => a.tag - b.tag)
  view.setUint16(offset, all.length, true)
  let valueAt = offset + IFD_COUNT_BYTES + all.length * IFD_ENTRY_BYTES + IFD_NEXT_BYTES
  all.forEach((entry, k) => {
    const at = offset + IFD_COUNT_BYTES + k * IFD_ENTRY_BYTES
    view.setUint16(at, entry.tag, true)
    view.setUint16(at + 2, entry.type, true)
    view.setUint32(at + 4, entry.count, true)
    if (outOfLine(entry)) {
      view.setUint32(at + 8, valueAt, true)
      out.set(entry.value, valueAt)
      valueAt += padded(entry.value.length)
    } else {
      out.set(entry.value, at + 8)
    }
  })
  // next-IFD offset stays 0: one image, no thumbnail IFD
  let end = subAt
  subs.forEach((sub) => {
    end = Math.max(end, writeIfd(out, view, sub.ifd, subOffsets.get(sub.tag) ?? 0))
  })
  return end
}

// a little-endian TIFF block with ifd0 as its first IFD
export function writeTiff(ifd0: WriteIfd): Uint8Array {
  const out = new Uint8Array(TIFF_HEADER_BYTES + ifdSize(ifd0))
  const view = viewOf(out)
  view.setUint16(0, LITTLE_ENDIAN_MARK)
  view.setUint16(2, TIFF_MAGIC, true)
  view.setUint32(4, TIFF_HEADER_BYTES, true)
  writeIfd(out, view, ifd0, TIFF_HEADER_BYTES)
  return out
}
