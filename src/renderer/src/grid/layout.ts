// grid geometry: sections (one per subfolder) of fixed-size cells laid out in rows, so the grid can
// render only the rows in view. pure: no DOM, so it is unit tested.

// the M4T thermal frame is 640x512; thumbnails keep that aspect
export const THUMB_ASPECT = 512 / 640
// file name line under the picture
export const CAPTION_HEIGHT = 30
export const CELL_GAP = 10
export const GRID_PADDING = 14
export const HEADER_HEIGHT = 34

export type SectionSize = { key: string; label: string; count: number }

export type LayoutRow =
  | { kind: 'header'; top: number; height: number; key: string; label: string; count: number }
  // items start..end-1 of the flat order (sections concatenated)
  | { kind: 'cells'; top: number; height: number; start: number; end: number }

export type Layout = {
  rows: LayoutRow[]
  columns: number
  cellWidth: number
  cellHeight: number
  totalHeight: number
  // for each item of the flat order: its row index and column
  rowOf: Int32Array
  columnOf: Int32Array
}

// columns from the requested thumbnail width, then cells stretched to fill the row exactly.
// headers only when there is more than one section
export function computeLayout(sections: SectionSize[], containerWidth: number, thumbWidth: number): Layout {
  const inner = Math.max(0, containerWidth - 2 * GRID_PADDING)
  const columns = Math.max(1, Math.floor((inner + CELL_GAP) / (thumbWidth + CELL_GAP)))
  const cellWidth = Math.max(1, (inner - CELL_GAP * (columns - 1)) / columns)
  const cellHeight = Math.round(cellWidth * THUMB_ASPECT) + CAPTION_HEIGHT
  const total = sections.reduce((sum, section) => sum + section.count, 0)
  const rowOf = new Int32Array(total)
  const columnOf = new Int32Array(total)
  const rows: LayoutRow[] = []
  const headers = sections.length > 1
  let top = GRID_PADDING
  let start = 0
  for (const section of sections) {
    if (headers) {
      rows.push({ kind: 'header', top, height: HEADER_HEIGHT, key: section.key, label: section.label, count: section.count })
      top += HEADER_HEIGHT
    }
    const end = start + section.count
    for (let rowStart = start; rowStart < end; rowStart += columns) {
      const rowEnd = Math.min(end, rowStart + columns)
      for (let i = rowStart; i < rowEnd; i++) {
        rowOf[i] = rows.length
        columnOf[i] = i - rowStart
      }
      rows.push({ kind: 'cells', top, height: cellHeight, start: rowStart, end: rowEnd })
      top += cellHeight + CELL_GAP
    }
    start = end
  }
  return { rows, columns, cellWidth, cellHeight, totalHeight: top + GRID_PADDING, rowOf, columnOf }
}

// index of the first row whose bottom is below y (binary search; rows are sorted by top)
function rowAt(rows: LayoutRow[], y: number): number {
  let lo = 0
  let hi = rows.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (rows[mid].top + rows[mid].height <= y) lo = mid + 1
    else hi = mid
  }
  return lo
}

// rows intersecting the viewport, as [first, last] (inclusive); [0, -1] when there are none
export function visibleRows(layout: Layout, scrollTop: number, viewportHeight: number): [number, number] {
  if (!layout.rows.length) return [0, -1]
  const first = rowAt(layout.rows, scrollTop)
  const last = rowAt(layout.rows, scrollTop + viewportHeight)
  return [first, last]
}

// the item range [first, last] covered by rows first..last; [0, -1] when they hold no cells
export function itemsInRows(layout: Layout, first: number, last: number): [number, number] {
  let lo = -1
  let hi = -1
  for (let r = first; r <= last && r < layout.rows.length; r++) {
    const row = layout.rows[r]
    if (row.kind !== 'cells') continue
    if (lo < 0) lo = row.start
    hi = row.end - 1
  }
  return lo < 0 ? [0, -1] : [lo, hi]
}

export type Direction = 'left' | 'right' | 'up' | 'down'

// the item keyboard focus moves to. up and down keep the column, across section breaks too
export function moveFocus(layout: Layout, index: number, direction: Direction): number {
  const total = layout.rowOf.length
  if (!total) return -1
  if (index < 0 || index >= total) return 0
  if (direction === 'left') return Math.max(0, index - 1)
  if (direction === 'right') return Math.min(total - 1, index + 1)
  const step = direction === 'up' ? -1 : 1
  const column = layout.columnOf[index]
  for (let r = layout.rowOf[index] + step; r >= 0 && r < layout.rows.length; r += step) {
    const row = layout.rows[r]
    if (row.kind === 'cells') return Math.min(row.end - 1, row.start + column)
  }
  return index
}
