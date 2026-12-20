// the folder view: a thumbnail per shot, selection, filters, batch apply and batch export.
// selection lives in app state (state.selectedIds); focus, the range anchor, filters and the
// thumbnail size are local to the screen.

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { RenderSettings, Shot } from '@shared/types.ts'
import { ExportDialog } from '../export/ExportDialog.tsx'
import { settingsFor, useStore } from '../state.tsx'
import { BatchPanel } from './BatchPanel.tsx'
import { GridToolbar, type ShotFilter } from './GridToolbar.tsx'
import { clickSelect, extendTo, pruneSelection } from './selection.ts'
import { type GridSection, ThumbGrid } from './ThumbGrid.tsx'
import './grid.css'

export const MIN_THUMB_WIDTH = 120
export const MAX_THUMB_WIDTH = 420
const DEFAULT_THUMB_WIDTH = 200
// the size slider is a per-viewer convenience, so browser storage is fine for it
const THUMB_WIDTH_KEY = 'grid.thumbWidth'

function loadThumbWidth(): number {
  try {
    const value = Number(localStorage.getItem(THUMB_WIDTH_KEY))
    return value >= MIN_THUMB_WIDTH && value <= MAX_THUMB_WIDTH ? value : DEFAULT_THUMB_WIDTH
  } catch {
    return DEFAULT_THUMB_WIDTH
  }
}

// folder of `path` relative to the scan root; '' for the root itself
function subfolder(root: string, path: string): string {
  const dir = path.slice(0, path.lastIndexOf('/'))
  if (dir === root) return ''
  return dir.startsWith(`${root}/`) ? dir.slice(root.length + 1) : dir
}

function matches(shot: Shot, filter: ShotFilter, query: string): boolean {
  if (filter === 'visual' && !shot.visual) return false
  if (filter === 'thermal' && shot.visual) return false
  if (!query) return true
  return (
    shot.thermal.name.toLowerCase().includes(query) || (shot.visual?.name.toLowerCase().includes(query) ?? false)
  )
}

