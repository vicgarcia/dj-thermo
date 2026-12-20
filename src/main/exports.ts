// file names and writes for exports. a batch export never overwrites: a taken name gets " (2)",
// " (3)", ... before the extension. the exclusive-create flag makes that race-free, and it also
// catches names that differ only in case on the case-insensitive macOS file system.

import { writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'

const MAX_NAME = 200
const MAX_TRIES = 10_000

// a single path segment: no separators, no control characters, no leading dots (no hidden files,
// no "..")
export function sanitizeName(name: string): string {
  const unsafe = (char: string) => char < ' ' || char === '\u007f' || '/\\:'.includes(char)
  let clean = [...name.normalize('NFC')].map((char) => (unsafe(char) ? '_' : char)).join('')
  clean = clean.replace(/^[\s.]+/, '').trim()
  if (!clean) clean = 'export'
  if (clean.length > MAX_NAME) {
    const ext = extname(clean).slice(0, 16)
    clean = clean.slice(0, MAX_NAME - ext.length) + ext
  }
  return clean
}

export function numbered(name: string, n: number): string {
  if (n < 2) return name
  const ext = extname(name)
  return `${name.slice(0, name.length - ext.length)} (${n})${ext}`
}

// returns the written path
export async function writeUnique(folder: string, name: string, bytes: Uint8Array): Promise<string> {
  const clean = sanitizeName(name)
  for (let n = 1; n <= MAX_TRIES; n++) {
    const path = join(folder, numbered(clean, n))
    try {
      await writeFile(path, bytes, { flag: 'wx' })
      return path
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
  throw new Error(`no free name for ${clean} in ${folder}`)
}
