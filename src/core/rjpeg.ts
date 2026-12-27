// DJI R-JPEG radiometric data: read temperatures and measurement params straight from the JPEG
// bytes. no exiftool: ThermalData is the payload of the APP3 segments joined in order (verified
// against `exiftool -b -ThermalData`). the app only reads these files; it never writes one.

import type { ThermalFrame, ThermalParams } from '@shared/types.ts'
import { exifFromSegments, TAG_MAKER_NOTE } from './exif.ts'
import { APP3, APP4, concat, headerSegments, type Segment } from './jpeg.ts'
import { bareTiff, numberValue, readIfd } from './tiff.ts'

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
