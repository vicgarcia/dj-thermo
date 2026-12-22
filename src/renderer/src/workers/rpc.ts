// a minimal typed request/response layer over postMessage, so each worker reads as a set of async
// functions. expose() runs in the worker, wrap() on the page. errors cross as messages.
// nothing is transferred unless asked: wrap an argument in transfer(value, list) to transfer it to
// the worker, or return transfer(value, list) from a handler to transfer its result.

type Handler = (...args: never[]) => unknown
type Handlers = Record<string, Handler>

// the page-side view of a worker's handlers: same names, always async
export type Remote<T extends Handlers> = {
  [K in keyof T]: (...args: Parameters<T[K]>) => Promise<Awaited<ReturnType<T[K]>>>
}

type Request = { id: number; method: string; args: unknown[] }
type Response = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string }

const TRANSFER = Symbol('transfer')
type Transfer = { [TRANSFER]: true; value: unknown; list: Transferable[] }

export function transfer<T>(value: T, list: Transferable[]): T {
  return { [TRANSFER]: true, value, list } as unknown as T
}

function isTransfer(value: unknown): value is Transfer {
  return typeof value === 'object' && value !== null && TRANSFER in value
}

// the parts of DedicatedWorkerGlobalScope used here (the WebWorker lib clashes with DOM in one tsconfig)
type WorkerScope = {
  onmessage: ((event: MessageEvent<Request>) => void) | null
  postMessage(message: Response, transfer?: Transferable[]): void
}

export function expose(handlers: Handlers): void {
  const scope = self as unknown as WorkerScope
  scope.onmessage = async (event: MessageEvent<Request>) => {
    const { id, method, args } = event.data
    try {
      const handler = handlers[method]
      if (!handler) throw new Error(`no worker method ${method}`)
      const result = await (handler as (...a: unknown[]) => unknown)(...args)
      if (isTransfer(result)) {
        scope.postMessage({ id, ok: true, value: result.value } satisfies Response, result.list)
      } else {
        scope.postMessage({ id, ok: true, value: result } satisfies Response)
      }
    } catch (error) {
      scope.postMessage({ id, ok: false, error: error instanceof Error ? error.message : String(error) } satisfies Response)
    }
  }
}

// unwraps transfer() arguments and collects what they transfer
function unwrapArgs(args: unknown[]): { values: unknown[]; list: Transferable[] } {
  const list: Transferable[] = []
  const values = args.map((arg) => {
    if (!isTransfer(arg)) return arg
    list.push(...arg.list)
    return arg.value
  })
  return { values, list }
}

export function wrap<T extends Handlers>(worker: Worker): Remote<T> {
  let nextId = 0
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
  worker.onmessage = (event: MessageEvent<Response>) => {
    const response = event.data
    const entry = pending.get(response.id)
    if (!entry) return
    pending.delete(response.id)
    if (response.ok) entry.resolve(response.value)
    else entry.reject(new Error(response.error))
  }
  // a worker that fails to load, throws outside a call or sends what can't be read answers none of
  // the calls waiting on it: fail them all rather than leave them (and a loading screen) pending
  const failAll = (detail: string) => {
    const error = new Error(`worker failed: ${detail}`)
    for (const entry of pending.values()) entry.reject(error)
    pending.clear()
  }
  worker.onerror = (event: ErrorEvent) => failAll(event.message || 'unknown error')
  worker.onmessageerror = () => failAll('an unreadable message')
  return new Proxy({} as Remote<T>, {
    get: (_target, method: string) => (...args: unknown[]) =>
      new Promise((resolve, reject) => {
        const id = nextId++
        pending.set(id, { resolve, reject })
        const { values, list } = unwrapArgs(args)
        worker.postMessage({ id, method, args: values } satisfies Request, list)
      }),
  })
}

// rejects with `message` if `promise` hasn't settled within `ms`; the work itself carries on
export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (reason: unknown) => {
        clearTimeout(timer)
        reject(reason)
      },
    )
  })
}
