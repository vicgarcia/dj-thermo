// batch export sheet: pick a format, choose a folder, watch progress (cancellable), then read a
// summary of what was written, what failed and which shots went out without their underlay

import { useEffect, useRef, useState } from 'react'
import type { RenderSettings, Shot } from '@shared/types.ts'
import { type ExportFormat, type ExportOutcome, type ExportProgress, runBatchExport } from './batch.ts'
import { ExportSummary } from './ExportSummary.tsx'
import { FormatOption } from './FormatOption.tsx'
import './export.css'

type Props = {
  shots: Shot[]
  scopeLabel: string // "3 selected shots" or "all 120 shots"
  settingsOf: (id: string) => RenderSettings
  onClose: () => void
}

type Phase =
  | { kind: 'setup'; error: string | null }
  | { kind: 'running'; progress: ExportProgress }
  | { kind: 'done'; outcome: ExportOutcome; folder: string }

export function ExportDialog({ shots, scopeLabel, settingsOf, onClose }: Props) {
  const [format, setFormat] = useState<ExportFormat>('png')
  const [phase, setPhase] = useState<Phase>({ kind: 'setup', error: null })
  const controller = useRef<AbortController | null>(null)
  const running = phase.kind === 'running'

  // stop a running batch if the dialog goes away (e.g. another folder was opened)
  useEffect(() => () => controller.current?.abort(), [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (running) controller.current?.abort()
      else onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [running, onClose])

  async function start() {
    let folder: string | null
    try {
      folder = await window.thermo.chooseExportFolder()
    } catch (error) {
      setPhase({ kind: 'setup', error: `Can’t choose a folder: ${(error as Error).message}` })
      return
    }
    if (!folder) return
    const abort = new AbortController()
    controller.current = abort
    setPhase({ kind: 'running', progress: { done: 0, total: shots.length, current: null, written: [], failures: [], noUnderlay: [] } })
    const outcome = await runBatchExport({
      shots,
      settingsOf,
      format,
      folder,
      signal: abort.signal,
      onProgress: (progress) => setPhase({ kind: 'running', progress }),
    })
    controller.current = null
    setPhase({ kind: 'done', outcome, folder })
  }

  return (
    <div className="sheet-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !running && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Export">
        <h2>Export {scopeLabel}</h2>

        {phase.kind === 'setup' && (
          <>
            <div className="format-options" role="radiogroup" aria-label="Format">
              <FormatOption
                value="png"
                current={format}
                onPick={setFormat}
                title="PNG"
                detail="The picture as shown: underlay, thermal and legend."
              />
              <FormatOption
                value="rjpeg"
                current={format}
                onPick={setFormat}
                title="R-JPEG"
                detail="The picture plus the original temperature data, readable by DJI tools. 1280×1024."
              />
            </div>
            <p className="hint">Each shot uses its own settings. Files are never overwritten.</p>
            {phase.error && <p className="error">{phase.error}</p>}
            <div className="sheet-actions">
              <button onClick={onClose}>Cancel</button>
              <button className="accent" autoFocus onClick={start} disabled={!shots.length}>
                Choose Folder…
              </button>
            </div>
          </>
        )}

        {phase.kind === 'running' && (
          <>
            <progress max={phase.progress.total} value={phase.progress.done} />
            <p className="progress-line">
              <span className="mono">
                {phase.progress.done} / {phase.progress.total}
              </span>
              <span className="progress-current">{phase.progress.current ?? ''}</span>
            </p>
            {phase.progress.failures.length > 0 && (
              <p className="error">{phase.progress.failures.length} failed so far</p>
            )}
            <div className="sheet-actions">
              <button onClick={() => controller.current?.abort()}>Stop</button>
            </div>
          </>
        )}

        {phase.kind === 'done' && <ExportSummary outcome={phase.outcome} onClose={onClose} />}
      </div>
    </div>
  )
}
