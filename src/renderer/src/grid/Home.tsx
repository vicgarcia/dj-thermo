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
              <radialGradient id="home-spot" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stopColor="#fffbe0" />
                <stop offset="0.55" stopColor="#fcf5a4" />
                <stop offset="1" stopColor="#ffd166" />
              </radialGradient>
              <clipPath id="home-tile">
                <rect x="100" y="100" width="824" height="824" rx="185" />
              </clipPath>
            </defs>
            <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#home-heat)" />
            <g clipPath="url(#home-tile)">
              <g transform="translate(512 540) scale(0.82)">
                {/* rear arms and props, behind the body */}
                <g opacity="0.55">
                  <line x1="-60" y1="-40" x2="-215" y2="-108" stroke="#fcf5a4" strokeWidth="26" strokeLinecap="round" />
                  <line x1="60" y1="-40" x2="215" y2="-108" stroke="#fcf5a4" strokeWidth="26" strokeLinecap="round" />
                  <rect x="-229" y="-142" width="28" height="40" rx="10" fill="#fcf5a4" />
                  <rect x="201" y="-142" width="28" height="40" rx="10" fill="#fcf5a4" />
                  <ellipse cx="-215" cy="-146" rx="130" ry="13" fill="#fffbe0" />
                  <ellipse cx="215" cy="-146" rx="130" ry="13" fill="#fffbe0" />
                </g>
                {/* front arms, motors and props */}
                <g stroke="#fcf5a4" strokeWidth="34" strokeLinecap="round">
                  <line x1="-80" y1="0" x2="-300" y2="-62" />
                  <line x1="80" y1="0" x2="300" y2="-62" />
                </g>
                <rect x="-320" y="-104" width="40" height="56" rx="14" fill="#fcf5a4" />
                <rect x="280" y="-104" width="40" height="56" rx="14" fill="#fcf5a4" />
                <ellipse cx="-300" cy="-108" rx="160" ry="16" fill="#fffbe0" />
                <ellipse cx="300" cy="-108" rx="160" ry="16" fill="#fffbe0" />
                {/* body */}
                <rect x="-125" y="-70" width="250" height="130" rx="58" fill="url(#home-spot)" />
                {/* gimbal camera under the nose */}
                <rect x="-22" y="52" width="44" height="34" rx="8" fill="#fcf5a4" />
                <rect x="-70" y="78" width="140" height="96" rx="34" fill="url(#home-spot)" />
                <circle cx="-22" cy="126" r="24" fill="none" stroke="#7a1d6e" strokeOpacity="0.55" strokeWidth="10" />
                <circle cx="30" cy="126" r="14" fill="none" stroke="#7a1d6e" strokeOpacity="0.55" strokeWidth="8" />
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
