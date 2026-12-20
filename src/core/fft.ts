// a compact fft for core/align: mixed-radix (2, 3, 4, 5) complex transforms, plus 2-d real forward
// and inverse transforms. no dependency, no DOM, so it runs in workers and vitest. numpy
// conventions: forward has no scaling, inverse divides by n. mixed radix rather than power-of-two
// only because align's 592x720 window would pad to 1024x1024; 600x720 is 2.4x less work.

const RADICES = [4, 2, 3, 5]

type Plan = {
  factors: number[]
  cos: Float64Array // cos(2πk/n), k < n
  sin: Float64Array
  // ping-pong scratch for the stockham passes; fine to share since js runs one fft at a time
  yr: Float64Array
  yi: Float64Array
}

const plans = new Map<number, Plan>()

function factorize(n: number): number[] | null {
  const factors: number[] = []
  let rest = n
  for (const r of RADICES) {
    while (rest % r === 0) {
      factors.push(r)
      rest /= r
    }
  }
  return rest === 1 ? factors : null
}

// the smallest size ≥ n that this fft handles (only factors 2, 3 and 5); even when asked, since
// rfft2 pairs up columns
export function fastSize(n: number, even = false): number {
  let m = Math.max(1, Math.ceil(n))
  while (!factorize(m) || (even && m % 2 !== 0)) m++
  return m
}

// twiddles and factors, cached per length since align reuses a few sizes
function plan(n: number): Plan {
  let p = plans.get(n)
  if (p) return p
  const factors = factorize(n)
  if (!factors) throw new Error(`fft: length ${n} has factors other than 2, 3 and 5`)
  const cos = new Float64Array(n)
  const sin = new Float64Array(n)
  for (let k = 0; k < n; k++) {
    cos[k] = Math.cos((2 * Math.PI * k) / n)
    sin[k] = Math.sin((2 * Math.PI * k) / n)
  }
  p = { factors, cos, sin, yr: new Float64Array(n), yi: new Float64Array(n) }
  plans.set(n, p)
  return p
}

const C3 = -0.5 // cos(2π/3)
const S3 = Math.sqrt(3) / 2 // sin(2π/3)
const C51 = Math.cos((2 * Math.PI) / 5)
const C52 = Math.cos((4 * Math.PI) / 5)
const S51 = Math.sin((2 * Math.PI) / 5)
const S52 = Math.sin((4 * Math.PI) / 5)

// one stockham pass. input element j of butterfly (q0, q) is x[q + s*(q0 + j*m)], output k goes to
// y[q + s*(r*q0 + k)], times the twiddle e^{±2πi q0 k s / n}. the twiddles depend only on q0, so
// they are loaded once per q0
type Pass = (
  xr: Float64Array, xi: Float64Array, yr: Float64Array, yi: Float64Array,
  m: number, s: number, cos: Float64Array, sin: Float64Array, sign: number,
) => void

const pass2: Pass = (xr, xi, yr, yi, m, s, cos, sin, sign) => {
  const sm = s * m
  for (let q0 = 0; q0 < m; q0++) {
    const w1r = cos[q0 * s]
    const w1i = sign * sin[q0 * s]
    const ib = s * q0
    const ob = 2 * s * q0
    for (let q = 0; q < s; q++) {
      const i0 = ib + q
      const o0 = ob + q
      const a0r = xr[i0]
      const a0i = xi[i0]
      const a1r = xr[i0 + sm]
      const a1i = xi[i0 + sm]
      yr[o0] = a0r + a1r
      yi[o0] = a0i + a1i
      const dr = a0r - a1r
      const di = a0i - a1i
      yr[o0 + s] = dr * w1r - di * w1i
      yi[o0 + s] = dr * w1i + di * w1r
    }
  }
}

