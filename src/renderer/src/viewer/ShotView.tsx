// the stage and the tool panel for one decoded shot. owns the shot's masks, probes and active
// tool (kept in the session map so they survive stepping away and back) and derives the selection
// and its stats, which are recomputed only when the applied masks change

import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import type { RenderMode, RenderSettings, Shot, ThermalFrame } from '@shared/types.ts'
import { resolveBand, selectionStats } from '@core/render.ts'
import { useStore, settingsFor } from '../state.tsx'
import { ExportSection } from './ExportSection.tsx'
import { exportShot, type ExportKind } from './exportShot.ts'
import { ImageSection } from './ImageSection.tsx'
import { appliedMembership, commitRegion, emptyMaskSet, type MaskSet } from './masks.ts'
import { MasksSection } from './MasksSection.tsx'
import { ModeSection } from './ModeSection.tsx'
import { addBox, addPoint, emptyProbeSet, type ProbeSet } from './probes.ts'
import { ProbesSection } from './ProbesSection.tsx'
import { RenderSection } from './RenderSection.tsx'
import { prefs, sessionFor, type ViewerPrefs } from './session.ts'
import { Stage } from './Stage.tsx'
import { ThresholdsSection } from './ThresholdsSection.tsx'
import type { ActiveTool } from './tools.ts'
import { UnderlaySection } from './UnderlaySection.tsx'
import { useSam } from './useSam.ts'
import { useUnderlay } from './useUnderlay.ts'

// the old viewer's starting palette per mode
const MODE_PALETTES = { abs: 'inferno', eq: 'inferno', iso: 'turbo' } as const

// header: the row above the stage (Viewer's Header, which follows the current shot while this one stays up)
export function ShotView({ shot, frame, header }: { shot: Shot; frame: ThermalFrame; header: ReactNode }) {
  const { state, dispatch } = useStore()
  const settings = settingsFor(state, shot.id)
  const session = sessionFor(shot.id)

  const [masks, setMasks] = useState<MaskSet>(() => session.masks ?? emptyMaskSet(frame.width, frame.height))
  const [probes, setProbes] = useState<ProbeSet>(() => session.probes ?? emptyProbeSet())
  const [tool, setTool] = useState<ActiveTool>(null)
  const [ui, setUi] = useState<ViewerPrefs>(() => ({ ...prefs }))
  const [exportMessage, setExportMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    session.masks = masks
  }, [session, masks])
  useEffect(() => {
    session.probes = probes
  }, [session, probes])

  const setPrefs = useCallback((patch: Partial<ViewerPrefs>) => {
    Object.assign(prefs, patch)
    setUi((previous) => ({ ...previous, ...patch }))
  }, [])

  const underlayState = useUnderlay(shot, frame)
  const underlay = underlayState.status === 'ready' ? underlayState.underlay : null
  const underlayShown = settings.underlay && underlay !== null

  // list identity changes only when pixels, apply flags or stats change
  const selection = useMemo(
    () => appliedMembership(masks.list, masks.width, masks.height),
    [masks.list, masks.width, masks.height],
  )
  const stats = useMemo(() => selectionStats(frame, selection), [frame, selection])
  // transparent out-of-band needs something to show through; without a visual it renders gray
  const effective = useMemo<RenderSettings>(
    () => (underlay || settings.outside !== 'clear' ? settings : { ...settings, outside: 'gray' }),
    [settings, underlay],
  )
  const band = resolveBand(effective, stats)

  const update = useCallback(
    (patch: Partial<RenderSettings>) =>
      dispatch({ type: 'set-settings', id: shot.id, settings: { ...settings, ...patch } }),
    [dispatch, shot.id, settings],
  )

  // a changed selection resets the band to its full range, as the old viewer did
  const editMasks = useCallback(
    (next: MaskSet) => {
      setMasks(next)
      if (next.list !== masks.list && settings.band.kind === 'fixed') update({ band: { kind: 'auto' } })
    },
    [masks.list, settings.band.kind, update],
  )

  function setMode(mode: RenderMode) {
    session.paletteByMode[settings.mode] = settings.palette
    update({ mode, palette: session.paletteByMode[mode] ?? MODE_PALETTES[mode] })
  }

  const samControl = useSam({
    shotId: shot.id,
    frame,
    visual: underlay?.bitmap ?? null,
    gridWidth: masks.width,
    gridHeight: masks.height,
    active: tool?.kind === 'mask' && tool.tool === 'sam',
  })

  const onRegion = useCallback(
    (region: Uint8Array, subtract: boolean) => editMasks(commitRegion(masks, region, subtract, frame.temps)),
    [editMasks, masks, frame.temps],
  )

  const samAccept = useCallback(() => {
    if (samControl.preview) onRegion(samControl.preview, ui.subtract)
    samControl.clear()
  }, [samControl, onRegion, ui.subtract])

  const runExport = useCallback(
    async (kind: ExportKind) => {
      setExporting(true)
      setExportMessage(null)
      try {
        const path = await exportShot(kind, {
          shot,
          frame,
          settings: effective,
          selection,
          stats,
          band,
          underlay: underlayShown ? underlay.bitmap : null,
          probes: ui.showProbes ? probes.list : [],
        })
        if (path) setExportMessage({ text: `Saved ${path}`, error: false })
      } catch (err) {
        setExportMessage({ text: `Export failed: ${(err as Error).message}`, error: true })
      } finally {
        setExporting(false)
      }
    },
    [shot, frame, effective, selection, stats, band, underlayShown, underlay, ui.showProbes, probes.list],
  )

  // ⌘E saves a PNG of the current view
  useEffect(
    () =>
      window.thermo.onMenu((command) => {
        if (command === 'export') void runExport('png')
      }),
    [runExport],
  )

  return (
    <div className="viewer-body">
      <div className="viewer-main">
        {header}
        <Stage
          frame={frame}
          settings={effective}
          selection={selection}
          stats={stats}
          underlay={underlayShown ? underlay.bitmap : null}
          masks={masks}
          showMasks={ui.showMasks}
          probes={probes.list}
          showProbes={ui.showProbes}
          tool={tool}
          subtract={ui.subtract}
          brushPx={ui.brushPx}
          sam={samControl}
          onRegion={onRegion}
          onSamAccept={samAccept}
          onProbePoint={(x, y) => setProbes(addPoint(probes, x, y))}
          onProbeBox={(box) => setProbes(addBox(probes, frame, box))}
          onToolOff={() => setTool(null)}
        />
      </div>
      <aside className="viewer-panel">
        <ImageSection shot={shot} frame={frame} />
        <ModeSection settings={settings} onMode={setMode} onStep={(stepC) => update({ stepC })} />
        <ThresholdsSection settings={effective} stats={stats} band={band} onBand={(next) => update({ band: next })} />
        <RenderSection settings={settings} canClear={underlay !== null} onChange={update} />
        {shot.visual && <UnderlaySection settings={settings} state={underlayState} onChange={update} />}
        <MasksSection
          masks={masks}
          tool={tool}
          prefs={ui}
          sam={samControl}
          onTool={setTool}
          onPrefs={setPrefs}
          onMasks={editMasks}
          onSamAccept={samAccept}
        />
        <ProbesSection
          frame={frame}
          probes={probes}
          tool={tool}
          show={ui.showProbes}
          onTool={setTool}
          onShow={(showProbes) => setPrefs({ showProbes })}
          onProbes={setProbes}
        />
        <ExportSection busy={exporting} message={exportMessage} onExport={runExport} />
      </aside>
    </div>
  )
}
