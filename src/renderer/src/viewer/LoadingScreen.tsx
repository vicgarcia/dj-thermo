// covers the viewer while a shot's thermal image decodes and its visual aligns, so the editor
// appears once, whole, instead of filling in piece by piece. it blocks input from the moment it is
// up but fades in after a beat (viewer.css), so stepping between shots that are already loaded
// doesn't flash it. segment anything isn't waited for: it loads from startup, and auto stays off
// until it is ready

import type { Shot } from '@shared/types.ts'

// decode: the thermal frame. align: the visual against it. draw: the editor's first frame, hidden
export type LoadStep = 'decode' | 'align' | 'draw'

const ORDER: LoadStep[] = ['decode', 'align', 'draw']

function stepClass(step: LoadStep, current: LoadStep): string {
  const at = ORDER.indexOf(step)
  const now = ORDER.indexOf(current)
  return at < now ? 'done' : at === now ? 'active' : ''
}

export function LoadingScreen({ shot, step }: { shot: Shot; step: LoadStep }) {
  return (
    <div className="viewer-loading" data-testid="loading" role="status" aria-live="polite">
      <div className="viewer-loading-card">
        <div className="viewer-loading-spinner" aria-hidden="true" />
        <p className="viewer-loading-name" title={shot.thermal.path}>
          Opening {shot.thermal.name}
          {shot.visual && <span> with {shot.visual.name}</span>}
        </p>
        <ol className="viewer-loading-steps">
          <li className={stepClass('decode', step)}>Decoding the thermal image</li>
          {shot.visual && <li className={stepClass('align', step)}>Aligning the visual image</li>}
        </ol>
      </div>
    </div>
  )
}
