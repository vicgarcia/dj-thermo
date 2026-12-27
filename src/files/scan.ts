// turns folders and files into a ScanResult. folders are walked recursively and paired by name
// (core/pairing); loose files follow the openImages rules: a lone thermal opens thermal only, a
// lone visual finds its thermal in its own folder, two files are paired whatever their names, and a
// non-DJI file counts only when its bytes carry radiometric data. nothing here touches electron, so it is easy to test.

import type { Dirent } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, join, parse, resolve, sep, type PlatformPath } from 'node:path'
import { frameKind, pairShots, parseDjiName } from '@core/pairing.ts'
import { isRadiometric } from '@core/rjpeg.ts'
import type { ImageEntry, ScanResult, Shot } from '@shared/types.ts'

// a scan stops listing files past this, so dropping a home folder can't hang the app
export const MAX_FILES = 50_000
const MAX_DEPTH = 32
// stat calls in flight at once; enough to hide latency on network drives without fd exhaustion
const CONCURRENCY = 32
// a radiometric check reads the whole file; real R-JPEGs are a few MB
const MAX_PROBE_BYTES = 64 * 1024 * 1024

const JPEG = /\.jpe?g$/i

// message is for the user (shown in a native dialog), null when everything went as expected
export type ScanOutcome = { scan: ScanResult; message: string | null }

type Walk = { files: string[]; truncated: boolean; unreadable: string[] }

// dot files, and the system folders windows puts at a drive root (an SD card opened whole): the
// recycle bin keeps deleted photos as $R....JPG, which would otherwise count as unpaired images
const SYSTEM_FOLDERS = new Set(['$recycle.bin', 'system volume information'])
const hidden = (name: string) => name.startsWith('.') || SYSTEM_FOLDERS.has(name.toLowerCase())

async function walk(dir: string, state: Walk, depth = 0): Promise<void> {
  let dirents: Dirent[]
  try {
    dirents = await readdir(dir, { withFileTypes: true })
  } catch {
    state.unreadable.push(dir)
    return
  }
  dirents.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const subdirs: string[] = []
  for (const dirent of dirents) {
    if (hidden(dirent.name)) continue
    // symlinked folders are not followed: they can loop, and they lead outside what was opened
    if (dirent.isDirectory()) subdirs.push(join(dir, dirent.name))
    else if ((dirent.isFile() || dirent.isSymbolicLink()) && JPEG.test(dirent.name)) {
      if (state.files.length >= MAX_FILES) {
        state.truncated = true
        return
      }
      state.files.push(join(dir, dirent.name))
    }
  }
  if (depth >= MAX_DEPTH) return
  for (const sub of subdirs) {
    if (state.truncated) return
    await walk(sub, state, depth + 1)
  }
}

async function mapLimit<T, U>(items: T[], fn: (item: T) => Promise<U>): Promise<U[]> {
  const out: U[] = []
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const at = next++
      out[at] = await fn(items[at])
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker))
  return out
}

// null when the path is gone, unreadable or not a regular file
export async function toEntry(path: string): Promise<ImageEntry | null> {
  try {
    const info = await stat(path)
    if (!info.isFile()) return null
    const name = basename(path)
    return { path, name, kind: frameKind(name), sizeBytes: info.size, mtimeMs: info.mtimeMs }
  } catch {
    return null
  }
}

async function toEntries(paths: string[]): Promise<ImageEntry[]> {
  return (await mapLimit(paths, toEntry)).filter((entry) => entry !== null)
}

async function radiometric(entry: ImageEntry): Promise<boolean> {
  if (entry.sizeBytes > MAX_PROBE_BYTES) return false
  try {
    return isRadiometric(new Uint8Array(await readFile(entry.path)))
  } catch {
    return false
  }
}

type PathFlavor = Pick<PlatformPath, 'sep' | 'parse'>

// the deepest folder containing every path (folders count as themselves). works from each path's
// real root, so windows gets 'C:\' rather than the drive-relative 'C:', and a UNC share stays
// whole. paths on different drives have no common folder: ''. windows compares case-insensitively,
// as NTFS does. the flavor is a parameter so tests can check both on any OS
export function commonRoot(dirs: string[], flavor: PathFlavor = { sep, parse }): string {
  if (!dirs.length) return ''
  const fold = flavor.sep === '\\' ? (part: string) => part.toLowerCase() : (part: string) => part
  const root = flavor.parse(dirs[0]).root
  if (dirs.some((dir) => fold(flavor.parse(dir).root) !== fold(root))) return ''
  const split = dirs.map((dir) => dir.slice(root.length).split(flavor.sep).filter(Boolean))
  const common: string[] = []
  for (let i = 0; i < split[0].length; i++) {
    const part = split[0][i]
    if (split.some((parts) => parts[i] === undefined || fold(parts[i]) !== fold(part))) break
    common.push(part)
  }
  return root + common.join(flavor.sep)
}

const quote = (path: string) => `“${basename(path)}”`

function result(root: string, shots: Shot[], unpaired: ImageEntry[], message: string | null) {
  return { scan: { root, shots, unpaired }, message }
}

