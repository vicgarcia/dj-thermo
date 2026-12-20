import { describe, expect, it } from 'vitest'
import { computeLayout, GRID_PADDING, itemsInRows, moveFocus, visibleRows } from './layout.ts'
import { clickSelect, extendTo, pruneSelection } from './selection.ts'
import { createThumbQueue } from './thumbQueue.ts'

describe('computeLayout', () => {
  it('fits columns to the width and stretches cells', () => {
    const layout = computeLayout([{ key: '', label: '', count: 10 }], 1000, 200)
    expect(layout.columns).toBe(4)
    expect(layout.rows).toHaveLength(3)
    expect(layout.cellWidth).toBeGreaterThanOrEqual(200)
    expect(layout.rows[0]).toMatchObject({ kind: 'cells', start: 0, end: 4, top: GRID_PADDING })
    expect(layout.rows[2]).toMatchObject({ start: 8, end: 10 })
  })

  it('adds a header per section only when there are several', () => {
    const layout = computeLayout(
      [
        { key: 'a', label: 'a', count: 3 },
        { key: 'b', label: 'b', count: 2 },
      ],
      1000,
      200,
    )
    expect(layout.rows.map((row) => row.kind)).toEqual(['header', 'cells', 'header', 'cells'])
    expect(layout.rowOf[3]).toBe(3)
    expect(layout.columnOf[4]).toBe(1)
  })

  it('finds the rows in view for 2,000 items', () => {
    const layout = computeLayout([{ key: '', label: '', count: 2000 }], 1200, 180)
    const [first, last] = visibleRows(layout, 5000, 800)
    expect(first).toBeGreaterThan(0)
    expect(last - first).toBeLessThan(10)
    const [lo, hi] = itemsInRows(layout, first, last)
    expect(lo).toBe(first * layout.columns)
    expect(hi).toBeGreaterThan(lo)
  })

  it('moves focus by column across sections', () => {
    const layout = computeLayout(
      [
        { key: 'a', label: 'a', count: 6 },
        { key: 'b', label: 'b', count: 2 },
      ],
      1000,
      200,
    )
    expect(moveFocus(layout, 1, 'down')).toBe(5)
    expect(moveFocus(layout, 5, 'down')).toBe(7)
    expect(moveFocus(layout, 7, 'up')).toBe(5)
    expect(moveFocus(layout, 0, 'left')).toBe(0)
    expect(moveFocus(layout, 7, 'right')).toBe(7)
  })
})

describe('selection', () => {
  const order = ['a', 'b', 'c', 'd', 'e']

  it('selects, toggles and extends', () => {
    let state = clickSelect(order, { selected: [], anchor: null }, 'b', { meta: false, shift: false })
    expect(state).toEqual({ selected: ['b'], anchor: 'b' })
    state = clickSelect(order, state, 'd', { meta: false, shift: true })
    expect(state.selected).toEqual(['b', 'c', 'd'])
    state = clickSelect(order, state, 'c', { meta: true, shift: false })
    expect(state.selected).toEqual(['b', 'd'])
    state = clickSelect(order, state, 'a', { meta: true, shift: true })
    expect(state.selected).toEqual(['b', 'd', 'a', 'c'])
  })

  it('extends with the keyboard and prunes hidden ids', () => {
    expect(extendTo(order, { selected: ['c'], anchor: 'c' }, 'c', 'a').selected).toEqual(['a', 'b', 'c'])
    const selected = ['a', 'b']
    expect(pruneSelection(selected, order)).toBe(selected)
    expect(pruneSelection(selected, ['b'])).toEqual(['b'])
  })
})

describe('createThumbQueue', () => {
  function deferred() {
    let resolve!: (value: string) => void
    const promise = new Promise<string>((r) => (resolve = r))
    return { promise, resolve }
  }

  it('caps concurrency, runs items in view first and caches results', async () => {
    const queue = createThumbQueue<string>({ concurrency: 2, cacheSize: 10 })
    const jobs = new Map<string, ReturnType<typeof deferred>>()
    const started: string[] = []
    const got: string[] = []
    queue.setFocus(5, 6)
    for (const [key, index] of [['a', 0], ['b', 1], ['f', 5], ['g', 6]] as const) {
      jobs.set(key, deferred())
      queue.request(key, () => index, () => (started.push(key), jobs.get(key)!.promise), (result) => {
        if (result.ok) got.push(result.value)
      })
    }
    // a and b start at once (nothing else was queued yet); f is next as it is in view
    expect(started).toEqual(['a', 'b'])
    jobs.get('a')!.resolve('A')
    await new Promise((r) => setTimeout(r, 0))
    expect(started).toEqual(['a', 'b', 'f'])
    expect(got).toEqual(['A'])
    expect(queue.peek('a')).toEqual({ ok: true, value: 'A' })
  })

  it('drops jobs nobody waits for and evicts the oldest', async () => {
    const disposed: string[] = []
    const queue = createThumbQueue<string>({ concurrency: 1, cacheSize: 1, dispose: (v) => disposed.push(v) })
    const started: string[] = []
    queue.request('a', () => 0, async () => (started.push('a'), 'A'), () => {})
    const cancel = queue.request('b', () => 1, async () => (started.push('b'), 'B'), () => {})
    cancel()
    queue.request('c', () => 2, async () => (started.push('c'), 'C'), () => {})
    await new Promise((r) => setTimeout(r, 0))
    expect(started).toEqual(['a', 'c'])
    expect(disposed).toEqual(['A'])
  })
})
