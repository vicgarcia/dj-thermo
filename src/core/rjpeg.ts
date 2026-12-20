// DJI R-JPEG radiometric data: read temperatures and measurement params straight from the JPEG
// bytes, and write derived R-JPEGs. no exiftool: ThermalData is the payload of the APP3 segments
// joined in order (verified against `exiftool -b -ThermalData`).
//
// owner: workstream A. this file holds a minimal working decode so the UI can run; A replaces it
// with the full, tested implementation.

import type { ThermalFrame, ThermalParams } from '@shared/types.ts'

// M4T native thermal sensor resolution (the visible JPEG is a 2x upscale)
export const THERMAL_WIDTH = 640
export const THERMAL_HEIGHT = 512

// ThermalData is 14-bit counts stored << 2, i.e. 1/64 K per count
const COUNTS_PER_KELVIN = 64
const KELVIN_OFFSET = 273.15

// the joined APP3 payloads (raw 16-bit little-endian counts)
export function thermalData(jpeg: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = []
  let offset = 2
  while (offset + 4 <= jpeg.length && jpeg[offset] === 0xff && jpeg[offset + 1] !== 0xda) {
    const length = (jpeg[offset + 2] << 8) | jpeg[offset + 3]
    if (jpeg[offset + 1] === 0xe3) parts.push(jpeg.subarray(offset + 4, offset + 2 + length))
    offset += 2 + length
  }
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

// true when the file carries a full ThermalData block. cheap: reads only the header segments
export function isRadiometric(jpeg: Uint8Array): boolean {
  return thermalData(jpeg).length === THERMAL_WIDTH * THERMAL_HEIGHT * 2
}

export function readParams(_jpeg: Uint8Array): ThermalParams {
  // stub: A parses the DJI MakerNote IFD (tags 0x2002–0x2005)
  return { reflectedTempC: null, humidityPct: null, emissivity: null, distanceM: null }
}

// throws when the file has no (or a truncated) ThermalData block
export function decodeThermal(jpeg: Uint8Array): ThermalFrame {
  const data = thermalData(jpeg)
  if (data.length !== THERMAL_WIDTH * THERMAL_HEIGHT * 2) {
    throw new Error(`expected ${THERMAL_WIDTH * THERMAL_HEIGHT * 2} bytes of ThermalData, got ${data.length}`)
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
  return { width: THERMAL_WIDTH, height: THERMAL_HEIGHT, temps, params: readParams(jpeg), minC, maxC }
}

// a new R-JPEG: `picture` (an encoded JPEG, already at the original picture's size, 1280x1024 on the
// M4T) as the visible image, plus only what the temperature data needs: Make/Model, the maker
// note's inline values, DateTimeOriginal, GPS, and the APP3/APP4/APP5 thermal segments byte for
// byte. see derived_rjpeg in the old dji-thermal thermal.py for the full list of what is dropped
export function derivedRjpeg(_original: Uint8Array, _picture: Uint8Array): Uint8Array {
  throw new Error('derivedRjpeg: not implemented (workstream A)')
}
