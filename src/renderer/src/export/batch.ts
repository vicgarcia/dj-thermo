// batch export from the grid: renders each shot (pipeline/renderShot, with the page's workers) and
// writes it into the chosen folder. one shot at a time (each holds full-size
// buffers); failures are collected, not thrown, so one bad file doesn't stop the batch.

import type { RenderSettings, Shot } from '@shared/types.ts'
import { renderShot, type ShotSteps } from '@pipeline/renderShot.ts'
import { UNDERLAY_SCALE } from '@pipeline/underlay.ts'
import { webRaster } from '../raster.ts'
import { alignWorker, decodeWorker } from '../workers/clients.ts'

export type ExportFailure = { name: string; error: string }

export type ExportProgress = {
  done: number
  total: number
  current: string | null
  written: string[]
  failures: ExportFailure[]
  // shots exported without their underlay, with the reason (e.g. alignment not available yet)
  noUnderlay: ExportFailure[]
}

export type ExportOutcome = ExportProgress & { cancelled: boolean }

// what renderShot needs from the page: bytes over ipc, and the heavy steps in the workers
const steps: ShotSteps = {
  raster: webRaster,
  read: (path) => window.thermo.readFile(path),
  // decode gets a copy (no transfer): the alignment reads the focal length from the same bytes
  decode: (jpeg) => decodeWorker.decode(jpeg),
  align: (frame, visualJpeg, scale) =>
    alignWorker.align(
      frame.temps,
      frame.width,
      frame.height,
      visualJpeg,
      scale,
      frame.width * UNDERLAY_SCALE,
      frame.height * UNDERLAY_SCALE,
    ),
}

export async function runBatchExport(options: {
  shots: Shot[]
  settingsOf: (id: string) => RenderSettings
  folder: string
  signal: AbortSignal
  onProgress: (progress: ExportProgress) => void
}): Promise<ExportOutcome> {
  const { shots, folder, signal } = options
  const progress: ExportProgress = {
    done: 0,
    total: shots.length,
    current: null,
    written: [],
    failures: [],
    noUnderlay: [],
  }
  for (const shot of shots) {
    if (signal.aborted) break
    progress.current = shot.thermal.name
    options.onProgress({ ...progress })
    try {
      const result = await renderShot(steps, shot, options.settingsOf(shot.id))
      progress.written.push(await window.thermo.writeExport(folder, result.name, result.png))
      if (result.noUnderlay) progress.noUnderlay.push({ name: shot.thermal.name, error: result.noUnderlay })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      progress.failures.push({ name: shot.thermal.name, error: message })
    }
    progress.done++
  }
  progress.current = null
  options.onProgress({ ...progress })
  return { ...progress, cancelled: signal.aborted }
}

// failures grouped by message, most common first, for a short summary
export function groupFailures(failures: ExportFailure[]): { error: string; names: string[] }[] {
  const groups = new Map<string, string[]>()
  for (const failure of failures) groups.set(failure.error, [...(groups.get(failure.error) ?? []), failure.name])
  return [...groups].map(([error, names]) => ({ error, names })).sort((a, b) => b.names.length - a.names.length)
}
