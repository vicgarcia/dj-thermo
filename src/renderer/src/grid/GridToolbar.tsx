// the grid's title bar: folder name, filters with counts, name search, thumbnail size and export.
// it doubles as the window's drag area (the title bar is hidden), so controls opt out of dragging

export type ShotFilter = 'all' | 'visual' | 'thermal'

const FILTERS: { value: ShotFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'visual', label: 'With visual' },
  { value: 'thermal', label: 'Thermal only' },
]

type Props = {
  root: string
  filter: ShotFilter
  counts: Record<ShotFilter, number>
  query: string
  thumbWidth: number
  minThumbWidth: number
  maxThumbWidth: number
  selectedCount: number
  shownCount: number
  onFilter: (filter: ShotFilter) => void
  onQuery: (query: string) => void
  onThumbWidth: (width: number) => void
  onExport: () => void
  onClose: () => void
}

export function GridToolbar(props: Props) {
  const folder = props.root.split('/').filter(Boolean).pop() ?? props.root
  const exportCount = props.selectedCount || props.shownCount
  return (
    <header className="grid-toolbar">
      <div className="grid-title" title={props.root}>
        <button className="icon-button" aria-label="Close folder" title="Close folder" onClick={props.onClose}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M10 3.5 5.5 8l4.5 4.5" />
          </svg>
        </button>
        <span className="grid-folder">{folder}</span>
      </div>

      <div className="seg filters" role="radiogroup" aria-label="Filter">
        {FILTERS.map(({ value, label }) => (
          <button
            key={value}
            role="radio"
            aria-checked={props.filter === value}
            className={props.filter === value ? 'on' : ''}
            onClick={() => props.onFilter(value)}
          >
            {label}
            <span className="count">{props.counts[value]}</span>
          </button>
        ))}
      </div>

      <label className="search">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3 3" />
        </svg>
        <input
          type="search"
          placeholder="Filter by name"
          aria-label="Filter by name"
          value={props.query}
          onChange={(event) => props.onQuery(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && props.onQuery('')}
        />
      </label>

      <span className="toolbar-spacer" />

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
