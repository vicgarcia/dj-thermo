import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  GOLDEN,
  goldenMeta,
  goldenTemps,
  M3T_THERMAL_PATH,
  M3T_VISUAL_PATH,
  readBytes,
  THERMAL_PATH,
  VISUAL_PATH,
} from '../../tests/fixtures.ts'
import { readExif } from './exif.ts'
import { concat, headerSegments, jpegLayout } from './jpeg.ts'
import { decodeThermal, isRadiometric, readParams, thermalData } from './rjpeg.ts'

const thermal = readBytes(THERMAL_PATH)
const visual = readBytes(VISUAL_PATH)

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

// a valid 1280x1024 JPEG with no DJI maker note: the visible picture of the python library's derived
// R-JPEG (golden/derived.jpg, kept as a sample of a big-endian EXIF block)
function testPicture(): Uint8Array {
  const derived = readBytes(join(GOLDEN, 'derived.jpg'))
  const { head, end } = jpegLayout(derived)
  return concat([new Uint8Array([0xff, 0xd8]), derived.subarray(head, end)])
}

describe('decodeThermal', () => {
  it('matches the python temperatures', () => {
    const frame = decodeThermal(thermal)
    const golden = goldenTemps()
    const meta = goldenMeta()
    expect([frame.width, frame.height]).toEqual([meta.width, meta.height])
    let worst = 0
    for (let i = 0; i < golden.length; i++) {
      worst = Math.max(worst, Math.abs(frame.temps[i] - golden[i]))
    }
    expect(worst).toBeLessThan(1e-4)
    expect(frame.minC).toBeCloseTo(meta.temp_min_c, 4)
    expect(frame.maxC).toBeCloseTo(meta.temp_max_c, 4)
  })

  it('reads the same raw counts as the python library', () => {
    expect(sha256(thermalData(thermal))).toBe(goldenMeta().raw_sha256)
  })

  it('tells radiometric frames from visual frames', () => {
    expect(isRadiometric(thermal)).toBe(true)
    expect(isRadiometric(visual)).toBe(false)
    expect(isRadiometric(new Uint8Array([1, 2, 3]))).toBe(false)
    expect(isRadiometric(thermal.subarray(0, 100_000))).toBe(false)
  })
})

describe('readParams', () => {
  it('matches the golden maker note params', () => {
    const params = readParams(thermal)
    const golden = goldenMeta().params
    expect(params.reflectedTempC).toBeCloseTo(golden.reflected_temp_c, 5)
    expect(params.humidityPct).toBeCloseTo(golden.humidity_pct, 5)
    expect(params.emissivity).toBeCloseTo(golden.emissivity, 6)
    expect(params.distanceM).toBeCloseTo(golden.distance_m, 5)
    expect(decodeThermal(thermal).params).toEqual(params)
  })

  it('reads the maker note inside a big-endian EXIF block', () => {
    expect(readParams(readBytes(join(GOLDEN, 'derived.jpg')))).toEqual(readParams(thermal))
  })

  it('gives nulls for a file with no DJI maker note', () => {
    expect(readParams(testPicture())).toEqual({
      reflectedTempC: null,
      humidityPct: null,
      emissivity: null,
      distanceM: null,
    })
  })
})

describe('invalid input', () => {
  it('rejects a non-JPEG', () => {
    const text = new TextEncoder().encode('hello, this is not an image')
    expect(() => decodeThermal(text)).toThrow(/not a JPEG/)
    expect(() => readParams(text)).toThrow(/not a JPEG/)
    expect(() => jpegLayout(text)).toThrow(/not a JPEG/)
  })

  it('rejects a visual JPEG with no thermal data', () => {
    expect(() => decodeThermal(visual)).toThrow(/no thermal data/)
  })

  it('rejects truncated files without hanging', () => {
    for (const length of [1, 2, 3, 5, 100, 20_000, 300_000]) {
      expect(() => decodeThermal(thermal.subarray(0, length)), `${length} bytes`).toThrow(
        /truncated|not a JPEG/,
      )
    }
    // cut inside the scan: the header (and so the temps) survive
    expect(decodeThermal(thermal.subarray(0, thermal.length - 1000)).width).toBe(640)
    // a picture cut inside its scan has no end marker to find
    expect(() => jpegLayout(testPicture().subarray(0, 50_000))).toThrow(/truncated/)
  })

  it('rejects garbage after SOI', () => {
    expect(() => decodeThermal(new Uint8Array([0xff, 0xd8, 0x12, 0x34]))).toThrow(/bad JPEG marker/)
  })
})

// the Mavic 3T writes the same ThermalData (kelvin x 64) but keeps its measurement params only in the
// APP4 block, and its visible thermal picture is 640x512 rather than 2x
describe('M3T', () => {
  const m3t = readBytes(M3T_THERMAL_PATH)

  it('decodes the thermal frame to plausible temperatures', () => {
    expect(isRadiometric(m3t)).toBe(true)
    expect(isRadiometric(readBytes(M3T_VISUAL_PATH))).toBe(false)
    const frame = decodeThermal(m3t)
    expect([frame.width, frame.height]).toEqual([640, 512])
    // a sunlit roof around 27 °C, late afternoon; a few metal vent pixels reflect the cold sky
    const meanC = frame.temps.reduce((sum, t) => sum + t, 0) / frame.temps.length
    expect(meanC).toBeGreaterThan(20)
    expect(meanC).toBeLessThan(35)
    expect(frame.minC).toBeGreaterThan(-20)
    expect(frame.maxC).toBeLessThan(60)
    const first = new DataView(thermalData(m3t).buffer, thermalData(m3t).byteOffset).getUint16(0, true)
    expect(frame.temps[0]).toBeCloseTo(first / 64 - 273.15, 4)
  })

  it('reads the params from the APP4 block', () => {
    const params = readParams(m3t)
    expect(params.reflectedTempC).toBeCloseTo(25, 5)
    expect(params.humidityPct).toBeCloseTo(50, 5)
    expect(params.emissivity).toBeCloseTo(0.95, 6)
    expect(params.distanceM).toBeCloseTo(9.27, 5)
  })

  it('reads the M4T APP4 block the same as its maker note', () => {
    const segments = headerSegments(thermal).filter((s) => s.marker !== 0xe1)
    // without the EXIF block only APP4 is left to read
    const app4Only = concat([
      new Uint8Array([0xff, 0xd8]),
      ...segments.map((s) => thermal.subarray(s.start, s.end)),
      thermal.subarray(jpegLayout(thermal).head, jpegLayout(thermal).end),
    ])
    const fromApp4 = readParams(app4Only)
    const fromNote = readParams(thermal)
    // APP4 keeps the reflected temperature at a coarser step (29.125 against 29.12)
    expect(fromApp4.reflectedTempC).toBeCloseTo(fromNote.reflectedTempC!, 1)
    expect(fromApp4.humidityPct).toBeCloseTo(fromNote.humidityPct!, 4)
    expect(fromApp4.emissivity).toBeCloseTo(fromNote.emissivity!, 6)
    expect(fromApp4.distanceM).toBeCloseTo(fromNote.distanceM!, 4)
  })

  it('reads the exif both frames need', () => {
    const t = readExif(m3t)
    const v = readExif(readBytes(M3T_VISUAL_PATH))
    expect([t.model, v.model]).toEqual(['M3T', 'M3T'])
    expect([t.pictureWidth, t.pictureHeight]).toEqual([640, 512])
    expect([v.pictureWidth, v.pictureHeight]).toEqual([4000, 3000])
    expect([t.focalLength35mm, v.focalLength35mm]).toEqual([40, 24])
  })
})
