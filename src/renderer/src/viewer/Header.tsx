// the row at the top of the stage column, styled like the grid's. a single opened image shows its
// name and a way back to the start page; a shot from a folder shows back to the grid and its name,
// with the position in the scan and previous / next on the right

import type { Shot } from '@shared/types.ts'
import { useStore } from '../state.tsx'

export function Header({ shot }: { shot: Shot }) {
  const { state, dispatch } = useStore()
  const shots = state.scan?.shots ?? []
  const at = shots.findIndex((other) => other.id === shot.id)
  if (shots.length < 2) {
    return (
      <header className="main-bar viewer-bar">
        <div className="main-bar-title" title={shot.thermal.path}>
          <button
            className="icon-button viewer-close"
            aria-label="Close image"
            title="Back to the start page"
            onClick={() => dispatch({ type: 'close' })}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M10 3.5 5.5 8l4.5 4.5" />
            </svg>
          </button>
          <span className="main-bar-name">{shot.thermal.name}</span>
        </div>
      </header>
    )
  }

  return (
    <header className="main-bar viewer-bar">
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
      <span className="main-bar-name" title={shot.thermal.path}>
        {shot.thermal.name}
      </span>
      <span className="bar-spacer" />
      <span className="viewer-position">
        {at + 1} / {shots.length}
      </span>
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
    </header>
  )
}
