// DJI file names and thermal/visual pairing, from names alone (no file reads), so the main process
// can index a folder of hundreds of shots instantly. ports find_pair / frame_kind from the old
// dji-thermal thermal.py: partner = same folder, same index and suffix, type letter T vs V/W/Z,
// closest timestamp within MAX_PAIR_GAP_S.
//
// owner: workstream D. stub until then.

import type { DjiName, FrameKind, ImageEntry, Shot } from '@shared/types.ts'

// a thermal and visual frame of one shot are written a second or two apart
export const MAX_PAIR_GAP_S = 10

export function parseDjiName(_name: string): DjiName | null {
  throw new Error('parseDjiName: not implemented (workstream D)')
}

export function frameKind(_name: string): FrameKind | null {
  throw new Error('frameKind: not implemented (workstream D)')
}

// entries may span several folders; pairs never cross folders. returns shots sorted by thermal
// name, and every entry not used in a shot as unpaired
export function pairShots(
  _entries: ImageEntry[],
  _maxGapS: number = MAX_PAIR_GAP_S,
): { shots: Shot[]; unpaired: ImageEntry[] } {
  throw new Error('pairShots: not implemented (workstream D)')
}
