// ipc inputs come from the renderer, which is treated as untrusted: check types and sizes before
// anything reaches the file system

import { isAbsolute, normalize } from 'node:path'

export const MAX_PATH = 4096
export const MAX_PATHS = 10_000
export const MAX_NAME = 1024
export const MAX_BYTES = 1024 * 1024 * 1024

export function text(value: unknown, what: string, max: number): string {
  if (typeof value !== 'string' || !value.length || value.length > max || value.includes('\0')) {
    throw new TypeError(`${what}: expected a non-empty string of at most ${max} characters`)
  }
  return value
}

// absolute and already normalized, so "/a/../b" can't sneak past an allowlist lookup
export function absolutePath(value: unknown, what: string): string {
  const path = text(value, what, MAX_PATH)
  if (!isAbsolute(path) || normalize(path) !== path) {
    throw new TypeError(`${what}: expected a normalized absolute path`)
  }
  return path
}

export function pathList(value: unknown, what: string): string[] {
  if (!Array.isArray(value) || value.length > MAX_PATHS) {
    throw new TypeError(`${what}: expected an array of at most ${MAX_PATHS} paths`)
  }
  return value.map((item) => absolutePath(item, what))
}

export function bytes(value: unknown, what: string): Uint8Array {
  if (!(value instanceof Uint8Array) || value.byteLength > MAX_BYTES) {
    throw new TypeError(`${what}: expected a Uint8Array of at most ${MAX_BYTES} bytes`)
  }
  return value
}
