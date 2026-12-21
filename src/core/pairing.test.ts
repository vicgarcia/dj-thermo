import { describe, expect, test } from 'vitest'
import type { ImageEntry } from '@shared/types.ts'
import { frameKind, MAX_PAIR_GAP_S, pairShots, parseDjiName } from './pairing.ts'

function entry(path: string): ImageEntry {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return { path, name, kind: frameKind(name), sizeBytes: 1, mtimeMs: 0 }
}

const names = (list: (ImageEntry | null)[]) => list.map((item) => item?.path ?? null)

describe('parseDjiName', () => {
  test('splits an M4T name', () => {
    expect(parseDjiName('DJI_20260920110418_0005_T_wp06.JPG')).toEqual({
      timestamp: '20260920110418',
      index: '0005',
      letter: 'T',
      suffix: '_wp06',
    })
  })

  test('splits an M3T name, which has no suffix', () => {
    expect(parseDjiName('DJI_20261022053139_0097_T.JPG')).toEqual({
      timestamp: '20261022053139',
      index: '0097',
      letter: 'T',
      suffix: '',
    })
  })

  test('accepts no suffix, no extension and any case', () => {
    expect(parseDjiName('DJI_20260920110418_0005_V.jpg')?.suffix).toBe('')
    expect(parseDjiName('DJI_20260920110418_0005_V')?.letter).toBe('V')
    expect(parseDjiName('dji_20260920110418_0005_w_x.JpEg')).toMatchObject({ letter: 'W', suffix: '_x' })
  })

  test('rejects other names', () => {
    for (const name of [
      'IMG_0001.JPG',
      'DJI_0001.JPG',
      'DJI_2026092011041_0005_T.JPG',
      'DJI_20260920110418_005_T.JPG',
      'DJI_20260920110418_0005_.JPG',
      'xDJI_20260920110418_0005_T.JPG',
      '',
    ]) {
      expect(parseDjiName(name), name).toBeNull()
    }
  })
})

describe('frameKind', () => {
  test('T is thermal, V/W/Z are visual, anything else is unknown', () => {
    expect(frameKind('DJI_20260920110418_0005_T_wp06.JPG')).toBe('thermal')
    expect(frameKind('DJI_20260920110418_0005_t.jpg')).toBe('thermal')
    for (const letter of ['V', 'W', 'Z', 'v', 'w', 'z']) {
      expect(frameKind(`DJI_20260920110418_0005_${letter}.JPG`)).toBe('visual')
    }
    expect(frameKind('DJI_20260920110418_0005_S.JPG')).toBeNull()
    expect(frameKind('photo.jpg')).toBeNull()
  })
})

