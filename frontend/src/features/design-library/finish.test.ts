import { expect, it } from 'vitest'
import { finishMaterial, noise } from './finish'

it('the pattern joins up at its edges, so no seam shows on a floor', () => {
  for (const v of [0, 0.13, 0.5, 0.99]) {
    expect(noise(0, v, 5, 5, 1)).toBeCloseTo(noise(1, v, 5, 5, 1))
    expect(noise(v, 0, 5, 7, 2)).toBeCloseTo(noise(v, 1, 5, 7, 2))
  }
})

it('keeps the picked colour, and draws a pattern only on materials that have one', () => {
  const marble = finishMaterial({ hex: '#1C2638', material: 'Marble' })
  expect(marble.color.getHexString()).toBe('1c2638')
  expect(marble.defines).toHaveProperty('FINISH_PATTERN')
  expect(finishMaterial({ hex: '#FFFFFF', material: 'Paint' }).defines).not.toHaveProperty('FINISH_PATTERN')
  const glass = finishMaterial({ hex: '#FFFFFF', material: 'Glass' })
  expect([glass.transparent, glass.depthWrite]).toEqual([true, false])
})
