// save the current view as PNG or R-JPEG, as the old viewer's Save buttons did: the underlay when
// shown, the thermal render, probes when shown (export/compose adds the legend)

import type { RenderSettings, Shot, ThermalFrame } from '@shared/types.ts'
import { exportName, type Selection, type SelectionStats } from '@core/render.ts'
import { readExif } from '@core/exif.ts'
import { composeExport, encodePng, encodeRjpeg } from '../export/compose.ts'
import { paintProbes, type ProbeMarks } from './probes.ts'
import { UNDERLAY_SCALE } from './session.ts'

export type ExportKind = 'png' | 'rjpeg'

export type ExportInput = {
  shot: Shot
  frame: ThermalFrame
  settings: RenderSettings
  selection: Selection
  stats: SelectionStats
  band: { lo: number; hi: number }
  underlay: ImageBitmap | null // null when not shown
  probes: ProbeMarks | null // null when hidden
}

// returns the written path, or null when the save dialog was cancelled
export async function exportShot(kind: ExportKind, input: ExportInput): Promise<string | null> {
  const { shot, frame, settings, band, underlay, probes } = input
  const compose = {
    frame,
    settings: underlay ? settings : { ...settings, underlay: false },
    selection: input.selection,
    stats: input.stats,
    underlay,
    paintOverlay: (context: OffscreenCanvasRenderingContext2D, width: number, height: number, scale: number) =>
      probes && paintProbes(context, frame, probes, width, height, scale),
  }
  const overlay = underlay !== null
  if (kind === 'png') {
    const bytes = await encodePng(composeExport(compose))
    return window.thermo.saveImage(exportName(shot.thermal.name, settings, band, overlay, 'png'), bytes)
  }
  // the r-jpeg picture must be exactly the original's picture size (2x thermal on the M4T)
  const original = await window.thermo.readFile(shot.thermal.path)
  const size = pictureSize(original, frame)
  const bytes = await encodeRjpeg(composeExport(compose, size), original)
  return window.thermo.saveImage(exportName(shot.thermal.name, settings, band, overlay, 'JPG'), bytes)
}

function pictureSize(original: Uint8Array, frame: ThermalFrame): { width: number; height: number } {
  try {
    const exif = readExif(original)
    if (exif.pictureWidth && exif.pictureHeight) return { width: exif.pictureWidth, height: exif.pictureHeight }
  } catch {
    // fall back to the camera's usual 2x picture
  }
  return { width: frame.width * UNDERLAY_SCALE, height: frame.height * UNDERLAY_SCALE }
}
