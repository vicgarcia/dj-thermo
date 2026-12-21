import { describe, expect, it } from 'vitest'
import {
  addMask,
  appliedMembership,
  commitRegion,
  draftRegion,
  emptyMaskSet,
  membership,
  outline,
  rasterPolygon,
  rasterRect,
  rasterStroke,
  removeMask,
  resampleMask,
  setApply,
  setLabel,
  setVisible,
  thermalGrayRgba,
  tintRgba,
} from './masks.ts'

const count = (data: Uint8Array) => data.reduce((sum, value) => sum + value, 0)

// a 4x3 thermal frame (8x6 grid) with temps = pixel index
const W = 4
const H = 3
const temps = Float32Array.from({ length: W * H }, (_, i) => i)

describe('rasterizing', () => {
  it('fills a rect by pixel centers, in either drag direction', () => {
    const a = rasterRect(8, 6, [1, 1], [4, 3])
    expect(count(a)).toBe(6)
    expect(a[1 * 8 + 1]).toBe(1)
    expect(a[3 * 8 + 1]).toBe(0)
    expect(rasterRect(8, 6, [4, 3], [1, 1])).toEqual(a)
  })

  it('fills a polygon like a canvas fill', () => {
    // right triangle covering the lower-left half of a 4x4 square
    const tri = rasterPolygon(4, 4, [
      [0, 0],
      [0, 4],
      [4, 4],
    ])
    expect(count(tri)).toBe(6)
    expect(tri[12]).toBe(1)
    expect(tri[3]).toBe(0)
    const square = rasterPolygon(8, 6, [
      [2, 2],
      [6, 2],
      [6, 4],
      [2, 4],
    ])
    expect(square).toEqual(rasterRect(8, 6, [2, 2], [6, 4]))
  })

  it('strokes a round brush and dots a single point', () => {
    const dot = rasterStroke(10, 10, [[5, 5]], 2)
    expect(count(dot)).toBe(4)
    const line = rasterStroke(10, 10, [
      [1, 5],
      [9, 5],
    ], 2)
    expect(line[4 * 10 + 5]).toBe(1)
    expect(line[5 * 10 + 5]).toBe(1)
    expect(line[2 * 10 + 5]).toBe(0)
  })

  it('ignores a click-sized rect and a two-corner polygon', () => {
    expect(draftRegion({ kind: 'rect', a: [1, 1], b: [2, 2], subtract: false }, 8, 6, 4)).toBeNull()
    expect(draftRegion({ kind: 'poly', pts: [[0, 0], [4, 4]], cursor: null, subtract: false }, 8, 6, 4)).toBeNull()
  })
})

describe('outline', () => {
  it('merges unit edges into runs and boxes the covered pixels', () => {
    // a 2x2 square at (1, 1) on a 4x4 grid: four sides of length 2
    const data = rasterRect(4, 4, [1, 1], [3, 3])
    const { segments, box } = outline(data, 4, 4)
    expect(segments.length / 4).toBe(4)
    expect(box).toEqual({ x0: 1, y0: 1, x1: 3, y1: 3 })
    expect(outline(data, 4, 4).segments).toBe(segments)
    expect(outline(new Uint8Array(16), 4, 4).box).toBeNull()
  })
})

describe('membership', () => {
  it('needs half of a 2x2 block', () => {
    const grid = new Uint8Array(8 * 6)
    grid[0] = 1 // one of four: out
    grid[2] = 1
    grid[3] = 1 // two of four: in
    expect([...membership(grid, 8, 6)]).toEqual([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  })
})

describe('mask sets', () => {
  it('names new masks from the set prefix and relabels them', () => {
    let set = addMask(emptyMaskSet(W, H, 'A'))
    expect(set.list[0]).toMatchObject({ id: 'A1', label: 'A1' })
    set = setLabel(set, 'A1', 'roof')
    expect(set.list[0].label).toBe('roof')
  })

  it('commits to a new active mask, then subtracts', () => {
    let set = emptyMaskSet(W, H)
    set = commitRegion(set, rasterRect(8, 6, [0, 0], [4, 4]), false, temps)
    expect(set.list).toHaveLength(1)
    expect(set.active).toBe('M1')
    expect(set.list[0].stats).toEqual({
      n: 4,
      min: 0,
      max: 5,
      mean: 2.5,
      pct: (4 / 12) * 100,
      maxAt: [1, 1],
      minAt: [0, 0],
    })
    set = commitRegion(set, rasterRect(8, 6, [0, 0], [2, 4]), true, temps)
    expect(set.list[0].stats).toMatchObject({ n: 2, min: 1, max: 5 })
  })

  it('selects the union of applied masks, or null', () => {
    let set = emptyMaskSet(W, H)
    expect(appliedMembership(set.list, 8, 6)).toBeNull()
    set = commitRegion(set, rasterRect(8, 6, [0, 0], [2, 2]), false, temps)
    set = addMask(set)
    set = commitRegion(set, rasterRect(8, 6, [6, 4], [8, 6]), false, temps)
    expect(count(appliedMembership(set.list, 8, 6)!)).toBe(2)
    set = setApply(set, 'M2', false)
    expect(count(appliedMembership(set.list, 8, 6)!)).toBe(1)
    set = addMask(set) // applied but empty: adds nothing
    expect(count(appliedMembership(set.list, 8, 6)!)).toBe(1)
    set = setApply(set, 'M1', false)
    expect(appliedMembership(set.list, 8, 6)).toBeNull()
  })

  it('keeps list identity when only visibility or the active mask changes', () => {
    let set = commitRegion(emptyMaskSet(W, H), rasterRect(8, 6, [0, 0], [8, 6]), false, temps)
    const list = set.list
    set = setVisible(set, 'M1', false)
    expect(set.list).toBe(list)
    expect(tintRgba(set).some((v) => v > 0)).toBe(false)
    set = setVisible(set, 'M1', true)
    expect(tintRgba(set).some((v) => v > 0)).toBe(true)
  })

  it('moves the active mask on delete', () => {
    let set = addMask(addMask(emptyMaskSet(W, H)))
    expect(set.active).toBe('M2')
    set = removeMask(set, 'M2')
    expect(set.active).toBe('M1')
    expect(removeMask(set, 'M1').active).toBeNull()
  })
})

describe('sam helpers', () => {
  it('grays p1–p99 of the frame', () => {
    const rgba = thermalGrayRgba(temps)
    expect(rgba[0]).toBe(0)
    expect(rgba[(W * H - 1) * 4]).toBe(255)
    expect(rgba[3]).toBe(255)
  })

  it('resamples a mask by nearest neighbour', () => {
    const small = Uint8Array.from([1, 0, 0, 1])
    expect([...resampleMask(small, 2, 2, 4, 2)]).toEqual([1, 1, 0, 0, 0, 0, 1, 1])
    expect(resampleMask(small, 2, 2, 2, 2)).toBe(small)
  })
})
