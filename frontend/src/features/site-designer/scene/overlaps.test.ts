import { describe, expect, it } from 'vitest'
import { baseBlocked, footprints, freeStretches, overlapWarnings, pieceBlocked, trayRow } from './overlaps'
import { levelsOf } from '../props/props'
import type { SceneUnitShape } from './geometry'
import type { SceneTray } from './trays'
import type { SceneBase } from './bases'

// Mostrar's usual front counter (200 × 50 cm, deck 1988 mm across from -994) and a 3-opening niche panel.
const counter: SceneUnitShape = { widthMm: 2000, heightMm: 1050, depthMm: 500, baseHeightMm: 900, glassHeightMm: 150, shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null }
const tray = (extra: Partial<SceneTray> = {}): SceneTray =>
  ({ shelf: 0, count: 2, padType: 'RingSlot', widthMm: 350, depthMm: 250, heightMm: 40, rows: 4, columns: 5, colourId: null, padColourId: null, ...extra })
const base = (fromLeftMm: number | null): SceneBase =>
  ({ onBase: 0, shape: 'Rectangle', widthMm: 300, depthMm: 300, heightMm: 50, tiers: 1, stepMm: 40, colourId: null, printBackdropId: null, printOn: 'None', fromLeftMm })
const bust = [{ id: 7, lengthMm: 200, widthMm: 150, heightMm: 120 }]

describe('overlaps (21 Dec 2026: bases, trays and props on one level)', () => {
  it('lets trays, a base and props share the deck side by side', () => {
    const u = { ...counter, trays: [tray({ fromLeftMm: 0 })], bases: [base(800)],
      placements: [{ id: null, propId: 7, shelf: 0, board: 0, quantity: 2, positions: null, bodyColourId: null, metalColourId: null, marginLeftMm: 1200, marginRightMm: 0 }] }
    expect(overlapWarnings(u, 'Box', bust)).toEqual([])
    expect(footprints(u, 'Box', bust).map((f) => f.kind)).toEqual(['base', 'tray', 'tray', 'prop', 'prop'])
  })

  it('refuses trays on a base, and props spread over trays', () => {
    expect(overlapWarnings({ ...counter, trays: [tray({ fromLeftMm: 0 })], bases: [base(100)] }, 'Box', bust))
      .toEqual(['Base 1 and Trays 1 overlap: move one (From left, the margins or the elevation).'])
    const props = [{ id: null, propId: 7, shelf: 0, board: 0, quantity: 4, positions: null, bodyColourId: null, metalColourId: null }]
    expect(overlapWarnings({ ...counter, trays: [tray({ fromLeftMm: 0 })], placements: props }, 'Box', bust)[0]).toMatch(/^Trays 1 and the props on Deck overlap/)
  })

  it('checks trays on a base top against the props on that top', () => {
    const wide = { ...base(0), widthMm: 800, depthMm: 400 }
    const onTop = [{ id: null, propId: 7, shelf: 0, board: 0, quantity: 2, positions: null, bodyColourId: null, metalColourId: null, onBase: 1 }]
    expect(overlapWarnings({ ...counter, bases: [wide], trays: [tray({ count: 1, onBase: 1, fromLeftMm: 0 })] }, 'Box', bust)).toEqual([])
    expect(overlapWarnings({ ...counter, bases: [wide], trays: [tray({ count: 1, onBase: 1, fromLeftMm: 0 })], placements: onTop }, 'Box', bust)[0])
      .toMatch(/^Trays 1 and the props on Base 1 overlap/)
  })

  it('keeps a tray inside one niche opening', () => {
    const niche = { ...counter, glassHeightMm: 0, heightMm: 2000, baseHeightMm: 100, depthMm: 400, nichesAcross: 3, nichesDown: 2, trays: [tray({ count: 1, fromLeftMm: 500 })] }
    expect(overlapWarnings(niche, 'Front', bust)).toEqual(['Trays 1 crosses a niche divider: fit it inside one opening.'])
  })

  it('finds the free stretches between things', () => {
    expect(freeStretches([{ x0: 100, x1: 300 }, { x0: 250, x1: 400 }, { x0: 600, x1: 700 }], 0, 1000)).toEqual([[0, 100], [400, 600], [700, 1000]])
  })
})

