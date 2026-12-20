// grid selection rules, Finder style: click selects one, ⌘-click toggles, ⇧-click selects the
// range from the anchor (adding to the selection with ⌘). pure, so it is unit tested.

export type Modifiers = { meta: boolean; shift: boolean }

export type SelectionState = { selected: string[]; anchor: string | null }

// ids from a to b in `order`, inclusive, in order
export function rangeIds(order: string[], a: string, b: string): string[] {
  const i = order.indexOf(a)
  const j = order.indexOf(b)
  if (i < 0 || j < 0) return j < 0 ? [] : [b]
  return order.slice(Math.min(i, j), Math.max(i, j) + 1)
}

// selection stays in click order: kept ids first, then newly added ones
function union(selected: string[], added: string[]): string[] {
  const have = new Set(selected)
  return [...selected, ...added.filter((id) => !have.has(id))]
}

export function clickSelect(order: string[], state: SelectionState, id: string, mods: Modifiers): SelectionState {
  if (mods.shift && state.anchor && order.includes(state.anchor)) {
    const range = rangeIds(order, state.anchor, id)
    return { selected: mods.meta ? union(state.selected, range) : range, anchor: state.anchor }
  }
  if (mods.meta) {
    const selected = state.selected.includes(id)
      ? state.selected.filter((other) => other !== id)
      : [...state.selected, id]
    return { selected, anchor: id }
  }
  return { selected: [id], anchor: id }
}

// ⇧-arrow: the range from the anchor to the newly focused item replaces the selection
export function extendTo(order: string[], state: SelectionState, from: string, to: string): SelectionState {
  const anchor = state.anchor && order.includes(state.anchor) ? state.anchor : from
  return { selected: rangeIds(order, anchor, to), anchor }
}

// selected ids still in `order` (e.g. after a filter hid some); same array when nothing changed
export function pruneSelection(selected: string[], order: string[]): string[] {
  const shown = new Set(order)
  const kept = selected.filter((id) => shown.has(id))
  return kept.length === selected.length ? selected : kept
}
