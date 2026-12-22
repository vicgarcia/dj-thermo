import { describe, expect, test } from 'vitest'
import { baseName, folderOf, relativeFolder } from './paths.ts'

describe('folderOf', () => {
  test('splits on either separator', () => {
    expect(folderOf('/a/b/c.jpg')).toBe('/a/b')
    expect(folderOf('C:\\a\\b\\c.jpg')).toBe('C:\\a\\b')
    expect(folderOf('\\\\server\\share\\c.jpg')).toBe('\\\\server\\share')
    expect(folderOf('c.jpg')).toBe('')
  })
})

describe('baseName', () => {
  test('takes the last segment, ignoring trailing separators', () => {
    expect(baseName('/a/flight')).toBe('flight')
    expect(baseName('/a/flight/')).toBe('flight')
    expect(baseName('C:\\DCIM\\DJI_001')).toBe('DJI_001')
    expect(baseName('C:\\DCIM\\DJI_001\\')).toBe('DJI_001')
    expect(baseName('\\\\server\\share')).toBe('share')
  })

  test('a root keeps what it has', () => {
    expect(baseName('C:\\')).toBe('C:')
    expect(baseName('/')).toBe('')
  })
})

describe('relativeFolder', () => {
  test('posix', () => {
    expect(relativeFolder('/f', '/f/a.jpg')).toBe('')
    expect(relativeFolder('/f', '/f/sub/a.jpg')).toBe('sub')
    expect(relativeFolder('/f', '/f/sub/deeper/a.jpg')).toBe('sub/deeper')
    expect(relativeFolder('/f', '/fx/a.jpg')).toBe('/fx')
    expect(relativeFolder('/', '/a.jpg')).toBe('')
    expect(relativeFolder('/', '/sub/a.jpg')).toBe('sub')
  })

  test('windows', () => {
    expect(relativeFolder('C:\\f', 'C:\\f\\a.jpg')).toBe('')
    expect(relativeFolder('C:\\f', 'C:\\f\\sub\\deeper\\a.jpg')).toBe('sub\\deeper')
    expect(relativeFolder('C:\\f', 'C:\\fx\\a.jpg')).toBe('C:\\fx')
    // a drive root, like an SD card opened whole
    expect(relativeFolder('E:\\', 'E:\\a.jpg')).toBe('')
    expect(relativeFolder('E:\\', 'E:\\DCIM\\DJI_001\\a.jpg')).toBe('DCIM\\DJI_001')
    expect(relativeFolder('\\\\nas\\drone', '\\\\nas\\drone\\day1\\a.jpg')).toBe('day1')
  })
})
