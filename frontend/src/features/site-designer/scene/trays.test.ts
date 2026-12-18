import { describe, expect, it } from 'vitest'
import { countTrays, padText, trayBoxes, trayFill, trayNotAllowed, trayPlaces, trayWarnings, type SceneTray } from './trays'
import type { SceneUnitShape } from './geometry'

// Mostrar's usual front counter (200 × 50 cm, 150 mm glass) and shelf showcase (shelves at 400 and 800 above the base).
const counter: SceneUnitShape = { widthMm: 2000, heightMm: 1050, depthMm: 500, baseHeightMm: 900, glassHeightMm: 150, shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null }
const showcase: SceneUnitShape = { widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 750, glassHeightMm: 1200, shelfHeights: [400, 800], boardCount: 0, boardLengthMm: null, boardWidthMm: null }
const ring = (count: number, extra: Partial<SceneTray> = {}): SceneTray =>
  ({ shelf: 0, count, padType: 'RingSlot', widthMm: 350, depthMm: 250, heightMm: 40, rows: 4, columns: 5, hasLid: false, colourId: null, padColourId: null, ...extra })

describe('trays', () => {
  it('puts 4 ring trays in one row across a front counter', () => {
    const places = trayPlaces(counter, 'Box', ring(4))
    expect(places).toHaveLength(4)
    expect(new Set(places.map((p) => p.z)).size).toBe(1)
    expect(places.map((p) => p.x)).toEqual([...places.map((p) => p.x)].sort((a, b) => a - b))
    expect(places[0].y).toBe(902)
    expect(trayWarnings(counter, 'Box', [ring(4)])).toEqual([])
  })

  it('fills as many as fit and warns past that, or when the open lid is too tall', () => {
    expect(trayFill(counter, 'Box', ring(1))).toBe(5)
    expect(trayWarnings(counter, 'Box', [ring(6)])).toEqual(['Trays 1: does not fit: 6 on Deck, room for 5.'])
    expect(trayWarnings(counter, 'Box', [ring(1, { hasLid: true })])).toEqual(['Trays 1: too tall for Deck: 290 mm with the lid open, room for 148 mm.'])
  })

  it('puts earring trays on a showcase shelf', () => {
    const earring = ring(2, { shelf: 1, padType: 'EarringPad', widthMm: 300, depthMm: 350, heightMm: 30, rows: 4, columns: 3 })
    expect(trayPlaces(showcase, 'Front', earring).map((p) => p.y)).toEqual([1156, 1156]) // on top of the shelf board
    expect(trayWarnings(showcase, 'Front', [earring])).toEqual([])
    expect(trayWarnings(showcase, 'Front', [{ ...earring, shelf: 3 }])).toEqual(['Trays 1: Shelf 3 is not on this unit any more.'])
  })

  it('keeps a level with trays for trays only, and needs a flat deck', () => {
    expect(trayNotAllowed(counter, 0)).toBeNull()
    expect(trayNotAllowed({ ...counter, bases: [{}] }, 0)).toMatch(/trays or bases/)
    expect(trayNotAllowed({ ...counter, deckStyle: 'Tilted' }, 0)).toMatch(/flat deck/)
    expect(trayNotAllowed({ ...showcase, railGapMm: 50 }, 1)).toMatch(/Dikko/)
    expect(trayNotAllowed({ ...showcase, placements: [{ id: null, propId: 1, shelf: 1, board: 0, quantity: 1, positions: null, bodyColourId: null, metalColourId: null }] }, 1))
      .toBe('Shelf 1 holds trays: move the props to another level.')
  })

  it('draws a tray from a floor, four rims, a lid and its pads', () => {
    expect(trayBoxes(ring(1)).body).toHaveLength(5)
    expect(trayBoxes(ring(1, { hasLid: true })).body).toHaveLength(6)
    expect(trayBoxes(ring(1)).pads).toHaveLength(40) // 20 slots, two rolls each
    expect(trayBoxes(ring(1, { padType: 'PendantPad', rows: 2, columns: 3 })).pads).toHaveLength(6)
  })

  it('counts trays by kind', () => {
    expect(countTrays([ring(4), ring(2), ring(1, { hasLid: true })]).map((g) => g.count)).toEqual([6, 1])
    expect(padText(ring(1))).toBe('4 × 5 ring slots')
  })
})
