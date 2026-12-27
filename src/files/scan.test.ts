import { execFileSync } from 'node:child_process'
import { chmod, copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, posix, win32 } from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { THERMAL_PATH } from '../../tests/fixtures.ts'
import { numbered, sanitizeName, writeUnique } from './exports.ts'
import { commonRoot, findPartner, scanPaths, toEntry } from './scan.ts'
import { absolutePath, pathList } from '../main/validate.ts'

const T = 'DJI_20260920110418_0005_T_wp06.JPG'
const V = 'DJI_20260920110419_0005_V_wp06.JPG'
let dir: string

async function touch(path: string): Promise<string> {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, 'x')
  return path
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dj-thermo-scan-'))
})

afterAll(async () => {
  // windows can hold a just-written file open for a moment (indexing, antivirus): retry
  await rm(dir, { recursive: true, force: true, maxRetries: 5 })
})

const windows = process.platform === 'win32'

// makes a folder unlistable and returns the undo. chmod means nothing to NTFS, so windows gets an
// ACL that denies listing to Everyone (S-1-1-0), the current user included
async function lock(folder: string): Promise<() => Promise<void>> {
  if (windows) {
    execFileSync('icacls', [folder, '/deny', '*S-1-1-0:(RD)'])
    return async () => void execFileSync('icacls', [folder, '/remove:d', '*S-1-1-0'])
  }
  await chmod(folder, 0o000)
  return () => chmod(folder, 0o755)
}

const shotNames = (scan: { shots: { thermal: { name: string }; visual: { name: string } | null }[] }) =>
  scan.shots.map((shot) => [shot.thermal.name, shot.visual?.name ?? null])

describe('folder scans', () => {
  test('walks subfolders, skips hidden and system ones and pairs within each folder', async () => {
    const root = join(dir, 'flight')
    await touch(join(root, T))
    await touch(join(root, V))
    await touch(join(root, 'sub', 'DJI_20260920120000_0001_T.jpeg'))
    await touch(join(root, 'sub', 'DJI_20260920120001_0001_W.jpg'))
    await touch(join(root, 'sub', 'notes.txt'))
    await touch(join(root, 'IMG_1234.JPG'))
    await touch(join(root, '.hidden.JPG'))
    await touch(join(root, '.cache', 'DJI_20260920130000_0009_T.JPG'))
    await touch(join(root, '$RECYCLE.BIN', 'S-1-5-21', '$RX1Y2Z3.JPG'))
    await touch(join(root, 'System Volume Information', 'DJI_20260920130000_0010_T.JPG'))
    const { scan, message } = await scanPaths([root])
    expect(message).toBeNull()
    expect(scan.root).toBe(root)
    expect(shotNames(scan)).toEqual([
      [T, V],
      ['DJI_20260920120000_0001_T.jpeg', 'DJI_20260920120001_0001_W.jpg'],
    ])
    expect(scan.unpaired.map((entry) => entry.name)).toEqual(['IMG_1234.JPG'])
    expect(scan.shots[0].thermal.sizeBytes).toBe(1)
  })

  test('an empty folder explains itself', async () => {
    const root = join(dir, 'empty')
    await mkdir(root)
    const { scan, message } = await scanPaths([root])
    expect(scan.shots).toEqual([])
    expect(message).toMatch(/no thermal images/i)
  })

  test('an unreadable subfolder is skipped', async ({ skip }) => {
    const root = join(dir, 'locked')
    await touch(join(root, T))
    await touch(join(root, 'secret', 'DJI_20260920110418_0006_T.JPG'))
    const unlock = await lock(join(root, 'secret'))
    try {
      // root, and an elevated windows admin (as on ci runners), read through the lock
      const readable = await readdir(join(root, 'secret')).then(() => true, () => false)
      if (readable) skip('this user can read a locked folder')
      const { scan } = await scanPaths([root])
      expect(shotNames(scan)).toEqual([[T, null]])
    } finally {
      await unlock()
    }
  })

  test('a missing path explains itself', async () => {
    const { scan, message } = await scanPaths([join(dir, 'nope')])
    expect(scan.shots).toEqual([])
    expect(message).toMatch(/could not be found/)
  })

  // file creation is slow on windows (and under antivirus), so the files are written in parallel
  // and the test gets more time than the default
  test('handles thousands of files', { timeout: 60_000 }, async () => {
    const root = join(dir, 'many')
    await mkdir(root)
    const names = Array.from({ length: 2000 }, (_, i) => String(i).padStart(4, '0')).flatMap((index) => [
      `DJI_20260920110400_${index}_T.JPG`,
      `DJI_20260920110401_${index}_V.JPG`,
    ])
    for (let at = 0; at < names.length; at += 200) {
      await Promise.all(names.slice(at, at + 200).map((name) => writeFile(join(root, name), '')))
    }
    const { scan } = await scanPaths([root])
    expect(scan.shots).toHaveLength(2000)
    expect(scan.shots.every((shot) => shot.visual)).toBe(true)
  })
})

