import { describe, expect, it } from 'vitest'
import { dragTo, nextStep, toUnitMm } from './drag'

const still = { x: 0, z: 0, blockX: 0, blockZ: 0 }

describe('toUnitMm (task F.15)', () => {
  it('reads a move on an unturned unit straight, in 10 mm steps', () => {
    expect(toUnitMm(0.123, -0.046, 0)).toEqual({ dx: 120, dz: -50 })
    expect(toUnitMm(0.004, -0.004, 0)).toEqual({ dx: 0, dz: 0 })
  })

  it('turns the move into the unit frame (same turn as scenePieces)', () => {
    // A unit turned 90°: its right points along world -Z, its front along world +X.
    expect(toUnitMm(0, -0.2, Math.PI / 2)).toEqual({ dx: 200, dz: 0 })
    expect(toUnitMm(0.1, 0, Math.PI / 2)).toEqual({ dx: 0, dz: 100 })
    expect(toUnitMm(-0.3, 0, Math.PI)).toEqual({ dx: 300, dz: 0 })
  })
})

describe('nextStep / dragTo (task F.15)', () => {
  it('steps left-right first, then front-back, and stops at the finger', () => {
    expect(nextStep({ dx: 20, dz: -10 }, still)).toEqual({ dx: 10, dz: 0 })
    expect(nextStep({ dx: 0, dz: -10 }, still)).toEqual({ dx: 0, dz: -10 })
    expect(nextStep({ dx: 0, dz: 0 }, still)).toBeNull()
    const steps: number[][] = []
    expect(dragTo({ dx: 20, dz: -10 }, still, (dx, dz) => steps.push([dx, dz]) > 0)).toEqual({ x: 20, z: -10, blockX: 0, blockZ: 0 })
    expect(steps).toEqual([[10, 0], [10, 0], [0, -10]])
  })

  it('stops at the last spot that fits and keeps sliding the other way', () => {
    // Nothing fits past x = 30.
    let x = 0
    const s = dragTo({ dx: 100, dz: 40 }, still, (dx, dz) => {
      if (x + dx > 30) return false
      x += dx
      return dz !== 0 || dx !== 0
    })
    expect(s).toMatchObject({ x: 30, z: 40, blockX: 1 })
    // Going back opens it again.
    expect(dragTo({ dx: 0, dz: 40 }, s, () => true)).toMatchObject({ x: 0, z: 40, blockX: 0 })
  })

  it('does not move when every step is refused', () => {
    expect(dragTo({ dx: 50, dz: 50 }, still, () => false)).toEqual({ x: 0, z: 0, blockX: 1, blockZ: 1 })
  })
})
