// DJI R-JPEG radiometric data: read temperatures and measurement params straight from the JPEG
// bytes, and write derived R-JPEGs. no exiftool: ThermalData is the payload of the APP3 segments
// joined in order (verified against `exiftool -b -ThermalData`).

import type { ThermalFrame, ThermalParams } from '@shared/types.ts'
import {
  exifFromSegments,
  pictureSize,
  TAG_DATE_TIME_ORIGINAL,
  TAG_EXIF_IFD,
  TAG_GPS_IFD,
  TAG_IMAGE_DESCRIPTION,
  TAG_MAKE,
  TAG_MAKER_NOTE,
  TAG_MODEL,
  TAG_SOFTWARE,
} from './exif.ts'
import {
  APP1,
  APP3,
  APP4,
  APP5,
  concat,
  headerSegments,
  jpegLayout,
  type Segment,
  segment,
  SOI,
  MARKER_PREFIX,
} from './jpeg.ts'
import {
  asciiEntry,
  bareTiff,
  copyEntry,
  numberValue,
  readIfd,
  typeSize,
  undefinedEntry,
  type WriteEntry,
  writeTiff,
} from './tiff.ts'

// native thermal sensor resolution of the M4T and M3T (the M4T's visible JPEG is a 2x upscale, the
// M3T's is the same size)
export const THERMAL_WIDTH = 640
export const THERMAL_HEIGHT = 512
const THERMAL_BYTES = THERMAL_WIDTH * THERMAL_HEIGHT * 2

// ThermalData is 14-bit counts stored << 2, i.e. 1/64 K per count
const COUNTS_PER_KELVIN = 64
const KELVIN_OFFSET = 273.15

// DJI's thermal params block (APP4) starts with this magic; both the M4T and M3T write it. the
// params follow as little-endian float32 (layout as exiftool's DJI ThermalParams2)
const PARAMS_MAGIC = [0xff, 0xd2, 0xd1, 0xff, 0x69, 0x69, 0x72, 0x70] // ....iirp
const PARAMS_DISTANCE_OFFSET = 36
const PARAMS_EMISSIVITY_OFFSET = 40
const PARAMS_HUMIDITY_OFFSET = 44 // a fraction, 0.5 = 50%
const PARAMS_REFLECTED_OFFSET = 48
const PARAMS_BYTES = 52

// DJI maker note tags (undocumented; meanings inferred, all float32). the M4T writes them; the M3T's
// maker note is only the text "DJI MakerNotes", so its params come from the APP4 block
const TAG_REFLECTED_TEMP = 0x2002
const TAG_HUMIDITY = 0x2003
const TAG_EMISSIVITY = 0x2004
const TAG_DISTANCE = 0x2005

const DERIVED_DESCRIPTION = 'Rendered view; temperatures are in the thermal data'
const DERIVED_SOFTWARE = 'dj-thermo'
const EXIF_HEADER = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]) // "Exif\0\0"

// the segments a derived R-JPEG copies byte for byte: ThermalData, DJI's thermal params block,
// ThermalCalibration
const THERMAL_MARKERS = new Set([APP3, APP4, APP5])

const IFD_COUNT_BYTES = 2
const IFD_ENTRY_BYTES = 12
const IFD_NEXT_BYTES = 4
const INLINE_VALUE_BYTES = 4

function joinedApp3(segments: Segment[]): Uint8Array {
  return concat(segments.filter((s) => s.marker === APP3).map((s) => s.payload))
}

// the joined APP3 payloads (raw 16-bit little-endian counts). empty when there are none
export function thermalData(jpeg: Uint8Array): Uint8Array {
  return joinedApp3(headerSegments(jpeg))
}

// true when the file carries a full ThermalData block. cheap: reads only the header segments.
// never throws, so folder scans can call it on anything
export function isRadiometric(jpeg: Uint8Array): boolean {
  try {
    return thermalData(jpeg).length === THERMAL_BYTES
  } catch {
    return false
  }
}

const NO_PARAMS: ThermalParams = {
  reflectedTempC: null,
  humidityPct: null,
  emissivity: null,
  distanceM: null,
}

