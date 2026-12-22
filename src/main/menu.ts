// the app menu. items the renderer acts on send a MenuCommand, including Open Image and Open
// Folder: the renderer calls openImages / openFolder in response, the same path the home screen
// buttons take.
//
// macOS shows it in the menu bar, with the app menu and Open Recent (the native list; picking an
// item fires app 'open-file'). windows never shows it (the window has no menu bar, see window.ts)
// but still needs it: its accelerators are the app's shortcuts there. recent files go to the
// taskbar jump list instead (app.addRecentDocument), and File ends with Exit.
//
// next / previous use ⌘→ / ⌘← (Ctrl on windows), not bare arrows, so text inputs keep their
// arrow keys.

import { app, Menu, type MenuItemConstructorOptions } from 'electron'
import type { MenuCommand } from '@shared/ipc.ts'

// New Window is handled in main: it opens another window at the landing page
export function buildMenu(send: (command: MenuCommand) => void, newWindow: () => void): Menu {
  const item = (label: string, accelerator: string, command: MenuCommand) =>
    ({ label, accelerator, click: () => send(command) }) satisfies MenuItemConstructorOptions
  const dev = !app.isPackaged
  const mac = process.platform === 'darwin'
  const separator = { type: 'separator' } as const

  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{ role: 'appMenu' } as const] : []),
    {
      label: 'File',
      submenu: [
        item('Open Image…', 'CmdOrCtrl+O', 'open-images'),
        item('Open Folder…', 'Shift+CmdOrCtrl+O', 'open-folder'),
        ...(mac
          ? ([
              {
                label: 'Open Recent',
                role: 'recentDocuments',
                submenu: [{ label: 'Clear Menu', role: 'clearRecentDocuments' }],
              },
            ] satisfies MenuItemConstructorOptions[])
          : []),
        separator,
        item('Export…', 'CmdOrCtrl+E', 'export'),
        separator,
        { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: newWindow },
        { role: 'close' },
        ...(mac ? [] : [separator, { role: 'quit', label: 'Exit' } as const]),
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
