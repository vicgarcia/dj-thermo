// paths and loaders for the sample pairs and the golden outputs from scripts/goldens.py. the M4T
// pair has goldens; the M3T pair (a plain roof, nothing identifiable) checks the other camera.
// both have a made-up GPS position and zeroed serial numbers

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const FIXTURES = join(import.meta.dirname, 'fixtures')
export const GOLDEN = join(FIXTURES, 'golden')
export const THERMAL_PATH = join(FIXTURES, 'DJI_20260920110418_0005_T_wp06.JPG')
export const VISUAL_PATH = join(FIXTURES, 'DJI_20260920110419_0005_V_wp06.JPG')
export const M3T_THERMAL_PATH = join(FIXTURES, 'm3t', 'DJI_20261022053139_0097_T.JPG')
export const M3T_VISUAL_PATH = join(FIXTURES, 'm3t', 'DJI_20261022053139_0097_V.JPG')

export function readBytes(path: string): Uint8Array {
  const buffer = readFileSync(path)
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
}

// golden temperatures, °C, row-major 640x512
export function goldenTemps(): Float32Array {
  const bytes = readBytes(join(GOLDEN, 'thermal.f32'))
  return new Float32Array(bytes.slice().buffer)
}

export type GoldenMeta = {
  width: number
  height: number
  raw_sha256: string
  temp_min_c: number
  temp_max_c: number
  temp_mean_c: number
  params: { reflected_temp_c: number; humidity_pct: number; emissivity: number; distance_m: number }
  exif: {
    make: string
    model: string
    date_time_original: string
    picture_size: [number, number]
    visual_size: [number, number]
    gps_latitude: [number, number, number]
    gps_latitude_ref: string
    gps_longitude: [number, number, number]
    gps_longitude_ref: string
  }
  nominal_scale: number
  fit: { scale: number; dx: number; dy: number; score: number; scale_ratio: number }
  derived: {
    size: [number, number]
    thermal_segments_sha256: Record<'APP3' | 'APP4' | 'APP5', string>
    segment_markers: string[]
  }
}

export function goldenMeta(): GoldenMeta {
  return JSON.parse(readFileSync(join(GOLDEN, 'meta.json'), 'utf8'))
}
