import { describe, expect, it, vi } from 'vitest'
import { unitLevels } from '../props/props'
import { footprints } from '../scene/overlaps'
import { unitFromValues } from '../scene/look'
import type { GroupHit } from '../scene/drag'
import type { UnitValues } from '../siteDesignSchema'
import { addBase, addLike, addTray, asIfThere, dropProp, raiseBy, rowOf, straight, toPlace, toShelf, turnBy } from './arrange'
import { counterDrag, counterTurn, type DragTo } from './counterDrag'
import { addShelf, backColourOf, boxesIn, copyShelf, joinThese, levelsNamed, lookOf, onShelf, peopleText, problems, sceneOf, setGrid, setLook, setShape, shelvesOf, splitBox, withBackColour, withLook } from './shelves'
import { baseType, boardType, boxType, bust, caseType, neck, nicheType, ring, trayType, wall, wallEnv as env, wallType } from './testUnit'
import { counterTypes, startUnit } from './types'

// Tasks K.2b, K.3, K.5: niche, Dikko board, boxes and arranging by hand.

const COUNTER = 'freeUnits.0' as const
const hit = (placement = 0, piece = 0): GroupHit => ({ unit: COUNTER, rotationY: 0, placement, piece })
const like = (propId: number) => ({ propId, bodyColourId: null, metalColourId: null })
const made = <T,>(r: { unit?: T; why?: string }): T => { if (!r.unit) throw new Error(r.why); return r.unit }
const add = (u: UnitValues, shelf: number, propId: number, n = 1) => Array.from({ length: n }).reduce<UnitValues>((now) => made(addLike(now, env, shelf, like(propId))), u)
const board = () => startUnit(boardType, 'Dikko board')
const niche = (shape: UnitValues['topShape'] = 'Flat') => startUnit(nicheType, 'Niche', shape)
const boxes = () => startUnit(caseType, 'Niche counter')
const names = (u: UnitValues) => { const n = levelsNamed(sceneOf(u), 'Front'); return n.order.map((s) => n.names[s]) }

it('each kind finds its unit type, and its levels are called what people see', () => {
  const types = counterTypes([boardType, caseType, nicheType, wallType, boxType])
  expect(Object.values(types).map((t) => t?.id)).toEqual([1, 2, 11, 12, 13])
  expect(names(board())).toEqual(['Flat part', 'Row 1', 'Row 2', 'Row 3'])
  expect(names(niche())).toEqual(['Niche'])
  expect(names(boxes())).toEqual(['Box 1', 'Box 2', 'Box 3', 'Box 4'])
  expect(names(wall(500))).toEqual(['Shelf 1', 'Shelf 2'])
  expect(peopleText('Row 2 is too full', board(), env, 'mm')).toBe('Row 2 is too full')
})

it('a hanging niche allows on screen exactly the height the server does', () => {
  const u = niche()
  expect(sceneOf(u).fromFloorMm).toBe(900)
  expect(unitLevels(sceneOf(u), 'Front')[0]!.clear).toBe(unitLevels(unitFromValues(u), 'Front')[0]!.clear)
  expect(unitLevels(sceneOf(u), 'Front')[0]!.clear).toBeLessThan(unitLevels({ ...sceneOf(u), fromFloorMm: null }, 'Front')[0]!.clear)
})

describe('a Dikko board', () => {
  it('props hang in one line at the back of a row; bases and trays do not go there', () => {
    const u = add(board(), 1, neck.id, 3)
    const p = onShelf(u, 1).placements
    expect(p[0]).toMatchObject({ quantity: 3 })
    expect(new Set(p[0]!.positions!.map((q) => q.z)).size).toBe(1)
    expect(problems(board(), u, env)).toEqual([])
    expect(addBase(u, env, 1, baseType, null).why).toBeTruthy()
    expect(addTray(u, env, 1, trayType, { colourId: null, padColourId: null }).why).toBeTruthy()
  })
  it('a base never lands in a row, whichever way it comes', () => {
    const based = made(addBase(board(), env, 0, baseType, null))
    expect(toShelf(based, env, { unit: COUNTER, rotationY: 0, base: 0 }, 1).why).toBeTruthy()
  })
  it('a row more keeps them apart, and a row is copied to another', () => {
    const more = made(addShelf(board(), env))
    expect(shelvesOf(more)).toHaveLength(4)
    const u = add(board(), 1, neck.id, 2)
    const { unit, left } = copyShelf(u, env, 1, [2])
    expect(left).toEqual([])
    expect(onShelf(unit, 2).placements[0]).toMatchObject({ quantity: 2 })
  })
})

