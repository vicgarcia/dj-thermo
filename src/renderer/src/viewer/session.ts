// what the viewer remembers per shot for the rest of the session: masks, probes, the palette per
// mode, decoded frames and the visual underlay. in memory only; nothing is written to disk, so
// reopening the app starts clean (exports are the only output).

import type { FitResult, PaletteName, RenderMode, Shot, ThermalFrame } from '@shared/types.ts'
import { readExif } from '@core/exif.ts'
import { nominalScale } from '@core/align.ts'
import { alignWorker, decodeWorker } from '../workers/clients.ts'
import type { MaskSet } from './masks.ts'
import type { ProbeSet } from './probes.ts'
import type { AutoSource } from './useSam.ts'

export type ShotSession = {
  masks: MaskSet | null // null until the frame size is known
  probes: ProbeSet | null
  // the old viewer kept a palette per mode (isotherms default to turbo)
  paletteByMode: Partial<Record<RenderMode, PaletteName>>
}

const sessions = new Map<string, ShotSession>()

export function sessionFor(id: string): ShotSession {
  let session = sessions.get(id)
  if (!session) {
    session = { masks: null, probes: null, paletteByMode: {} }
    sessions.set(id, session)
  }
  return session
}

// viewer toggles that carry over from shot to shot, like the old single page's controls did
export type ViewerPrefs = {
  showMasks: boolean
  showProbes: boolean
  subtract: boolean // mask shapes cut out instead of adding
  probeSubtract: boolean // probe area shapes cut out instead of adding
  brushPx: number // thermal px
  autoSource: AutoSource // the image auto segments (and shows while picked)
}

export const prefs: ViewerPrefs = {
  showMasks: true,
  showProbes: true,
  subtract: false,
  probeSubtract: false,
  brushPx: 8,
  autoSource: 'visual',
}

// ---- decoded frames: a few recent ones, so stepping back and forth doesn't re-decode ----

const FRAME_CACHE_SIZE = 4
const frames = new Map<string, Promise<ThermalFrame>>()

export function loadFrame(shot: Shot): Promise<ThermalFrame> {
  const cached = frames.get(shot.id)
  if (cached) {
    // refresh its place in the lru order
    frames.delete(shot.id)
    frames.set(shot.id, cached)
    return cached
  }
  const promise = window.thermo.readFile(shot.thermal.path).then((bytes) => decodeWorker.decode(bytes))
  frames.set(shot.id, promise)
  promise.catch(() => frames.delete(shot.id))
  while (frames.size > FRAME_CACHE_SIZE) frames.delete(frames.keys().next().value!)
  return promise
}

// ---- visual underlay ----

export type Underlay = { fit: FitResult; bitmap: ImageBitmap }

// footprint of the visual frame at the camera's own picture size: 2x the thermal frame
export const UNDERLAY_SCALE = 2

const underlays = new Map<string, Promise<Underlay>>()

// aligns the shot's visual frame to its thermal frame. successes are cached for the session, per
// thermal and visual pair (the visual can be swapped in the Image panel); failures are not, so a
// fixed align or exif step can be retried by reopening the shot
export function loadUnderlay(shot: Shot, frame: ThermalFrame): Promise<Underlay> {
  const visual = shot.visual
  if (!visual) return Promise.reject(new Error('no visual frame'))
  const key = `${shot.id}\n${visual.path}`
  const cached = underlays.get(key)
  if (cached) return cached
  const promise = (async () => {
    const [thermalBytes, visualBytes] = await Promise.all([
      window.thermo.readFile(shot.thermal.path),
      window.thermo.readFile(visual.path),
    ])
    const thermalFocal = readExif(thermalBytes).focalLength35mm
    const visualFocal = readExif(visualBytes).focalLength35mm
    if (!thermalFocal || !visualFocal) throw new Error('no 35 mm focal length in the exif')
    // the temps are structured-cloned, not transferred: the viewer keeps using them
    const { fit, underlay } = await alignWorker.align(
      frame.temps,
      frame.width,
      frame.height,
      visualBytes,
      nominalScale(thermalFocal, visualFocal),
      frame.width * UNDERLAY_SCALE,
      frame.height * UNDERLAY_SCALE,
    )
    return { fit, bitmap: underlay }
  })()
  underlays.set(key, promise)
  promise.catch(() => underlays.delete(key))
  return promise
}