export function Grid() {
  const { state, dispatch } = useStore()
  const scan = state.scan
  const allShots = useMemo(() => scan?.shots ?? [], [scan])
  const root = scan?.root ?? ''

  const [filter, setFilter] = useState<ShotFilter>('all')
  const [query, setQuery] = useState('')
  const [thumbWidth, setThumbWidth] = useState(loadThumbWidth)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [anchorId, setAnchorId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(THUMB_WIDTH_KEY, String(thumbWidth))
    } catch {
      // storage unavailable: the size just isn't remembered
    }
  }, [thumbWidth])

  const counts = useMemo(() => {
    const visual = allShots.filter((shot) => shot.visual).length
    return { all: allShots.length, visual, thermal: allShots.length - visual }
  }, [allShots])

  // one section per subfolder, in name order; the flat order is the sections concatenated
  const { sections, shots } = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const groups = new Map<string, Shot[]>()
    for (const shot of allShots) {
      if (!matches(shot, filter, needle)) continue
      const key = subfolder(root, shot.thermal.path)
      const group = groups.get(key)
      if (group) group.push(shot)
      else groups.set(key, [shot])
    }
    const sections: GridSection[] = [...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, shots]) => ({ key, label: key || 'This folder', shots }))
    return { sections, shots: sections.flatMap((section) => section.shots) }
  }, [allShots, filter, query, root])

  const order = useMemo(() => shots.map((shot) => shot.id), [shots])
  const selected = useMemo(() => new Set(state.selectedIds), [state.selectedIds])
  const focusedIndex = focusedId ? order.indexOf(focusedId) : -1

  // a filter hides shots: drop them from the selection so batch actions only touch what is shown
  useEffect(() => {
    const kept = pruneSelection(state.selectedIds, order)
    if (kept !== state.selectedIds) dispatch({ type: 'select', ids: kept })
  }, [order, state.selectedIds, dispatch])

  const select = useCallback((ids: string[]) => dispatch({ type: 'select', ids }), [dispatch])

  const onPick = useCallback(
    (index: number, event: React.MouseEvent) => {
      if (event.button !== 0) return
      const id = order[index]
      const next = clickSelect(
        order,
        { selected: state.selectedIds, anchor: anchorId },
        id,
        { meta: event.metaKey || event.ctrlKey, shift: event.shiftKey },
      )
      select(next.selected)
      setAnchorId(next.anchor)
      setFocusedId(id)
    },
    [order, state.selectedIds, anchorId, select],
  )

  const onOpen = useCallback((index: number) => dispatch({ type: 'view', id: order[index] }), [order, dispatch])

  const onMove = useCallback(
    (index: number, extend: boolean) => {
      const id = order[index]
      if (extend) {
        const from = focusedId ?? id
        const next = extendTo(order, { selected: state.selectedIds, anchor: anchorId }, from, id)
        select(next.selected)
        setAnchorId(next.anchor)
      }
      setFocusedId(id)
    },
    [order, focusedId, state.selectedIds, anchorId, select],
  )

  // ⌘A, Esc, Enter and Space; arrows are handled by ThumbGrid, which knows the columns
  useEffect(() => {
    if (exporting) return
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return
      if (event.key === 'a' && event.metaKey) {
        event.preventDefault()
        select(order)
      } else if (event.key === 'Escape') {
        select([])
      } else if (event.key === 'Enter' && focusedId) {
        event.preventDefault()
        dispatch({ type: 'view', id: focusedId })
      } else if (event.key === ' ' && focusedId) {
        event.preventDefault()
        const next = clickSelect(order, { selected: state.selectedIds, anchor: anchorId }, focusedId, {
          meta: true,
          shift: false,
        })
        select(next.selected)
        setAnchorId(next.anchor)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [exporting, order, focusedId, state.selectedIds, anchorId, select, dispatch])

  useEffect(
    () =>
      window.thermo.onMenu((command) => {
        if (command === 'export') setExporting(true)
      }),
    [],
  )

  const { settings: shotSettings, defaults } = state
  const settingsOf = useCallback(
    (id: string) => settingsFor({ ...state, settings: shotSettings, defaults }, id),
    // only these two decide a shot's settings; selection changes shouldn't re-render every cell
    [shotSettings, defaults],
  )

  // batch actions target the selection, or every shown shot when nothing is selected
  const targets = useMemo(
    () => (state.selectedIds.length ? shots.filter((shot) => selected.has(shot.id)) : shots),
    [state.selectedIds.length, shots, selected],
  )
  const targetLabel = state.selectedIds.length ? `${targets.length} selected` : `all ${targets.length}`

  const focusedShot = focusedIndex >= 0 ? shots[focusedIndex] : null
  const source = focusedShot ? settingsOf(focusedShot.id) : state.defaults

  const onApply = useCallback(
    (settings: RenderSettings) => {
      // apply-settings also replaces the defaults, which would repaint every untouched shot outside
      // the targets; pin those to what they show now first, so only the targets change
      const targetIds = new Set(targets.map((shot) => shot.id))
      const untouched = allShots
        .filter((shot) => !targetIds.has(shot.id) && !(shot.id in shotSettings))
        .map((shot) => shot.id)
      if (untouched.length) dispatch({ type: 'apply-settings', ids: untouched, settings: defaults })
      dispatch({ type: 'apply-settings', ids: [...targetIds], settings })
    },
    [targets, allShots, shotSettings, defaults, dispatch],
  )

  if (!scan) return null
  return (
    <main className="grid-screen">
      <GridToolbar
        root={root}
        filter={filter}
        counts={counts}
        query={query}
        thumbWidth={thumbWidth}
        minThumbWidth={MIN_THUMB_WIDTH}
        maxThumbWidth={MAX_THUMB_WIDTH}
        selectedCount={state.selectedIds.length}
        shownCount={shots.length}
        onFilter={setFilter}
        onQuery={setQuery}
        onThumbWidth={setThumbWidth}
        onExport={() => setExporting(true)}
        onClose={() => dispatch({ type: 'close' })}
      />
      <div className="grid-body">
        {shots.length ? (
          <ThumbGrid
            sections={sections}
            shots={shots}
            thumbWidth={thumbWidth}
            settingsOf={settingsOf}
            selected={selected}
            focusedIndex={focusedIndex}
            onPick={onPick}
            onOpen={onOpen}
            onMove={onMove}
            keysEnabled={!exporting}
          />
        ) : (
          <div className="grid-empty">
            <p>No shots match.</p>
            <button
              onClick={() => {
                setFilter('all')
                setQuery('')
              }}
            >
              Clear filters
            </button>
          </div>
        )}
        <BatchPanel
          source={source}
          sourceLabel={focusedShot ? focusedShot.thermal.name : 'defaults'}
          targetCount={targets.length}
          targetLabel={targetLabel}
          onApply={onApply}
        />
      </div>
      <footer className="grid-status">
        <span>
          {shots.length === allShots.length ? `${allShots.length} shots` : `${shots.length} of ${allShots.length} shots`}
          {state.selectedIds.length > 0 && ` · ${state.selectedIds.length} selected`}
          {scan.unpaired.length > 0 && ` · ${scan.unpaired.length} unpaired files skipped`}
        </span>
        <span className="hint">
          click, ⌘-click, ⇧-click to select · arrows move · space toggles · ⌘A all · esc clears · ↵ or
          double-click opens
        </span>
      </footer>
      {exporting && (
        <ExportDialog
          shots={targets}
          scopeLabel={state.selectedIds.length ? `${targets.length} selected` : `all ${targets.length} shots`}
          settingsOf={settingsOf}
          onClose={() => setExporting(false)}
        />
      )}
    </main>
  )
}
