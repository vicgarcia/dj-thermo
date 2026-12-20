// the viewer's title bar: back to the grid (when there is one), the file name and the position in
// the scan. it doubles as the window's drag area under the hidden-inset title bar

import type { Shot } from '@shared/types.ts'
import { useStore } from '../state.tsx'

export function Header({ shot }: { shot: Shot }) {
  const { state, dispatch } = useStore()
  const shots = state.scan?.shots ?? []
  const at = shots.findIndex((other) => other.id === shot.id)
  const many = shots.length > 1

  return (
    <header className="viewer-header">
      {many && (
        <button
          className="viewer-back"
          title="Back to the grid (Esc)"
          onClick={() => dispatch({ type: 'show-grid' })}
        >
          ‹ Grid
        </button>
      )}
      <span className="viewer-title">{shot.thermal.name}</span>
      {many && (
        <span className="viewer-position">
          {at + 1} / {shots.length}
        </span>
      )}
      {many && (
        <span className="viewer-steps">
          <button title="Previous (←)" onClick={() => dispatch({ type: 'step', delta: -1 })}>
            ‹
          </button>
          <button title="Next (→)" onClick={() => dispatch({ type: 'step', delta: 1 })}>
            ›
          </button>
        </span>
      )}
    </header>
  )
}
