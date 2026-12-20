// the SAM 2.1 hiera-small ONNX export (onnx-community/sam2.1-hiera-small-ONNX, fetched by
// scripts/fetch-model.mjs) and the pure pre/post-processing around it. no DOM, no onnxruntime, so
// it runs in sam.worker and in vitest alike.
//
// encoder  pixel_values [1, 3, 1024, 1024] f32 → image_embeddings.0 [1, 32, 256, 256],
//          image_embeddings.1 [1, 64, 128, 128], image_embeddings.2 [1, 256, 64, 64]
// decoder  input_points [1, 1, n, 2] f32, input_labels [1, 1, n] i64, input_boxes [1, b, 4] f32
//          (b = 0 or 1) + the three embeddings → iou_scores [1, 1, 3], pred_masks [1, 1, 3, 256, 256]
//          (logits), object_score_logits [1, 1, 1]
//
// the decoder export always returns the 3 multimask candidates: SAM 2's single-mask token is not
// exported, so single-mask prompts take the best-scored candidate too (see pickMask).

import type { SamBox, SamPoint } from '@shared/types.ts'

// file names as upstream has them: each .onnx names its .onnx_data by file name
export const ENCODER_FILE = 'vision_encoder.onnx'
export const ENCODER_DATA_FILE = 'vision_encoder.onnx_data'
export const DECODER_FILE = 'prompt_encoder_mask_decoder.onnx'
export const DECODER_DATA_FILE = 'prompt_encoder_mask_decoder.onnx_data'
export const MODEL_FILES = [ENCODER_FILE, ENCODER_DATA_FILE, DECODER_FILE, DECODER_DATA_FILE] as const

// the encoder input is a square stretched to this size (SAM 2 resizes without keeping aspect or
// padding), and prompts are given in this space
export const INPUT_SIZE = 1024
// low-res mask logits come out at this size, covering the same stretched square
export const MASK_SIZE = 256
// imagenet normalization, as in the export's preprocessor_config.json
export const PIXEL_MEAN = [0.485, 0.456, 0.406] as const
export const PIXEL_STD = [0.229, 0.224, 0.225] as const
// logits above this are in the mask (sam2 mask_threshold)
export const MASK_THRESHOLD = 0

// rgba bytes of the INPUT_SIZE square → normalized planar rgb, the encoder's pixel_values
export function toPixelValues(rgba: Uint8ClampedArray | Uint8Array): Float32Array {
  const n = INPUT_SIZE * INPUT_SIZE
  if (rgba.length !== n * 4) throw new Error(`sam: expected ${INPUT_SIZE}x${INPUT_SIZE} rgba`)
  const out = new Float32Array(3 * n)
  for (let c = 0; c < 3; c++) {
    const scale = 1 / (255 * PIXEL_STD[c])
    const shift = PIXEL_MEAN[c] / PIXEL_STD[c]
    const plane = c * n
    for (let i = 0; i < n; i++) out[plane + i] = rgba[i * 4 + c] * scale - shift
  }
  return out
}

export type DecoderPrompt = {
  points: Float32Array // n * 2, model space
  labels: BigInt64Array // n
  box: Float32Array // 0 or 4, model space
}

// image pixels → the stretched INPUT_SIZE square. x and y scale separately since the encoder
// stretches the image rather than padding it
export function toPrompt(points: SamPoint[], box: SamBox | undefined, width: number, height: number): DecoderPrompt {
  const sx = INPUT_SIZE / width
  const sy = INPUT_SIZE / height
  return {
    points: Float32Array.from(points.flatMap(([x, y]) => [x * sx, y * sy])),
    labels: BigInt64Array.from(points.map(([, , label]) => BigInt(label))),
    box: box ? Float32Array.of(box[0] * sx, box[1] * sy, box[2] * sx, box[3] * sy) : new Float32Array(0),
  }
}

// a single click is ambiguous (part / object / whole), so SAM 2 asks for 3 candidates and keeps the
// best. other prompts would use the single-mask token, which this export lacks; its best-scored
// candidate is the closest stand-in
export function pickMask(scores: ArrayLike<number>): number {
  let best = 0
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i
  return best
}

// one MASK_SIZE² logit plane → a width x height 0/1 mask: bilinear upsampling with half-pixel
// centers (torch interpolate, align_corners=False), then the threshold, as sam2 postprocess_masks
export function upsampleMask(logits: Float32Array, offset: number, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height)
  const src = MASK_SIZE
  const max = src - 1
  // per-column source indices and weights, shared by every row
  const x0s = new Int32Array(width)
  const x1s = new Int32Array(width)
  const wxs = new Float32Array(width)
  for (let x = 0; x < width; x++) {
    const fx = Math.min(Math.max(((x + 0.5) * src) / width - 0.5, 0), max)
    x0s[x] = Math.floor(fx)
    x1s[x] = Math.min(x0s[x] + 1, max)
    wxs[x] = fx - x0s[x]
  }
  for (let y = 0; y < height; y++) {
    const fy = Math.min(Math.max(((y + 0.5) * src) / height - 0.5, 0), max)
    const y0 = Math.floor(fy)
    const y1 = Math.min(y0 + 1, max)
    const wy = fy - y0
    const row0 = offset + y0 * src
    const row1 = offset + y1 * src
    const outRow = y * width
    for (let x = 0; x < width; x++) {
      const x0 = x0s[x]
      const x1 = x1s[x]
      const wx = wxs[x]
      const top = logits[row0 + x0] + (logits[row0 + x1] - logits[row0 + x0]) * wx
      const bottom = logits[row1 + x0] + (logits[row1 + x1] - logits[row1 + x0]) * wx
      out[outRow + x] = top + (bottom - top) * wy > MASK_THRESHOLD ? 1 : 0
    }
  }
  return out
}

// a tiny least-recently-used map: get() refreshes an entry, set() evicts the oldest past capacity
export class Lru<V> {
  #map = new Map<string, V>()
  readonly capacity: number

  constructor(capacity: number) {
    this.capacity = capacity
  }

  get(key: string): V | undefined {
    const value = this.#map.get(key)
    if (value === undefined) return undefined
    this.#map.delete(key)
    this.#map.set(key, value)
    return value
  }

  set(key: string, value: V): void {
    this.#map.delete(key)
    this.#map.set(key, value)
    while (this.#map.size > this.capacity) this.#map.delete(this.#map.keys().next().value as string)
  }

  get size(): number {
    return this.#map.size
  }
}