// measurement params from the maker note, filling any it lacks from the APP4 block
function paramsFromSegments(segments: Segment[]): ThermalParams {
  const note = makerNoteParams(segments)
  const block = app4Params(segments)
  return {
    reflectedTempC: note.reflectedTempC ?? block.reflectedTempC,
    humidityPct: note.humidityPct ?? block.humidityPct,
    emissivity: note.emissivity ?? block.emissivity,
    distanceM: note.distanceM ?? block.distanceM,
  }
}

function app4Params(segments: Segment[]): ThermalParams {
  const payload = segments.find((s) => s.marker === APP4)?.payload
  if (!payload || payload.length < PARAMS_BYTES) return { ...NO_PARAMS }
  if (PARAMS_MAGIC.some((byte, i) => payload[i] !== byte)) return { ...NO_PARAMS }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
  const value = (offset: number) => {
    const number = view.getFloat32(offset, true)
    return Number.isFinite(number) ? number : null
  }
  const humidity = value(PARAMS_HUMIDITY_OFFSET)
  return {
    reflectedTempC: value(PARAMS_REFLECTED_OFFSET),
    humidityPct: humidity === null ? null : humidity * 100,
    emissivity: value(PARAMS_EMISSIVITY_OFFSET),
    distanceM: value(PARAMS_DISTANCE_OFFSET),
  }
}

function makerNoteParams(segments: Segment[]): ThermalParams {
  const exif = exifFromSegments(segments)
  const note = exif?.exifIfd?.entries.get(TAG_MAKER_NOTE)?.value
  if (!note) return { ...NO_PARAMS }
  // the DJI maker note is a bare little-endian IFD whatever the outer byte order
  const tiff = bareTiff(note, true)
  let entries
  try {
    entries = readIfd(tiff, 0).entries
  } catch {
    return { ...NO_PARAMS }
  }
  const value = (tag: number) => numberValue(tiff, entries.get(tag))
  return {
    reflectedTempC: value(TAG_REFLECTED_TEMP),
    humidityPct: value(TAG_HUMIDITY),
    emissivity: value(TAG_EMISSIVITY),
    distanceM: value(TAG_DISTANCE),
  }
}

// measurement params from the DJI maker note (M4T) or the APP4 params block (M3T). nulls when the
// file has neither
export function readParams(jpeg: Uint8Array): ThermalParams {
  return paramsFromSegments(headerSegments(jpeg))
}

// throws when the file is not a JPEG or has no (or a truncated) ThermalData block
export function decodeThermal(jpeg: Uint8Array): ThermalFrame {
  const segments = headerSegments(jpeg)
  const data = joinedApp3(segments)
  if (data.length === 0) throw new Error('no thermal data: not a radiometric (R-JPEG) image')
  if (data.length !== THERMAL_BYTES) {
    throw new Error(`expected ${THERMAL_BYTES} bytes of ThermalData, got ${data.length}`)
  }
  const counts = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const temps = new Float32Array(THERMAL_WIDTH * THERMAL_HEIGHT)
  let minC = Infinity
  let maxC = -Infinity
  for (let i = 0; i < temps.length; i++) {
    const celsius = counts.getUint16(i * 2, true) / COUNTS_PER_KELVIN - KELVIN_OFFSET
    temps[i] = celsius
    if (celsius < minC) minC = celsius
    if (celsius > maxC) maxC = celsius
  }
  const params = paramsFromSegments(segments)
  return { width: THERMAL_WIDTH, height: THERMAL_HEIGHT, temps, params, minC, maxC }
}

// port of thermal.py _inline_makernote: the DJI maker note (a bare little-endian IFD) reduced to
// the entries whose values are stored inline. larger values point at offsets in the original
// file, which mean nothing once the note moves; the measurement params are all inline
export function inlineMakerNote(note: Uint8Array): Uint8Array {
  if (note.length < IFD_COUNT_BYTES) return new Uint8Array(IFD_COUNT_BYTES + IFD_NEXT_BYTES)
  const view = new DataView(note.buffer, note.byteOffset, note.byteLength)
  const count = Math.min(
    view.getUint16(0, true),
    Math.floor((note.length - IFD_COUNT_BYTES) / IFD_ENTRY_BYTES),
  )
  const kept: Uint8Array[] = []
  for (let k = 0; k < count; k++) {
    const at = IFD_COUNT_BYTES + k * IFD_ENTRY_BYTES
    const size = typeSize(view.getUint16(at + 2, true))
    if (size !== null && size * view.getUint32(at + 4, true) <= INLINE_VALUE_BYTES) {
      kept.push(note.subarray(at, at + IFD_ENTRY_BYTES))
    }
  }
  const head = new Uint8Array(IFD_COUNT_BYTES)
  new DataView(head.buffer).setUint16(0, kept.length, true)
  return concat([head, ...kept, new Uint8Array(IFD_NEXT_BYTES)])
}

