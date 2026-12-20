// number formatting shared by the viewer's panels and overlays

// fixed decimals, or "?" for a missing value (e.g. an undecoded measurement param)
export function fmt(value: number | null | undefined, digits = 2): string {
  return value == null || Number.isNaN(value) ? '?' : value.toFixed(digits)
}
