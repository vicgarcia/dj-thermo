// the row at the top of the thumbnail column: folder name, thumbnail size and export

type Props = {
  root: string
  thumbWidth: number
  minThumbWidth: number
  maxThumbWidth: number
  selectedCount: number
  shownCount: number
  onThumbWidth: (width: number) => void
  onExport: () => void
  onClose: () => void
}

export function GridToolbar(props: Props) {
  const folder = props.root.split('/').filter(Boolean).pop() ?? props.root
  const exportCount = props.selectedCount || props.shownCount
  return (
    <header className="main-bar grid-toolbar">
      <div className="main-bar-title" title={props.root}>
        <button className="icon-button" aria-label="Close folder" title="Close folder" onClick={props.onClose}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M10 3.5 5.5 8l4.5 4.5" />
          </svg>
        </button>
        <span className="main-bar-name">{folder}</span>
      </div>

      <span className="bar-spacer" />

      <label className="size-slider" title="Thumbnail size">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <rect x="3" y="4" width="10" height="8" rx="1" />
        </svg>
        <input
          type="range"
          aria-label="Thumbnail size"
          min={props.minThumbWidth}
          max={props.maxThumbWidth}
          value={props.thumbWidth}
          onChange={(event) => props.onThumbWidth(Number(event.target.value))}
        />
        <svg viewBox="0 0 16 16" aria-hidden="true" className="big">
          <rect x="1.5" y="2.5" width="13" height="11" rx="1" />
        </svg>
      </label>

      <button className="accent" onClick={props.onExport} disabled={!exportCount} title="Export (⌘E)">
        Export {props.selectedCount ? `${props.selectedCount} selected` : 'all'}…
      </button>
    </header>
  )
}