describe('by hand', () => {
  const one = () => add(wall(500), 0, neck.id)
  it('turns by 15 degrees and back, and rises in steps of 5 cm', () => {
    const turned = made(turnBy(one(), env, hit(), 1))
    expect(turned.placements[0]!.positions![0]).toMatchObject({ turn: 15 })
    expect(made(turnBy(one(), env, hit(), -1)).placements[0]!.positions![0]).toMatchObject({ turn: 345 })
    expect(made(straight(turned, env, hit())).placements[0]!.positions![0]!.turn ?? 0).toBe(0)
    const high = made(raiseBy(turned, env, hit(), 1))
    expect(high.placements[0]!.positions![0]).toMatchObject({ turn: 15, raiseMm: 50 })
    expect(made(raiseBy(high, env, hit(), -1)).placements[0]!.positions![0]!.raiseMm ?? 0).toBe(0)
  })
  it('turns to the next 15 degrees or not at all: never on to an angle nobody asked for', () => {
    const riser = made(addBase(wall(500), env, 0, { ...baseType, shape: 'Round', widthMm: 130, depthMm: 130 }, null))
    const u = made(addLike(riser, env, 0, like(neck.id), 0)) // 120 x 80 on 130: turned by 45 it would stick out
    let now = u
    for (const turn of [15, 30]) {
      const next = turnBy(now, env, hit(), 1)
      if (!next.unit) { expect(next.why).toMatch(/\. Move it a little first\.$/); return }
      expect(next.unit.placements[0]!.positions![0]).toMatchObject({ turn })
      now = next.unit
    }
    throw new Error('it was never refused')
  })
  /** Two necks, 120 x 80, this far apart from middle to middle. */
  const pair = (apart: number) => { const u = add(wall(500), 0, neck.id, 2); return { ...u, placements: [{ ...u.placements[0]!, positions: [{ x: 0, z: 0 }, { x: apart, z: 0 }] }] } }
  it('a turn never ends inside a neighbour, by button or by the ring; it says which one', () => {
    const u = pair(121)
    expect(turnBy(u, env, hit(0, 0), 1).why).toBe('Another Neck · Std is in the way. Move it a little first.')
    const says: DragTo = { apply: vi.fn(), tell: vi.fn(), stayed: vi.fn(), nameOf: () => 'Neck', levelName: () => 'Shelf 1', baseName: () => 'Base 1' }
    const far = pair(128)
    const ring3d = counterTurn(() => far, env, hit(0, 0), says)!
    ring3d.to(90) // narrower that way: it fits
    ring3d.to(40) // its corner is in the other one
    ring3d.end()
    expect(vi.mocked(says.apply).mock.calls[0]![0].placements[0]!.positions![0]).toMatchObject({ turn: 90 })
    expect(says.stayed).toHaveBeenCalledWith(hit(0, 0), 'Another Neck · Std is in the way. Move it a little first.')
    const tray = made(addTray(made(addBase(wall(500), env, 0, { ...baseType, widthMm: 300 }, null)), env, 0, trayType, { colourId: null, padColourId: null }))
    const near = { ...tray, trays: [{ ...tray.trays[0]!, fromLeftMm: Math.round(tray.widthMm / 2) - 18 + 151, fromFrontMm: 195 }] }
    expect(turnBy(near, env, { unit: COUNTER, rotationY: 0, base: 0 }, 1).why).toMatch(/^Trays 1 is in the way/)
  })
  it('one that already stands in another may turn as long as it does not go in deeper', () => {
    const u = pair(90) // 30 mm in each other
    expect(turnBy(u, env, hit(0, 0), 1).why).toBeTruthy()
    const quarter = { ...u, placements: [{ ...u.placements[0]!, positions: [{ x: 0, z: 0, turn: 75 }, { x: 90, z: 0 }] }] }
    expect(made(turnBy(quarter, env, hit(0, 0), 1)).placements[0]!.positions![0]).toMatchObject({ turn: 90 })
  })
  it('a backdrop moves what stands tidily by itself, and names what a person put at the back, with a way out', () => {
    const two = add(wall(500), 0, bust.id, 2)
    const u = made(toPlace(two, env, hit(0, 0), 'Back'))
    const next = setLook(u, env, 0, { backPanel: 'Arch' })
    expect(next).toMatchObject({ why: expect.any(String), hits: [hit(0, 0)] })
    expect(next.unit).toBeUndefined()
    expect(problems(u, next.ahead!, env)).toEqual([])
    expect(lookOf(next.ahead!, 0).backPanel).toBe('Arch')
    expect(next.ahead!.placements[0]!.positions![0]!.z - u.placements[0]!.positions![0]!.z).toBe(30)
    expect(setLook(add(wall(500), 0, bust.id, 3), env, 0, { backPanel: 'Arch' }).unit).toBeDefined()
  })
  it('is refused a step it is too tall for', () => {
    let u = add(wall(500), 0, bust.id)
    let why: string | undefined
    for (let i = 0; i < 5 && !why; i++) { const r = raiseBy(u, env, hit(), 1); why = r.why; u = r.unit ?? u }
    expect(why).toMatch(/tall/i)
  })
  it('goes to the front, middle and back row, and says which it is in', () => {
    for (const row of ['Back', 'Middle', 'Front'] as const) {
      const u = made(toPlace(one(), env, hit(), row))
      expect(rowOf(u, env, hit())).toEqual({ row })
      expect(problems(one(), u, env)).toEqual([])
    }
  })
  it('beside others it takes the nearest free place of the row', () => {
    const two = made(toPlace(add(wall(500), 0, bust.id, 2), env, hit(0, 0), 'Back'))
    const both = made(toPlace(two, env, hit(0, 1), 'Back'))
    expect(problems(two, both, env)).toEqual([])
  })
  it('a base takes what stands on it along when it turns', () => {
    const based = made(addBase(wall(500), env, 0, baseType, null))
    const u = made(addLike(based, env, 0, like(ring.id), 0))
    const at = u.placements[0]!.positions![0]!
    const far = { ...u, placements: [{ ...u.placements[0]!, positions: [{ ...at, x: at.x + 100 }] }] }
    const next = made(turnBy(far, env, { unit: COUNTER, rotationY: 0, base: 0 }, 1))
    expect(next.bases[0]).toMatchObject({ turnDegrees: 15 })
    expect(next.placements[0]!.positions![0]!.z).not.toBe(at.z)
    expect(problems(far, next, env)).toEqual([])
  })
  it('a drag writes a base and its tray once, with a message', () => {
    const based = made(addBase(wall(500), env, 0, baseType, null))
    const u = made(addTray(based, env, 0, trayType, { colourId: null, padColourId: null }, 0))
    const to: DragTo = { apply: vi.fn(), tell: vi.fn(), stayed: vi.fn(), nameOf: () => 'Base', levelName: () => 'Shelf 1', baseName: () => 'Base 1' }
    const move = counterDrag(() => u, env, to).begin({ unit: COUNTER, rotationY: 0, base: 0 })!
    move.to(100, 0, 0)
    move.end()
    expect(to.apply).toHaveBeenCalledTimes(1)
    const next = vi.mocked(to.apply).mock.calls[0]![0]
    expect(problems(u, next, env)).toEqual([])
    const box = (x: UnitValues) => footprints(sceneOf(x), 'Front', env.props).find((f) => f.kind === 'tray')!.x0
    expect(box(next) - box(u)).toBeCloseTo(100, 0)
    expect(to.tell).toHaveBeenCalledWith('Base moved', undefined)
  })
})