function present(entries: (WriteEntry | null)[]): WriteEntry[] {
  return entries.filter((entry): entry is WriteEntry => entry !== null)
}

// the fresh APP1 of a derived R-JPEG: Make/Model (readers only decode DJI's thermal blocks when
// Make is DJI), a description and software tag, DateTimeOriginal, the inline maker note and GPS
function derivedApp1(segments: Segment[]): Uint8Array {
  const exif = exifFromSegments(segments)
  const ifd0 = present([
    exif && copyEntry(exif.tiff, exif.ifd0.entries.get(TAG_MAKE)),
    exif && copyEntry(exif.tiff, exif.ifd0.entries.get(TAG_MODEL)),
    asciiEntry(TAG_IMAGE_DESCRIPTION, DERIVED_DESCRIPTION),
    asciiEntry(TAG_SOFTWARE, DERIVED_SOFTWARE),
  ])
  const exifEntries = present([
    exif && copyEntry(exif.tiff, exif.exifIfd?.entries.get(TAG_DATE_TIME_ORIGINAL)),
  ])
  const note = exif?.exifIfd?.entries.get(TAG_MAKER_NOTE)?.value
  if (note) exifEntries.push(undefinedEntry(TAG_MAKER_NOTE, inlineMakerNote(note)))
  const gpsEntries = present(
    [...(exif?.gpsIfd?.entries.values() ?? [])].map((entry) => exif && copyEntry(exif.tiff, entry)),
  )
  const subIfds = [{ tag: TAG_EXIF_IFD, ifd: { entries: exifEntries } }]
  if (gpsEntries.length > 0) subIfds.push({ tag: TAG_GPS_IFD, ifd: { entries: gpsEntries } })
  const tiff = writeTiff({ entries: ifd0, subIfds })
  return segment(APP1, concat([EXIF_HEADER, tiff]))
}

// port of thermal.py derived_rjpeg. a new R-JPEG: `picture` (an encoded JPEG, already at the
// original picture's size, 1280x1024 on the M4T) as the visible image, plus only what the
// temperature data needs: a fresh APP1 (see derivedApp1) and the APP3/APP4/APP5 thermal segments
// byte for byte. dropped: XMP flight/gimbal/LRF data, serial number, the EXIF thumbnail, the MPF
// grayscale preview, DJI debug/padding segments. reads back identically with decodeThermal,
// readParams and readExif; DJI's own apps may not accept it
export function derivedRjpeg(original: Uint8Array, picture: Uint8Array): Uint8Array {
  const segments = headerSegments(original)
  if (joinedApp3(segments).length === 0) {
    throw new Error('derivedRjpeg: the original has no thermal data (not an R-JPEG)')
  }
  const { head } = jpegLayout(original)
  const thermal = segments
    .filter((s) => s.end <= head && THERMAL_MARKERS.has(s.marker))
    .map((s) => original.subarray(s.start, s.end))

  const pictureSegments = headerSegments(picture)
  const size = (s: Segment[]) => {
    const { width, height } = pictureSize(s)
    return `${width}x${height}`
  }
  const want = size(segments)
  const got = size(pictureSegments)
  if (want !== got) {
    throw new Error(`derivedRjpeg: picture is ${got}, expected the original's size ${want}`)
  }
  const layout = jpegLayout(picture)
  return concat([
    new Uint8Array([MARKER_PREFIX, SOI]),
    derivedApp1(segments),
    ...thermal,
    picture.subarray(layout.head, layout.end),
  ])
}
