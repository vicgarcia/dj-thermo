import { describe, expect, it } from 'vitest'
import { goldenMeta, goldenTemps, readBytes, THERMAL_PATH, VISUAL_PATH } from '../../tests/fixtures.ts'
import { decodeThermal, isRadiometric } from './rjpeg.ts'

describe('decodeThermal', () => {
  it('matches the python temperatures', () => {
    const frame = decodeThermal(readBytes(THERMAL_PATH))
    const golden = goldenTemps()
    const meta = goldenMeta()
    expect([frame.width, frame.height]).toEqual([meta.width, meta.height])
    let worst = 0
    for (let i = 0; i < golden.length; i++) worst = Math.max(worst, Math.abs(frame.temps[i] - golden[i]))
    expect(worst).toBeLessThan(1e-4)
    expect(frame.minC).toBeCloseTo(meta.temp_min_c, 4)
    expect(frame.maxC).toBeCloseTo(meta.temp_max_c, 4)
  })

  it('tells radiometric frames from visual frames', () => {
    expect(isRadiometric(readBytes(THERMAL_PATH))).toBe(true)
    expect(isRadiometric(readBytes(VISUAL_PATH))).toBe(false)
  })
})
