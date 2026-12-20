// the viewer's title bar, in the same .toolbar style as the grid's: back to the grid (when there is
// one), the file name, the position in the scan and previous / next

import type { Shot } from '@shared/types.ts'
import { useStore } from '../state.tsx'

export function Header({ shot }: { shot: Shot }) {
  const { state, dispatch } = useStore()
  const shots = state.scan?.shots ?? []
  const at = shots.findIndex((other) => other.id === shot.id)
  const many = shots.length > 1

  return (
    <header className="toolbar">
      <div className="toolbar-title" title={shot.thermal.path}>
        {many && (
          <button
            className="icon-button viewer-back"
            aria-label="Back to grid"
            title="Back to the grid (Esc)"
            onClick={() => dispatch({ type: 'show-grid' })}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M10 3.5 5.5 8l4.5 4.5" />
            </svg>
          </button>
        )}
        <span className="toolbar-name viewer-title">{shot.thermal.name}</span>
      </div>
      {many && (
        <span className="viewer-position">
          {at + 1} / {shots.length}
        </span>
      )}
      <span className="toolbar-spacer" />
      {many && (
        <div className="viewer-steps">
          <button
            className="icon-button"
            aria-label="Previous image"
            title="Previous (←)"
            onClick={() => dispatch({ type: 'step', delta: -1 })}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M10 3.5 5.5 8l4.5 4.5" />
            </svg>
          </button>
          <button
            className="icon-button"
            aria-label="Next image"
            title="Next (→)"
            onClick={() => dispatch({ type: 'step', delta: 1 })}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6 3.5 10.5 8 6 12.5" />
            </svg>
          </button>
        </div>
      )}
    </header>
  )
}
