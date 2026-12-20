// probes for the viewer: pinned point readings and boxes (max / min / mean) with editable labels.
// ports the old viewer's static/probes.js. readings always come from the full thermal data,
// independent of masks and thresholds. the model is pure; paintProbes draws on any 2d context, on
// screen (k = device pixel ratio) and onto exports (k = output width / 640).

import { fmt } from './format.ts'

export type ProbeTool = 'point' | 'box'

export type BoxStats = { max: number; min: number; mean: number; maxAt: [number, number]; minAt: [number, number] }

export type Probe =
  | { id: string; kind: 'point'; label: string; x: number; y: number }
  // x1 / y1 exclusive, thermal px
  | { id: string; kind: 'box'; label: string; x0: number; y0: number; x1: number; y1: number; stats: BoxStats }

export type ProbeSet = { list: Probe[]; next: { point: number; box: number } }

export type Grid = { width: number; height: number; temps: Float32Array }

export type Context2d = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

const MIN_BOX_SIZE = 2 // thermal px per side for a drag to count as a box

export function emptyProbeSet(): ProbeSet {
  return { list: [], next: { point: 1, box: 1 } }
}

export function probeTemp(grid: Grid, x: number, y: number): number {
  return grid.temps[y * grid.width + x]
}

// max / min (with locations) and mean over thermal pixels [x0, x1) x [y0, y1)
export function boxStats(grid: Grid, x0: number, y0: number, x1: number, y1: number): BoxStats {
  let max = -Infinity
  let min = Infinity
  let sum = 0
  let maxAt: [number, number] = [x0, y0]
  let minAt: [number, number] = [x0, y0]
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const value = probeTemp(grid, x, y)
      sum += value
      if (value > max) {
        max = value
        maxAt = [x, y]
      }
      if (value < min) {
        min = value
        minAt = [x, y]
      }
    }
  }
  return { max, min, mean: sum / ((x1 - x0) * (y1 - y0)), maxAt, minAt }
}

export function addPoint(set: ProbeSet, x: number, y: number): ProbeSet {
  const id = `P${set.next.point}`
  return {
    list: [...set.list, { id, kind: 'point', label: id, x, y }],
    next: { ...set.next, point: set.next.point + 1 },
  }
}

// the box spanned by two dragged-over pixels (both included); null for a click
export function dragBox(
  a: [number, number],
  b: [number, number],
): { x0: number; y0: number; x1: number; y1: number } | null {
  const x0 = Math.min(a[0], b[0])
  const y0 = Math.min(a[1], b[1])
  const x1 = Math.max(a[0], b[0]) + 1
  const y1 = Math.max(a[1], b[1]) + 1
  return x1 - x0 >= MIN_BOX_SIZE && y1 - y0 >= MIN_BOX_SIZE ? { x0, y0, x1, y1 } : null
}

export function addBox(
  set: ProbeSet,
  grid: Grid,
  box: { x0: number; y0: number; x1: number; y1: number },
): ProbeSet {
  const id = `B${set.next.box}`
  const stats = boxStats(grid, box.x0, box.y0, box.x1, box.y1)
  return {
    list: [...set.list, { id, kind: 'box', label: id, ...box, stats }],
    next: { ...set.next, box: set.next.box + 1 },
  }
}

export function relabel(set: ProbeSet, id: string, label: string): ProbeSet {
  return { ...set, list: set.list.map((probe) => (probe.id === id ? { ...probe, label } : probe)) }
}

export function removeProbe(set: ProbeSet, id: string): ProbeSet {
  return { ...set, list: set.list.filter((probe) => probe.id !== id) }
}

// the text a probe shows on the image
export function probeText(grid: Grid, probe: Probe): string {
  if (probe.kind === 'point') return `${probe.label}  ${fmt(probeTemp(grid, probe.x, probe.y), 1)} °C`
  const { max, min, mean } = probe.stats
  return `${probe.label}  max ${fmt(max, 1)}  min ${fmt(min, 1)}  avg ${fmt(mean, 1)} °C`
}

// ---- drawing ----

export const HOT = '#ff5a4f'
export const COLD = '#4fc3ff'
const LABEL_TEXT = '#e6e6e6'
const LABEL_BACK = 'rgba(0,0,0,.72)'

// draws the probes onto a canvas covering the thermal frame (width x height canvas px)
export function paintProbes(o: Context2d, grid: Grid, probes: Probe[], width: number, height: number, k: number) {
  if (!probes.length) return
  const sx = width / grid.width
  const sy = height / grid.height
  const cx = (x: number) => (x + 0.5) * sx
  const cy = (y: number) => (y + 0.5) * sy
  o.save()
  o.font = `${11 * k}px ui-monospace, Menlo, monospace`
  o.textBaseline = 'middle'
  for (const probe of probes) {
    if (probe.kind === 'point') {
      const x = cx(probe.x)
      const y = cy(probe.y)
      const r = 6 * k
      // dark halo for contrast on any palette
      o.strokeStyle = '#000'
      o.lineWidth = 3.5 * k
      crosshair(o, x, y, r)
      o.strokeStyle = '#fff'
      o.lineWidth = 1.5 * k
      crosshair(o, x, y, r)
      label(o, x + 2.5 * r, y - 1.5 * r, probeText(grid, probe), k, width, height)
    } else {
      const x0 = probe.x0 * sx
      const y0 = probe.y0 * sy
      const w = (probe.x1 - probe.x0) * sx
      const h = (probe.y1 - probe.y0) * sy
      o.setLineDash([5 * k, 3 * k])
      o.strokeStyle = '#000'
      o.lineWidth = 3 * k
      o.strokeRect(x0, y0, w, h)
      o.strokeStyle = '#fff'
      o.lineWidth = 1.5 * k
      o.strokeRect(x0, y0, w, h)
      o.setLineDash([])
      triangle(o, cx(probe.stats.maxAt[0]), cy(probe.stats.maxAt[1]), HOT, -1, k)
      triangle(o, cx(probe.stats.minAt[0]), cy(probe.stats.minAt[1]), COLD, 1, k)
      label(o, x0, y0 - 10 * k, probeText(grid, probe), k, width, height)
    }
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
