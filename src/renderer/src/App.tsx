// top-level screen switch, menu commands, and window-wide drag and drop of files or folders

import { useEffect } from 'react'
import { Grid } from './grid/Grid.tsx'
import { Home } from './grid/Home.tsx'
import { warmup } from './sam/client.ts'
import { useStore } from './state.tsx'
import { Viewer } from './viewer/Viewer.tsx'

export function App() {
  const { state, dispatch } = useStore()

  useEffect(
    () =>
      window.thermo.onMenu(async (command) => {
        if (command === 'open-images') {
          const scan = await window.thermo.openImages()
          if (scan) dispatch({ type: 'opened', scan })
        } else if (command === 'open-folder') {
          const scan = await window.thermo.openFolder()
          if (scan) dispatch({ type: 'opened', scan })
        } else if (command === 'show-grid') {
          dispatch({ type: 'show-grid' })
        } else if (command === 'next' || command === 'prev') {
          dispatch({ type: 'step', delta: command === 'next' ? 1 : -1 })
        }
        // 'export' is handled by whichever screen is showing
      }),
    [dispatch],
  )

  // load SAM (185 MB, session setup, a shader warm-up run) from startup, in the background, so it
  // is usually ready by the time a shot opens. the viewer's auto tool stays off until it is
  useEffect(() => {
    warmup().catch(() => {})
  }, [])

  useEffect(() => window.thermo.onOpened((scan) => dispatch({ type: 'opened', scan })), [dispatch])

  async function onDrop(event: React.DragEvent) {
    event.preventDefault()
    const paths = [...event.dataTransfer.files].map((file) => window.thermo.pathForFile(file))
    if (paths.length) dispatch({ type: 'opened', scan: await window.thermo.scanPaths(paths) })
  }

  return (
    <div className="app" onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
      {/* the native title bar is hidden: this strip drags the window and holds the macOS traffic
          lights or the windows caption buttons (main/window.ts) */}
      <div className="titlebar" />
      {state.screen === 'home' && <Home />}
      {state.screen === 'grid' && <Grid />}
      {state.screen === 'viewer' && <Viewer />}
    </div>
  )
}
