// the paths on the command line -> shots. the app's own scan, with two differences: a path that
// doesn't exist is an error, and a thermal photo named on its own brings its visual (the app opens
// it thermal only and offers a button for the visual, which a command line doesn't have)

import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ScanResult } from '@shared/types.ts'
import { findPartner, scanPaths } from '@files/scan.ts'
import { UsageError } from './args.ts'

export type Inputs = { scan: ScanResult; message: string | null }

export async function findShots(paths: string[]): Promise<Inputs> {
  const named = new Set<string>()
  for (const path of paths) {
    const full = resolve(path)
    const info = await stat(full).catch(() => null)
    if (!info) throw new UsageError(`${path}: no such file or folder`)
    if (info.isDirectory()) continue
    if (!/\.jpe?g$/i.test(full)) throw new UsageError(`${path}: not a JPEG`)
    named.add(full)
  }
  const { scan, message } = await scanPaths(paths)
  const shots = await Promise.all(
    scan.shots.map(async (shot) =>
      shot.visual || !named.has(shot.thermal.path) ? shot : { ...shot, visual: await findPartner(shot.thermal) },
    ),
  )
  if (!shots.length) throw new UsageError(message ?? 'No thermal images were found.')
  return { scan: { ...scan, shots }, message }
}
