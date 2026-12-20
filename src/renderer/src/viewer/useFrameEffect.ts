// an effect that draws on the next animation frame. while a slider drags, each change cancels the
// pending draw and schedules a new one, so at most one render runs per displayed frame.
// the caller lists what draw reads in deps, as with useEffect

import { type DependencyList, useEffect } from 'react'

export function useFrameEffect(draw: () => void, deps: DependencyList): void {
  useEffect(() => {
    const id = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(id)
  }, deps)
}
