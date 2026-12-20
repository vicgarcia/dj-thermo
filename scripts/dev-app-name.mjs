// renames the stock Electron.app in node_modules so the macOS menu bar reads "dj thermo" in dev.
// the bold app menu title comes from the running bundle's CFBundleName, not from app.name or the
// menu template, so `npm run dev` would otherwise show "Electron". packaged builds get the name
// from productName and don't need this. runs on postinstall, since reinstalling electron resets it.
//
//   node scripts/dev-app-name.mjs

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const APP_NAME = 'dj thermo'
const PLIST = join(
  import.meta.dirname,
  '..',
  'node_modules',
  'electron',
  'dist',
  'Electron.app',
  'Contents',
  'Info.plist',
)

if (process.platform === 'darwin' && existsSync(PLIST)) {
  for (const key of ['CFBundleName', 'CFBundleDisplayName']) {
    execFileSync('/usr/libexec/PlistBuddy', ['-c', `Set :${key} ${APP_NAME}`, PLIST])
  }
  console.log(`dev Electron.app renamed to "${APP_NAME}"`)
}
