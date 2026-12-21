// masks for the viewer: rect / polygon / brush / auto (segment anything). ports the old viewer's
// static/masks.js model into pure functions (no DOM), so they run in tests too. probes reuse the
// same sets for their areas (see probes.ts), with their own id prefix.
//
// masks live on a grid at 2x thermal resolution (the aligned visual's resolution), so edges drawn on
// the visual stay sharp. a thermal pixel belongs to a mask when at least half of its 2x2 block is
// covered. mask sets are immutable: every edit returns a new set, and `list` changes only when a
// mask's pixels, apply flag or stats change (so the selection can be memoized on it).

export const MASK_SCALE = 2 // mask grid px per thermal px
export const MASK_COLORS = ['#4fc3ff', '#7cfc9a', '#ff6bd6', '#ffd54f', '#b39ddb', '#ff8a65']

export type Point = [number, number]
// the shape tools; 'auto' is segment anything
export type RegionTool = 'rect' | 'poly' | 'brush' | 'auto'

// maxAt / minAt: the hottest and coldest thermal pixel
export type MaskStats =
  | { n: 0 }
  | { n: number; min: number; max: number; mean: number; pct: number; maxAt: [number, number]; minAt: [number, number] }

export type Mask = {
  id: string
  label: string // editable; starts as the id
  color: string
  data: Uint8Array // grid-sized, 1 = covered
  apply: boolean // applied masks limit the histogram and band to their pixels
  stats: MaskStats
}

export type MaskSet = {
  prefix: string // ids are prefix + number: M1, M2 for masks, A1, A2 for probe areas
  width: number // grid size
  height: number
  list: Mask[]
  active: string | null
  hidden: string[] // ids not drawn on the stage; kept out of `list` so hiding doesn't reselect
  next: number
}

// a shape being drawn, in grid px
export type MaskDraft =
  | { kind: 'rect'; a: Point; b: Point; subtract: boolean }
  | { kind: 'poly'; pts: Point[]; cursor: Point | null; subtract: boolean }
  | { kind: 'brush'; pts: Point[]; subtract: boolean }

// grid px a rect needs on each side to count as a drag rather than a click
const MIN_RECT_SIZE = 2

export function emptyMaskSet(thermalWidth: number, thermalHeight: number, prefix = 'M'): MaskSet {
  return {
    prefix,
    width: thermalWidth * MASK_SCALE,
    height: thermalHeight * MASK_SCALE,
    list: [],
    active: null,
    hidden: [],
    next: 1,
  }
}

export function addMask(set: MaskSet): MaskSet {
  const id = `${set.prefix}${set.next}`
  const mask: Mask = {
    id,
    label: id,
    color: MASK_COLORS[(set.next - 1) % MASK_COLORS.length],
    data: new Uint8Array(set.width * set.height),
    apply: true,
    stats: { n: 0 },
  }
  return { ...set, list: [...set.list, mask], active: mask.id, next: set.next + 1 }
}

// adds `region` (grid-sized) to the active mask, or cuts it out; makes a mask when none is active
export function commitRegion(
  set: MaskSet,
  region: Uint8Array,
  subtract: boolean,
  temps: Float32Array,
): MaskSet {
  let next = set
  if (!next.list.some((mask) => mask.id === next.active)) next = addMask(next)
  const list = next.list.map((mask) => {
    if (mask.id !== next.active) return mask
    const data = mask.data.slice()
    const value = subtract ? 0 : 1
    for (let i = 0; i < data.length; i++) if (region[i]) data[i] = value
    return { ...mask, data, stats: maskStats(data, next.width, next.height, temps) }
  })
  return { ...next, list }
}

export function setActive(set: MaskSet, id: string): MaskSet {
  return { ...set, active: id }
}

export function setLabel(set: MaskSet, id: string, label: string): MaskSet {
  return { ...set, list: set.list.map((mask) => (mask.id === id ? { ...mask, label } : mask)) }
}

export function setApply(set: MaskSet, id: string, apply: boolean): MaskSet {
  return { ...set, list: set.list.map((mask) => (mask.id === id ? { ...mask, apply } : mask)) }
}

