// what the renderer may touch this session. readFile serves only images that a scan or dialog
// handed to the renderer, writeExport writes only into folders the user picked, and showInFolder
// reveals only paths the app already knows about. a compromised page can't read ~/.ssh this way.

import type { ScanResult } from '@shared/types.ts'

const readable = new Set<string>()
const exportFolders = new Set<string>()
const written = new Set<string>()

export function allowScan(scan: ScanResult): void {
  for (const shot of scan.shots) {
    readable.add(shot.thermal.path)
    if (shot.visual) readable.add(shot.visual.path)
  }
  for (const entry of scan.unpaired) readable.add(entry.path)
}

// a visual frame picked in the viewer's openVisual dialog
export function allowRead(path: string): void {
  readable.add(path)
}

export const canRead = (path: string) => readable.has(path)

export function allowExportFolder(folder: string): void {
  exportFolders.add(folder)
}

export const canExportTo = (folder: string) => exportFolders.has(folder)

export function noteWritten(path: string): void {
  written.add(path)
}

export const canReveal = (path: string) =>
  readable.has(path) || written.has(path) || exportFolders.has(path)
