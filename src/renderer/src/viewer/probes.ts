// probes for the viewer: pinned point readings and areas (max / min / mean with the hottest and
// coldest spot) with editable labels. areas are drawn with the mask tools (rect, polygon, auto) and
// reuse the mask model: they live in a MaskSet of their own (ids A1, A2, ...). unlike masks, every
// shape is a probe of its own; there is no adding to or cutting from one. readings always come from the full
// thermal data, independent of masks and thresholds. the model is pure; paintProbes draws on any 2d
// context, on screen (k = device pixel ratio) and onto exports (k = output width / 640).

import { MONO_FONT } from '@pipeline/fonts.ts'
import { fmt } from './format.ts'
import { addMask, commitRegion, emptyMaskSet, type Mask, type MaskSet, outline } from './masks.ts'

// probes get the shape tools except brush, plus point
export type ProbeTool = 'point' | 'rect' | 'poly' | 'auto'

export type PointProbe = { id: string; label: string; x: number; y: number }

export type ProbeSet = {
  points: PointProbe[]
  areas: MaskSet
  hiddenPoints: string[]
  nextPoint: number
}

export type Grid = { width: number; height: number; temps: Float32Array }

export type Context2d = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export function emptyProbeSet(thermalWidth: number, thermalHeight: number): ProbeSet {
  return { points: [], areas: emptyMaskSet(thermalWidth, thermalHeight, 'A'), hiddenPoints: [], nextPoint: 1 }
}

export function probeTemp(grid: Grid, x: number, y: number): number {
  return grid.temps[y * grid.width + x]
}

export function addPoint(set: ProbeSet, x: number, y: number): ProbeSet {
  const id = `P${set.nextPoint}`
  return { ...set, points: [...set.points, { id, label: id, x, y }], nextPoint: set.nextPoint + 1 }
}

// a drawn shape (grid-sized) becomes a new area probe
export function addArea(set: ProbeSet, region: Uint8Array, temps: Float32Array): ProbeSet {
  return { ...set, areas: commitRegion(addMask(set.areas), region, false, temps) }
}

export function setPointLabel(set: ProbeSet, id: string, label: string): ProbeSet {
  return { ...set, points: set.points.map((point) => (point.id === id ? { ...point, label } : point)) }
}

export function setPointVisible(set: ProbeSet, id: string, visible: boolean): ProbeSet {
  const hiddenPoints = set.hiddenPoints.filter((other) => other !== id)
  return { ...set, hiddenPoints: visible ? hiddenPoints : [...hiddenPoints, id] }
}

export function removePoint(set: ProbeSet, id: string): ProbeSet {
  return {
    ...set,
    points: set.points.filter((point) => point.id !== id),
    hiddenPoints: set.hiddenPoints.filter((other) => other !== id),
  }
}

// the text a probe shows on the image
export function pointText(grid: Grid, point: PointProbe): string {
  return `${point.label}  ${fmt(probeTemp(grid, point.x, point.y), 1)} °C`
}

export function areaText(area: Mask): string {
  if (!('mean' in area.stats)) return area.label
  const { max, min, mean } = area.stats
  return `${area.label}  max ${fmt(max, 1)}  min ${fmt(min, 1)}  avg ${fmt(mean, 1)} °C`
}

// ---- drawing ----

// what gets drawn: the shown points and non-empty areas
export type ProbeMarks = {
  points: PointProbe[]
  areas: Mask[]
  gridWidth: number
  gridHeight: number
}

export function visibleProbes(set: ProbeSet): ProbeMarks {
  return {
    points: set.points.filter((point) => !set.hiddenPoints.includes(point.id)),
    areas: set.areas.list.filter((area) => !set.areas.hidden.includes(area.id) && area.stats.n > 0),
    gridWidth: set.areas.width,
    gridHeight: set.areas.height,
  }
}

export const HOT = '#ff5a4f'
export const COLD = '#4fc3ff'
const LABEL_TEXT = '#e6e6e6'
const LABEL_BACK = 'rgba(0,0,0,.72)'