const pass3: Pass = (xr, xi, yr, yi, m, s, cos, sin, sign) => {
  const sm = s * m
  const s3 = sign * S3
  for (let q0 = 0; q0 < m; q0++) {
    const t = q0 * s
    const w1r = cos[t]
    const w1i = sign * sin[t]
    const w2r = cos[2 * t]
    const w2i = sign * sin[2 * t]
    const ib = s * q0
    const ob = 3 * s * q0
    for (let q = 0; q < s; q++) {
      const i0 = ib + q
      const o0 = ob + q
      const a0r = xr[i0]
      const a0i = xi[i0]
      const a1r = xr[i0 + sm]
      const a1i = xi[i0 + sm]
      const a2r = xr[i0 + 2 * sm]
      const a2i = xi[i0 + 2 * sm]
      const t1r = a1r + a2r
      const t1i = a1i + a2i
      const t2r = a0r + C3 * t1r
      const t2i = a0i + C3 * t1i
      const t3r = s3 * (a1r - a2r)
      const t3i = s3 * (a1i - a2i)
      yr[o0] = a0r + t1r
      yi[o0] = a0i + t1i
      // y1 = t2 + i t3, y2 = t2 - i t3
      const y1r = t2r - t3i
      const y1i = t2i + t3r
      const y2r = t2r + t3i
      const y2i = t2i - t3r
      yr[o0 + s] = y1r * w1r - y1i * w1i
      yi[o0 + s] = y1r * w1i + y1i * w1r
      yr[o0 + 2 * s] = y2r * w2r - y2i * w2i
      yi[o0 + 2 * s] = y2r * w2i + y2i * w2r
    }
  }
}

const pass4: Pass = (xr, xi, yr, yi, m, s, cos, sin, sign) => {
  const sm = s * m
  for (let q0 = 0; q0 < m; q0++) {
    const t = q0 * s
    const w1r = cos[t]
    const w1i = sign * sin[t]
    const w2r = cos[2 * t]
    const w2i = sign * sin[2 * t]
    const w3r = cos[3 * t]
    const w3i = sign * sin[3 * t]
    const ib = s * q0
    const ob = 4 * s * q0
    for (let q = 0; q < s; q++) {
      const i0 = ib + q
      const o0 = ob + q
      const a0r = xr[i0]
      const a0i = xi[i0]
      const a1r = xr[i0 + sm]
      const a1i = xi[i0 + sm]
      const a2r = xr[i0 + 2 * sm]
      const a2i = xi[i0 + 2 * sm]
      const a3r = xr[i0 + 3 * sm]
      const a3i = xi[i0 + 3 * sm]
      const b0r = a0r + a2r
      const b0i = a0i + a2i
      const b1r = a0r - a2r
      const b1i = a0i - a2i
      const b2r = a1r + a3r
      const b2i = a1i + a3i
      // (a1 - a3) times W4 = sign * i
      const b3r = -sign * (a1i - a3i)
      const b3i = sign * (a1r - a3r)
      yr[o0] = b0r + b2r
      yi[o0] = b0i + b2i
      let cr = b1r + b3r
      let ci = b1i + b3i
      yr[o0 + s] = cr * w1r - ci * w1i
      yi[o0 + s] = cr * w1i + ci * w1r
      cr = b0r - b2r
      ci = b0i - b2i
      yr[o0 + 2 * s] = cr * w2r - ci * w2i
      yi[o0 + 2 * s] = cr * w2i + ci * w2r
      cr = b1r - b3r
      ci = b1i - b3i
      yr[o0 + 3 * s] = cr * w3r - ci * w3i
      yi[o0 + 3 * s] = cr * w3i + ci * w3r
    }
  }
}

