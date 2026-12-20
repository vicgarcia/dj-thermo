// the EXIF fields the app needs, read from JPEG bytes (APP1 TIFF structure, both byte orders).
//
// owner: workstream A. stub until then.

import type { ExifInfo } from '@shared/types.ts'

export function readExif(_jpeg: Uint8Array): ExifInfo {
  throw new Error('readExif: not implemented (workstream A)')
}
