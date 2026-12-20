// batch export from the grid: for each shot read, decode, align the visual when the underlay is on,
// compose, encode and write into the chosen folder. one shot at a time (each holds full-size
// buffers); failures are collected, not thrown, so one bad file doesn't stop the batch.

import type { RenderSettings, Shot, ThermalFrame } from '@shared/types.ts'
import { nominalScale } from '@core/align.ts'
import { readExif } from '@core/exif.ts'
import { exportName, resolveBand, selectionStats } from '@core/render.ts'
import { alignWorker, decodeWorker } from '../workers/clients.ts'
import { composeExport, encodePng, encodeRjpeg, RjpegEncodeError } from './compose.ts'

export type ExportFormat = 'png' | 'rjpeg'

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

export type ExportOutcome = ExportProgress & {
  cancelled: boolean
  // set when the batch stopped early because every shot would fail the same way
  aborted: string | null
}

// the aligned visual footprint at 2x the thermal frame, or the reason there is none
async function underlayFor(
  shot: Shot,
  frame: ThermalFrame,
  thermalJpeg: Uint8Array,
): Promise<{ underlay: ImageBitmap | null; reason: string | null }> {
  if (!shot.visual) return { underlay: null, reason: null }
  try {
    const visualJpeg = await window.thermo.readFile(shot.visual.path)
    const thermalFocal = readExif(thermalJpeg).focalLength35mm
    const visualFocal = readExif(visualJpeg).focalLength35mm
    if (!thermalFocal || !visualFocal) throw new Error('no 35 mm focal length in EXIF')
    const { underlay } = await alignWorker.align(
      frame.temps,
      frame.width,
      frame.height,
      visualJpeg,
      nominalScale(thermalFocal, visualFocal),
      frame.width * 2,
      frame.height * 2,
    )
    return { underlay, reason: null }
  } catch (error) {
    return { underlay: null, reason: error instanceof Error ? error.message : String(error) }
  }
}

async function exportShot(
  shot: Shot,
  settings: RenderSettings,
  format: ExportFormat,
  folder: string,
): Promise<{ path: string; noUnderlay: string | null }> {
  const bytes = await window.thermo.readFile(shot.thermal.path)
  // decode gets a copy (no transfer): the original bytes go into the R-JPEG
  const frame = await decodeWorker.decode(bytes)
  const { underlay, reason } = settings.underlay
    ? await underlayFor(shot, frame, bytes)
    : { underlay: null, reason: null }
  try {
    const stats = selectionStats(frame, null)
    // derivedRjpeg needs the camera's picture size, 2x the thermal frame
    const size = format === 'rjpeg' ? { width: frame.width * 2, height: frame.height * 2 } : undefined
    const canvas = composeExport({ frame, settings, selection: null, stats, underlay }, size)
    const encoded = format === 'png' ? await encodePng(canvas) : await encodeRjpeg(canvas, bytes)
    const name = exportName(
      shot.thermal.name,
      settings,
      resolveBand(settings, stats),
      underlay !== null,
      format === 'png' ? 'png' : 'JPG',
    )
    return { path: await window.thermo.writeExport(folder, name, encoded), noUnderlay: reason }
  } finally {
    underlay?.close()
  }
}

export async function runBatchExport(options: {
  shots: Shot[]
  settingsOf: (id: string) => RenderSettings
  format: ExportFormat
  folder: string
  signal: AbortSignal
  onProgress: (progress: ExportProgress) => void
}): Promise<ExportOutcome> {
  const { shots, format, folder, signal } = options
  const progress: ExportProgress = {
    done: 0,
    total: shots.length,
    current: null,
    written: [],
    failures: [],
    noUnderlay: [],
  }
  let aborted: string | null = null
  for (const shot of shots) {
    if (signal.aborted) break
    progress.current = shot.thermal.name
    options.onProgress({ ...progress })
    try {
      const result = await exportShot(shot, options.settingsOf(shot.id), format, folder)
      progress.written.push(result.path)
      if (result.noUnderlay) progress.noUnderlay.push({ name: shot.thermal.name, error: result.noUnderlay })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      progress.failures.push({ name: shot.thermal.name, error: message })
      // an encoder that fails before anything was written will fail every shot: stop early
      if (error instanceof RjpegEncodeError && !progress.written.length) aborted = message
    }
    progress.done++
    if (aborted) break
  }
  progress.current = null
  options.onProgress({ ...progress })
  return { ...progress, cancelled: signal.aborted, aborted }
}

// failures grouped by message, most common first, for a short summary
export function groupFailures(failures: ExportFailure[]): { error: string; names: string[] }[] {
  const groups = new Map<string, string[]>()
  for (const failure of failures) groups.set(failure.error, [...(groups.get(failure.error) ?? []), failure.name])
  return [...groups].map(([error, names]) => ({ error, names })).sort((a, b) => b.names.length - a.names.length)
}
