import { afterEach, describe, expect, it, vi } from 'vitest'
import { withTimeout, wrap } from './rpc.ts'

// the page side of a worker: what wrap() sets and calls, and a way to answer or fail as a worker
type Fake = {
  postMessage(message: { id: number; method: string; args: unknown[] }): void
  onmessage: ((event: { data: unknown }) => void) | null
  onerror: ((event: { message: string }) => void) | null
  onmessageerror: (() => void) | null
}

function fakeWorker() {
  const sent: { id: number; method: string; args: unknown[] }[] = []
  const worker: Fake = {
    postMessage: (message) => sent.push(message),
    onmessage: null,
    onerror: null,
    onmessageerror: null,
  }
  return { worker, sent, remote: wrap<{ add: (a: number, b: number) => number }>(worker as unknown as Worker) }
}

describe('wrap', () => {
  it('resolves a call with the worker answer to its id', async () => {
    const { worker, sent, remote } = fakeWorker()
    const call = remote.add(1, 2)
    expect(sent).toEqual([{ id: 0, method: 'add', args: [1, 2] }])
    worker.onmessage!({ data: { id: 0, ok: true, value: 3 } })
    await expect(call).resolves.toBe(3)
  })

  it('rejects a call the worker answers with an error', async () => {
    const { worker, remote } = fakeWorker()
    const call = remote.add(1, 2)
    worker.onmessage!({ data: { id: 0, ok: false, error: 'no' } })
    await expect(call).rejects.toThrow('no')
  })

  it('fails every waiting call when the worker errors, instead of leaving them pending', async () => {
    const { worker, remote } = fakeWorker()
    const calls = [remote.add(1, 2), remote.add(3, 4)]
    worker.onerror!({ message: 'out of memory' })
    for (const call of calls) await expect(call).rejects.toThrow('worker failed: out of memory')
    // later calls still go out, so a worker that recovers keeps working
    const next = remote.add(5, 6)
    worker.onmessage!({ data: { id: 2, ok: true, value: 11 } })
    await expect(next).resolves.toBe(11)
  })

  it('fails waiting calls when an answer cannot be read', async () => {
    const { worker, remote } = fakeWorker()
    const call = remote.add(1, 2)
    worker.onmessageerror!()
    await expect(call).rejects.toThrow('worker failed: an unreadable message')
  })
})

describe('withTimeout', () => {
  afterEach(() => vi.useRealTimers())

  it('passes a result through in time', async () => {
    await expect(withTimeout(Promise.resolve(7), 1000, 'slow')).resolves.toBe(7)
  })

  it('passes a failure through in time', async () => {
    await expect(withTimeout(Promise.reject(new Error('broke')), 1000, 'slow')).rejects.toThrow('broke')
  })

  it('rejects with its message once the time is up', async () => {
    vi.useFakeTimers()
    const never = new Promise<number>(() => {})
    const timed = withTimeout(never, 60_000, 'took too long')
    vi.advanceTimersByTime(60_000)
    await expect(timed).rejects.toThrow('took too long')
  })
})
