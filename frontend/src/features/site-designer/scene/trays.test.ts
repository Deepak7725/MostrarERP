import { describe, expect, it } from 'vitest'
import { countTrays, nudgeTrays, padText, placeTrays, trayBoxes, trayFill, trayGroup, trayNotAllowed, trayPlaces, trayWarnings, type SceneTray } from './trays'
import { placeOf } from '../props/props'
import type { SceneUnitShape } from './geometry'

// Mostrar's usual front counter (200 × 50 cm, 150 mm glass) and shelf showcase (shelves at 400 and 800 above the base).
const counter: SceneUnitShape = { widthMm: 2000, heightMm: 1050, depthMm: 500, baseHeightMm: 900, glassHeightMm: 150, shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null }
const showcase: SceneUnitShape = { widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 750, glassHeightMm: 1200, shelfHeights: [400, 800], boardCount: 0, boardLengthMm: null, boardWidthMm: null }
const ring = (count: number, extra: Partial<SceneTray> = {}): SceneTray =>
  ({ shelf: 0, count, padType: 'RingSlot', widthMm: 350, depthMm: 250, heightMm: 40, rows: 4, columns: 5, colourId: null, padColourId: null, ...extra })

describe('trays', () => {
  it('puts 4 ring trays in one row across a front counter', () => {
    const places = trayPlaces(counter, 'Box', ring(4))
    expect(places).toHaveLength(4)
    expect(new Set(places.map((p) => p.z)).size).toBe(1)
    expect(places.map((p) => p.x)).toEqual([...places.map((p) => p.x)].sort((a, b) => a - b))
    expect(places[0].y).toBe(902)
    expect(trayWarnings(counter, 'Box', [ring(4)])).toEqual([])
  })

  it('fills as many as fit and warns past that, or when too tall', () => {
    expect(trayFill(counter, 'Box', ring(1))).toBe(5)
    expect(trayWarnings(counter, 'Box', [ring(6)])).toEqual(['Trays 1: does not fit: 6 on Deck, room for 5.'])
    expect(trayWarnings(counter, 'Box', [ring(1, { heightMm: 200 })])).toEqual(['Trays 1: too tall for Deck: 200 mm, room for 148 mm.'])
  })

  it('puts earring trays on a showcase shelf', () => {
    const earring = ring(2, { shelf: 1, padType: 'EarringPad', widthMm: 300, depthMm: 350, heightMm: 30, rows: 4, columns: 3 })
    expect(trayPlaces(showcase, 'Front', earring).map((p) => p.y)).toEqual([1156, 1156]) // on top of the shelf board
    expect(trayWarnings(showcase, 'Front', [earring])).toEqual([])
    expect(trayWarnings(showcase, 'Front', [{ ...earring, shelf: 3 }])).toEqual(['Trays 1: Shelf 3 is not on this unit any more.'])
  })

  it('needs a flat deck and no Dikko rows (props and bases may share the level since 21 Dec 2026)', () => {
    expect(trayNotAllowed(counter, 0)).toBeNull()
    expect(trayNotAllowed({ ...counter, deckStyle: 'Tilted' }, 0)).toMatch(/flat deck/)
    expect(trayNotAllowed({ ...showcase, railGapMm: 50 }, 1)).toMatch(/Dikko/)
    expect(trayNotAllowed({ ...showcase, railGapMm: 50 }, 0)).toBeNull()
  })

  it('stands trays against the back of a showcase shelf, leaning back, not on a counter or a base', () => {
    const standing = ring(3, { shelf: 1, standing: true })
    const places = trayPlaces(showcase, 'Front', standing)
    expect(places).toHaveLength(3)
    expect(new Set(places.map((p) => p.z)).size).toBe(1) // one line
    expect(places[0]!.z).toBeLessThan(0) // pressed to the back
    expect(trayWarnings(showcase, 'Front', [standing])).toEqual([])
        expect(trayWarnings(counter, 'Box', [ring(1, { standing: true })])).toEqual(['Trays 1: Standing trays lean on a back panel: choose Flat on a counter.'])
    // Turned up: the boxes reach the standing height and stay inside the footprint's depth.
    const { body } = trayBoxes(standing)
    expect(Math.max(...body.map((b) => b.y))).toBeGreaterThan(100)
    expect(body.every((b) => Math.abs(b.z) < 130)).toBe(true)
  })

  it('lies flat on the top of a base (owner, 21 Dec 2026), fits it and never stands there', () => {
    const u = { ...counter, bases: [{ onBase: 0, shape: 'Rectangle' as const, widthMm: 800, depthMm: 400, heightMm: 50, tiers: 1, stepMm: 40, colourId: null, printBackdropId: null, printOn: 'None' as const, fromLeftMm: 0 }] }
    const places = trayPlaces(u, 'Box', ring(2, { onBase: 1 }))
    expect(places.map((p) => p.y)).toEqual([952, 952]) // the deck (902) + the base (50)
    expect(places.every((p) => p.x > -994 && p.x < -194)).toBe(true) // on the base, at the deck's left end
    expect(trayFill(u, 'Box', ring(1, { onBase: 1 }))).toBe(2)
    expect(trayWarnings(u, 'Box', [ring(3, { onBase: 1 })])).toEqual(['Trays 1: does not fit: 3 on Base 1, room for 2.'])
    expect(trayWarnings(u, 'Box', [ring(1, { onBase: 1, standing: true })])).toEqual(['Trays 1: Trays on a base lie flat: choose Flat.'])
    expect(trayWarnings(u, 'Box', [ring(1, { onBase: 2 })])).toEqual(['Trays 1: Base 2 is not on this unit any more.'])
  })

  it('centres and nudges a group on a base top (task F.14)', () => {
    const u = { ...counter, bases: [{ onBase: 0, shape: 'Rectangle' as const, widthMm: 800, depthMm: 400, heightMm: 50, tiers: 1, stepMm: 40, colourId: null, printBackdropId: null, printOn: 'None' as const, fromLeftMm: 0 }] }
    const one = ring(1, { onBase: 1 })
    expect(placeTrays(u, 'Box', one, 'Centre')).toEqual({ fromLeftMm: 225, fromFrontMm: 75 }) // (800 − 350) / 2, (400 − 250) / 2
    const centred = { ...one, ...placeTrays(u, 'Box', one, 'Centre') }
    const g = trayGroup(u, 'Box', centred)!
    expect(g.box.x0 + g.box.x1).toBe(g.level.x0 + g.level.x1)
    expect(g.box.z0 + g.box.z1).toBe(g.level.z0 + g.level.z1)
    expect(placeOf(g.level, g.box, false)).toBe('Centre')
    expect(placeTrays(u, 'Box', one, 'Right')).toEqual({ fromLeftMm: 450, fromFrontMm: null })
    expect(placeTrays(u, 'Box', centred, 'Spread')).toEqual({ fromLeftMm: null, fromFrontMm: null })
    // ▶ 10 mm and ▼ 10 mm (to the front); never past the left or front edge.
    expect(nudgeTrays(u, 'Box', centred, 10, 10)).toEqual({ fromLeftMm: 235, fromFrontMm: 65 })
    expect(nudgeTrays(u, 'Box', { ...centred, fromLeftMm: 0, fromFrontMm: 0 }, -10, 10)).toEqual({ fromLeftMm: 0, fromFrontMm: 0 })
    // Pushed off the back of the base: the fit check refuses it.
    expect(trayWarnings(u, 'Box', [{ ...centred, fromFrontMm: 160 }])).toEqual(['Trays 1: does not fit: 1 on Base 1, room for 0.'])
    // Standing trays stay against the back.
    expect(placeTrays(showcase, 'Front', ring(1, { standing: true }), 'Centre').fromFrontMm).toBeNull()
  })

  it('packs a group from From left', () => {
    const places = trayPlaces(counter, 'Box', ring(2, { fromLeftMm: 100 }))
    expect(places.map((p) => p.x)).toEqual([-719, -369]) // deck from -994: 100 in, then 350 each
    expect(trayFill(counter, 'Box', ring(1, { fromLeftMm: 100 }), -94)).toBe(2) // up to a base at x -94
  })

  it('draws a tray from a floor, four rims and its pads', () => {
    expect(trayBoxes(ring(1)).body).toHaveLength(5)
    expect(trayBoxes(ring(1)).pads).toHaveLength(40) // 20 slots, two rolls each
    expect(trayBoxes(ring(1, { padType: 'PendantPad', rows: 2, columns: 3 })).pads).toHaveLength(6)
  })

  it('counts trays by kind', () => {
    expect(countTrays([ring(4), ring(2), ring(1, { colourId: 5 })]).map((g) => g.count)).toEqual([6, 1])
    expect(padText(ring(1))).toBe('4 × 5 ring slots')
  })
})
