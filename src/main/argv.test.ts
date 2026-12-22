import { join, resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
import { argvPaths, secondLaunchPaths } from './argv.ts'

const cwd = resolve('/flights')

describe('argvPaths', () => {
  test('keeps paths, resolved against the launching folder', () => {
    expect(argvPaths(['day1', join(cwd, 'a.JPG')], cwd)).toEqual([join(cwd, 'day1'), join(cwd, 'a.JPG')])
  })

  test('skips flags, the dev entry script and the dev app folder', () => {
    const args = ['--user-data-dir=/tmp/x', '--allow-file-access-from-files', 'out/main/index.js', '.', 'day1']
    expect(argvPaths(args, cwd)).toEqual([join(cwd, 'day1')])
  })

  test('nothing to open', () => {
    expect(argvPaths([], cwd)).toEqual([])
  })
})

describe('secondLaunchPaths', () => {
  test('takes the absolute paths a second launch sent', () => {
    const paths = [join(cwd, 'a.JPG'), join(cwd, 'day1')]
    expect(secondLaunchPaths({ paths })).toEqual(paths)
    expect(secondLaunchPaths({ paths: [] })).toEqual([])
  })

  test('ignores anything else', () => {
    for (const data of [null, undefined, {}, { paths: 'a' }, { paths: ['relative.JPG'] }, { paths: [3] }, 'x']) {
      expect(secondLaunchPaths(data)).toEqual([])
    }
  })
})
