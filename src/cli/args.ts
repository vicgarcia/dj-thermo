// the command line, parsed and checked before any file is touched. anything wrong is a UsageError
// that names the option and what it accepts, so a script or an agent can correct itself.

import { parseArgs } from 'node:util'
import {
  type Band,
  DEFAULT_RENDER_SETTINGS,
  type OutsideStyle,
  type PaletteName,
  type RenderMode,
  type RenderSettings,
} from '@shared/types.ts'
import { MIN_STEP_C, OUTSIDE_LABELS, PALETTES } from '@core/render.ts'

export class UsageError extends Error {}

export type Command =
  | { kind: 'help' }
  | { kind: 'version' }
  | { kind: 'render'; paths: string[]; out: string; settings: RenderSettings; thermalOnly: boolean; json: boolean }
  | { kind: 'info'; paths: string[]; json: boolean }

const MODES: RenderMode[] = ['abs', 'eq', 'iso']
const PALETTE_NAMES = Object.keys(PALETTES) as PaletteName[]
const OUTSIDE_STYLES = Object.keys(OUTSIDE_LABELS) as OutsideStyle[]
const DEFAULTS = DEFAULT_RENDER_SETTINGS

export const HELP = `dj-thermo: render DJI radiometric thermal photos (R-JPEG) to PNG

usage:
  dj-thermo render <files|folders...> --out <folder> [options]
  dj-thermo info <files|folders...> [--json]

inputs:
  a thermal photo      its visual photo is found by name in the same folder
  two photos           used as one thermal + visual pair, whatever their names
  a folder             every thermal photo in it and its subfolders, paired by name

render options:
  -o, --out <folder>   where the PNGs go; created if missing. files are never overwritten: a taken
                       name gets " (2)"
  --thermal-only       leave the visual photo out (640x512; with it, 1280x1024)
  --mode <mode>        ${MODES.join(', ')}: linear, histogram equalized, or isotherm steps (default ${DEFAULTS.mode})
  --step <c>           isotherm step in °C, at least ${MIN_STEP_C} (default ${DEFAULTS.stepC}; needs --mode iso)
  --palette <name>     ${PALETTE_NAMES.join(', ')}
                       (default ${DEFAULTS.palette}; gray is white hot, gray_r is black hot)
  --band <lo:hi>       the °C range the palette covers, e.g. 20:45 or -5:12.5. auto is each photo's
                       own full range (default auto). use one fixed band to compare photos
  --outside <style>    pixels outside the band: ${OUTSIDE_STYLES.join(', ')} (default ${DEFAULTS.outside})
  --opacity <0-1>      thermal layer over the visual photo (default ${DEFAULTS.thermalOpacity})
  --no-legend          leave the colorbar out

  --json               print one JSON object on stdout
  -h, --help           this text
  -v, --version        the version

exit codes: 0 every photo worked, 1 some or all failed, 2 bad arguments or nothing to read
`

function choice<T extends string>(option: string, value: string, allowed: T[]): T {
  const found = allowed.find((name) => name.toLowerCase() === value.toLowerCase())
  if (!found) throw new UsageError(`${option}: "${value}" is not one of ${allowed.join(', ')}`)
  return found
}

function number(option: string, value: string): number {
  const parsed = value.trim() ? Number(value) : NaN
  if (!Number.isFinite(parsed)) throw new UsageError(`${option}: "${value}" is not a number`)
  return parsed
}

function parseBand(value: string): Band {
  if (value === 'auto') return { kind: 'auto' }
  const ends = value.split(':')
  if (ends.length !== 2) throw new UsageError(`--band: "${value}" is not auto or <lo>:<hi> in °C, e.g. 20:45`)
  const [lo, hi] = ends.map((end) => number('--band', end))
  if (lo >= hi) throw new UsageError(`--band: ${lo} is not below ${hi}`)
  return { kind: 'fixed', lo, hi }
}

const OPTIONS = {
  out: { type: 'string', short: 'o' },
  'thermal-only': { type: 'boolean' },
  mode: { type: 'string' },
  step: { type: 'string' },
  palette: { type: 'string' },
  band: { type: 'string' },
  outside: { type: 'string' },
  opacity: { type: 'string' },
  'no-legend': { type: 'boolean' },
  json: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
} as const

// parseArgs takes "--band -5:12" for a missing value, since it starts with a dash
function joinNegatives(args: string[]): string[] {
  const out: string[] = []
  for (const arg of args) {
    if (/^-[\d.]/.test(arg) && /^--[a-z]+$/.test(out.at(-1) ?? '')) out.push(`${out.pop()}=${arg}`)
    else out.push(arg)
  }
  return out
}

function parse(args: string[]) {
  try {
    return parseArgs({ args: joinNegatives(args), options: OPTIONS, allowPositionals: true })
  } catch (error) {
    throw new UsageError((error as Error).message)
  }
}

export function parseCommand(args: string[]): Command {
  const { values, positionals } = parse(args)
  if (values.help || !args.length) return { kind: 'help' }
  if (values.version) return { kind: 'version' }
  const [command, ...paths] = positionals
  if (command !== 'render' && command !== 'info') {
    throw new UsageError(`${command ? `unknown command "${command}"` : 'no command'}: use render or info`)
  }
  if (!paths.length) throw new UsageError(`${command}: name at least one photo or folder`)
  const json = values.json ?? false

  if (command === 'info') {
    const extra = Object.keys(values).find((name) => name !== 'json')
    if (extra) throw new UsageError(`--${extra} only works with render`)
    return { kind: 'info', paths, json }
  }

  if (!values.out) throw new UsageError('render: --out <folder> is required')
  const mode = values.mode === undefined ? DEFAULTS.mode : choice('--mode', values.mode, MODES)
  if (values.step !== undefined && mode !== 'iso') throw new UsageError('--step only works with --mode iso')
  const stepC = values.step === undefined ? DEFAULTS.stepC : number('--step', values.step)
  if (stepC < MIN_STEP_C) throw new UsageError(`--step: ${stepC} is below the smallest step, ${MIN_STEP_C}`)
  const thermalOpacity = values.opacity === undefined ? DEFAULTS.thermalOpacity : number('--opacity', values.opacity)
  if (thermalOpacity < 0 || thermalOpacity > 1) throw new UsageError(`--opacity: ${thermalOpacity} is not between 0 and 1`)
  const thermalOnly = values['thermal-only'] ?? false
  const settings: RenderSettings = {
    mode,
    stepC,
    palette: values.palette === undefined ? DEFAULTS.palette : choice('--palette', values.palette, PALETTE_NAMES),
    band: values.band === undefined ? DEFAULTS.band : parseBand(values.band),
    outside: values.outside === undefined ? DEFAULTS.outside : choice('--outside', values.outside, OUTSIDE_STYLES),
    legend: !values['no-legend'],
    underlay: !thermalOnly,
    thermalOpacity,
  }
  return { kind: 'render', paths, out: values.out, settings, thermalOnly, json }
}