const pass5: Pass = (xr, xi, yr, yi, m, s, cos, sin, sign) => {
  const sm = s * m
  const s1 = sign * S51
  const s2 = sign * S52
  for (let q0 = 0; q0 < m; q0++) {
    const t = q0 * s
    const w1r = cos[t]
    const w1i = sign * sin[t]
    const w2r = cos[2 * t]
    const w2i = sign * sin[2 * t]
    const w3r = cos[3 * t]
    const w3i = sign * sin[3 * t]
    const w4r = cos[4 * t]
    const w4i = sign * sin[4 * t]
    const ib = s * q0
    const ob = 5 * s * q0
    for (let q = 0; q < s; q++) {
      const i0 = ib + q
      const o0 = ob + q
      const a0r = xr[i0]
      const a0i = xi[i0]
      const a1r = xr[i0 + sm]
      const a1i = xi[i0 + sm]
      const a2r = xr[i0 + 2 * sm]
      const a2i = xi[i0 + 2 * sm]
      const a3r = xr[i0 + 3 * sm]
      const a3i = xi[i0 + 3 * sm]
      const a4r = xr[i0 + 4 * sm]
      const a4i = xi[i0 + 4 * sm]
      const b1r = a1r + a4r
      const b1i = a1i + a4i
      const b2r = a2r + a3r
      const b2i = a2i + a3i
      const d1r = a1r - a4r
      const d1i = a1i - a4i
      const d2r = a2r - a3r
      const d2i = a2i - a3i
      yr[o0] = a0r + b1r + b2r
      yi[o0] = a0i + b1i + b2i
      const t1r = a0r + C51 * b1r + C52 * b2r
      const t1i = a0i + C51 * b1i + C52 * b2i
      const t2r = a0r + C52 * b1r + C51 * b2r
      const t2i = a0i + C52 * b1i + C51 * b2i
      const u1r = s1 * d1r + s2 * d2r
      const u1i = s1 * d1i + s2 * d2i
      const u2r = s2 * d1r - s1 * d2r
      const u2i = s2 * d1i - s1 * d2i
      // y1 = t1 + i u1, y4 = t1 - i u1, y2 = t2 + i u2, y3 = t2 - i u2
      let cr = t1r - u1i
      let ci = t1i + u1r
      yr[o0 + s] = cr * w1r - ci * w1i
      yi[o0 + s] = cr * w1i + ci * w1r
      cr = t2r - u2i
      ci = t2i + u2r
      yr[o0 + 2 * s] = cr * w2r - ci * w2i
      yi[o0 + 2 * s] = cr * w2i + ci * w2r
      cr = t2r + u2i
      ci = t2i - u2r
      yr[o0 + 3 * s] = cr * w3r - ci * w3i
      yi[o0 + 3 * s] = cr * w3i + ci * w3r
      cr = t1r + u1i
      ci = t1i - u1r
      yr[o0 + 4 * s] = cr * w4r - ci * w4i
      yi[o0 + 4 * s] = cr * w4i + ci * w4r
    }
  }
}

const PASSES: Record<number, Pass> = { 2: pass2, 3: pass3, 4: pass4, 5: pass5 }

// in-place complex fft of re/im (same length, factors 2, 3, 5 only). inverse divides by n.
// stockham autosort (decimation in frequency): no bit reversal, natural order out
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length
  if (n <= 1) return
  const p = plan(n)
  // forward uses e^{-2πik/n}, inverse e^{+2πik/n}
  const sign = inverse ? 1 : -1
  let xr = re
  let xi = im
  let yr = p.yr
  let yi = p.yi
  let len = n
  let s = 1
  for (const r of p.factors) {
    const m = len / r
    PASSES[r](xr, xi, yr, yi, m, s, p.cos, p.sin, sign)
    ;[xr, yr] = [yr, xr]
    ;[xi, yi] = [yi, xi]
    len = m
    s *= r
  }
  if (xr !== re) {
    re.set(xr)
    im.set(xi)
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n
      im[i] /= n
    }
  }
}

// the half spectrum of a real 2-d signal: rows x cols complex, cols = width / 2 + 1, row-major
export type Spectrum2 = {
  height: number
  width: number
  cols: number
  re: Float64Array
  im: Float64Array
}

type Real = Float32Array | Float64Array

