// exposes ThermoApi as window.thermo. thin: every method is one ipc call (see shared/ipc.ts).
//
// owner: workstream D.

import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC, type MenuCommand, type ThermoApi } from '@shared/ipc.ts'
import type { ScanResult } from '@shared/types.ts'

const notYet = (name: string) => () => Promise.reject(new Error(`${name}: not implemented (workstream D)`))

const api: ThermoApi = {
  openImages: () => ipcRenderer.invoke(IPC.openImages),
  openFolder: () => ipcRenderer.invoke(IPC.openFolder),
  scanPaths: (paths) => ipcRenderer.invoke(IPC.scanPaths, paths),
  pathForFile: (file) => webUtils.getPathForFile(file),
  readFile: (path) => ipcRenderer.invoke(IPC.readFile, path),
  readModel: (name) => ipcRenderer.invoke(IPC.readModel, name),
  saveImage: notYet('saveImage'),
  chooseExportFolder: notYet('chooseExportFolder'),
  writeExport: notYet('writeExport'),
  showInFinder: notYet('showInFinder'),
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
