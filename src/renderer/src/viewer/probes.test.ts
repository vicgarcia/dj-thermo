import { describe, expect, it } from 'vitest'
import { addBox, addPoint, boxStats, dragBox, emptyProbeSet, probeText, relabel, removeProbe } from './probes.ts'

// 4x3 frame, temps = pixel index
const grid = { width: 4, height: 3, temps: Float32Array.from({ length: 12 }, (_, i) => i) }

describe('probes', () => {
  it('reads box stats with hot and cold spots', () => {
    expect(boxStats(grid, 1, 0, 3, 2)).toEqual({ max: 6, min: 1, mean: 3.5, maxAt: [2, 1], minAt: [1, 0] })
  })

  it('turns a drag into an inclusive box and a click into nothing', () => {
    expect(dragBox([2, 1], [0, 0])).toEqual({ x0: 0, y0: 0, x1: 3, y1: 2 })
    expect(dragBox([1, 1], [1, 1])).toBeNull()
    expect(dragBox([1, 1], [2, 1])).toBeNull()
  })

  it('numbers points and boxes separately, relabels and removes', () => {
    let set = addPoint(emptyProbeSet(), 3, 2)
    set = addBox(set, grid, { x0: 0, y0: 0, x1: 2, y1: 2 })
    set = addPoint(set, 0, 0)
    expect(set.list.map((probe) => probe.id)).toEqual(['P1', 'B1', 'P2'])
    expect(probeText(grid, set.list[0])).toBe('P1  11.0 °C')
    expect(probeText(grid, set.list[1])).toBe('B1  max 5.0  min 0.0  avg 2.5 °C')
    set = relabel(set, 'P1', 'chimney')
    expect(probeText(grid, set.list[0])).toBe('chimney  11.0 °C')
    expect(removeProbe(set, 'B1').list.map((probe) => probe.id)).toEqual(['P1', 'P2'])
  })
})
