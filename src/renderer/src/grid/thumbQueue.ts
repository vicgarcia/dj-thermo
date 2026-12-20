// schedules thumbnail renders: at most `concurrency` in flight, items in view first (then the ones
// nearest to the view), finished results kept in a small LRU cache. a cell that scrolls away
// unsubscribes; a job that hasn't started is dropped, one that has keeps going and lands in the
// cache for when the cell comes back. generic over the result (ImageBitmap in the app) so it tests
// without a DOM.

export type ThumbResult<T> = { ok: true; value: T } | { ok: false; error: string }
type Listener<T> = (result: ThumbResult<T>) => void

type Job<T> = {
  priority: () => number // the item's index in the grid's flat order; read when picking
  run: () => Promise<T>
  listeners: Set<Listener<T>>
}

export type ThumbQueue<T> = {
  peek(key: string): ThumbResult<T> | undefined
  // returns an unsubscribe function
  request(key: string, priority: () => number, run: () => Promise<T>, listener: Listener<T>): () => void
  // the item range in view, as [first, last]; jobs inside it go first, then by distance to it
  setFocus(first: number, last: number): void
  stats(): { pending: number; running: number; cached: number }
}

export function createThumbQueue<T>(options: {
  concurrency: number
  cacheSize: number
  dispose?: (value: T) => void
}): ThumbQueue<T> {
  const cache = new Map<string, ThumbResult<T>>()
  const pending = new Map<string, Job<T>>()
  const running = new Map<string, Job<T>>()
  let focus: [number, number] = [0, -1]

  function remember(key: string, result: ThumbResult<T>) {
    cache.delete(key)
    cache.set(key, result)
    while (cache.size > options.cacheSize) {
      const [oldest, evicted] = cache.entries().next().value!
      cache.delete(oldest)
      if (evicted.ok) options.dispose?.(evicted.value)
    }
  }

  function distance(index: number): number {
    if (index < focus[0]) return focus[0] - index
    if (index > focus[1]) return index - focus[1]
    return 0
  }

  function next(): string | null {
    let best: string | null = null
    let bestDistance = Infinity
    let bestIndex = Infinity
    for (const [key, job] of pending) {
      const index = job.priority()
      const d = distance(index)
      if (d < bestDistance || (d === bestDistance && index < bestIndex)) {
        best = key
        bestDistance = d
        bestIndex = index
      }
    }
    return best
  }

  function pump() {
    while (running.size < options.concurrency) {
      const key = next()
      if (key === null) return
      const job = pending.get(key)!
      pending.delete(key)
      running.set(key, job)
      job
        .run()
        .then(
          (value): ThumbResult<T> => ({ ok: true, value }),
          (error: unknown): ThumbResult<T> => ({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          }),
        )
        .then((result) => {
          running.delete(key)
          remember(key, result)
          for (const listener of job.listeners) listener(result)
          pump()
        })
    }
  }

  return {
    peek(key) {
      const result = cache.get(key)
      if (result) remember(key, result)
      return result
    },
    request(key, priority, run, listener) {
      const cached = this.peek(key)
      if (cached) {
        listener(cached)
        return () => {}
      }
      const job = running.get(key) ?? pending.get(key)
      if (job) {
        job.listeners.add(listener)
        job.priority = priority
      } else {
        pending.set(key, { priority, run, listeners: new Set([listener]) })
        pump()
      }
      return () => {
        const waiting = pending.get(key)
        if (waiting) {
          waiting.listeners.delete(listener)
          if (!waiting.listeners.size) pending.delete(key)
        }
        running.get(key)?.listeners.delete(listener)
      }
    },
    setFocus(first, last) {
      focus = [first, last]
    },
    stats() {
      return { pending: pending.size, running: running.size, cached: cache.size }
    },
  }
}