// like np.fft.rfft2(a, (height, width)): a is srcHeight x srcWidth row-major, zero-padded (or
// cropped) to height x width: sizes from fastSize, width even
export function rfft2(
  a: Real,
  srcWidth: number,
  srcHeight: number,
  width: number,
  height: number,
): Spectrum2 {
  const cols = width / 2 + 1
  const re = new Float64Array(height * cols)
  const im = new Float64Array(height * cols)
  const zr = new Float64Array(width)
  const zi = new Float64Array(width)
  const usedRows = Math.min(srcHeight, height)
  const usedCols = Math.min(srcWidth, width)
  // two real rows per complex fft: z = a + ib, then split by hermitian symmetry
  for (let y = 0; y < usedRows; y += 2) {
    zr.fill(0)
    zi.fill(0)
    const hasB = y + 1 < usedRows
    for (let x = 0; x < usedCols; x++) {
      zr[x] = a[y * srcWidth + x]
      if (hasB) zi[x] = a[(y + 1) * srcWidth + x]
    }
    fft(zr, zi)
    for (let k = 0; k < cols; k++) {
      const m = (width - k) % width
      const pr = zr[k]
      const pi = zi[k]
      const qr = zr[m]
      const qi = -zi[m]
      // A = (Z[k] + conj(Z[-k])) / 2, B = (Z[k] - conj(Z[-k])) / 2i
      re[y * cols + k] = (pr + qr) / 2
      im[y * cols + k] = (pi + qi) / 2
      if (hasB) {
        re[(y + 1) * cols + k] = (pi - qi) / 2
        im[(y + 1) * cols + k] = -(pr - qr) / 2
      }
    }
  }
  const cr = new Float64Array(height)
  const ci = new Float64Array(height)
  for (let k = 0; k < cols; k++) {
    for (let y = 0; y < height; y++) {
      cr[y] = re[y * cols + k]
      ci[y] = im[y * cols + k]
    }
    fft(cr, ci)
    for (let y = 0; y < height; y++) {
      re[y * cols + k] = cr[y]
      im[y * cols + k] = ci[y]
    }
  }
  return { height, width, cols, re, im }
}

// like np.fft.irfft2(s, (height, width))[:outHeight, :outWidth]. only the requested corner is
// transformed along rows, which is most of the saving when align wants an 81x81 lag window
export function irfft2(s: Spectrum2, outWidth = s.width, outHeight = s.height): Float64Array {
  const { height, width, cols } = s
  const re = s.re.slice()
  const im = s.im.slice()
  const cr = new Float64Array(height)
  const ci = new Float64Array(height)
  for (let k = 0; k < cols; k++) {
    for (let y = 0; y < height; y++) {
      cr[y] = re[y * cols + k]
      ci[y] = im[y * cols + k]
    }
    fft(cr, ci, true)
    for (let y = 0; y < height; y++) {
      re[y * cols + k] = cr[y]
      im[y * cols + k] = ci[y]
    }
  }
  const out = new Float64Array(outHeight * outWidth)
  const zr = new Float64Array(width)
  const zi = new Float64Array(width)
  // two real rows per complex inverse: Z = A + iB over the full (hermitian-extended) spectrum.
  // the dc and nyquist bins' imaginary parts are dropped, as numpy's c2r does
  for (let y = 0; y < outHeight; y += 2) {
    const hasB = y + 1 < outHeight
    for (let k = 0; k < cols; k++) {
      const edge = k === 0 || k === cols - 1
      const ar = re[y * cols + k]
      const ai = edge ? 0 : im[y * cols + k]
      const br = hasB ? re[(y + 1) * cols + k] : 0
      const bi = hasB && !edge ? im[(y + 1) * cols + k] : 0
      // Z[k] = A[k] + iB[k]; Z[-k] = conj(A[k]) + i conj(B[k])
      zr[k] = ar - bi
      zi[k] = ai + br
      if (!edge) {
        zr[width - k] = ar + bi
        zi[width - k] = -ai + br
      }
    }
    fft(zr, zi, true)
    for (let x = 0; x < outWidth; x++) {
      out[y * outWidth + x] = zr[x]
      if (hasB) out[(y + 1) * outWidth + x] = zi[x]
    }
  }
  return out
}
