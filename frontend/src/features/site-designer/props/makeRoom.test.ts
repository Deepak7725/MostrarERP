import { describe, expect, it } from 'vitest'
import type { DesignProp } from '../../design-library/designLibraryApi'
import type { SceneBase } from '../scene/bases'
import { fromValues, unitFromValues, type Library, type SceneUnit } from '../scene/look'
import { footprints, newIssues, overlapWarnings } from '../scene/overlaps'
import type { SceneTray } from '../scene/trays'
import { newUnit, type SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { stickOuts } from '../stickOut'
import { fillEmptyLevels } from './fillLevels'
import { clearBase, makeRoom, roomText } from './makeRoom'
import { fitWarnings, levelsOf, piecesOf, type Placement } from './props'

// Task F.41: a new base on a full unit. A showcase: deck 1500 mm wide, shelves 400 and 800 mm up.
const showcase = { id: 1, name: 'Showcase', widthMm: 1490, heightMm: 2225, depthMm: 600, baseHeightMm: 750, glassHeightMm: 1200, shelfHeights: [400, 800], glass: 'Front', shape: 'Flat', fromFloorMm: null } as unknown as UnitTypeOption
const prop = (id: number, l: number, w: number, h: number) => ({ id, propTypeId: 1, lengthMm: l, widthMm: w, heightMm: h, isActive: true, defaultPerUnit: null }) as DesignProp
const props = [prop(1, 100, 100, 300), prop(2, 80, 80, 100), prop(3, 100, 100, 370)]
const base = (more: Partial<SceneBase> = {}): SceneBase => ({ onBase: 0, shelf: 0, shape: 'Rectangle', widthMm: 400, depthMm: 300, heightMm: 50, tiers: 1, stepMm: 40, colourId: null, printBackdropId: null, printOn: 'None', fromLeftMm: null, ...more })
const row = (more: Partial<Placement> = {}): Placement => ({ id: 5, propId: 1, shelf: 0, board: 0, onBase: 0, quantity: 8, positions: null, bodyColourId: 9, metalColourId: 8, ...more })
const unit = (more: Partial<SceneUnit> = {}): SceneUnit => ({ ...unitFromValues(newUnit(showcase, 'W1')), ...more })
const total = (list: Placement[]) => list.reduce((n, p) => n + p.quantity, 0)
const where = (u: SceneUnit, p: Placement) => piecesOf(p, levelsOf(u, 'Front'), props.find((x) => x.id === p.propId)).map((q) => `${q.x},${q.z}`)

/** The unit with that room made for a base on the deck or a shelf. */
const placed = (u: SceneUnit, b: SceneBase, grounds = [0, 1, 2]) => {
  const room = makeRoom(u, 'Front', props, b, grounds)!
  const after = { ...u, bases: [...(u.bases ?? []).map((x, k) => ({ ...x, fromLeftMm: room.fromLeft[k]! })), { ...b, shelf: room.shelf, fromLeftMm: room.fromLeftMm }], placements: room.placements }
  return { room, after }
}

describe('makeRoom', () => {
  it('uses a free place first and moves nothing', () => {
    const u = unit({ placements: [row()] })
    const { room } = placed(u, base())
    expect(room).toMatchObject({ shelf: 1, up: 0, off: 0 })
    expect(room.placements).toEqual(u.placements)
    expect(roomText(room)).toBeUndefined()
  })

  it('after Fill empty levels: only the props under the base go on top, and the guard has nothing to refuse', () => {
    const values = { walls: [{ units: [newUnit(showcase, 'W1')] }], freeUnits: [] } as unknown as SiteDesignValues
    const filled = fillEmptyLevels(values, ['walls.0.units.0'], [showcase], { props: props.slice(0, 1), colours: [], themes: [], backdrops: [] } as unknown as Library, [{ id: 1, name: 'Necklace' }], () => [])
    const u = unitFromValues(filled.values.walls[0]!.units[0]!)
    expect(u.placements).toHaveLength(3)
    const { room, after } = placed(u, base())
    expect(newIssues(u, after, 'Front', props)).toEqual([])
    const shop = (x: SceneUnit) => stickOuts({ ...fromValues({ walls: [], freeUnits: [] } as unknown as SiteDesignValues), freeUnits: [{ ...x, xMm: 3000, yMm: 3000 }] }, [showcase], props)
    expect(shop(after)).toEqual(shop(u))
    expect(room.shelf).toBe(0)
    expect(room.up).toBeGreaterThan(0)
    expect(total(room.placements)).toBe(total(u.placements) - room.off)
    expect(room.placements.slice(1, 3)).toEqual(u.placements.slice(1)) // the shelves are not touched
  })

  it('splits a row: the rest stands where it stood with its id, the piece on top has none', () => {
    const u = unit({ placements: [row()] })
    const { room, after } = placed(u, base(), [0])
    const [rest, up] = room.placements
    expect(rest).toMatchObject({ id: 5, onBase: 0, bodyColourId: 9 })
    expect(up).toMatchObject({ id: null, onBase: 1, propId: 1, bodyColourId: 9, metalColourId: 8, positions: null })
    expect(rest!.quantity + up!.quantity + room.off).toBe(8)
    const before = where(u, u.placements[0]!)
    expect(where(after, rest!).every((q) => before.includes(q))).toBe(true)
    expect(newIssues(u, after, 'Front', props)).toEqual([])
  })

  it('takes off props too tall for the room above the base', () => {
    const { room, after } = placed(unit({ placements: [row({ propId: 3 })] }), base(), [0])
    expect([room.up, room.off > 0, room.placements.length]).toEqual([0, true, 1])
    expect(overlapWarnings(after, 'Front', props)).toEqual([])
  })

  it('takes off what is more than the top holds; a row that goes up whole keeps its id', () => {
    const line = (id: number, z: number) => row({ id, quantity: 4, positions: [-225, -75, 75, 225].map((x) => ({ x, z })) })
    const { room } = placed(unit({ placements: [line(5, 0), line(6, 110)] }), base({ widthMm: 480, depthMm: 120 }), [0]) // no gap this wide beside them
    expect(room).toMatchObject({ up: 4, off: 4 })
    expect(room.placements).toMatchObject([{ id: 5, onBase: 1, quantity: 4, positions: null }])
    expect(roomText(room)).toBe('4 props now stand on it, 4 came off.')
  })

  it('puts two kinds of props side by side on the top', () => {
    const at = (id: number, propId: number, x: number) => row({ id, propId, quantity: 2, positions: [{ x, z: 0 }, { x: x + 100, z: 0 }] })
    const { room, after } = placed(unit({ placements: [at(5, 1, -150), at(6, 2, 60)] }), base({ widthMm: 600 }), [0])
    expect(room).toMatchObject({ up: 4, off: 0 })
    const levels = levelsOf(after, 'Front')
    expect(room.placements.flatMap((p) => fitWarnings(p, levels, props.find((x) => x.id === p.propId)))).toEqual([])
    const [a, b] = room.placements.map((p) => footprints({ ...after, placements: [p] }, 'Front', props).filter((f) => f.kind === 'prop'))
    expect(Math.max(...a!.map((f) => f.x1))).toBeLessThanOrEqual(Math.min(...b!.map((f) => f.x0)) + 1)
  })

  it('holds a spread base and what stands on it where they are', () => {
    const u = unit({ bases: [base()], placements: [row({ id: 1, quantity: 12 }), row({ id: 2, onBase: 1, quantity: 1, positions: [{ x: 0, z: 0 }] })] })
    u.placements = placed(unit({ placements: [u.placements[0]!] }), base(), [0]).room.placements // the deck is full round base 1
    const { room, after } = placed(u, base(), [0])
    expect(room.fromLeft[0]).not.toBeNull()
    const foot = (x: SceneUnit) => footprints(x, 'Front', props).find((f) => f.owner === 'Base 1')!.x0
    expect(Math.abs(foot(after) - foot(u))).toBeLessThanOrEqual(0.5)
    expect(newIssues(u, after, 'Front', props)).toEqual([])
    expect(room.placements.filter((p) => p.onBase === 1)).toEqual(u.placements.filter((p) => p.onBase === 1))
  })

  it('a sub-base lifts the props of the base it stands on; later bases keep their own props', () => {
    const u = unit({ bases: [base({ fromLeftMm: 0, widthMm: 500 }), base({ fromLeftMm: 900 })], placements: [row({ id: 1, propId: 2, onBase: 1, quantity: 5 }), row({ id: 2, propId: 2, onBase: 2, quantity: 2 })] })
    const room = makeRoom(u, 'Front', props, base({ widthMm: 200, depthMm: 200 }), [0, 1, 2], 1)!
    expect(room.up).toBeGreaterThan(0)
    expect(room.placements.find((p) => p.id === 2)).toMatchObject({ onBase: 3, quantity: 2 })
    expect(room.placements.filter((p) => p.onBase === 2).every((p) => p.id === null)).toBe(true)
    expect(total(room.placements)).toBe(7 - room.off)
  })

  it('a problem the unit already has on a later base does not stop a sub-base', () => {
    const u = unit({ bases: [base({ fromLeftMm: 0, widthMm: 500 }), base({ fromLeftMm: 1400 })] })
    expect(newIssues(unit(), u, 'Front', props)).toEqual(['Base 2 runs past the deck.'])
    expect(makeRoom(u, 'Front', props, base({ widthMm: 200, depthMm: 200 }), [0], 1)).toMatchObject({ up: 0, off: 0 })
  })

  it('has no room when a base is too wide, or trays fill every level', () => {
    const tray = (shelf: number): SceneTray => ({ shelf, count: 4, padType: 'RingSlot', widthMm: 350, depthMm: 500, heightMm: 40, rows: 4, columns: 5, colourId: null, padColourId: null, fromLeftMm: 0 })
    expect(makeRoom(unit({ placements: [row()] }), 'Front', props, base({ widthMm: 2000 }), [0, 1, 2])).toBeNull()
    expect(makeRoom(unit({ trays: [0, 1, 2].map(tray) }), 'Front', props, base(), [0, 1, 2])).toBeNull()
  })
})

it('roomText leaves out a part that is 0', () => {
  expect(roomText({ up: 1, off: 0 })).toBe('1 prop now stands on it.')
  expect(roomText({ up: 0, off: 1 })).toBe('1 prop came off.')
  expect(roomText({ up: 6, off: 2 })).toBe('6 props now stand on it, 2 came off.')
})

describe('clearBase: the bin of a base', () => {
  // The tester's dead end: a full deck, a base added, then its bin.
  it('puts back what fits beside the props below, and the rest comes off', () => {
    for (const quantity of [8, 12, 20]) {
      const u = unit({ placements: [row({ quantity })] })
      const { room, after } = placed(u, base({ widthMm: 900 }), [0])
      expect(room.up).toBeGreaterThan(0)
      const left = clearBase(after, 'Front', props, 0, 0)
      const next = { ...after, ...left, bases: left.bases }
      expect(left.bases).toEqual([])
      expect(newIssues(after, next, 'Front', props)).toEqual([])
      expect(total(left.placements)).toBe(total(room.placements) - left.props)
      expect(left.placements[0]).toEqual(room.placements[0]) // what stood beside it stays
      expect(left.props).toBeLessThan(room.up)
      const ids = left.placements.flatMap((p) => p.id ?? [])
      expect(new Set(ids).size).toBe(ids.length)
    }
  })

  it('a sub-base gives its props to its base, and the other bases stay', () => {
    const u = unit({ bases: [base({ fromLeftMm: 0 }), base({ onBase: 1, widthMm: 150, depthMm: 150 }), base({ fromLeftMm: 900 })], placements: [row({ onBase: 2, propId: 2, quantity: 1 }), row({ id: 6, onBase: 3, propId: 2, quantity: 2 })] })
    const left = clearBase(u, 'Front', props, 1, 0)
    expect(left).toMatchObject({ props: 0, bases: [{ fromLeftMm: 0 }, { fromLeftMm: 900 }] })
    expect(left.placements).toMatchObject([{ id: 6, onBase: 2 }, { id: 5, onBase: 1, quantity: 1 }])
  })

  it('trays on it come down as many as fit, with their price and id', () => {
    const tray = { id: 3, shelf: 0, onBase: 1, count: 2, padType: 'RingSlot', widthMm: 200, depthMm: 250, heightMm: 40, rows: 1, columns: 1, colourId: null, padColourId: null, trayTypeId: 4, rate: 25, standing: false, fromLeftMm: null, fromFrontMm: null } as unknown as SceneTray
    const u = unit({ bases: [base()], trays: [tray], placements: [row({ quantity: 1, positions: [{ x: -650, z: 0 }] }), row({ id: 6, quantity: 1, positions: [{ x: 300, z: 0 }] })] })
    const left = clearBase(u, 'Front', props, 0, 0)
    expect(left.trays).toMatchObject([{ id: 3, onBase: 0, rate: 25, trayTypeId: 4 }])
    expect(left.trays[0]!.count + left.trayCount).toBe(2)
    expect(newIssues(u, { ...u, ...left }, 'Front', props)).toEqual([])
  })

  it('a unit never gets more than 120 rows of props, which Save refuses', () => {
    const rows = [row(), ...Array.from({ length: 119 }, (_, k) => row({ id: 10 + k, shelf: 1, quantity: 1, positions: [{ x: 0, z: 0 }] }))]
    const room = makeRoom(unit({ placements: rows }), 'Front', props, base(), [0])
    expect(room?.placements.length ?? 0).toBeLessThanOrEqual(120)
  })
})