describe('pairShots', () => {
  test('pairs the sample shot', () => {
    const thermal = entry('/a/DJI_20260920110418_0005_T_wp06.JPG')
    const visual = entry('/a/DJI_20260920110419_0005_V_wp06.JPG')
    const { shots, unpaired } = pairShots([visual, thermal])
    expect(shots).toEqual([{ id: thermal.path, thermal, visual }])
    expect(unpaired).toEqual([])
  })

  test('never pairs across folders', () => {
    const { shots, unpaired } = pairShots([
      entry('/a/DJI_20260920110418_0005_T.JPG'),
      entry('/b/DJI_20260920110418_0005_V.JPG'),
    ])
    expect(shots.map((shot) => shot.visual)).toEqual([null])
    expect(names(unpaired)).toEqual(['/b/DJI_20260920110418_0005_V.JPG'])
  })

  test('pairs within each of several folders', () => {
    const { shots } = pairShots([
      entry('/a/DJI_20260920110418_0005_T.JPG'),
      entry('/a/DJI_20260920110419_0005_V.JPG'),
      entry('/a/sub/DJI_20260920110418_0005_T.JPG'),
      entry('/a/sub/DJI_20260920110420_0005_V.JPG'),
    ])
    expect(shots.map((shot) => [shot.thermal.path, shot.visual?.path])).toEqual([
      ['/a/DJI_20260920110418_0005_T.JPG', '/a/DJI_20260920110419_0005_V.JPG'],
      ['/a/sub/DJI_20260920110418_0005_T.JPG', '/a/sub/DJI_20260920110420_0005_V.JPG'],
    ])
  })

  test('needs the same index and suffix', () => {
    const { shots, unpaired } = pairShots([
      entry('/a/DJI_20260920110418_0005_T_wp06.JPG'),
      entry('/a/DJI_20260920110419_0006_V_wp06.JPG'),
      entry('/a/DJI_20260920110419_0005_V_wp07.JPG'),
      entry('/a/DJI_20260920110419_0005_V.JPG'),
    ])
    expect(shots[0].visual).toBeNull()
    expect(unpaired).toHaveLength(3)
  })

  test('respects the gap limit, inclusive', () => {
    const thermal = entry('/a/DJI_20260920110400_0005_T.JPG')
    const atLimit = entry('/a/DJI_20260920110410_0005_V.JPG')
    expect(pairShots([thermal, atLimit]).shots[0].visual).toBe(atLimit)
    const over = entry('/a/DJI_20260920110411_0005_V.JPG')
    expect(pairShots([thermal, over]).shots[0].visual).toBeNull()
    expect(pairShots([thermal, over], 11).shots[0].visual).toBe(over)
    expect(MAX_PAIR_GAP_S).toBe(10)
  })

  test('the gap works across a minute, hour and day boundary', () => {
    const thermal = entry('/a/DJI_20261231235959_0001_T.JPG')
    const visual = entry('/a/DJI_20270101000001_0001_V.JPG')
    expect(pairShots([thermal, visual]).shots[0].visual).toBe(visual)
  })

  test('picks the closest timestamp, before or after', () => {
    const thermal = entry('/a/DJI_20260920110410_0005_T.JPG')
    const far = entry('/a/DJI_20260920110405_0005_V.JPG')
    const near = entry('/a/DJI_20260920110412_0005_V.JPG')
    const { shots, unpaired } = pairShots([far, thermal, near])
    expect(shots[0].visual).toBe(near)
    expect(unpaired).toEqual([far])
  })

  test('prefers V, then W, then Z over a closer gap', () => {
    const thermal = entry('/a/DJI_20260920110410_0005_T.JPG')
    const v = entry('/a/DJI_20260920110418_0005_V.JPG')
    const w = entry('/a/DJI_20260920110410_0005_W.JPG')
    const z = entry('/a/DJI_20260920110411_0005_Z.JPG')
    expect(pairShots([z, w, v, thermal]).shots[0].visual).toBe(v)
    expect(pairShots([z, w, thermal]).shots[0].visual).toBe(w)
    expect(pairShots([z, thermal]).shots[0].visual).toBe(z)
  })

  test('uses each visual once when indexes repeat', () => {
    // a counter reset or two flights in one folder: two thermals with index 0001
    const t1 = entry('/a/DJI_20260920110400_0001_T.JPG')
    const t2 = entry('/a/DJI_20260920110406_0001_T.JPG')
    const v1 = entry('/a/DJI_20260920110401_0001_V.JPG')
    const v2 = entry('/a/DJI_20260920110407_0001_V.JPG')
    const { shots, unpaired } = pairShots([v2, t2, v1, t1])
    expect(shots.map((shot) => [shot.thermal, shot.visual])).toEqual([
      [t1, v1],
      [t2, v2],
    ])
    expect(unpaired).toEqual([])
  })

  test('one visual between two thermals goes to the closer one', () => {
    const t1 = entry('/a/DJI_20260920110400_0001_T.JPG')
    const t2 = entry('/a/DJI_20260920110405_0001_T.JPG')
    const v = entry('/a/DJI_20260920110404_0001_V.JPG')
    const { shots } = pairShots([t1, t2, v])
    expect(shots.map((shot) => shot.visual)).toEqual([null, v])
  })

  test('is independent of input order', () => {
    const list = [
      entry('/a/DJI_20260920110400_0001_T.JPG'),
      entry('/a/DJI_20260920110402_0001_V.JPG'),
      entry('/a/DJI_20260920110402_0001_T.JPG'),
      entry('/a/DJI_20260920110401_0001_V.JPG'),
      entry('/a/DJI_20260920110403_0001_W.JPG'),
    ]
    const expected = pairShots(list)
    expect(pairShots([...list].reverse())).toEqual(expected)
    expect(pairShots([list[2], list[0], list[4], list[1], list[3]])).toEqual(expected)
  })

  test('pairs case-insensitive extensions and letters', () => {
    const thermal = entry('/a/DJI_20260920110418_0005_t_wp06.jpeg')
    const visual = entry('/a/DJI_20260920110419_0005_v_WP06.Jpg')
    expect(pairShots([thermal, visual]).shots[0].visual).toBe(visual)
  })

  test('sorts shots by thermal name and keeps thermal-only shots', () => {
    const { shots } = pairShots([
      entry('/b/DJI_20260920110500_0002_T.JPG'),
      entry('/a/DJI_20260920110400_0001_T.JPG'),
      entry('/c/DJI_20260920110300_0009_T.JPG'),
    ])
    expect(shots.map((shot) => shot.id)).toEqual([
      '/c/DJI_20260920110300_0009_T.JPG',
      '/a/DJI_20260920110400_0001_T.JPG',
      '/b/DJI_20260920110500_0002_T.JPG',
    ])
    expect(shots.every((shot) => shot.visual === null)).toBe(true)
  })

  test('puts non-DJI names and other letters in unpaired', () => {
    const { shots, unpaired } = pairShots([
      entry('/a/IMG_0001.JPG'),
      entry('/a/DJI_20260920110418_0005_S.JPG'),
      entry('/a/DJI_0001.JPG'),
    ])
    expect(shots).toEqual([])
    expect(names(unpaired)).toEqual([
      '/a/DJI_0001.JPG',
      '/a/DJI_20260920110418_0005_S.JPG',
      '/a/IMG_0001.JPG',
    ])
  })

  test('a non-DJI entry marked thermal becomes a thermal-only shot', () => {
    const file = { ...entry('/a/flir.jpg'), kind: 'thermal' as const }
    expect(pairShots([file]).shots).toEqual([{ id: '/a/flir.jpg', thermal: file, visual: null }])
  })

  test('ignores duplicate paths', () => {
    const thermal = entry('/a/DJI_20260920110418_0005_T.JPG')
    const visual = entry('/a/DJI_20260920110419_0005_V.JPG')
    const { shots, unpaired } = pairShots([thermal, visual, { ...thermal }, { ...visual }])
    expect(shots).toHaveLength(1)
    expect(unpaired).toEqual([])
  })

  test('handles thousands of entries quickly', () => {
    const list: ImageEntry[] = []
    for (let i = 0; i < 3000; i++) {
      const index = String(i % 10000).padStart(4, '0')
      const ss = String(i % 50).padStart(2, '0')
      list.push(entry(`/a/f${i % 7}/DJI_202609201104${ss}_${index}_T.JPG`))
      list.push(entry(`/a/f${i % 7}/DJI_202609201104${ss}_${index}_V.JPG`))
    }
    const started = performance.now()
    const { shots, unpaired } = pairShots(list)
    expect(performance.now() - started).toBeLessThan(1000)
    expect(shots).toHaveLength(3000)
    expect(shots.every((shot) => shot.visual !== null)).toBe(true)
    expect(unpaired).toEqual([])
  })
})
