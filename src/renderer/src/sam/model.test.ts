import { describe, expect, it } from 'vitest'
import { INPUT_SIZE, Lru, MASK_SIZE, PIXEL_MEAN, PIXEL_STD, pickMask, toPixelValues, toPrompt, upsampleMask } from './model.ts'

describe('toPixelValues', () => {
  it('normalizes each channel into its own plane', () => {
    const n = INPUT_SIZE * INPUT_SIZE
    const rgba = new Uint8ClampedArray(n * 4)
    rgba.set([255, 0, 128, 255], 0)
    const out = toPixelValues(rgba)
    expect(out.length).toBe(3 * n)
    expect(out[0]).toBeCloseTo((1 - PIXEL_MEAN[0]) / PIXEL_STD[0], 5)
    expect(out[n]).toBeCloseTo((0 - PIXEL_MEAN[1]) / PIXEL_STD[1], 5)
    expect(out[2 * n]).toBeCloseTo((128 / 255 - PIXEL_MEAN[2]) / PIXEL_STD[2], 5)
  })

  it('rejects other sizes', () => {
    expect(() => toPixelValues(new Uint8ClampedArray(16))).toThrow()
  })
})

describe('toPrompt', () => {
  it('stretches x and y separately into the model square', () => {
    const prompt = toPrompt([[640, 512, 1], [0, 1024, 0]], [0, 0, 1280, 1024], 1280, 1024)
    expect(Array.from(prompt.points)).toEqual([512, 512, 0, 1024])
    expect(Array.from(prompt.labels)).toEqual([1n, 0n])
    expect(Array.from(prompt.box)).toEqual([0, 0, 1024, 1024])
  })

  it('gives an empty box without one', () => {
    expect(toPrompt([[1, 1, 1]], undefined, 640, 512).box.length).toBe(0)
  })
})

describe('pickMask', () => {
  it('picks the highest score', () => {
    expect(pickMask([0.8, 0.95, 0.4])).toBe(1)
    expect(pickMask([0.9])).toBe(0)
  })
})

describe('upsampleMask', () => {
  it('maps the logit grid onto the image and thresholds at 0', () => {
    // second plane: left half positive, right half negative
    const plane = MASK_SIZE * MASK_SIZE
    const logits = new Float32Array(plane * 2).fill(-1)
    for (let y = 0; y < MASK_SIZE; y++) for (let x = 0; x < MASK_SIZE / 2; x++) logits[plane + y * MASK_SIZE + x] = 1
    const mask = upsampleMask(logits, plane, 1280, 1024)
    expect(mask.length).toBe(1280 * 1024)
    expect(mask[0]).toBe(1)
    expect(mask[639]).toBe(1)
    expect(mask[640]).toBe(0)
    expect(mask[1023 * 1280 + 1279]).toBe(0)
    const area = mask.reduce((sum, v) => sum + v, 0)
    expect(area).toBe(640 * 1024)
  })
})

describe('Lru', () => {
  it('evicts the least recently used entry', () => {
    const lru = new Lru<number>(2)
    lru.set('a', 1)
    lru.set('b', 2)
    lru.get('a')
    lru.set('c', 3)
    expect(lru.get('b')).toBeUndefined()
    expect(lru.get('a')).toBe(1)
    expect(lru.get('c')).toBe(3)
    expect(lru.size).toBe(2)
  })
})
