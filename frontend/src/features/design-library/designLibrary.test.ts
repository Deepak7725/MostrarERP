import { describe, expect, it } from 'vitest'
import { fileSize, parseShelves, propSize } from './designLibraryApi'
import { backdropSchema, chargeAmount, chargeSchema, picksInput, unitTypeSchema } from './designSchema'
import { fitScale, lookOf, partOf } from './propLook'

describe('design library rules (task D.1)', () => {
  it('reads shelf heights as whole mm going up', () => {
    expect(parseShelves('400, 800')).toEqual([400, 800])
    expect(parseShelves('')).toEqual([])
    expect(parseShelves('800, 400')).toBeNull()
    expect(parseShelves('40.5')).toBeNull()
  })

  it('works out a % charge from the items and keeps a fixed amount', () => {
    expect(chargeAmount({ defaultAmount: null, defaultPercent: 2.5 }, 120_000)).toBe(3000)
    expect(chargeAmount({ defaultAmount: null, defaultPercent: 3 }, 1234.56)).toBe(37.04)
    expect(chargeAmount({ defaultAmount: 1500, defaultPercent: null }, 99_999)).toBe(1500)
  })

  it('sends blank theme parts as null', () => {
    const input = picksInput({ PropBody: '7', Wall: '' })
    expect(input.PropBody).toBe(7)
    expect(input.Wall).toBeNull()
    expect(Object.keys(input)).toHaveLength(11)
  })

  it('checks unit sizes like the server', () => {
    const ok = { name: 'Wall showcase', widthMm: '1490', heightMm: '2225', depthMm: '600', baseHeightMm: '750', glassHeightMm: '1200', shelfHeights: '400, 800', planColour: '#C9A227', glass: 'Front' as const, isActive: true, shape: 'Flat' as const, onWall: false, fromFloorMm: '', mirrorBack: false, litShelves: false, topSpotlight: false, drawerCount: 0, deckStyle: 'Flat' as const, deckSteps: 3, deckRiseMm: '60', arm1DepthMm: '600', arm2DepthMm: '600', cornerSide: 'Left', railGapMm: '0', nichesAcross: 1, nichesDown: 1 as const }
    expect(unitTypeSchema.safeParse(ok).success).toBe(true)
    expect(unitTypeSchema.safeParse({ ...ok, onWall: true }).success).toBe(false) // task D.11: From floor needed when hung
    expect(unitTypeSchema.safeParse({ ...ok, onWall: true, fromFloorMm: '900' }).success).toBe(true)
    expect(unitTypeSchema.safeParse({ ...ok, glassHeightMm: '1500' }).success).toBe(false) // 750 + 1500 > 2225
    expect(unitTypeSchema.safeParse({ ...ok, shelfHeights: '400, 1500' }).success).toBe(false) // above the top
    expect(unitTypeSchema.safeParse({ ...ok, drawerCount: 3 }).success).toBe(true) // task D.14: drawers on the 750 mm base
    expect(unitTypeSchema.safeParse({ ...ok, baseHeightMm: '100', drawerCount: 3 }).success).toBe(false) // base too low
    expect(unitTypeSchema.safeParse({ ...ok, deckStyle: 'Stepped', deckRiseMm: '150' }).success).toBe(true) // task D.15
    expect(unitTypeSchema.safeParse({ ...ok, deckStyle: 'Tilted', deckRiseMm: '10' }).success).toBe(false) // under 20 mm
    expect(unitTypeSchema.safeParse({ ...ok, shape: 'LShape', arm1DepthMm: '600' }).success).toBe(false) // task D.17: arm 1 as deep as the depth
    expect(unitTypeSchema.safeParse({ ...ok, shape: 'LShape', arm1DepthMm: '400' }).success).toBe(true)
  })

  it('needs both repeat sizes only when the backdrop repeats, and a web link', () => {
    const base = { name: 'Arch', tags: '', fit: 'stretch' as const, repeatWidthMm: '', repeatHeightMm: '', source: 'Reference' as const, sourceLink: '', pricing: 'PerPiece' as const, rate: '0', hsnCodeId: '', isActive: true }
    expect(backdropSchema.safeParse(base).success).toBe(true)
    expect(backdropSchema.safeParse({ ...base, fit: 'repeat' }).success).toBe(false)
    expect(backdropSchema.safeParse({ ...base, fit: 'repeat', repeatWidthMm: '600', repeatHeightMm: '600' }).success).toBe(true)
    expect(backdropSchema.safeParse({ ...base, sourceLink: 'pinterest.com/pin/1' }).success).toBe(false)
  })

  it('takes a charge as an amount or a % up to 100', () => {
    const base = { name: 'Transport', kind: 'percent' as const, value: '2.5', taxRateId: '1', hsnCodeId: '', isActive: true }
    expect(chargeSchema.safeParse(base).success).toBe(true)
    expect(chargeSchema.safeParse({ ...base, value: '120' }).success).toBe(false)
    expect(chargeSchema.safeParse({ ...base, kind: 'amount', value: '1500.50' }).success).toBe(true)
  })

  it('shows file and prop sizes plainly', () => {
    expect(fileSize(3 * 1024 * 1024)).toBe('3.0 MB')
    expect(fileSize(320 * 1024)).toBe('320 KB')
    expect(propSize({ heightMm: 300, lengthMm: 200, widthMm: 120 })).toBe('300 × 200 × 120 mm')
    expect(propSize({ heightMm: 300, lengthMm: null, widthMm: 120 })).toBeNull()
  })
})

describe('prop models in 3D (task D.1b)', () => {
  it('colours only parts named body or metal', () => {
    expect(partOf('Body.001', 'Velvet')).toBe('body')
    expect(partOf(undefined, 'metal_gold')).toBe('metal')
    expect(partOf('Cylinder', 'Material.002', undefined)).toBeNull()
  })

  it('scales a model evenly to the catalogue height', () => {
    expect(fitScale(0.15, 300)).toBeCloseTo(2)
    expect(fitScale(0.3, null)).toBe(1)
    expect(fitScale(0, 300)).toBe(1)
  })

  it('makes metal shiny and glass see-through', () => {
    expect(lookOf('Metal').metalness).toBe(1)
    expect(lookOf('Glass').opacity).toBeLessThan(1)
    expect(lookOf('Velvet')).toEqual({ roughness: 0.95, metalness: 0, opacity: 1 })
  })
})
