import { describe, expect, it } from 'vitest'
import { formPath, toNumber, wallLetter } from './siteDesignSchema'

describe('shop design editor helpers', () => {
  it('maps the server field keys to form paths', () => {
    expect(formPath('walls[3].openings[0]')).toBe('walls.3.openings.0')
    expect(formPath('Walls[0].LengthMm')).toBe('walls.0.lengthMm')
    expect(formPath('floorName')).toBe('floorName')
  })

  it('names walls A, B, C… and reads an empty mm box as blank', () => {
    expect([wallLetter(0), wallLetter(2), wallLetter(26)]).toEqual(['A', 'C', 'W27'])
    expect([toNumber(''), toNumber('18760'), toNumber(undefined)]).toEqual([null, 18760, null])
  })
})