describe('loose files', () => {
  let pair: string

  beforeAll(async () => {
    pair = join(dir, 'pair')
    await touch(join(pair, T))
    await touch(join(pair, V))
    await touch(join(pair, 'DJI_20260920110419_0005_V_wp07.JPG'))
    await touch(join(pair, 'DJI_20260920110419_0006_V_wp06.JPG'))
    await touch(join(pair, 'IMG_0001.JPG'))
  })

  test('a lone thermal opens thermal only', async () => {
    const { scan, message } = await scanPaths([join(pair, T)])
    expect(message).toBeNull()
    expect(scan.root).toBe(pair)
    expect(shotNames(scan)).toEqual([[T, null]])
    expect(scan.unpaired).toEqual([])
  })

  test('findPartner picks the visual pairing would', async () => {
    const thermal = await toEntry(join(pair, T))
    expect((await findPartner(thermal!))?.name).toBe(V)
    const visual = await toEntry(join(pair, V))
    expect((await findPartner(visual!))?.name).toBe(T)
    const stranger = await toEntry(join(pair, 'IMG_0001.JPG'))
    expect(await findPartner(stranger!)).toBeNull()
  })

  test('a lone visual finds its thermal', async () => {
    const { scan } = await scanPaths([join(pair, V)])
    expect(shotNames(scan)).toEqual([[T, V]])
  })

  test('a lone visual without a partner is an error', async () => {
    const { scan, message } = await scanPaths([join(pair, 'DJI_20260920110419_0006_V_wp06.JPG')])
    expect(scan.shots).toEqual([])
    expect(scan.unpaired).toHaveLength(1)
    expect(message).toMatch(/no thermal image/i)
  })

  test('a non-DJI, non-radiometric file is an error', async () => {
    const { scan, message } = await scanPaths([join(pair, 'IMG_0001.JPG')])
    expect(scan.shots).toEqual([])
    expect(message).toMatch(/not a radiometric/)
  })

  test('a renamed R-JPEG is recognized by its contents', async () => {
    const renamed = join(dir, 'renamed', 'roof.jpg')
    await mkdir(join(dir, 'renamed'))
    await copyFile(THERMAL_PATH, renamed)
    const { scan, message } = await scanPaths([renamed])
    expect(message).toBeNull()
    expect(scan.shots.map((shot) => [shot.thermal.kind, shot.visual])).toEqual([['thermal', null]])
  })

  test('two files are paired whatever their names', async () => {
    const odd = join(dir, 'odd')
    await mkdir(odd)
    await copyFile(THERMAL_PATH, join(odd, 'a.jpg'))
    await touch(join(odd, 'b.jpg'))
    const named = await scanPaths([join(pair, 'DJI_20260920110419_0006_V_wp06.JPG'), join(pair, T)])
    expect(shotNames(named.scan)).toEqual([[T, 'DJI_20260920110419_0006_V_wp06.JPG']])
    // b sorts first but a is the radiometric one
    const content = await scanPaths([join(odd, 'b.jpg'), join(odd, 'a.jpg')])
    expect(shotNames(content.scan)).toEqual([['a.jpg', 'b.jpg']])
    expect(content.scan.shots[0].visual?.kind).toBe('visual')
  })

  test('two thermals are two shots; two visuals are an error', async () => {
    const other = await touch(join(dir, 'two', 'DJI_20260920110500_0007_T.JPG'))
    const thermals = await scanPaths([other, join(pair, T)])
    expect(shotNames(thermals.scan)).toEqual([
      [T, null],
      ['DJI_20260920110500_0007_T.JPG', null],
    ])
    expect(thermals.scan.root).toBe(dir)
    const visuals = await scanPaths([join(pair, V), join(pair, 'DJI_20260920110419_0006_V_wp06.JPG')])
    expect(visuals.scan.shots).toEqual([])
    expect(visuals.message).toMatch(/neither/i)
  })

  test('more files pair among themselves', async () => {
    const { scan } = await scanPaths([
      join(pair, T),
      join(pair, V),
      join(pair, 'DJI_20260920110419_0006_V_wp06.JPG'),
    ])
    expect(shotNames(scan)).toEqual([[T, V]])
    expect(scan.unpaired.map((entry) => entry.name)).toEqual(['DJI_20260920110419_0006_V_wp06.JPG'])
  })

  test('folders and files mix', async () => {
    const { scan } = await scanPaths([join(dir, 'flight'), join(pair, T), join(dir, 'odd', 'b.jpg')])
    expect(scan.root).toBe(dir)
    expect(scan.shots).toHaveLength(3)
    expect(scan.unpaired.map((entry) => entry.name)).toContain('b.jpg')
  })
})

