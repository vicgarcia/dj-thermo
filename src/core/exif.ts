// the EXIF fields the app needs, read from JPEG bytes (APP1 TIFF structure, both byte orders).
// the picture size comes from the SOF marker, not EXIF tags, since that is what actually decodes

import type { ExifInfo, GpsPosition } from '@shared/types.ts'
import { APP1, headerSegments, isSof, type Segment } from './jpeg.ts'
import { asciiValue, type Ifd, numberValue, readIfd, readTiff, type Tiff } from './tiff.ts'

export const TAG_IMAGE_DESCRIPTION = 0x010e
export const TAG_MAKE = 0x010f
export const TAG_MODEL = 0x0110
export const TAG_SOFTWARE = 0x0131
export const TAG_EXIF_IFD = 0x8769
export const TAG_GPS_IFD = 0x8825
export const TAG_DATE_TIME_ORIGINAL = 0x9003
export const TAG_MAKER_NOTE = 0x927c
export const TAG_FOCAL_LENGTH_35MM = 0xa405
const TAG_GPS_LATITUDE_REF = 0x0001
const TAG_GPS_LATITUDE = 0x0002
const TAG_GPS_LONGITUDE_REF = 0x0003
const TAG_GPS_LONGITUDE = 0x0004
const TAG_GPS_ALTITUDE_REF = 0x0005
const TAG_GPS_ALTITUDE = 0x0006

// APP1 payloads that hold EXIF start with "Exif\0\0"; the other APP1 on DJI files is XMP
const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]
const GPS_BELOW_SEA_LEVEL = 1
const MINUTES_PER_DEGREE = 60
const SECONDS_PER_DEGREE = 3600
// SOF payload: precision (1), height (2), width (2)
const SOF_HEIGHT_AT = 1
const SOF_WIDTH_AT = 3

export type Exif = {
  tiff: Tiff
  ifd0: Ifd
  exifIfd: Ifd | null
  gpsIfd: Ifd | null
}

function isExifPayload(payload: Uint8Array): boolean {
  return EXIF_HEADER.every((byte, i) => payload[i] === byte)
}

// a sub-IFD by its pointer tag; null when missing or unreadable, so one bad IFD does not lose
// the rest of the fields
function subIfd(tiff: Tiff, parent: Ifd, tag: number): Ifd | null {
  const offset = numberValue(tiff, parent.entries.get(tag))
  if (offset === null) return null
  try {
    return readIfd(tiff, offset)
  } catch {
    return null
  }
}

// the parsed EXIF block from already-walked header segments; null when there is none
export function exifFromSegments(segments: Segment[]): Exif | null {
  const app1 = segments.find((s) => s.marker === APP1 && isExifPayload(s.payload))
  if (!app1) return null
  const tiff = readTiff(app1.payload.subarray(EXIF_HEADER.length))
  const ifd0 = readIfd(tiff, tiff.ifd0Offset)
  return {
    tiff,
    ifd0,
    exifIfd: subIfd(tiff, ifd0, TAG_EXIF_IFD),
    gpsIfd: subIfd(tiff, ifd0, TAG_GPS_IFD),
  }
}

function degrees(tiff: Tiff, gps: Ifd, tag: number, refTag: number, negativeRef: string) {
  const entry = gps.entries.get(tag)
  const deg = numberValue(tiff, entry, 0)
  const min = numberValue(tiff, entry, 1)
  const sec = numberValue(tiff, entry, 2)
  if (deg === null || min === null || sec === null) return null
  const value = deg + min / MINUTES_PER_DEGREE + sec / SECONDS_PER_DEGREE
  const ref = asciiValue(gps.entries.get(refTag))?.toUpperCase()
  return ref === negativeRef ? -value : value
}

function readGps(tiff: Tiff, gps: Ifd | null): GpsPosition | null {
  if (!gps) return null
  const latitude = degrees(tiff, gps, TAG_GPS_LATITUDE, TAG_GPS_LATITUDE_REF, 'S')
  const longitude = degrees(tiff, gps, TAG_GPS_LONGITUDE, TAG_GPS_LONGITUDE_REF, 'W')
  if (latitude === null || longitude === null) return null
  const altitude = numberValue(tiff, gps.entries.get(TAG_GPS_ALTITUDE))
  const belowSea = numberValue(tiff, gps.entries.get(TAG_GPS_ALTITUDE_REF)) === GPS_BELOW_SEA_LEVEL
  const altitudeM = altitude === null ? null : belowSea ? -altitude : altitude
  return { latitude, longitude, altitudeM }
}

export function pictureSize(segments: Segment[]): { width: number; height: number } {
  const sof = segments.find((s) => isSof(s.marker))
  if (!sof || sof.payload.length < SOF_WIDTH_AT + 2) throw new Error('JPEG has no frame header (SOF)')
  const p = sof.payload
  return {
    height: (p[SOF_HEIGHT_AT] << 8) | p[SOF_HEIGHT_AT + 1],
    width: (p[SOF_WIDTH_AT] << 8) | p[SOF_WIDTH_AT + 1],
  }
}

// throws on a non-JPEG or a cut-off header. a JPEG without EXIF gives nulls and its picture size
export function readExif(jpeg: Uint8Array): ExifInfo {
  const segments = headerSegments(jpeg)
  const { width, height } = pictureSize(segments)
  const exif = exifFromSegments(segments)
  if (!exif) {
    return {
      make: null,
      model: null,
      dateTimeOriginal: null,
      focalLength35mm: null,
      gps: null,
      pictureWidth: width,
      pictureHeight: height,
    }
  }
  const { tiff, ifd0, exifIfd, gpsIfd } = exif
  return {
    make: asciiValue(ifd0.entries.get(TAG_MAKE)) || null,
    model: asciiValue(ifd0.entries.get(TAG_MODEL)) || null,
    dateTimeOriginal: asciiValue(exifIfd?.entries.get(TAG_DATE_TIME_ORIGINAL)) || null,
    focalLength35mm: numberValue(tiff, exifIfd?.entries.get(TAG_FOCAL_LENGTH_35MM)) || null,
    gps: readGps(tiff, gpsIfd),
    pictureWidth: width,
    pictureHeight: height,
  }
}
