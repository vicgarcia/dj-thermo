import { describe, expect, it } from 'vitest'
import { goldenMeta, readBytes, THERMAL_PATH, VISUAL_PATH } from '../../tests/fixtures.ts'
import { jpegSize } from './jpegsize.ts'

describe('jpegSize', () => {
  it('reads the frame size of both sample frames', () => {
    const meta = goldenMeta()
    const [vw, vh] = meta.exif.visual_size
    expect(jpegSize(readBytes(VISUAL_PATH))).toEqual({ width: vw, height: vh })
    const [tw, th] = meta.exif.picture_size
    expect(jpegSize(readBytes(THERMAL_PATH))).toEqual({ width: tw, height: th })
  })

  it('rejects other bytes', () => {
    expect(() => jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow()
  })
})
