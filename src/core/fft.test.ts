import { describe, expect, it } from 'vitest'
import { fft, irfft2, rfft2 } from './fft.ts'

// a deterministic pseudo-random sequence so failures reproduce
function noise(n: number, seed = 1): Float64Array {
  const out = new Float64Array(n)
  let s = seed
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) % 2147483648
    out[i] = s / 2147483648 - 0.5
  }
  return out
}

function naiveDft(re: Float64Array, im: Float64Array): [Float64Array, Float64Array] {
  const n = re.length
  const outRe = new Float64Array(n)
  const outIm = new Float64Array(n)
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < n; j++) {
      const a = (-2 * Math.PI * k * j) / n
      outRe[k] += re[j] * Math.cos(a) - im[j] * Math.sin(a)
      outIm[k] += re[j] * Math.sin(a) + im[j] * Math.cos(a)
    }
  }
  return [outRe, outIm]
}

function naiveDft2(a: Float64Array, w: number, h: number, padW: number, padH: number) {
  const re = new Float64Array(padH * padW)
  const im = new Float64Array(padH * padW)
  for (let ky = 0; ky < padH; ky++) {
    for (let kx = 0; kx < padW; kx++) {
      let sr = 0
      let si = 0
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const ang = -2 * Math.PI * ((ky * y) / padH + (kx * x) / padW)
          sr += a[y * w + x] * Math.cos(ang)
          si += a[y * w + x] * Math.sin(ang)
        }
      }
      re[ky * padW + kx] = sr
      im[ky * padW + kx] = si
    }
  }
  return { re, im }
}

describe('fft', () => {
  it('matches a naive dft', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 8, 12, 15, 16, 30, 64, 100]) {
      const re = noise(n, 3)
      const im = noise(n, 7)
      const [wantRe, wantIm] = naiveDft(re, im)
      fft(re, im)
      for (let k = 0; k < n; k++) {
        expect(re[k]).toBeCloseTo(wantRe[k], 9)
        expect(im[k]).toBeCloseTo(wantIm[k], 9)
      }
    }
  })

  it('inverts', () => {
    const re = noise(32, 5)
    const im = noise(32, 9)
    const [r0, i0] = [re.slice(), im.slice()]
    fft(re, im)
    fft(re, im, true)
    for (let k = 0; k < 32; k++) {
      expect(re[k]).toBeCloseTo(r0[k], 12)
      expect(im[k]).toBeCloseTo(i0[k], 12)
    }
  })

  it('rejects other lengths', () => {
    expect(() => fft(new Float64Array(7), new Float64Array(7))).toThrow()
  })
})

describe('rfft2 / irfft2', () => {
  // odd sizes exercise the zero padding, the odd last row of the row pairing and radices 2, 3, 5
  const [w, h, padW, padH] = [5, 3, 6, 5]
  const a = noise(w * h, 11)

  it('matches a naive 2-d dft on the half spectrum', () => {
    const s = rfft2(a, w, h, padW, padH)
    const want = naiveDft2(a, w, h, padW, padH)
    expect(s.cols).toBe(padW / 2 + 1)
    for (let ky = 0; ky < padH; ky++) {
      for (let kx = 0; kx < s.cols; kx++) {
        expect(s.re[ky * s.cols + kx]).toBeCloseTo(want.re[ky * padW + kx], 9)
        expect(s.im[ky * s.cols + kx]).toBeCloseTo(want.im[ky * padW + kx], 9)
      }
    }
  })

  it('round-trips, also into a cropped corner', () => {
    const s = rfft2(a, w, h, padW, padH)
    const full = irfft2(s)
    for (let y = 0; y < padH; y++) {
      for (let x = 0; x < padW; x++) {
        const want = y < h && x < w ? a[y * w + x] : 0
        expect(full[y * padW + x]).toBeCloseTo(want, 12)
      }
    }
    const corner = irfft2(s, 3, 3)
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) expect(corner[y * 3 + x]).toBeCloseTo(a[y * w + x], 12)
    }
  })
})
