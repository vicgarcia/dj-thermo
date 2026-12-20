// the image: visual underlay, thermal render, masks, probes and legend stacked in a frame that is
// scaled to fit the stage with its aspect kept. turns pointer input into mask shapes, SAM prompts
// and probes for the active tool, and shows the °C under the cursor

import { useEffect, useRef, useState } from 'react'
import type { RenderSettings, SamBox, ThermalFrame } from '@shared/types.ts'
import type { Selection, SelectionStats } from '@core/render.ts'
import { fmt } from './format.ts'
import { LegendLayer } from './LegendLayer.tsx'
import { MaskLayer } from './MaskLayer.tsx'
import { draftRegion, MASK_SCALE, type MaskDraft, type MaskSet, type Point } from './masks.ts'
import { ProbeLayer } from './ProbeLayer.tsx'
import { dragBox, type Probe } from './probes.ts'
import { ThermalLayer } from './ThermalLayer.tsx'
import type { ActiveTool } from './tools.ts'
import { UnderlayLayer } from './UnderlayLayer.tsx'
import type { SamControl } from './useSam.ts'

const CLOSE_POLY_PX = 8 // css px from the first corner that closes a polygon
const SAM_DRAG_PX = 4 // css px a SAM press must move to become a box
const TEXT_ENTRY = 'input, select, textarea'

type Box = { x0: number; y0: number; x1: number; y1: number }

type Props = {
  frame: ThermalFrame
  settings: RenderSettings
  selection: Selection
  stats: SelectionStats
  band: { lo: number; hi: number }
  underlay: ImageBitmap | null // null when not shown
  masks: MaskSet
  showMasks: boolean
  probes: Probe[]
  showProbes: boolean
  tool: ActiveTool
  subtract: boolean
  brushPx: number // thermal px
  sam: SamControl
  onRegion: (region: Uint8Array, subtract: boolean) => void
  onSamAccept: () => void
  onProbePoint: (x: number, y: number) => void
  onProbeBox: (box: Box) => void
  onToolOff: () => void
}

