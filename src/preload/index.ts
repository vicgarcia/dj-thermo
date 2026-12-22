// exposes ThermoApi as window.thermo. thin: every method is one ipc call (see shared/ipc.ts).

import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC, type MenuCommand, type Platform, type ThermoApi } from '@shared/ipc.ts'
import type { ScanResult } from '@shared/types.ts'

const api: ThermoApi = {
  // the sandboxed preload still sees process.platform; only the three supported values occur
  platform: process.platform as Platform,
  openImages: () => ipcRenderer.invoke(IPC.openImages),
  openFolder: () => ipcRenderer.invoke(IPC.openFolder),
  scanPaths: (paths) => ipcRenderer.invoke(IPC.scanPaths, paths),
  openVisual: (thermalPath) => ipcRenderer.invoke(IPC.openVisual, thermalPath),
  pathForFile: (file) => webUtils.getPathForFile(file),
  readFile: (path) => ipcRenderer.invoke(IPC.readFile, path),
  readModel: (name) => ipcRenderer.invoke(IPC.readModel, name),
  saveImage: (suggestedName, bytes) => ipcRenderer.invoke(IPC.saveImage, suggestedName, bytes),
  chooseExportFolder: () => ipcRenderer.invoke(IPC.chooseExportFolder),
  writeExport: (folder, name, bytes) => ipcRenderer.invoke(IPC.writeExport, folder, name, bytes),
  showInFolder: (path) => ipcRenderer.invoke(IPC.showInFolder, path),
  onMenu: (callback) => {
    const listener = (_event: unknown, command: MenuCommand) => callback(command)
    ipcRenderer.on(IPC.menu, listener)
    return () => ipcRenderer.removeListener(IPC.menu, listener)
  },
  onOpened: (callback) => {
    const listener = (_event: unknown, scan: ScanResult) => callback(scan)
    ipcRenderer.on(IPC.opened, listener)
    return () => ipcRenderer.removeListener(IPC.opened, listener)
  },
}

contextBridge.exposeInMainWorld('thermo', api)
