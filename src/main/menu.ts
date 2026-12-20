// the macOS app menu. items the renderer acts on send a MenuCommand, including Open Image and
// Open Folder: the renderer calls openImages / openFolder in response, the same path the home
// screen buttons take. Open Recent is the native list; picking an item fires app 'open-file'.
//
// next / previous use ⌘→ / ⌘←, not bare arrows, so text inputs keep their arrow keys.

import { app, Menu, type MenuItemConstructorOptions } from 'electron'
import type { MenuCommand } from '@shared/ipc.ts'

// New Window is handled in main: it opens another window at the landing page
export function buildMenu(send: (command: MenuCommand) => void, newWindow: () => void): Menu {
  const item = (label: string, accelerator: string, command: MenuCommand) =>
    ({ label, accelerator, click: () => send(command) }) satisfies MenuItemConstructorOptions
  const dev = !app.isPackaged

  const template: MenuItemConstructorOptions[] = [
    { role: 'appMenu' },
    {
      label: 'File',
      submenu: [
        item('Open Image…', 'CmdOrCtrl+O', 'open-images'),
        item('Open Folder…', 'Shift+CmdOrCtrl+O', 'open-folder'),
        {
          label: 'Open Recent',
          role: 'recentDocuments',
          submenu: [{ label: 'Clear Menu', role: 'clearRecentDocuments' }],
        },
        { type: 'separator' },
        item('Export…', 'CmdOrCtrl+E', 'export'),
        { type: 'separator' },
        { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: newWindow },
        { role: 'close' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        item('Show Grid', 'CmdOrCtrl+G', 'show-grid'),
        item('Next Image', 'CmdOrCtrl+Right', 'next'),
        item('Previous Image', 'CmdOrCtrl+Left', 'prev'),
        { type: 'separator' },
        ...(dev
          ? ([
              { role: 'reload' },
              { role: 'forceReload' },
              { role: 'toggleDevTools' },
              { type: 'separator' },
            ] satisfies MenuItemConstructorOptions[])
          : []),
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [{ label: `${app.name} ${app.getVersion()}`, enabled: false }],
    },
  ]
  return Menu.buildFromTemplate(template)
}