describe('a change that comes while something is held', () => {
  const to = (): DragTo => ({ apply: vi.fn(), tell: vi.fn(), stayed: vi.fn(), nameOf: () => 'Ring', levelName: () => 'Shelf 1', baseName: () => 'Base 1' })
  const based = made(addBase(wall(500), env, 0, baseType, null))
  const held = made(addLike(based, env, 0, like(ring.id), 0))
  it('is not written over by a landing off the base', () => {
    const [says, from] = [to(), held.placements[0]!.positions![0]!]
    let now = held
    const drag = counterDrag(() => now, env, says)
    const off = { dx: Math.round(-600 - from.x), dz: 0 }
    const sure = drag.begin(hit())!
    sure.to(off.dx, off.dz, 0)
    sure.end()
    expect(vi.mocked(says.apply).mock.calls[0]![0].placements[0]).toMatchObject({ onBase: 0 }) // it is a landing
    const late = drag.begin(hit())!
    late.to(off.dx, off.dz, 0)
    now = { ...held }
    late.end()
    expect(says.apply).toHaveBeenCalledTimes(1)
    expect(says.stayed).toHaveBeenCalledWith(hit(), 'The counter has changed since.')
  })
  it('is not written over by the turn ring', () => {
    const says = to()
    let now = held
    const turn = counterTurn(() => now, env, hit(), says)!
    turn.to(30)
    now = { ...held }
    turn.end()
    expect(says.apply).not.toHaveBeenCalled()
    expect(says.stayed).toHaveBeenCalledWith(hit(), 'The counter has changed since.')
  })
})

