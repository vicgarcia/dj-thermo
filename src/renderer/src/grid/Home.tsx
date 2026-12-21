// nothing open: open an image (or pair), open a folder, or drop either on the window. App handles
// the drop itself; this screen only glows while something is dragged over it.

import { useState } from 'react'
import { useStore } from '../state.tsx'
import './grid.css'

export function Home() {
  const { dispatch } = useStore()
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function open(pick: () => Promise<Awaited<ReturnType<typeof window.thermo.openFolder>>>) {
    setError(null)
    try {
      const scan = await pick()
      if (!scan) return
      if (!scan.shots.length) setError('No thermal images found there.')
      else dispatch({ type: 'opened', scan })
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <main
      className={dragging ? 'home dragging' : 'home'}
      onDragEnter={() => setDragging(true)}
      onDragLeave={(event) => {
        // leaving into a child still counts as over the screen
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={() => setDragging(false)}
    >
      <div className="home-card">
        <div className="home-mark" aria-hidden="true">
          {/* the app icon (build/icon.svg) without its macOS padding and shadow */}
          <svg viewBox="100 100 824 824">
            <defs>
              <linearGradient id="home-heat" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stopColor="#1c0640" />
                <stop offset="0.38" stopColor="#7a1d6e" />
                <stop offset="0.62" stopColor="#d9436a" />
                <stop offset="0.85" stopColor="#ff9f1c" />
                <stop offset="1" stopColor="#fcf5a4" />
              </linearGradient>
              <clipPath id="home-tile">
                <rect x="100" y="100" width="824" height="824" rx="185" />
              </clipPath>
            </defs>
            <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#home-heat)" />
            <g clipPath="url(#home-tile)">
              <g transform="translate(512 470) scale(1.04)" fill="#fcf5a4" stroke="#fcf5a4" strokeLinecap="round">
              {/* rear arms fold down and out, so their props sit low */}
              <line x1="-80" y1="30" x2="-215" y2="96" strokeWidth="30"/>
              <line x1="80" y1="30" x2="215" y2="96" strokeWidth="30"/>
              <rect x="-232" y="62" width="34" height="50" rx="10" stroke="none"/>
              <rect x="198" y="62" width="34" height="50" rx="10" stroke="none"/>
              <ellipse cx="-215" cy="60" rx="105" ry="13" stroke="none"/>
              <ellipse cx="215" cy="60" rx="105" ry="13" stroke="none"/>
              {/* front arms reach out level to the motors, props on top */}
              <line x1="-110" y1="-20" x2="-262" y2="-38" strokeWidth="34"/>
              <line x1="110" y1="-20" x2="262" y2="-38" strokeWidth="34"/>
              <rect x="-283" y="-82" width="42" height="58" rx="12" stroke="none"/>
              <rect x="241" y="-82" width="42" height="58" rx="12" stroke="none"/>
              <ellipse cx="-262" cy="-88" rx="114" ry="15" stroke="none"/>
              <ellipse cx="262" cy="-88" rx="114" ry="15" stroke="none"/>
              {/* body with the rtk module on top */}
              <rect x="-140" y="-62" width="280" height="110" rx="48" stroke="none"/>
              <rect x="-50" y="-96" width="100" height="46" rx="16" stroke="none"/>
              {/* the large multi-camera gimbal under the nose */}
              <rect x="-24" y="36" width="48" height="36" rx="8" stroke="none"/>
              <rect x="-98" y="64" width="196" height="128" rx="36" stroke="none"/>
            </g>
            </g>
          </svg>
        </div>
        <h1>dj thermo</h1>

        <div className="home-actions">
          <button className="home-action" onClick={() => open(window.thermo.openImages)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3.5" y="5" width="17" height="14" rx="2" />
              <path d="m3.5 16 5-5 4 4 2.5-2.5 5.5 5.5" />
            </svg>
            <span>
              <b>Open Image</b>
              <small>a thermal _T file, with its visual frame if you have it</small>
            </span>
            <kbd>⌘O</kbd>
          </button>
          <button className="home-action" onClick={() => open(window.thermo.openFolder)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
            </svg>
            <span>
              <b>Open Folder</b>
              <small>a whole flight, subfolders included, as a grid</small>
            </span>
            <kbd>⇧⌘O</kbd>
          </button>
        </div>

        {error && <p className="error">{error}</p>}
      </div>
    </main>
  )
}
