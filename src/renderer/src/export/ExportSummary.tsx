// the end of a batch export: what was written, what failed, which shots lost their underlay

import { fileManager } from '../platform.ts'
import { type ExportOutcome, groupFailures } from './batch.ts'
import { FailureList } from './FailureList.tsx'

export function ExportSummary({ outcome, onClose }: { outcome: ExportOutcome; onClose: () => void }) {
  const written = outcome.written.length
  const headline = outcome.aborted
    ? 'Export stopped'
    : outcome.cancelled
      ? `Stopped after ${written} of ${outcome.total}`
      : outcome.failures.length
        ? `${written} of ${outcome.total} exported`
        : `${written} exported`
  return (
    <>
      <p className={outcome.failures.length || outcome.aborted ? 'summary warn' : 'summary ok'}>{headline}</p>
      {outcome.aborted && <p className="error">{outcome.aborted}</p>}
      {!outcome.aborted && outcome.failures.length > 0 && (
        <FailureList title={`${outcome.failures.length} failed`} groups={groupFailures(outcome.failures)} />
      )}
      {outcome.noUnderlay.length > 0 && (
        <FailureList
          title={`${outcome.noUnderlay.length} exported without the visual underlay`}
          groups={groupFailures(outcome.noUnderlay)}
          muted
        />
      )}
      <div className="sheet-actions">
        {written > 0 && (
          <button onClick={() => window.thermo.showInFolder(outcome.written[0]).catch(() => {})}>Show in {fileManager()}</button>
        )}
        <button className="accent" autoFocus onClick={onClose}>
          Done
        </button>
      </div>
    </>
  )
}