it('a prop that is refused is shown as if it stood there, what is there already untouched; one that fits is not', () => {
  const low = add(wall(200), 0, ring.id)
  const shown = asIfThere(low, env, 0, like(bust.id))!
  expect(shown.unit.placements[shown.hit.placement!]).toMatchObject({ propId: bust.id, shelf: 0, quantity: 1 })
  expect(shown.unit.placements.slice(0, -1)).toEqual(low.placements)
  expect(low.placements).toHaveLength(1)
  expect(asIfThere(wall(600), env, 0, like(bust.id))).toBeNull()
  expect(asIfThere(board(), env, 1, like(bust.id))?.unit.placements[0]).toMatchObject({ shelf: 1 }) // 350 mm to the next row
})

describe('a niche', () => {
  it('the second prop goes beside the first, whatever their heights; a ring goes in front', () => {
    const u = add(add(niche(), 0, bust.id), 0, neck.id)
    const [a, b] = u.placements.map((p) => p.positions![0]!)
    expect(a!.z).toBe(b!.z)
    expect(a!.x).not.toBe(b!.x)
    const three = add(u, 0, ring.id)
    expect(three.placements[2]!.positions![0]!.z).toBeGreaterThan(three.placements[0]!.positions![0]!.z)
  })
  it('a pill on the size it started with gets higher, and another shape puts that back; a size somebody chose stays', () => {
    const high = setShape(niche('Circle'), env, 'Pill', nicheType).unit
    expect(high).toMatchObject({ topShape: 'Pill', widthMm: 600, heightMm: 900, glassHeightMm: 900 })
    expect(problems(niche('Circle'), high, env)).toEqual([])
    expect(setShape(high, env, 'Hexagon', nicheType).unit).toMatchObject({ heightMm: 600, glassHeightMm: 600 })
    expect(setShape({ ...niche(), widthMm: 700, heightMm: 700, glassHeightMm: 700 }, env, 'Pill', nicheType).unit.heightMm).toBe(700)
  })
  it('under a round arch the props stand where the curve is high enough', () => {
    const u = add(niche('RoundArch'), 0, bust.id)
    expect(problems(niche('RoundArch'), u, env)).toEqual([])
    expect(addLike({ ...niche('Circle'), widthMm: 420, heightMm: 420, glassHeightMm: 420 }, env, 0, like(bust.id)).why).toBeTruthy()
  })
  it('another shape keeps what fits and names what does not', () => {
    const { unit, left } = setShape(add(niche(), 0, bust.id, 2), env, 'RoundArch')
    expect(unit.topShape).toBe('RoundArch')
    expect(problems(niche('RoundArch'), unit, env)).toEqual([])
    expect((unit.placements[0]?.quantity ?? 0) + left.reduce((n, l) => n + l.n, 0)).toBe(2)
  })
})

