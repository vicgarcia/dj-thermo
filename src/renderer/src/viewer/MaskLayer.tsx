// masks over the stage on the 2x mask grid: each mask's tint (cached until masks change), and for
// either panel's tools the shape being drawn, a pending auto (SAM) mask and its prompt

import { useMemo, useRef } from 'react'
import type { SamBox } from '@shared/types.ts'
import { type MaskDraft, type MaskSet, type Point, previewRgba, tintRgba } from './masks.ts'
import type { SamPrompt } from './useSam.ts'
import { useFrameEffect } from './useFrameEffect.ts'

const ACCENT = '#ff9f1c'
const SUBTRACT = '#ff5050'
const INCLUDE = '#3ddc84'

type Props = {
  masks: MaskSet
  show: boolean
  draft: MaskDraft | null
  brushWidth: number // grid px
  subtract: boolean
  sam: { prompt: SamPrompt; preview: Uint8Array | null; dragBox: SamBox | null } | null // when auto is the tool
  displayWidth: number // css px, to keep lines a constant on-screen width
}

function toCanvas(rgba: Uint8ClampedArray<ArrayBuffer>, width: number, height: number): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height)
  canvas.getContext('2d')!.putImageData(new ImageData(rgba, width, height), 0, 0)
  return canvas
}

export function MaskLayer({ masks, show, draft, brushWidth, subtract, sam, displayWidth }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { width, height } = masks
  const tint = useMemo(
    () => (show && masks.list.length ? toCanvas(tintRgba(masks), width, height) : null),
    [masks, show, width, height],
  )
  const preview = sam?.preview ?? null
  const previewLayer = useMemo(
    () => (preview ? toCanvas(previewRgba(preview, subtract), width, height) : null),
    [preview, subtract, width, height],
  )

  useFrameEffect(() => {
    const element = canvas.current
    if (!element) return
    const c = element.getContext('2d')!
    const k = width / (displayWidth || width) // grid px per css px
    c.clearRect(0, 0, width, height)
    if (tint) c.drawImage(tint, 0, 0)
    if (previewLayer) c.drawImage(previewLayer, 0, 0)
    c.lineWidth = 1.5 * k
    c.strokeStyle = ACCENT
    c.fillStyle = ACCENT
    const dashed = (a: Point, b: Point) => {
      c.setLineDash([5 * k, 3 * k])
      c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1])
      c.setLineDash([])
    }
    if (draft?.kind === 'rect') dashed(draft.a, draft.b)
    else if (draft?.kind === 'poly' && draft.pts.length) {
      c.beginPath()
      c.moveTo(...draft.pts[0])
      for (const p of draft.pts.slice(1)) c.lineTo(...p)
      if (draft.cursor) c.lineTo(...draft.cursor)
      c.stroke()
      for (const [x, y] of draft.pts) {
        c.beginPath()
        c.arc(x, y, 3 * k, 0, 2 * Math.PI)
        c.fill()
      }
    } else if (draft?.kind === 'brush') {
      c.globalAlpha = 0.5
      c.strokeStyle = c.fillStyle = draft.subtract ? SUBTRACT : ACCENT
      c.lineWidth = brushWidth
      c.lineCap = c.lineJoin = 'round'
      c.beginPath()
      c.moveTo(...draft.pts[0])
      if (draft.pts.length === 1) {
        c.arc(draft.pts[0][0], draft.pts[0][1], brushWidth / 2, 0, 2 * Math.PI)
        c.fill()
      } else {
        for (const p of draft.pts.slice(1)) c.lineTo(...p)
        c.stroke()
      }
      c.globalAlpha = 1
    }
    if (sam) {
      c.strokeStyle = ACCENT
      c.lineWidth = 1.5 * k
      for (const box of [sam.prompt.box, sam.dragBox]) if (box) dashed([box[0], box[1]], [box[2], box[3]])
      for (const [x, y, label] of sam.prompt.points) {
        c.fillStyle = label ? INCLUDE : SUBTRACT
        c.strokeStyle = '#000'
        c.beginPath()
        c.arc(x, y, 5 * k, 0, 2 * Math.PI)
        c.fill()
        c.stroke()
      }
    }
  }, [tint, previewLayer, draft, sam, brushWidth, displayWidth, width, height])

  return <canvas ref={canvas} className="layer masks" width={width} height={height} />
}