export function setVisible(set: MaskSet, id: string, visible: boolean): MaskSet {
  const hidden = set.hidden.filter((other) => other !== id)
  return { ...set, hidden: visible ? hidden : [...hidden, id] }
}

export function removeMask(set: MaskSet, id: string): MaskSet {
  const list = set.list.filter((mask) => mask.id !== id)
  const active = set.active === id ? (list.at(-1)?.id ?? null) : set.active
  return { ...set, list, active, hidden: set.hidden.filter((other) => other !== id) }
}

// thermal pixels inside a grid mask: at least half of the MASK_SCALE x MASK_SCALE block covered
export function membership(data: Uint8Array, gridWidth: number, gridHeight: number): Uint8Array {
  const width = gridWidth / MASK_SCALE
  const height = gridHeight / MASK_SCALE
  const out = new Uint8Array(width * height)
  const need = (MASK_SCALE * MASK_SCALE) / 2
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let n = 0
      for (let dy = 0; dy < MASK_SCALE; dy++) {
        const row = (y * MASK_SCALE + dy) * gridWidth + x * MASK_SCALE
        for (let dx = 0; dx < MASK_SCALE; dx++) n += data[row + dx]
      }
      out[y * width + x] = n >= need ? 1 : 0
    }
  }
  return out
}

// union of the applied masks on the thermal grid; null when nothing is applied or it's empty
export function appliedMembership(list: Mask[], gridWidth: number, gridHeight: number): Uint8Array | null {
  const applied = list.filter((mask) => mask.apply)
  if (!applied.length) return null
  const union = new Uint8Array(gridWidth * gridHeight)
  for (const mask of applied) for (let i = 0; i < union.length; i++) union[i] |= mask.data[i]
  const selection = membership(union, gridWidth, gridHeight)
  return selection.includes(1) ? selection : null
}

export function maskStats(data: Uint8Array, gridWidth: number, gridHeight: number, temps: Float32Array): MaskStats {
  const selection = membership(data, gridWidth, gridHeight)
  let n = 0
  let sum = 0
  let min = Infinity
  let max = -Infinity
  let minAt = 0
  let maxAt = 0
  for (let i = 0; i < selection.length; i++) {
    if (!selection[i]) continue
    const value = temps[i]
    n++
    sum += value
    if (value < min) {
      min = value
      minAt = i
    }
    if (value > max) {
      max = value
      maxAt = i
    }
  }
  if (!n) return { n: 0 }
  const width = gridWidth / MASK_SCALE
  const at = (i: number): [number, number] => [i % width, Math.floor(i / width)]
  return { n, min, max, mean: sum / n, pct: (n / selection.length) * 100, maxAt: at(maxAt), minAt: at(minAt) }
}

// ---- outlines ----

// the boundary of a grid mask as axis-aligned segments [x0, y0, x1, y1, ...] in grid px, with
// collinear unit edges merged into runs, and the bounding box of the covered pixels. cached per
// mask data, which is never mutated
export type Outline = { segments: Float32Array; box: { x0: number; y0: number; x1: number; y1: number } | null }
const outlines = new WeakMap<Uint8Array, Outline>()

export function outline(data: Uint8Array, width: number, height: number): Outline {
  const cached = outlines.get(data)
  if (cached) return cached
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && data[y * width + x] === 1
  const segments: number[] = []
  let box: Outline['box'] = null
  for (let y = 0; y <= height; y++) {
    // horizontal edges on line y: between row y - 1 and row y
    let start = -1
    for (let x = 0; x <= width; x++) {
      const edge = x < width && at(x, y - 1) !== at(x, y)
      if (edge && start < 0) start = x
      if (!edge && start >= 0) {
        segments.push(start, y, x, y)
        start = -1
      }
    }
  }
  for (let x = 0; x <= width; x++) {
    // vertical edges on line x: between column x - 1 and column x
    let start = -1
    for (let y = 0; y <= height; y++) {
      const edge = y < height && at(x - 1, y) !== at(x, y)
      if (edge && start < 0) start = y
      if (!edge && start >= 0) {
        segments.push(x, start, x, y)
        start = -1
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[y * width + x]) continue
      if (!box) box = { x0: x, y0: y, x1: x + 1, y1: y + 1 }
      else {
        box.x0 = Math.min(box.x0, x)
        box.x1 = Math.max(box.x1, x + 1)
        box.y1 = y + 1
      }
    }
  }
  const result = { segments: Float32Array.from(segments), box }
  outlines.set(data, result)
  return result
}