describe('trayRow (task F.26: trays in front of or behind the bases)', () => {
  const rowOn = (depthMm: number, trays: SceneTray[] = [], need = 1) => {
    const u = { ...counter, depthMm, bases: [base(100), base(900)], trays }
    const row = trayRow(levelsOf(u, 'Box')[0]!, footprints(u, 'Box', bust), 350, 250, need)
    const placed = row && { ...u, trays: [...trays, tray({ fromLeftMm: row.fromLeftMm, fromFrontMm: row.fromFrontMm, count: row.count })] }
    return { row, warnings: placed && overlapWarnings(placed, 'Box', bust), last: placed?.trays.at(-1) }
  }

  it('fills the front row of a deep counter, then the back row, and nothing overlaps', () => {
    const front = rowOn(1000)
    expect(front.row).toEqual({ fromLeftMm: 0, fromFrontMm: 0, count: 5 })
    const back = rowOn(1000, [front.last!])
    expect(back.row!.fromFrontMm).toBeGreaterThan(700)
    expect(back.row!.count).toBe(5)
    expect([front.warnings, back.warnings]).toEqual([[], []])
    expect(rowOn(1000, [front.last!, back.last!]).row).toBeNull()
  })

  it('only fits beside the bases on a usual 500 mm counter, and nowhere for more trays than a row holds', () => {
    expect(rowOn(500).row).toEqual({ fromLeftMm: 400, fromFrontMm: 0, count: 1 })
    expect(rowOn(1000, [], 6).row).toBeNull()
  })
})

describe('pieceBlocked (task F.22: one prop dragged in 3D)', () => {
  // Two busts 200 mm wide on the deck, 10 mm apart, and a tray group far to the left.
  const row = (positions: { x: number; z: number }[]) => ({
    ...counter, trays: [tray({ count: 1, fromLeftMm: 0 })],
    placements: [{ id: null, propId: 7, shelf: 0, board: 0, quantity: positions.length, positions, bodyColourId: null, metalColourId: null }],
  })
  const blocked = (positions: { x: number; z: number }[], dx: number, dz: number) => pieceBlocked(row(positions), 'Front', bust, { placement: 0, piece: 0 }, dx, dz)

  it('stops at the next prop of its row, at a tray and at the edge of the shelf', () => {
    const two = [{ x: 0, z: 0 }, { x: 210, z: 0 }]
    expect(blocked(two, 10, 0)).toBe(false) // touching is fine
    expect(blocked(two, 20, 0)).toBe(true)
    expect(blocked(two, -10, 0)).toBe(false)
    expect(blocked(two, -900, 0)).toBe(true) // the tray
    expect(blocked(two, 0, 400)).toBe(true) // off the front
  })

  it('lets props that already overlap, or stand off the shelf, be pulled back but not made worse', () => {
    expect(blocked([{ x: 0, z: 0 }, { x: 100, z: 0 }], -10, 0)).toBe(false)
    expect(blocked([{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: -205, z: 0 }], -10, 0)).toBe(true) // the third one
    expect(blocked([{ x: 990, z: 0 }], -10, 0)).toBe(false)
    expect(blocked([{ x: 990, z: 0 }], 10, 0)).toBe(true)
  })
})

describe('baseBlocked (task F.23: a base dragged in 3D)', () => {
  const blocked = (u: Partial<Parameters<typeof baseBlocked>[0]>, index: number, fromLeftMm: number) => baseBlocked({ ...counter, ...u }, 'Front', bust, index, fromLeftMm)
  const on = (onBase: number, x: number) => [{ id: null, propId: 7, shelf: 0, board: 0, onBase, quantity: 1, positions: [{ x, z: 0 }], bodyColourId: null, metalColourId: null }]

  it('stops at the next base, a tray, a prop on the deck and the ends of the deck', () => {
    const bases = [base(500), base(1000)]
    expect(blocked({ bases }, 0, 700)).toBe(false) // touching is fine
    expect(blocked({ bases }, 0, 710)).toBe(true)
    expect(blocked({ bases, trays: [tray({ count: 1, fromLeftMm: 0 })] }, 0, 340)).toBe(true)
    expect(blocked({ bases, placements: on(0, -694) }, 0, 370)).toBe(true) // the bust
    expect(blocked({ bases }, 1, 1690)).toBe(true)
  })

  it('is not held by what stands on it; a sub-base stays on the top of its base', () => {
    const bases = [base(500), { ...base(0), onBase: 1, widthMm: 100 }]
    expect(blocked({ bases, placements: on(1, -344) }, 0, 510)).toBe(false)
    expect(blocked({ bases }, 1, 200)).toBe(false)
    expect(blocked({ bases }, 1, 210)).toBe(true)
  })

  it('lets bases that already overlap be pulled apart', () => {
    expect(blocked({ bases: [base(500), base(600)] }, 0, 490)).toBe(false)
    expect(blocked({ bases: [base(500), base(600), base(190)] }, 0, 480)).toBe(true) // the third one
  })
})