describe('a niche counter', () => {
  it('a column more keeps the things in their boxes; one less says what goes', () => {
    const u = withLook(add(add(boxes(), 0, ring.id), 3, neck.id), 3, { backColourId: 4 })
    const wide = made(setGrid(u, env, 3, 2))
    expect(names(wide)).toHaveLength(6)
    expect(wide.placements.map((p) => [p.propId, p.shelf])).toEqual(expect.arrayContaining([[ring.id, 0], [neck.id, 4]]))
    expect(lookOf(wide, 4).backColourId).toBe(4)
    expect(problems(boxes(), wide, env)).toEqual([])
    const less = setGrid(u, env, 1, 2)
    expect(less.left).toEqual([{ kind: 'prop', id: neck.id, n: 1 }])
    expect(setGrid(u, env, 1, 1).why).toBeTruthy()
    expect(setGrid(u, env, 7, 2).why).toBeTruthy()
  })
  it('two boxes join with what is in them, and split again', () => {
    const u = add(add(boxes(), 0, ring.id), 1, neck.id)
    const joined = joinThese(u, env, [0, 1])
    expect(joined).toMatchObject({ shelf: 0, left: [] })
    const big = made(joined)
    expect(boxesIn(big)).toHaveLength(3)
    expect(big.placements.map((p) => p.shelf)).toEqual([0, 0])
    expect(problems(boxes(), big, env)).toEqual([])
    expect(joinThese(u, env, [0, 3]).why).toBeTruthy()
    const { unit, left } = splitBox(big, env, 0, 'left')
    expect(left).toEqual([])
    expect(boxesIn(unit)).toHaveLength(4)
    expect(unit.placements.every((p) => p.shelf === 0)).toBe(true)
    expect(splitBox(big, env, 0, 'remove').unit.placements).toEqual([])
  })
  it('merged, tidy props spread over the new box and stay so; one placed by hand keeps its place', () => {
    const u = add(add(boxes(), 0, ring.id), 1, neck.id)
    const big = made(joinThese(u, env, [0, 1]))
    const xs = (x: UnitValues) => x.placements.flatMap((p) => p.positions!.map((q) => q.x)).sort((a, b) => a - b)
    expect(xs(big)[1]! - xs(big)[0]!).toBeGreaterThan(500) // the box is 1,164 inside
    const arch = setLook(big, env, 0, { backPanel: 'Arch' }).unit!
    expect(xs(arch)).toEqual(xs(big))
    expect(xs(dropProp(add(big, 0, neck.id), env, 1))).toHaveLength(2)
    const moved = made(toPlace(u, env, hit(0, 0), 'Back'))
    const kept = made(joinThese(moved, env, [0, 1]))
    expect(kept.placements[0]!.positions![0]).toEqual(moved.placements[0]!.positions![0])
  })
  it('the things of a column that goes can move to the empty boxes', () => {
    const u = add(add(boxes(), 1, neck.id, 2), 0, ring.id)
    const less = setGrid(u, env, 1, 2)
    if (less.why !== undefined) throw new Error(less.why)
    expect(less.left).toEqual([{ kind: 'prop', id: neck.id, n: 2 }])
    expect(less.housed!.left).toEqual([])
    expect(onShelf(less.housed!.unit, 1).placements).toMatchObject([{ propId: neck.id, quantity: 2 }])
    expect(problems(boxes(), less.housed!.unit, env)).toEqual([])
    expect(setGrid(add(add(u, 2, ring.id), 3, neck.id), env, 1, 2)).not.toHaveProperty('housed') // no box is empty
  })
  it('a chosen prop goes to another box', () => {
    const next = toShelf(add(boxes(), 0, neck.id), env, hit(), 3)
    expect(made(next).placements).toMatchObject([{ propId: neck.id, shelf: 3, quantity: 1 }])
    expect(problems(boxes(), made(next), env)).toEqual([])
  })
})

it('one backdrop colour for every shelf leaves pictures, panels and lights as they are', () => {
  const u = withLook(withLook(wall(400, 800), 1, { backdropId: 6, backPanel: 'Arch', lit: false }), 2, { backColourId: 3 })
  expect(backColourOf(u, [0, 1, 2])).toBeUndefined()
  const blue = withBackColour({ ...u, mirrorBack: true }, [0, 1, 2], 9)
  expect(blue).toMatchObject({ mirrorBack: false })
  expect(backColourOf(blue, [0, 1, 2])).toBe(9)
  expect(lookOf(blue, 1)).toMatchObject({ backdropId: 6, backPanel: 'Arch', lit: false, backColourId: 9 })
  expect(backColourOf(withLook(blue, 2, { backColourId: 5 }), [0, 1, 2])).toBeUndefined()
  expect(withBackColour(blue, [0, 1, 2], null).shelfLooks).toHaveLength(1)
})
