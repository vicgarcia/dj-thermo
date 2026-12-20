import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GOLDEN, goldenMeta, readBytes, THERMAL_PATH, VISUAL_PATH } from '../../tests/fixtures.ts'
import { readExif } from './exif.ts'

function dmsToDegrees([deg, min, sec]: [number, number, number], ref: string): number {
  const value = deg + min / 60 + sec / 3600
  return ref === 'S' || ref === 'W' ? -value : value
}

describe('readExif', () => {
  it('matches the golden EXIF fields on the little-endian thermal frame', () => {
    const exif = readExif(readBytes(THERMAL_PATH))
    const golden = goldenMeta().exif
    expect(exif.make).toBe(golden.make)
    expect(exif.model).toBe(golden.model)
    expect(exif.dateTimeOriginal).toBe(golden.date_time_original)
    expect([exif.pictureWidth, exif.pictureHeight]).toEqual(golden.picture_size)
    expect(exif.focalLength35mm).toBe(52)
    expect(exif.gps).not.toBeNull()
    const gps = exif.gps!
    expect(gps.latitude).toBeCloseTo(dmsToDegrees(golden.gps_latitude, golden.gps_latitude_ref), 9)
    expect(gps.longitude).toBeCloseTo(
      dmsToDegrees(golden.gps_longitude, golden.gps_longitude_ref),
      9,
    )
    expect(gps.longitude).toBeLessThan(0)
    // GPSAltitudeRef 1 is below sea level (exiftool -n gives -9.811)
    expect(gps.altitudeM).toBeCloseTo(-9.811, 6)
  })

  it('reads the visual frame size from its SOF and its 35 mm focal length', () => {
    const exif = readExif(readBytes(VISUAL_PATH))
    expect([exif.pictureWidth, exif.pictureHeight]).toEqual(goldenMeta().exif.visual_size)
    expect(exif.focalLength35mm).toBe(24)
    expect(exif.gps?.altitudeM).toBeCloseTo(-9.798, 6)
  })

  it('reads a big-endian EXIF block (the python-written derived.jpg)', () => {
    const exif = readExif(readBytes(join(GOLDEN, 'derived.jpg')))
    const golden = goldenMeta().exif
    expect(exif.make).toBe(golden.make)
    expect(exif.model).toBe(golden.model)
    expect(exif.dateTimeOriginal).toBe(golden.date_time_original)
    expect(exif.gps?.latitude).toBeCloseTo(
      dmsToDegrees(golden.gps_latitude, golden.gps_latitude_ref),
      9,
    )
    expect(exif.gps?.altitudeM).toBeCloseTo(-9.811, 6)
  })

  it('gives nulls and the picture size for a JPEG without EXIF', () => {
    // SOI, a 32x16 grayscale SOF0, an empty SOS, EOI
    const bare = new Uint8Array([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x20, 0x01, 0x01, 0x11, 0x00,
      0xff, 0xda, 0x00, 0x02, 0xff, 0xd9,
    ])
    expect(readExif(bare)).toEqual({
      make: null,
      model: null,
      dateTimeOriginal: null,
      focalLength35mm: null,
      gps: null,
      pictureWidth: 32,
      pictureHeight: 16,
    })
  })

  it('throws clear errors on bad input', () => {
    expect(() => readExif(new TextEncoder().encode('not a jpeg at all'))).toThrow(/not a JPEG/)
    expect(() => readExif(new Uint8Array())).toThrow(/not a JPEG/)
    expect(() => readExif(readBytes(THERMAL_PATH).subarray(0, 5000))).toThrow(/truncated/)
  })
})
