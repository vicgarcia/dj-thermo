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
import { addPoint, emptyProbeSet, type ProbeMarks, type ProbeSet, visibleProbes } from './probes.ts'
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
  const [probes, setProbes] = useState<ProbeSet>(() => session.probes ?? emptyProbeSet(frame.width, frame.height))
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
    active: tool?.tool === 'auto',
    source: ui.autoSource,
  })

  // while auto is picked the stage shows only the image being segmented, until the selection is
  // accepted (which puts the tool down) or the tool is put down
  const autoView = tool?.tool === 'auto' ? (ui.autoSource === 'visual' && underlay ? 'visual' : 'thermal') : null
  let stageUnderlay = underlayShown ? underlay.bitmap : null
  if (autoView === 'thermal') stageUnderlay = null
  else if (autoView === 'visual') stageUnderlay = underlay!.bitmap
  const stageSettings = useMemo<RenderSettings>(
    () => (autoView === 'thermal' && effective.outside === 'clear' ? { ...effective, outside: 'gray' } : effective),
    [autoView, effective],
  )

  // shapes go into the selected mask or area probe, whichever panel's tool is picked
  const toolKind = tool?.kind ?? 'mask'
  const subtract = toolKind === 'probe' ? ui.probeSubtract : ui.subtract
  const onRegion = useCallback(
    (region: Uint8Array, cut: boolean) => {
      if (toolKind === 'probe') {
        setProbes((previous) => ({ ...previous, areas: commitRegion(previous.areas, region, cut, frame.temps) }))
      } else editMasks(commitRegion(masks, region, cut, frame.temps))
    },
    [toolKind, editMasks, masks, frame.temps],
  )

  const samAccept = useCallback(() => {
    if (!samControl.preview) return
    onRegion(samControl.preview, subtract)
    samControl.clear()
    setTool(null)
  }, [samControl, onRegion, subtract])

  const shownProbes = useMemo<ProbeMarks>(() => visibleProbes(probes), [probes])
  // on screen the selected area is outlined in the accent color while a probe tool is picked
  const stageProbes = useMemo<ProbeMarks>(
    () => (toolKind === 'probe' && tool ? { ...shownProbes, activeArea: probes.areas.active } : shownProbes),
    [shownProbes, toolKind, tool, probes.areas.active],
  )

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
          probes: ui.showProbes ? shownProbes : null,
        })
        if (path) setExportMessage({ text: `Saved ${path}`, error: false })
      } catch (err) {
        setExportMessage({ text: `Export failed: ${(err as Error).message}`, error: true })
      } finally {
        setExporting(false)
      }
    },
    [shot, frame, effective, selection, stats, band, underlayShown, underlay, ui.showProbes, shownProbes],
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
          settings={stageSettings}
          selection={selection}
          stats={stats}
          underlay={stageUnderlay}
          thermalHidden={autoView === 'visual'}
          masks={masks}
          showMasks={ui.showMasks}
          probes={stageProbes}
          showProbes={ui.showProbes}
          tool={tool}
          subtract={subtract}
          brushPx={ui.brushPx}
          sam={samControl}
          onRegion={onRegion}
          onSamAccept={samAccept}
          onProbePoint={(x, y) => setProbes(addPoint(probes, x, y))}
          onToolOff={() => setTool(null)}
        />
      </div>
      <aside className="viewer-panel side">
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
          hasVisual={underlay !== null}
          onTool={setTool}
          onPrefs={setPrefs}
          onMasks={editMasks}
          onSamAccept={samAccept}
        />
        <ProbesSection
          frame={frame}
          probes={probes}
          tool={tool}
          prefs={ui}
          sam={samControl}
          hasVisual={underlay !== null}
          onTool={setTool}
          onPrefs={setPrefs}
          onProbes={setProbes}
          onSamAccept={samAccept}
        />
        <ExportSection busy={exporting} message={exportMessage} onExport={runExport} />
      </aside>
    </div>
  )
}
