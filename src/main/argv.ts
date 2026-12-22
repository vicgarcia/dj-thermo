// image and folder paths from a command line: `dj-thermo <paths...>`, and on windows what Explorer's
// Open with and the taskbar jump list launch ("dj-thermo.exe" "E:\DCIM\DJI_0001_T.JPG"). no
// electron import, so it is unit tested.

import { resolve } from 'node:path'
import { pathList } from './validate.ts'

// `args` without the executable (and in dev the app path): flags are skipped (chromium adds its
// own), and so is the entry script that electron gets in dev and tests. relative paths resolve
// against `cwd`, the launching shell's folder
export function argvPaths(args: string[], cwd: string): string[] {
  return args
    .filter((arg) => !arg.startsWith('-') && !arg.endsWith('.js') && arg !== '.')
    .map((arg) => resolve(cwd, arg))
}

// what a second launch hands the running app (requestSingleInstanceLock's additionalData). sent
// as data rather than re-read from its argv, which electron documents may arrive reordered or
// with chromium's switches added
export type SecondLaunch = { paths: string[] }

// the paths a second launch sent, or none when the data isn't what this app sends
export function secondLaunchPaths(data: unknown): string[] {
  try {
    return pathList((data as SecondLaunch | null)?.paths, 'second launch')
  } catch {
    return []
  }
}