// ---- rasterizing shapes (pixel centers inside the shape, like a canvas fill thresholded at 50%) ----

export function rasterRect(width: number, height: number, a: Point, b: Point): Uint8Array {
  const out = new Uint8Array(width * height)
  const x0 = Math.max(0, Math.round(Math.min(a[0], b[0])))
  const x1 = Math.min(width, Math.round(Math.max(a[0], b[0])))
  const y0 = Math.max(0, Math.round(Math.min(a[1], b[1])))
  const y1 = Math.min(height, Math.round(Math.max(a[1], b[1])))
  for (let y = y0; y < y1; y++) out.fill(1, y * width + x0, y * width + x1)
  return out
}

// nonzero winding, as canvas fill() does
export function rasterPolygon(width: number, height: number, pts: Point[]): Uint8Array {
  const out = new Uint8Array(width * height)
  if (pts.length < 3) return out
  const crossings: { x: number; dir: number }[] = []
  for (let y = 0; y < height; y++) {
    const cy = y + 0.5
    crossings.length = 0
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i]
      const [bx, by] = pts[(i + 1) % pts.length]
      if (ay === by) continue
      const up = ay < by
      const [top, bottom] = up ? [ay, by] : [by, ay]
      if (cy < top || cy >= bottom) continue
      crossings.push({ x: ax + ((cy - ay) / (by - ay)) * (bx - ax), dir: up ? 1 : -1 })
    }
    crossings.sort((p, q) => p.x - q.x)
    let winding = 0
    for (let i = 0; i < crossings.length - 1; i++) {
      winding += crossings[i].dir
      if (winding === 0) continue
      const x0 = Math.max(0, Math.ceil(crossings[i].x - 0.5))
      const x1 = Math.min(width, Math.ceil(crossings[i + 1].x - 0.5))
      if (x1 > x0) out.fill(1, y * width + x0, y * width + x1)
    }
  }
  return out
}

// a round-capped stroke of `lineWidth` through `pts` (a dot for a single point)
export function rasterStroke(width: number, height: number, pts: Point[], lineWidth: number): Uint8Array {
  const out = new Uint8Array(width * height)
  if (!pts.length) return out
  const r = lineWidth / 2
  const r2 = r * r
  const segments: [Point, Point][] = pts.length === 1 ? [[pts[0], pts[0]]] : []
  for (let i = 1; i < pts.length; i++) segments.push([pts[i - 1], pts[i]])
  for (const [[ax, ay], [bx, by]] of segments) {
    const dx = bx - ax
    const dy = by - ay
    const length2 = dx * dx + dy * dy
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r))
    const x1 = Math.min(width - 1, Math.ceil(Math.max(ax, bx) + r))
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r))
    const y1 = Math.min(height - 1, Math.ceil(Math.max(ay, by) + r))
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5
        const t = length2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2)) : 0
        const ex = px - (ax + t * dx)
        const ey = py - (ay + t * dy)
        if (ex * ex + ey * ey <= r2) out[y * width + x] = 1
      }
    }
  }
  return out
}

// the pixels a finished draft covers; null when it's too small to count (a click, a 2-corner polygon)
export function draftRegion(draft: MaskDraft, width: number, height: number, brushWidth: number): Uint8Array | null {
  if (draft.kind === 'rect') {
    const big =
      Math.abs(draft.b[0] - draft.a[0]) >= MIN_RECT_SIZE && Math.abs(draft.b[1] - draft.a[1]) >= MIN_RECT_SIZE
    return big ? rasterRect(width, height, draft.a, draft.b) : null
  }
  if (draft.kind === 'poly') return draft.pts.length >= 3 ? rasterPolygon(width, height, draft.pts) : null
  return rasterStroke(width, height, draft.pts, brushWidth)
}

