// one shot to a finished PNG with no masks or probes: read, decode, align the visual when the
// underlay is on, compose, encode. the app's batch export and the cli both run this; they differ
// only in the steps they pass (workers and ipc, or plain calls and node's fs).

import type { FitResult, RenderSettings, Shot, ThermalFrame } from '@shared/types.ts'
import { exportName, type ResolvedBand, resolveBand, selectionStats } from '@core/render.ts'
import { composeExport } from './compose.ts'
import { type Picture, type Raster, release } from './raster.ts'
import { visualScale } from './underlay.ts'

export type ShotSteps = {
  raster: Raster
  read(path: string): Promise<Uint8Array>
  decode(jpeg: Uint8Array): Promise<ThermalFrame>
  // the underlay at UNDERLAY_SCALE times the thermal frame; scale is from visualScale
  align(frame: ThermalFrame, visualJpeg: Uint8Array, scale: number): Promise<{ fit: FitResult; underlay: Picture }>
}

export type RenderedShot = {
  png: Uint8Array
  name: string // the file name to write it under (exportName)
  width: number
  height: number
  minC: number
  maxC: number
  band: ResolvedBand
  fit: FitResult | null // null when there is no underlay
  // why a shot that has a visual was rendered without it. null when nothing went wrong
  noUnderlay: string | null
}

type Aligned = { fit: FitResult | null; underlay: Picture | null; reason: string | null }

// a visual that can't be aligned costs the underlay, not the whole export
async function underlayFor(steps: ShotSteps, shot: Shot, frame: ThermalFrame, thermalJpeg: Uint8Array): Promise<Aligned> {
  if (!shot.visual) return { fit: null, underlay: null, reason: null }
  try {
    const visualJpeg = await steps.read(shot.visual.path)
    const aligned = await steps.align(frame, visualJpeg, visualScale(thermalJpeg, visualJpeg))
    return { ...aligned, reason: null }
  } catch (error) {
    return { fit: null, underlay: null, reason: error instanceof Error ? error.message : String(error) }
  }
}

export async function renderShot(steps: ShotSteps, shot: Shot, settings: RenderSettings): Promise<RenderedShot> {
  const jpeg = await steps.read(shot.thermal.path)
  const frame = await steps.decode(jpeg)
  const { fit, underlay, reason } = settings.underlay
    ? await underlayFor(steps, shot, frame, jpeg)
    : { fit: null, underlay: null, reason: null }
  try {
    const stats = selectionStats(frame, null)
    const canvas = composeExport(steps.raster, { frame, settings, selection: null, stats, underlay })
    const band = resolveBand(settings, stats)
    return {
      png: await steps.raster.encodePng(canvas),
      name: exportName(shot.thermal.name, settings, band, underlay !== null),
      width: canvas.width,
      height: canvas.height,
      minC: frame.minC,
      maxC: frame.maxC,
      band,
      fit,
      noUnderlay: reason,
    }
  } finally {
    release(underlay)
  }
}