// the partner pairShots would pick for a DJI frame, from its own folder (not subfolders): a
// thermal's visual, or a visual's thermal. null when there is none or the folder can't be read
export async function findPartner(entry: ImageEntry): Promise<ImageEntry | null> {
  const name = parseDjiName(entry.name)
  if (!name || entry.kind === null) return null
  const folder = dirname(entry.path)
  let siblings: string[] = []
  try {
    siblings = (await readdir(folder)).filter((other) => {
      const parsed = parseDjiName(other)
      return (
        !hidden(other) &&
        JPEG.test(other) &&
        other !== entry.name &&
        parsed?.index === name.index &&
        frameKind(other) !== null &&
        frameKind(other) !== entry.kind
      )
    })
  } catch {
    // an unreadable folder just means no partner
  }
  const { shots } = pairShots([entry, ...(await toEntries(siblings.map((s) => join(folder, s))))])
  const shot = shots.find((candidate) => candidate.thermal.path === entry.path || candidate.visual?.path === entry.path)
  if (!shot?.visual) return null
  return entry.kind === 'thermal' ? shot.visual : shot.thermal
}

// one image picked on its own. a thermal opens thermal only (its visual is loaded separately from
// the viewer, see openVisual); a visual brings its thermal, since a visual alone has nothing to show
async function lone(entry: ImageEntry): Promise<ScanOutcome> {
  const folder = dirname(entry.path)
  if (entry.kind === null) {
    if (await radiometric(entry)) {
      const thermal: ImageEntry = { ...entry, kind: 'thermal' }
      return result(folder, [{ id: thermal.path, thermal, visual: null }], [], null)
    }
    return result(folder, [], [entry], `${quote(entry.path)} is not a radiometric thermal image.`)
  }
  if (entry.kind === 'thermal') return result(folder, [{ id: entry.path, thermal: entry, visual: null }], [], null)
  const thermal = await findPartner(entry)
  if (thermal) return result(folder, [{ id: thermal.path, thermal, visual: entry }], [], null)
  return result(folder, [], [entry], `No thermal image was found next to ${quote(entry.path)}.`)
}

// two files are one shot whatever their names, unless both are thermal frames
async function two(a: ImageEntry, b: ImageEntry): Promise<ScanOutcome | null> {
  const root = commonRoot([dirname(a.path), dirname(b.path)])
  if (a.kind === 'thermal' && b.kind === 'thermal') return null
  let thermal: ImageEntry | null = a.kind === 'thermal' ? a : b.kind === 'thermal' ? b : null
  if (!thermal) {
    const [ra, rb] = await Promise.all([radiometric(a), radiometric(b)])
    if (ra && rb) {
      const shots = [a, b].map((t) => ({ ...t, kind: 'thermal' as const }))
      return result(root, pairShots(shots).shots, [], null)
    }
    thermal = ra ? a : rb ? b : null
  }
  if (!thermal) {
    const message = `Neither ${quote(a.path)} nor ${quote(b.path)} is a radiometric thermal image.`
    return result(root, [], pairShots([a, b]).unpaired, message)
  }
  const visual = thermal === a ? b : a
  const shot: Shot = {
    id: thermal.path,
    thermal: { ...thermal, kind: 'thermal' },
    visual: { ...visual, kind: 'visual' },
  }
  return result(root, [shot], [], null)
}

// folders are walked; loose files are paired among themselves and with the folders' files (still
// never across folders). one or two loose files on their own get the openImages treatment
export async function scanPaths(input: string[]): Promise<ScanOutcome> {
  const paths = [...new Set(input.map((path) => resolve(path)))]
  const folders: string[] = []
  const files: string[] = []
  const missing: string[] = []
  await mapLimit(paths, async (path) => {
    try {
      const info = await stat(path)
      if (info.isDirectory()) folders.push(path)
      else if (info.isFile() && JPEG.test(path)) files.push(path)
    } catch {
      missing.push(path)
    }
  })
  folders.sort()
  files.sort()
  const root = commonRoot([...folders, ...files.map((file) => dirname(file))])

  if (!folders.length && files.length <= 2) {
    const entries = await toEntries(files)
    if (entries.length === 1) return lone(entries[0])
    if (entries.length === 2) {
      const outcome = await two(entries[0], entries[1])
      if (outcome) return outcome
    }
  }

  const state: Walk = { files: [], truncated: false, unreadable: [] }
  for (const folder of folders) await walk(folder, state)
  const walked = await toEntries(state.files)
  const loose = await toEntries(files)
  // a non-DJI loose file was picked on purpose, so it is worth reading to see if it is thermal
  await mapLimit(loose, async (entry) => {
    if (entry.kind === null && (await radiometric(entry))) entry.kind = 'thermal'
  })
  const { shots, unpaired } = pairShots([...walked, ...loose])

  const notes: string[] = []
  if (!shots.length) {
    if (!folders.length && !files.length) {
      notes.push(missing.length ? `${quote(missing[0])} could not be found.` : 'No JPEG images to open.')
    } else if (folders.length && state.unreadable.includes(folders[0]) && folders.length === 1) {
      notes.push(`${quote(folders[0])} could not be read. Check its permissions.`)
    } else {
      notes.push('No thermal images were found.')
    }
  }
  if (state.truncated) notes.push(`Only the first ${MAX_FILES.toLocaleString('en-US')} images were listed.`)
  return result(root, shots, unpaired, notes.length ? notes.join(' ') : null)
}
