// DJI file names and thermal/visual pairing, from names alone (no file reads), so the main process
// can index a folder of hundreds of shots instantly. ports find_pair / frame_kind from the old
// dji-thermal thermal.py: partner = same folder, same index and suffix, type letter T vs V/W/Z,
// closest timestamp within MAX_PAIR_GAP_S.
//
// when several visual frames qualify for one thermal, the type letter wins over the gap: V, then
// W, then Z. V and W are wide frames whose footprint contains the thermal one; Z (zoom) is only a
// last resort, which is why the python find_visual left it out entirely. within a letter the
// closest timestamp wins. assignment is global and greedy over (letter, gap, thermal name), so a
// visual is used at most once and the result doesn't depend on input order.

import type { DjiName, FrameKind, ImageEntry, Shot } from '@shared/types.ts'

// a thermal and visual frame of one shot are written a second or two apart
export const MAX_PAIR_GAP_S = 10

const DJI_NAME = /^DJI_(\d{14})_(\d{4})_([A-Z])(.*)$/i
const VISUAL_RANK: Record<string, number> = { V: 0, W: 1, Z: 2 }

// accepts a base name with or without an extension; the extension is not part of the suffix
export function parseDjiName(name: string): DjiName | null {
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const match = DJI_NAME.exec(stem)
  if (!match) return null
  return { timestamp: match[1], index: match[2], letter: match[3].toUpperCase(), suffix: match[4] }
}

export function frameKind(name: string): FrameKind | null {
  const letter = parseDjiName(name)?.letter
  if (letter === 'T') return 'thermal'
  if (letter !== undefined && letter in VISUAL_RANK) return 'visual'
  return null
}

// seconds since the epoch, treating the camera's local time as utc; only differences matter
function seconds(timestamp: string): number {
  const part = (start: number, end: number) => Number(timestamp.slice(start, end))
  const ms = Date.UTC(part(0, 4), part(4, 6) - 1, part(6, 8), part(8, 10), part(10, 12), part(12, 14))
  return ms / 1000
}

// core stays free of node:path so it runs in workers; macOS paths use '/', windows-style ones '\'
function folderOf(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'), 0))
}

const byName = (a: ImageEntry, b: ImageEntry) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : a.path < b.path ? -1 : a.path > b.path ? 1 : 0

type Candidate = { thermal: ImageEntry; visual: ImageEntry; rank: number; gapS: number }

// entries may span several folders; pairs never cross folders. returns shots sorted by thermal
// name, and every entry not used in a shot as unpaired. an entry's kind decides its role, so a
// non-DJI file the caller has found to be radiometric (kind 'thermal') still becomes a shot
export function pairShots(
  entries: ImageEntry[],
  maxGapS: number = MAX_PAIR_GAP_S,
): { shots: Shot[]; unpaired: ImageEntry[] } {
  const seen = new Set<string>()
  const thermals: ImageEntry[] = []
  const visuals = new Map<string, ImageEntry[]>()
  const unpaired: ImageEntry[] = []
  for (const entry of entries) {
    if (seen.has(entry.path)) continue
    seen.add(entry.path)
    if (entry.kind === 'thermal') {
      thermals.push(entry)
      continue
    }
    const name = entry.kind === 'visual' ? parseDjiName(entry.name) : null
    if (!name || !(name.letter in VISUAL_RANK)) {
      unpaired.push(entry)
      continue
    }
    const key = `${folderOf(entry.path)}\0${name.index}\0${name.suffix.toLowerCase()}`
    const list = visuals.get(key)
    if (list) list.push(entry)
    else visuals.set(key, [entry])
  }

  const candidates: Candidate[] = []
  for (const thermal of thermals) {
    const name = parseDjiName(thermal.name)
    if (!name) continue
    const key = `${folderOf(thermal.path)}\0${name.index}\0${name.suffix.toLowerCase()}`
    const t0 = seconds(name.timestamp)
    for (const visual of visuals.get(key) ?? []) {
      const other = parseDjiName(visual.name) as DjiName
      const gapS = Math.abs(seconds(other.timestamp) - t0)
      if (gapS <= maxGapS) candidates.push({ thermal, visual, rank: VISUAL_RANK[other.letter], gapS })
    }
  }
  candidates.sort(
    (a, b) => a.rank - b.rank || a.gapS - b.gapS || byName(a.thermal, b.thermal) || byName(a.visual, b.visual),
  )

  const partner = new Map<ImageEntry, ImageEntry>()
  const used = new Set<ImageEntry>()
  for (const { thermal, visual } of candidates) {
    if (partner.has(thermal) || used.has(visual)) continue
    partner.set(thermal, visual)
    used.add(visual)
  }

  thermals.sort(byName)
  const shots = thermals.map((thermal) => ({
    id: thermal.path,
    thermal,
    visual: partner.get(thermal) ?? null,
  }))
  for (const list of visuals.values()) for (const visual of list) if (!used.has(visual)) unpaired.push(visual)
  unpaired.sort(byName)
  return { shots, unpaired }
}
