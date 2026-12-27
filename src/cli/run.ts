// the dj-thermo command: render and info. results go to stdout (lines, or one JSON object with
// --json), warnings and errors to stderr. one shot at a time, as in the app's batch export: each
// holds full-size buffers. a failed shot is reported and the rest still run.

import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ExifInfo, FitResult, Shot, ThermalParams } from '@shared/types.ts'
import { readExif } from '@core/exif.ts'
import { selectionStats } from '@core/render.ts'
import { decodeThermal } from '@core/rjpeg.ts'
import { writeUnique } from '@files/exports.ts'
import { renderShot, type ShotSteps } from '@pipeline/renderShot.ts'
import { alignVisual, UNDERLAY_SCALE } from '@pipeline/underlay.ts'
import { version } from '../../package.json'
import { type Command, HELP, parseCommand, UsageError } from './args.ts'
import { findShots } from './inputs.ts'
import { nodeRaster } from './raster.ts'

export type Output = { out(text: string): void; err(text: string): void }

const EXIT_OK = 0
const EXIT_FAILED = 1
const EXIT_USAGE = 2

export type Failure = { thermal: string; error: string }

export type RenderReport = {
  thermal: string
  visual: string | null // the visual drawn under the thermal colors, null when there is none
  output: string
  width: number
  height: number
  minC: number
  maxC: number
  band: { lo: number; hi: number }
  alignment: FitResult | null
  warnings: string[]
}

export type InfoReport = {
  thermal: string
  visual: string | null
  camera: string | null
  takenAt: string | null // camera local time, as in the exif: "YYYY:MM:DD HH:MM:SS"
  width: number
  height: number
  minC: number
  maxC: number
  meanC: number
  // the temperature that share of the pixels is at or below; p5 to p95 leaves out small extremes
  percentilesC: { p5: number; p50: number; p95: number }
  params: ThermalParams
}

const steps: ShotSteps = {
  raster: nodeRaster,
  read: async (path) => new Uint8Array(await readFile(path)),
  decode: async (jpeg) => decodeThermal(jpeg),
  align: (frame, visualJpeg, scale) =>
    alignVisual(
      nodeRaster,
      frame.temps,
      frame.width,
      frame.height,
      visualJpeg,
      scale,
      frame.width * UNDERLAY_SCALE,
      frame.height * UNDERLAY_SCALE,
    ),
}

// float32 temperatures print with a dozen meaningless digits; the sensor's step is 1/64 °C
const round = (tempC: number) => Math.round(tempC * 100) / 100

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

async function eachShot<T>(shots: Shot[], io: Output, work: (shot: Shot) => Promise<T>) {
  const done: T[] = []
  const failures: Failure[] = []
  for (const shot of shots) {
    try {
      done.push(await work(shot))
    } catch (error) {
      failures.push({ thermal: shot.thermal.path, error: messageOf(error) })
      io.err(`failed: ${shot.thermal.path}: ${messageOf(error)}\n`)
    }
  }
  return { done, failures }
}

async function render(command: Extract<Command, { kind: 'render' }>, io: Output): Promise<number> {
  const { scan, message } = await findShots(command.paths)
  if (message) io.err(`warning: ${message}\n`)
  const folder = resolve(command.out)
  try {
    await mkdir(folder, { recursive: true })
  } catch (error) {
    throw new UsageError(`--out: ${messageOf(error)}`)
  }

  const { done, failures } = await eachShot(scan.shots, io, async (shot): Promise<RenderReport> => {
    const result = await renderShot(steps, shot, command.settings)
    const output = await writeUnique(folder, result.name, result.png)
    const warnings: string[] = []
    if (result.noUnderlay) warnings.push(`rendered without the visual photo: ${result.noUnderlay}`)
    if (result.band.empty) {
      warnings.push(`nothing is in the band: the photo runs from ${round(result.minC)} to ${round(result.maxC)} °C`)
    }
    for (const warning of warnings) io.err(`warning: ${shot.thermal.path}: ${warning}\n`)
    if (!command.json) io.out(`${output}\n`)
    return {
      thermal: shot.thermal.path,
      visual: result.fit ? shot.visual!.path : null,
      output,
      width: result.width,
      height: result.height,
      minC: round(result.minC),
      maxC: round(result.maxC),
      band: { lo: round(result.band.lo), hi: round(result.band.hi) },
      alignment: result.fit,
      warnings,
    }
  })
  if (command.json) io.out(`${JSON.stringify({ rendered: done, failures }, null, 2)}\n`)
  return failures.length ? EXIT_FAILED : EXIT_OK
}

function cameraOf(exif: ExifInfo): string | null {
  return [exif.make, exif.model].filter(Boolean).join(' ') || null
}

function infoLine(report: InfoReport): string {
  const { p5, p95 } = report.percentilesC
  const visual = report.visual ? 'thermal + visual' : 'thermal only'
  const range = `${report.minC} to ${report.maxC} °C, mean ${report.meanC}, 5-95% ${p5} to ${p95}`
  return `${report.thermal}\n  ${range}; ${visual}; ${report.camera ?? 'unknown camera'}\n`
}

async function info(command: Extract<Command, { kind: 'info' }>, io: Output): Promise<number> {
  const { scan, message } = await findShots(command.paths)
  if (message) io.err(`warning: ${message}\n`)
  const { done, failures } = await eachShot(scan.shots, io, async (shot): Promise<InfoReport> => {
    const jpeg = await steps.read(shot.thermal.path)
    const frame = await steps.decode(jpeg)
    const exif = readExif(jpeg)
    const { sorted } = selectionStats(frame, null)
    const percentile = (share: number) => round(sorted[Math.round(share * (sorted.length - 1))])
    const report = {
      thermal: shot.thermal.path,
      visual: shot.visual?.path ?? null,
      camera: cameraOf(exif),
      takenAt: exif.dateTimeOriginal,
      width: frame.width,
      height: frame.height,
      minC: round(frame.minC),
      maxC: round(frame.maxC),
      meanC: round(sorted.reduce((sum, tempC) => sum + tempC, 0) / sorted.length),
      percentilesC: { p5: percentile(0.05), p50: percentile(0.5), p95: percentile(0.95) },
      params: frame.params,
    }
    if (!command.json) io.out(infoLine(report))
    return report
  })
  if (command.json) io.out(`${JSON.stringify({ photos: done, failures }, null, 2)}\n`)
  return failures.length ? EXIT_FAILED : EXIT_OK
}

// returns the exit code
export async function run(args: string[], io: Output): Promise<number> {
  try {
    const command = parseCommand(args)
    if (command.kind === 'render') return await render(command, io)
    if (command.kind === 'info') return await info(command, io)
    io.out(command.kind === 'help' ? HELP : `${version}\n`)
    return EXIT_OK
  } catch (error) {
    if (!(error instanceof UsageError)) throw error
    io.err(`dj-thermo: ${error.message}\nrun dj-thermo --help for the options\n`)
    return EXIT_USAGE
  }
}
