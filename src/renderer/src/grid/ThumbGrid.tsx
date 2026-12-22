// the virtualized thumbnail area: lays sections out in rows (layout.ts) and mounts only the rows in
// view plus OVERSCAN_ROWS on each side, so 2,000 shots scroll like 20. it also owns the keyboard
// moves, since they depend on the column layout.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RenderSettings, Shot } from '@shared/types.ts'
import { hasMod } from '../platform.ts'
import {
  CELL_GAP,
  computeLayout,
  type Direction,
  GRID_PADDING,
  itemsInRows,
  moveFocus,
  visibleRows,
} from './layout.ts'
import { ThumbCell } from './ThumbCell.tsx'
import { thumbQueue } from './useThumbnail.ts'

// rows mounted beyond the viewport, so short scrolls show finished thumbnails
const OVERSCAN_ROWS = 3
// thumbnails are requested in steps of this many device px, so dragging the size slider doesn't
// re-render every cell at every pixel (the canvas scales the previous bitmap meanwhile)
const THUMB_WIDTH_STEP = 64
const MAX_THUMB_PX = 1280

export type GridSection = { key: string; label: string; shots: Shot[] }

type Props = {
  sections: GridSection[]
  shots: Shot[] // the sections concatenated: the order for ranges and keys
  thumbWidth: number
  settingsOf: (id: string) => RenderSettings
  selected: ReadonlySet<string>
  focusedIndex: number
  onPick: (index: number, event: React.MouseEvent) => void
  onOpen: (index: number) => void
  onMove: (index: number, extend: boolean) => void
  // keys are ignored while a dialog is up
  keysEnabled: boolean
}

const KEY_DIRECTIONS: Record<string, Direction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
}

function isTextTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName))
}

export function ThumbGrid(props: Props) {
  const { sections, shots, thumbWidth, focusedIndex } = props
  const scroller = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ width: 0, height: 0, top: 0 })
  // the first item in view, kept in place when the layout changes (size slider, window resize)
  const anchorId = useRef<string | null>(null)

  useLayoutEffect(() => {
    const element = scroller.current!
    const observer = new ResizeObserver(() =>
      setViewport((v) => ({ ...v, width: element.clientWidth, height: element.clientHeight })),
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const layout = useMemo(
    () =>
      computeLayout(
        sections.map((section) => ({ key: section.key, label: section.label, count: section.shots.length })),
        viewport.width,
        thumbWidth,
      ),
    [sections, viewport.width, thumbWidth],
  )

  useLayoutEffect(() => {
    const element = scroller.current!
    const index = anchorId.current ? shots.findIndex((shot) => shot.id === anchorId.current) : -1
    if (index < 0) return
    element.scrollTop = layout.rows[layout.rowOf[index]].top - GRID_PADDING
    setViewport((v) => ({ ...v, top: element.scrollTop }))
    // only on layout changes; shots change together with sections, which change the layout
  }, [layout])

  const frame = useRef(0)
  const onScroll = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const top = scroller.current!.scrollTop
      setViewport((v) => (v.top === top ? v : { ...v, top }))
    })
  }, [])

  const [first, last] = visibleRows(layout, viewport.top, viewport.height)
  const [firstItem, lastItem] = itemsInRows(layout, first, last)
  useEffect(() => {
    thumbQueue.setFocus(firstItem, lastItem)
    anchorId.current = lastItem >= firstItem ? shots[firstItem].id : null
  }, [firstItem, lastItem, shots])

  const mountFirst = Math.max(0, first - OVERSCAN_ROWS)
  const mountLast = Math.min(layout.rows.length - 1, last + OVERSCAN_ROWS)
  const dpr = window.devicePixelRatio || 1
  const requestWidth = Math.min(
    MAX_THUMB_PX,
    Math.ceil((layout.cellWidth * dpr) / THUMB_WIDTH_STEP) * THUMB_WIDTH_STEP,
  )

  // keep the focused cell in view when the keyboard moves it
  useEffect(() => {
    const element = scroller.current
    if (!element || focusedIndex < 0 || focusedIndex >= layout.rowOf.length) return
    const row = layout.rows[layout.rowOf[focusedIndex]]
    // show the section header too when the cell is in a section's first row
    const above = layout.rows[layout.rowOf[focusedIndex] - 1]
    const top = above?.kind === 'header' ? above.top : row.top - GRID_PADDING
    if (top < element.scrollTop) element.scrollTop = top
    else if (row.top + row.height + GRID_PADDING > element.scrollTop + element.clientHeight) {
      element.scrollTop = row.top + row.height + GRID_PADDING - element.clientHeight
    }
  }, [focusedIndex, layout])

  const { onMove, keysEnabled } = props
  useEffect(() => {
    if (!keysEnabled) return
    function onKey(event: KeyboardEvent) {
      const direction = KEY_DIRECTIONS[event.key]
      // ⌘ / Ctrl + arrow belong to the menu's previous / next
      if (!direction || isTextTarget(event.target) || hasMod(event) || event.altKey) return
      event.preventDefault()
      const next = focusedIndex < 0 ? 0 : moveFocus(layout, focusedIndex, direction)
      if (next >= 0) onMove(next, event.shiftKey)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [keysEnabled, focusedIndex, layout, onMove])

  // cells are positioned in one flat list keyed by shot, so a layout change moves them instead of
  // remounting them (their canvases keep the old picture until the new size lands)
  const items = []
  for (let r = mountFirst; r <= mountLast; r++) {
    const row = layout.rows[r]
    if (row.kind === 'header') {
      items.push(
        <div key={`h:${row.key}`} className="grid-section" style={{ top: row.top, height: row.height }}>
          <span className="grid-section-label">{row.label}</span>
          <span className="grid-section-count">{row.count}</span>
        </div>,
      )
      continue
    }
    for (let i = row.start; i < row.end; i++) {
      const shot = shots[i]
      items.push(
        <ThumbCell
          key={shot.id}
          shot={shot}
          index={i}
          left={GRID_PADDING + (i - row.start) * (layout.cellWidth + CELL_GAP)}
          top={row.top}
          width={layout.cellWidth}
          height={row.height}
          settings={props.settingsOf(shot.id)}
          thumbWidth={requestWidth}
          selected={props.selected.has(shot.id)}
          focused={i === focusedIndex}
          onPick={props.onPick}
          onOpen={props.onOpen}
        />,
      )
    }
  }

  return (
    <div className="grid-scroll" ref={scroller} onScroll={onScroll} role="grid" aria-rowcount={layout.rows.length}>
      <div className="grid-canvas" style={{ height: layout.totalHeight }}>
        {viewport.width > 0 && items}
      </div>
    </div>
  )
}
