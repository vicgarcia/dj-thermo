import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { goldenMeta, M3T_THERMAL_PATH, M3T_VISUAL_PATH, THERMAL_PATH, VISUAL_PATH } from '../../tests/fixtures.ts'
import { type InfoReport, type RenderReport, run } from './run.ts'

let dir: string
let next = 0
const folder = () => join(dir, `out-${next++}`)

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dj-thermo-cli-'))
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true, maxRetries: 5 })
})

async function cli(...args: string[]) {
  let out = ''
  let err = ''
  const code = await run(args, { out: (text) => (out += text), err: (text) => (err += text) })
  return { code, out, err }
}

async function render(...args: string[]) {
  const result = await cli('render', ...args, '--json')
  const { rendered, failures } = JSON.parse(result.out) as { rendered: RenderReport[]; failures: unknown[] }
  return { ...result, rendered, failures }
}

describe('render', () => {
  test('a thermal photo on its own brings its visual, aligned as the golden fit', async () => {
    const { code, rendered, err } = await render(THERMAL_PATH, '--out', folder())
    expect(code).toBe(0)
    expect(err).toBe('')
    const [shot] = rendered
    expect(shot).toMatchObject({ thermal: THERMAL_PATH, visual: VISUAL_PATH, width: 1280, height: 1024, warnings: [] })
    const { fit } = goldenMeta()
    expect(shot.alignment).toMatchObject({ dx: fit.dx, dy: fit.dy })
    expect(shot.alignment!.scale).toBeCloseTo(fit.scale, 6)
    expect(basename(shot.output)).toBe('DJI_20260920110418_0005_T_wp06_overlay_inferno_22.9-47.2.png')
    expect([...(await readFile(shot.output)).subarray(1, 4)]).toEqual([...Buffer.from('PNG')])
  })

  test('an M3T pair aligns too', async () => {
    const { rendered } = await render(M3T_THERMAL_PATH, M3T_VISUAL_PATH, '--out', folder())
    expect(rendered[0].alignment).toMatchObject({ dx: -10, dy: 14 })
  })

  test('--thermal-only leaves the visual out, and the settings reach the file name', async () => {
    const args = ['--thermal-only', '--mode', 'iso', '--step', '2', '--palette', 'spectral_r', '--band', '-5:40']
    const { rendered } = await render(THERMAL_PATH, '--out', folder(), ...args)
    expect(rendered[0]).toMatchObject({ visual: null, alignment: null, width: 640, height: 512, band: { lo: -5, hi: 40 } })
    expect(basename(rendered[0].output)).toBe('DJI_20260920110418_0005_T_wp06_iso2_Spectral_r_-5.0-40.0.png')
  })

  test('never overwrites', async () => {
    const out = folder()
    await cli('render', THERMAL_PATH, '--thermal-only', '--out', out)
    await cli('render', THERMAL_PATH, '--thermal-only', '--out', out)
    expect((await readdir(out)).sort()).toEqual([
      'DJI_20260920110418_0005_T_wp06_inferno_22.9-47.2 (2).png',
      'DJI_20260920110418_0005_T_wp06_inferno_22.9-47.2.png',
    ])
  })

  test('warns when nothing is in the band', async () => {
    const { code, rendered, err } = await render(THERMAL_PATH, '--thermal-only', '--band', '80:90', '--out', folder())
    expect(code).toBe(0)
    expect(rendered[0].warnings[0]).toContain('from 22.91 to 47.16 °C')
    expect(err).toContain('nothing is in the band')
  })

  test('a bad photo in a folder fails alone, and a bad visual costs only the underlay', async () => {
    const input = join(dir, 'mixed')
    await mkdir(input)
    await copyFile(THERMAL_PATH, join(input, basename(THERMAL_PATH)))
    await writeFile(join(input, basename(VISUAL_PATH)), 'not a jpeg')
    await writeFile(join(input, 'DJI_20260920110500_0006_T.JPG'), 'not a jpeg')
    const { code, rendered, failures } = await render(input, '--out', folder())
    expect(code).toBe(1)
    expect(failures).toHaveLength(1)
    expect(rendered).toHaveLength(1)
    expect(rendered[0]).toMatchObject({ visual: null, width: 640 })
    expect(rendered[0].warnings[0]).toContain('without the visual photo')
  })
})

test('info reports temperatures, params and the paired visual', async () => {
  const { code, out } = await cli('info', THERMAL_PATH, '--json')
  expect(code).toBe(0)
  const [photo] = (JSON.parse(out) as { photos: InfoReport[] }).photos
  expect(photo).toMatchObject({ visual: VISUAL_PATH, camera: 'DJI M4T', minC: 22.91, maxC: 47.16, meanC: 32.86 })
  expect(photo.params.humidityPct).toBe(50)
  const { p5, p50, p95 } = photo.percentilesC
  expect(photo.minC < p5 && p5 < p50 && p50 < p95 && p95 < photo.maxC).toBe(true)
})

describe('bad arguments exit 2, say why and write nothing to stdout', () => {
  const out = ['--out', 'unused']
  test.each([
    [['paint', 'x.jpg'], 'unknown command "paint"'],
    [['render'], 'at least one photo'],
    [['render', THERMAL_PATH], '--out <folder> is required'],
    [['render', 'missing_T.JPG', ...out], 'missing_T.JPG: no such file'],
    [['render', join(import.meta.dirname, 'run.ts'), ...out], 'not a JPEG'],
    [['render', THERMAL_PATH, ...out, '--palette', 'plasma'], 'inferno, viridis'],
    [['render', THERMAL_PATH, ...out, '--band', '20-45'], '<lo>:<hi>'],
    [['render', THERMAL_PATH, ...out, '--band', '45:20'], '45 is not below 20'],
    [['render', THERMAL_PATH, ...out, '--step', '2'], '--mode iso'],
    [['render', THERMAL_PATH, ...out, '--mode', 'iso', '--step', '0'], 'smallest step'],
    [['render', THERMAL_PATH, ...out, '--opacity', '60'], 'between 0 and 1'],
    [['render', THERMAL_PATH, ...out, '--wat'], '--wat'],
    [['info', THERMAL_PATH, '--palette', 'gray'], 'only works with render'],
    [['info', join(import.meta.dirname)], 'No thermal images'],
  ])('%j', async (args, message) => {
    const result = await cli(...args)
    expect(result.code).toBe(2)
    expect(result.err).toContain(message)
    expect(result.out).toBe('')
  })
})

test('help and version', async () => {
  expect((await cli()).out).toContain('usage:')
  expect((await cli('--help')).code).toBe(0)
  expect((await cli('--version')).out).toMatch(/^\d+\.\d+\.\d+\n$/)
})