export function Stage(props: Props) {
  const { frame, masks, tool, sam } = props
  const stage = useRef<HTMLDivElement>(null)
  const frameBox = useRef<HTMLDivElement>(null)
  const readout = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [draft, setDraft] = useState<MaskDraft | null>(null)
  const [samDown, setSamDown] = useState<{ a: Point; b: Point | null; alt: boolean } | null>(null)
  const [probeDrag, setProbeDrag] = useState<{ a: [number, number]; b: [number, number] } | null>(null)
  const brushWidth = props.brushPx * MASK_SCALE

  // fit the frame to the stage, keeping the thermal aspect
  useEffect(() => {
    const element = stage.current!
    const observer = new ResizeObserver(() => {
      const scale = Math.min(element.clientWidth / frame.width, element.clientHeight / frame.height)
      setSize({ width: frame.width * scale, height: frame.height * scale })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [frame.width, frame.height])

  // a new tool starts clean
  useEffect(() => {
    setDraft(null)
    setSamDown(null)
    setProbeDrag(null)
  }, [tool])

  function finish(shape: MaskDraft | null) {
    setDraft(null)
    if (!shape) return
    const region = draftRegion(shape, masks.width, masks.height, brushWidth)
    if (region) props.onRegion(region, shape.subtract)
  }

  // capture phase: tool keys win over the viewer's Esc-to-grid, which listens in the bubble phase
  useEffect(() => {
    if (!tool) return
    function onKey(event: KeyboardEvent) {
      if (event.target instanceof Element && event.target.matches(TEXT_ENTRY)) return
      const claim = () => event.preventDefault()
      if (tool?.kind === 'probe') {
        if (event.key === 'Escape') {
          claim()
          props.onToolOff()
        }
        return
      }
      const samPrompted = sam.prompt.points.length > 0 || sam.prompt.box !== null
      if (event.key === 'Enter') {
        if (tool?.tool === 'sam') {
          claim()
          props.onSamAccept()
        } else if (draft?.kind === 'poly') {
          claim()
          finish(draft)
        }
      } else if (event.key === 'Escape') {
        claim()
        if (tool?.tool === 'sam' && samPrompted) sam.clear()
        else if (draft) setDraft(null)
        else props.onToolOff()
      } else if (event.key === 'Backspace' && draft?.kind === 'poly') {
        claim()
        setDraft({ ...draft, pts: draft.pts.slice(0, -1) })
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  // pointer position on the mask grid and as a thermal pixel, both clamped to the image
  function gridPoint(event: React.PointerEvent | React.MouseEvent): Point {
    const rect = frameBox.current!.getBoundingClientRect()
    return [
      Math.max(0, Math.min(masks.width, ((event.clientX - rect.left) / rect.width) * masks.width)),
      Math.max(0, Math.min(masks.height, ((event.clientY - rect.top) / rect.height) * masks.height)),
    ]
  }
  function thermalPixel(event: React.PointerEvent): [number, number] {
    const rect = frameBox.current!.getBoundingClientRect()
    return [
      Math.max(0, Math.min(frame.width - 1, Math.floor(((event.clientX - rect.left) / rect.width) * frame.width))),
      Math.max(0, Math.min(frame.height - 1, Math.floor(((event.clientY - rect.top) / rect.height) * frame.height))),
    ]
  }
  const cssDistance = (a: Point, b: Point) => (Math.hypot(a[0] - b[0], a[1] - b[1]) * size.width) / masks.width
  // alt flips add / subtract
  const subtracting = (event: React.PointerEvent) => props.subtract !== event.altKey

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!tool || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    if (tool.kind === 'probe') {
      const pixel = thermalPixel(event)
      if (tool.tool === 'point') props.onProbePoint(pixel[0], pixel[1])
      else setProbeDrag({ a: pixel, b: pixel })
      return
    }
    const p = gridPoint(event)
    if (tool.tool === 'rect') setDraft({ kind: 'rect', a: p, b: p, subtract: subtracting(event) })
    else if (tool.tool === 'brush') setDraft({ kind: 'brush', pts: [p], subtract: subtracting(event) })
    else if (tool.tool === 'sam') setSamDown({ a: p, b: null, alt: event.altKey })
    else {
      const poly = draft?.kind === 'poly' ? draft : { kind: 'poly' as const, pts: [], cursor: null, subtract: subtracting(event) }
      // a click on the first corner closes the shape
      if (poly.pts.length >= 3 && cssDistance(p, poly.pts[0]) < CLOSE_POLY_PX) finish(poly)
      else setDraft({ ...poly, pts: [...poly.pts, p] })
    }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    showReadout(event)
    if (!tool) return
    if (probeDrag && event.buttons) {
      setProbeDrag({ ...probeDrag, b: thermalPixel(event) })
      return
    }
    const p = gridPoint(event)
    if (draft?.kind === 'rect' && event.buttons) setDraft({ ...draft, b: p })
    else if (draft?.kind === 'brush' && event.buttons) setDraft({ ...draft, pts: [...draft.pts, p] })
    else if (draft?.kind === 'poly') setDraft({ ...draft, cursor: p })
    else if (samDown && event.buttons && cssDistance(p, samDown.a) > SAM_DRAG_PX) setSamDown({ ...samDown, b: p })
  }

  function onPointerUp() {
    if (probeDrag) {
      const box = dragBox(probeDrag.a, probeDrag.b)
      setProbeDrag(null)
      if (box) props.onProbeBox(box)
      return
    }
    if (draft?.kind === 'rect' || draft?.kind === 'brush') finish(draft)
    if (samDown) {
      const { a, b, alt } = samDown
      setSamDown(null)
      if (b) sam.setBox([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])])
      else sam.addPoint([a[0], a[1], alt ? 0 : 1])
    }
  }

  function onDoubleClick() {
    // the double-click's second press added a corner on top of the last one
    if (draft?.kind === 'poly') finish({ ...draft, pts: draft.pts.slice(0, -1) })
  }

  function showReadout(event: React.PointerEvent) {
    const element = readout.current!
    const rect = frameBox.current!.getBoundingClientRect()
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * frame.width)
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * frame.height)
    if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return
    element.style.display = 'block'
    element.textContent = `${fmt(frame.temps[y * frame.width + x])} °C  (${x}, ${y})`
  }

  const samBox: SamBox | null = samDown?.b
    ? [samDown.a[0], samDown.a[1], samDown.b[0], samDown.b[1]]
    : null
  const dragging = probeDrag
    ? {
        x0: Math.min(probeDrag.a[0], probeDrag.b[0]),
        y0: Math.min(probeDrag.a[1], probeDrag.b[1]),
        x1: Math.max(probeDrag.a[0], probeDrag.b[0]) + 1,
        y1: Math.max(probeDrag.a[1], probeDrag.b[1]) + 1,
      }
    : null

  return (
    <div className="stage" ref={stage}>
      <div
        ref={frameBox}
        className={tool ? 'frame tool' : 'frame'}
        data-testid="frame"
        style={{ width: size.width, height: size.height }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDoubleClick={onDoubleClick}
        onPointerLeave={() => {
          readout.current!.style.display = 'none'
        }}
      >
        {props.underlay && <UnderlayLayer bitmap={props.underlay} />}
        <ThermalLayer
          frame={frame}
          settings={props.settings}
          selection={props.selection}
          stats={props.stats}
          opacity={props.underlay ? props.settings.thermalOpacity : 1}
        />
        <MaskLayer
          masks={masks}
          show={props.showMasks}
          draft={draft}
          brushWidth={brushWidth}
          subtract={props.subtract}
          sam={
            tool?.kind === 'mask' && tool.tool === 'sam'
              ? { prompt: sam.prompt, preview: sam.preview, dragBox: samBox }
              : null
          }
          displayWidth={size.width}
        />
        <ProbeLayer
          frame={frame}
          probes={props.probes}
          show={props.showProbes}
          drag={dragging}
          width={size.width}
          height={size.height}
        />
        <LegendLayer settings={props.settings} stats={props.stats} band={props.band} width={size.width} height={size.height} />
      </div>
      <div className="readout" data-testid="readout" ref={readout} />
    </div>
  )
}