describe('exports', () => {
  test('sanitizes names to one path segment', () => {
    expect(sanitizeName('a/b\\c:d.png')).toBe('a_b_c_d.png')
    expect(sanitizeName('../../etc/passwd')).toBe('_.._etc_passwd')
    expect(sanitizeName('..')).toBe('export')
    expect(sanitizeName('.hidden.png')).toBe('hidden.png')
    expect(sanitizeName('a\u0000b\nc.png')).toBe('a_b_c.png')
    expect(sanitizeName(`${'x'.repeat(300)}.png`)).toMatch(/^x{196}\.png$/)
  })

  test('sanitizes names windows would refuse or rewrite', () => {
    expect(sanitizeName('a<b>c"d|e?f*g.png')).toBe('a_b_c_d_e_f_g.png')
    expect(sanitizeName('shot.png. ')).toBe('shot.png')
    expect(sanitizeName('CON.png')).toBe('_CON.png')
    expect(sanitizeName('nul')).toBe('_nul')
    expect(sanitizeName('com1.tar.gz')).toBe('_com1.tar.gz')
    expect(sanitizeName('console.png')).toBe('console.png')
    expect(sanitizeName('lpt10.png')).toBe('lpt10.png')
  })

  test('numbers before the extension', () => {
    expect(numbered('shot.png', 1)).toBe('shot.png')
    expect(numbered('shot.png', 2)).toBe('shot (2).png')
    expect(numbered('shot', 3)).toBe('shot (3)')
  })

  test('never overwrites, case-insensitively too', async () => {
    const out = join(dir, 'out')
    await mkdir(out)
    const first = await writeUnique(out, 'shot.png', new Uint8Array([1]))
    const second = await writeUnique(out, 'shot.png', new Uint8Array([2]))
    const third = await writeUnique(out, 'SHOT.png', new Uint8Array([3]))
    expect(first).toBe(join(out, 'shot.png'))
    expect(second).toBe(join(out, 'shot (2).png'))
    expect(await readFile(first)).toEqual(Buffer.from([1]))
    expect(await readFile(second)).toEqual(Buffer.from([2]))
    expect(await readFile(third)).toEqual(Buffer.from([3]))
    expect((await readdir(out)).sort()).toHaveLength(3)
  })
})

describe('validation', () => {
  test('paths must be absolute and normalized', () => {
    // what each OS's dialogs, drops and scans hand out
    const good = windows ? ['C:\\a\\b.jpg', 'C:\\', 'e:\\DCIM', '\\\\nas\\drone\\b.jpg'] : ['/a/b.jpg', '/']
    for (const path of good) expect(absolutePath(path, 'x')).toBe(path)
    const bad = windows
      ? // drive-relative, forward slashes, rooted without a drive, dot segments, doubled separators
        ['C:a.jpg', 'C:/a/b.jpg', '/a/b.jpg', 'C:\\a\\..\\b.jpg', 'C:\\a\\\\b', 'C:\\a\0b']
      : ['/a/../b.jpg', '/a//b', '/a\0b']
    for (const path of [...bad, 'a.jpg', '', 3, null]) {
      expect(() => absolutePath(path, 'x')).toThrow(TypeError)
    }
    expect(() => pathList('/a', 'x')).toThrow(TypeError)
    expect(() => pathList(Array(10_001).fill('/a'), 'x')).toThrow(TypeError)
  })

  test('common root, posix', () => {
    expect(commonRoot(['/a/b/c', '/a/b/d'], posix)).toBe('/a/b')
    expect(commonRoot(['/a/b', '/a/b'], posix)).toBe('/a/b')
    expect(commonRoot(['/a', '/b'], posix)).toBe('/')
    expect(commonRoot(['/a/B', '/a/b'], posix)).toBe('/a')
  })

  test('common root, windows', () => {
    expect(commonRoot(['C:\\a\\b\\c', 'C:\\a\\b\\d'], win32)).toBe('C:\\a\\b')
    // a drive root, never the drive-relative 'C:'
    expect(commonRoot(['C:\\a', 'C:\\b'], win32)).toBe('C:\\')
    expect(commonRoot(['E:\\'], win32)).toBe('E:\\')
    // NTFS ignores case
    expect(commonRoot(['C:\\Flight\\a', 'c:\\flight\\b'], win32)).toBe('C:\\Flight')
    // nothing is shared across drives
    expect(commonRoot(['C:\\a', 'D:\\a'], win32)).toBe('')
    expect(commonRoot(['\\\\nas\\drone\\day1', '\\\\nas\\drone\\day2'], win32)).toBe('\\\\nas\\drone\\')
  })
})
