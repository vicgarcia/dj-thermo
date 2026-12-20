// shared contracts between core, main, preload, renderer and workers. every workstream builds
// against these; changing a type here is a change to everyone's interface, so keep edits deliberate.

// ---- thermal data ----

// measurement params from undecoded DJI MakerNote tags 0x2002–0x2005 (meanings inferred, not
// documented). null when the tag is missing
export type ThermalParams = {
  reflectedTempC: number | null
  humidityPct: number | null
  emissivity: number | null
  distanceM: number | null
}

// one decoded radiometric frame. temps is row-major °C, width * height long (640x512 on the M4T)
export type ThermalFrame = {
  width: number
  height: number
  temps: Float32Array
  params: ThermalParams
  // min / max over the whole frame, as float32 values of temps; precomputed because every render
  // needs them
  minC: number
  maxC: number
}

export type GpsPosition = {
  latitude: number // decimal degrees, south negative
  longitude: number // decimal degrees, west negative
  altitudeM: number | null
}

// the EXIF fields the app uses. picture size is the visible JPEG's size (1280x1024 for an M4T
// thermal frame, which is a 2x upscale of the data)
export type ExifInfo = {
  make: string | null
  model: string | null
  dateTimeOriginal: string | null // as stored: "YYYY:MM:DD HH:MM:SS", camera local time
  focalLength35mm: number | null
  gps: GpsPosition | null
  pictureWidth: number
  pictureHeight: number
}

// ---- files, shots and folders ----

// thermal: DJI _T. visual: DJI _V, _W or _Z. null: not a DJI name, so only its contents can tell
export type FrameKind = 'thermal' | 'visual'

// the parts of a DJI file name: DJI_<YYYYMMDDHHMMSS>_<index>_<letter><suffix>.JPG
export type DjiName = {
  timestamp: string // YYYYMMDDHHMMSS as in the name
  index: string // 4 digits
  letter: string // uppercase type letter: T, V, W, Z, ...
  suffix: string // the rest after the letter, without extension (e.g. "_wp06")
}

export type ImageEntry = {
  path: string // absolute
  name: string // base name
  kind: FrameKind | null
  sizeBytes: number
  mtimeMs: number
}

// what the grid and viewer work with: one thermal frame and its optional paired visual frame
export type Shot = {
  id: string // the thermal file's absolute path
  thermal: ImageEntry
  visual: ImageEntry | null
}

export type ScanResult = {
  // folder that was opened, or the common parent of opened files
  root: string
  // sorted by thermal file name, which for DJI names is capture order
  shots: Shot[]
  // JPEGs that are not used: visual frames with no thermal partner, and non-DJI names in a folder
  // scan. other file types are not listed
  unpaired: ImageEntry[]
}

// ---- alignment ----

// how the visual frame lines up with the thermal frame (see core/align)
export type FitResult = {
  scale: number // thermal frame width as a fraction of the visual width
  dx: number // footprint center offset from the visual center, in thermal pixels
  dy: number
  score: number // edge correlation of the best fit; ~0.3–0.5 is a good fit
  scaleRatio: number // scale / nominal scale from focal lengths
}

// ---- rendering ----

export type RenderMode = 'abs' | 'eq' | 'iso'
export type PaletteName = 'inferno' | 'viridis' | 'turbo' | 'coolwarm' | 'Spectral_r' | 'gray' | 'gray_r'
export type OutsideStyle = 'gray' | 'dim' | 'clear'

// auto: each image's own full range (of the selected pixels). fixed: the same °C band for every
// image, applied as given (ordered, never clamped to an image's range), which is what makes a batch
// of roofs comparable: the same temperature gets the same color in every image
export type Band = { kind: 'auto' } | { kind: 'fixed'; lo: number; hi: number }

// everything that decides how temperatures become pixels. batch-apply copies one of these onto many
// shots. nothing here is saved to disk; only exported images are
export type RenderSettings = {
  mode: RenderMode
  palette: PaletteName
  band: Band
  stepC: number // isotherm step, used in 'iso' mode
  outside: OutsideStyle
  legend: boolean
  underlay: boolean // draw the aligned visual under the thermal render when a visual exists
  thermalOpacity: number // 0–1, thermal layer opacity over the underlay
}

export const DEFAULT_RENDER_SETTINGS: RenderSettings = {
  mode: 'abs',
  palette: 'inferno',
  band: { kind: 'auto' },
  stepC: 1,
  outside: 'gray',
  legend: true,
  underlay: true,
  thermalOpacity: 0.6,
}

// ---- segment anything ----

export type SamBackend = 'webgpu' | 'wasm'

// [x, y, label] in image pixels; label 1 = include, 0 = exclude
export type SamPoint = [number, number, 0 | 1]
// [x0, y0, x1, y1] in image pixels
export type SamBox = [number, number, number, number]

export type SamEmbedResult = {
  id: string // pass to predict; stays valid while the embedding is cached
  width: number
  height: number
  backend: SamBackend
  ms: number
}

export type SamMask = {
  mask: Uint8Array // row-major, 1 = in mask, width * height long (the embedded image's size)
  width: number
  height: number
  score: number
}

// embed once per image (slow: the encoder), then predict per click (fast: the decoder only).
// a single point with no box asks for 3 candidates and returns the best, as SAM 2 recommends
export type SamApi = {
  status(): Promise<{ ready: boolean; backend: SamBackend | null; error: string | null }>
  embed(image: ImageBitmap): Promise<SamEmbedResult>
  // null when id is no longer cached; the caller embeds the image again and retries
  predict(id: string, points: SamPoint[], box?: SamBox): Promise<SamMask | null>
}