// ---- overlay pixels ----

export function hexRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number]
}

const EDGE_PX = 2 // outline width in grid px
const FILL_ALPHA = 20 // faint fill so the thermal colors stay readable
const ACTIVE_FILL_ALPHA = 40

// RGBA at grid size: each visible mask as an outline in its color plus a faint fill
export function tintRgba(set: MaskSet): Uint8ClampedArray<ArrayBuffer> {
  const { width, height } = set
  const out = new Uint8ClampedArray(width * height * 4)
  for (const mask of set.list) {
    if (set.hidden.includes(mask.id)) continue
    const [r, g, b] = hexRgb(mask.color)
    const fill = mask.id === set.active ? ACTIVE_FILL_ALPHA : FILL_ALPHA
    const data = mask.data
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && data[y * width + x] === 1
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x
        if (!data[i]) continue
        let edge = false
        for (let k = 1; k <= EDGE_PX && !edge; k++) {
          edge = !at(x - k, y) || !at(x + k, y) || !at(x, y - k) || !at(x, y + k)
        }
        out[i * 4] = r
        out[i * 4 + 1] = g
        out[i * 4 + 2] = b
        out[i * 4 + 3] = edge ? 255 : fill
      }
    }
  }
  return out
}

const PREVIEW_ADD: [number, number, number] = [255, 159, 28]
const PREVIEW_SUBTRACT: [number, number, number] = [255, 80, 80]
const PREVIEW_ALPHA = 110

// RGBA for a pending auto (SAM) mask: orange to add, red to subtract
export function previewRgba(preview: Uint8Array, subtract: boolean): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(preview.length * 4)
  const [r, g, b] = subtract ? PREVIEW_SUBTRACT : PREVIEW_ADD
  for (let i = 0; i < preview.length; i++) {
    if (!preview[i]) continue
    out[i * 4] = r
    out[i * 4 + 1] = g
    out[i * 4 + 2] = b
    out[i * 4 + 3] = PREVIEW_ALPHA
  }
  return out
}

// ---- segment anything inputs ----

const GRAY_LOW_QUANTILE = 0.01
const GRAY_HIGH_QUANTILE = 0.99

// RGBA at thermal size for SAM when there's no visual: grayscale over p1–p99 of the whole frame
export function thermalGrayRgba(temps: Float32Array): Uint8ClampedArray<ArrayBuffer> {
  const sorted = Float32Array.from(temps).sort()
  const quantile = (p: number) => sorted[Math.floor(p * (sorted.length - 1))]
  const lo = quantile(GRAY_LOW_QUANTILE)
  const span = quantile(GRAY_HIGH_QUANTILE) - lo || 1
  const out = new Uint8ClampedArray(temps.length * 4)
  for (let i = 0; i < temps.length; i++) {
    const gray = Math.max(0, Math.min(255, Math.round(((temps[i] - lo) / span) * 255)))
    out[i * 4] = gray
    out[i * 4 + 1] = gray
    out[i * 4 + 2] = gray
    out[i * 4 + 3] = 255
  }
  return out
}

// nearest-neighbour resize of a 0/1 mask, for a SAM result that isn't at grid size
export function resampleMask(
  mask: Uint8Array,
  width: number,
  height: number,
  toWidth: number,
  toHeight: number,
): Uint8Array {
  if (width === toWidth && height === toHeight) return mask
  const out = new Uint8Array(toWidth * toHeight)
  for (let y = 0; y < toHeight; y++) {
    const row = Math.min(height - 1, Math.floor(((y + 0.5) * height) / toHeight)) * width
    for (let x = 0; x < toWidth; x++) {
      out[y * toWidth + x] = mask[row + Math.min(width - 1, Math.floor(((x + 0.5) * width) / toWidth))] ? 1 : 0
    }
  }
  return out
}
