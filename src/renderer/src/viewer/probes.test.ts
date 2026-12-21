import { describe, expect, it } from 'vitest'
import { rasterRect } from './masks.ts'
import {
  addArea,
  addPoint,
  areaText,
  emptyProbeSet,
  pointText,
  removePoint,
  setPointLabel,
  setPointVisible,
  visibleProbes,
} from './probes.ts'

// 4x3 frame (8x6 area grid), temps = pixel index
const grid = { width: 4, height: 3, temps: Float32Array.from({ length: 12 }, (_, i) => i) }

describe('probes', () => {
  it('numbers points, relabels, hides and removes them', () => {
    let set = addPoint(emptyProbeSet(4, 3), 3, 2)
    set = addPoint(set, 0, 0)
    expect(set.points.map((point) => point.id)).toEqual(['P1', 'P2'])
    expect(pointText(grid, set.points[0])).toBe('P1  11.0 °C')
    set = setPointLabel(set, 'P1', 'chimney')
    expect(pointText(grid, set.points[0])).toBe('chimney  11.0 °C')
    set = setPointVisible(set, 'P2', false)
    expect(visibleProbes(set).points.map((point) => point.id)).toEqual(['P1'])
    expect(removePoint(set, 'P2')).toMatchObject({ points: [{ id: 'P1' }], hiddenPoints: [] })
  })

  it('makes each shape an A-numbered area with hot and cold spots', () => {
    let set = addArea(emptyProbeSet(4, 3), rasterRect(8, 6, [2, 0], [6, 4]), grid.temps)
    set = addArea(set, rasterRect(8, 6, [0, 0], [2, 2]), grid.temps)
    expect(set.areas.list.map((area) => area.id)).toEqual(['A1', 'A2'])
    const area = set.areas.list[0]
    expect(area.id).toBe('A1')
    expect(area.stats).toMatchObject({ n: 4, max: 6, min: 1, maxAt: [2, 1], minAt: [1, 0] })
    expect(areaText(area)).toBe('A1  max 6.0  min 1.0  avg 3.5 °C')
    expect(visibleProbes(set).areas).toHaveLength(2)
  })
})