// draws the probes onto a canvas covering the thermal frame (width x height canvas px)
export function paintProbes(o: Context2d, grid: Grid, marks: ProbeMarks, width: number, height: number, k: number) {
  if (!marks.points.length && !marks.areas.length) return
  const sx = width / grid.width
  const sy = height / grid.height
  const cx = (x: number) => (x + 0.5) * sx
  const cy = (y: number) => (y + 0.5) * sy
  o.save()
  o.font = `${11 * k}px ${MONO_FONT}`
  o.textBaseline = 'middle'
  for (const area of marks.areas) {
    if (!('mean' in area.stats)) continue
    const { segments, box } = outline(area.data, marks.gridWidth, marks.gridHeight)
    const gx = width / marks.gridWidth
    const gy = height / marks.gridHeight
    o.beginPath()
    for (let i = 0; i < segments.length; i += 4) {
      o.moveTo(segments[i] * gx, segments[i + 1] * gy)
      o.lineTo(segments[i + 2] * gx, segments[i + 3] * gy)
    }
    o.setLineDash([5 * k, 3 * k])
    o.strokeStyle = '#000'
    o.lineWidth = 3 * k
    o.stroke()
    o.strokeStyle = '#fff'
    o.lineWidth = 1.5 * k
    o.stroke()
    o.setLineDash([])
    triangle(o, cx(area.stats.maxAt[0]), cy(area.stats.maxAt[1]), HOT, -1, k)
    triangle(o, cx(area.stats.minAt[0]), cy(area.stats.minAt[1]), COLD, 1, k)
    if (box) label(o, box.x0 * gx, box.y0 * gy - 10 * k, areaText(area), k, width, height)
  }
  for (const point of marks.points) {
    const x = cx(point.x)
    const y = cy(point.y)
    const r = 6 * k
    // dark halo for contrast on any palette
    o.strokeStyle = '#000'
    o.lineWidth = 3.5 * k
    crosshair(o, x, y, r)
    o.strokeStyle = '#fff'
    o.lineWidth = 1.5 * k
    crosshair(o, x, y, r)
    label(o, x + 2.5 * r, y - 1.5 * r, pointText(grid, point), k, width, height)
  }
  o.restore()
}

function crosshair(o: Context2d, x: number, y: number, r: number) {
  o.beginPath()
  o.arc(x, y, r, 0, 2 * Math.PI)
  o.moveTo(x - 2 * r, y)
  o.lineTo(x - r, y)
  o.moveTo(x + r, y)
  o.lineTo(x + 2 * r, y)
  o.moveTo(x, y - 2 * r)
  o.lineTo(x, y - r)
  o.moveTo(x, y + r)
  o.lineTo(x, y + 2 * r)
  o.stroke()
}

// hottest (pointing up, dir -1) / coldest (pointing down, dir 1) spot in a box
function triangle(o: Context2d, x: number, y: number, color: string, dir: number, k: number) {
  const r = 5 * k
  o.fillStyle = color
  o.strokeStyle = '#000'
  o.lineWidth = 1.2 * k
  o.beginPath()
  o.moveTo(x, y + dir * r)
  o.lineTo(x - r, y - dir * r)
  o.lineTo(x + r, y - dir * r)
  o.closePath()
  o.fill()
  o.stroke()
}

// text on a dark rounded chip, kept inside the canvas
function label(o: Context2d, x: number, y: number, text: string, k: number, width: number, height: number) {
  const pad = 4 * k
  const w = o.measureText(text).width + 2 * pad
  const h = 16 * k
  const left = Math.max(0, Math.min(x, width - w))
  const middle = Math.max(h / 2, Math.min(y, height - h / 2))
  o.fillStyle = LABEL_BACK
  o.beginPath()
  o.roundRect(left, middle - h / 2, w, h, 3 * k)
  o.fill()
  o.fillStyle = LABEL_TEXT
  o.fillText(text, left + pad, middle)
}
