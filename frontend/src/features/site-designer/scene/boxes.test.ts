import { describe, expect, it } from 'vitest'
import { fitWarnings, levelsOf, piecesOf, type Placement } from '../props/props'
import { baseTiers, baseWarnings, fromFrontOf, fromLeftOf, type SceneBase } from './bases'
import { halfFootprint, joinBoxes, nicheBoxes, nicheCells, unitParts, type NicheMerge } from './geometry'
import { boxesOf, canTurn, poseOf, snapTurn, startMove, startTurn, stepsOf, thingMover, withPose } from './landing'
import type { SceneUnit } from './look'
import { overlap, turnedBox } from './overlaps'

// Tasks K.3 and K.5: the same rules as DesignLayout on the server.

const unit = (more: Partial<SceneUnit> = {}) => ({
  unitTypeId: 1, name: '', code: null, widthMm: 1200, heightMm: 1200, depthMm: 450, baseHeightMm: 0, glassHeightMm: 0, shelfHeights: [], boardCount: 0, boardLengthMm: null, boardWidthMm: null,
  pillarAfterMm: 0, fromLeftMm: 0, xMm: 0, yMm: 0, rotationDegrees: 0, placements: [], ...more,
}) as unknown as SceneUnit
const case3 = (nicheMerges: NicheMerge[] | null, more: Partial<SceneUnit> = {}) => unit({ nichesAcross: 3, nichesDown: 3, nicheMerges, ...more })
const placed = (positions: Placement['positions'], more: Partial<Placement> = {}): Placement => ({ id: null, propId: 1, shelf: 0, board: 0, quantity: positions?.length ?? 1, positions, bodyColourId: null, metalColourId: null, ...more })
const base = (more: Partial<SceneBase> = {}): SceneBase => ({ onBase: 0, shape: 'Rectangle', widthMm: 400, depthMm: 200, heightMm: 50, tiers: 1, stepMm: 40, colourId: null, printBackdropId: null, printOn: 'None', ...more })
const PROPS = [{ id: 1, lengthMm: 200, widthMm: 100, heightMm: 150 }]
const wide = unit({ widthMm: 1500, heightMm: 2000, depthMm: 600, baseHeightMm: 800 })

describe('the boxes of a niche case (K.5)', () => {
  it('are its rows until it is a box case', () => {
    expect(nicheBoxes(case3(null), 'Front')).toEqual([])
    expect(nicheCells(case3(null), 'Front').map((c) => c.shelf)).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2])
    expect(levelsOf(case3(null), 'Front')).toHaveLength(3)
  })
  it('are levels of their own, numbered from the bottom left, named as one reads them', () => {
    const u = case3([])
    expect(levelsOf(u, 'Front').map((l) => l.shelf)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
    expect(nicheBoxes(u, 'Front').map((b) => [b.no, b.shelf])).toEqual([[1, 6], [2, 7], [3, 8], [4, 3], [5, 4], [6, 5], [7, 0], [8, 1], [9, 2]])
    // (1200 - 4 x 60) / 3
    expect(nicheBoxes(u, 'Front')[0]).toMatchObject({ x0: -540, x1: -220, y0: 820, y1: 1140 })
  })
  it('take the frames between them when joined, and keep the others their numbers', () => {
    const u = case3([{ row: 1, column: 0, rows: 2, columns: 2 }])
    expect(nicheBoxes(u, 'Front').map((b) => b.shelf)).toEqual([3, 8, 5, 0, 1, 2])
    expect(nicheBoxes(u, 'Front')[0]).toMatchObject({ x0: -540, x1: 160, y0: 440, y1: 1140, rows: 2, columns: 2 })
    const inside = unitParts(u, 'Front').filter((p) => p.part === 'cabinet' && Math.abs(p.position[0] - -0.19) < 0.1 && Math.abs(p.position[1] - 0.79) < 0.1)
    expect(inside).toEqual([]) // no bar crosses the joined box
  })
  it('join only as a full rectangle', () => {
    expect(joinBoxes(case3([]), 'Front', [3, 4])).toEqual([{ row: 1, column: 0, rows: 1, columns: 2 }])
    expect(joinBoxes(case3([]), 'Front', [3])).toBeNull()
    expect(joinBoxes(case3([]), 'Front', [0, 1, 3])).toBeNull()
    expect(joinBoxes(case3([]), 'Front', [0, 2])).toBeNull()
    const one = case3([{ row: 1, column: 0, rows: 1, columns: 2 }])
    expect(joinBoxes(one, 'Front', [3, 6, 7])).toEqual([{ row: 1, column: 0, rows: 2, columns: 2 }])
    expect(joinBoxes(one, 'Front', [3, 6])).toBeNull()
  })
})

describe('turned and raised by hand (K.3)', () => {
  const u = { ...wide, placements: [placed([{ x: 0, z: 0 }, { x: 300, z: 0 }])] }
  const hit = { unit: 'freeUnits.0' as const, placement: 0, piece: 0, rotationY: 0 }
  it('a quarter turn swaps width and depth', () => {
    const half = halfFootprint(200, 100, 90)
    expect([half.x, half.z].map(Math.round)).toEqual([50, 100])
  })
  it('pulls to every 15 degrees and leaves the rest free', () => {
    expect([13, 11, 10, 22, 358, -7].map(snapTurn)).toEqual([15, 15, 10, 22, 0, 353])
  })
  it('turns one prop on its spot, and its outline with it', () => {
    const next = withPose(u, 'Front', PROPS, hit, { turn: 45, raiseMm: 60 })
    expect(next.placements[0]!.positions).toEqual([{ x: 0, z: 0, turn: 45, raiseMm: 60 }, { x: 300, z: 0 }])
    expect(poseOf(next, 'Front', PROPS, hit)).toEqual({ turn: 45, raiseMm: 60 })
    expect(boxesOf(next, 'Front', PROPS, hit)[0]).toMatchObject({ y0: 862, y1: 1012, turned: { x: 0, z: 0, widthMm: 200, depthMm: 100, degrees: 45 } })
    expect(stepsOf(next, 'Front', PROPS)).toMatchObject([{ x: 0, bottom: 802, h: 60, turn: 45, hit: { placement: 0, piece: 0 } }])
  })
  it('drags a turned and raised prop and keeps its turn and step', () => {
    const next = withPose(u, 'Front', PROPS, hit, { turn: 30, raiseMm: 60 })
    let last = next
    const mover = thingMover(next, 'Front', PROPS, hit, () => [])!
    const move = startMove(mover, (at) => { last = mover.look(at) })
    move.to(-100, 50, 0)
    move.end()
    expect(last.placements[0]!.positions![0]).toEqual({ x: -100, z: 50, turn: 30, raiseMm: 60 })
  })
  it('lets slanted things stand closer than the boxes round them', () => {
    const [a, b] = [turnedBox(0, 0, 200, 40, 45), turnedBox(80, 80, 200, 40, 45)]
    expect(a.x1).toBeGreaterThan(b.x0)
    expect(overlap(a, b)).toBe(true)
    expect(overlap(a, turnedBox(80, -80, 200, 40, 45))).toBe(false)
  })
  it('says when the turn puts it over the edge or the step makes it too tall', () => {
    const at = (q: NonNullable<Placement['positions']>[number]) => fitWarnings(placed([q]), levelsOf(wide, 'Front'), PROPS[0])
    expect(at({ x: 0, z: 245 })).toEqual([])
    expect(at({ x: 0, z: 245, turn: 90 })).toHaveLength(1)
    expect(at({ x: 0, z: 0, raiseMm: 1100 })[0]).toContain('with its step')
  })
  it('holds the last turn that fits', () => {
    const put: number[] = []
    const turn = startTurn(u, 'Front', PROPS, hit, (x) => ((x.placements[0]!.positions![0]!.turn ?? 0) > 60 ? ['Deck: overlap'] : []), (_, degrees) => put.push(degrees))!
    turn.to(45)
    expect(turn.to(75)).toEqual({ degrees: 75, why: 'Something is in the way', good: 45 })
    turn.end()
    expect(put).toEqual([45])
  })
  it('does not turn what hangs on a Dikko board', () => {
    const board = { ...wide, railGapMm: 50, shelfHeights: [150], placements: [placed([{ x: 0, z: 0 }], { shelf: 1 })] }
    expect(canTurn(board, 'Front', hit)).toBe(false)
    expect(thingMover(board, 'Front', PROPS, hit, () => [])!.across).toBe(true)
  })
  it('turns a base with everything on it', () => {
    const on = { ...wide, bases: [base(), base({ onBase: 1, widthMm: 100, depthMm: 100, fromLeftMm: 0 })], placements: [placed([{ x: 150, z: 9 }], { onBase: 1 })] }
    const next = withPose(on, 'Front', PROPS, { unit: 'freeUnits.0', base: 0, rotationY: 0 }, { turn: 90 })
    const middle = baseTiers(on, 'Front', on.bases)[0]!
    expect(next.placements[0]!.positions![0]).toMatchObject({ turn: 90 })
    expect(Math.abs(next.placements[0]!.positions![0]!.x - middle.x)).toBeLessThanOrEqual(1)
    const sub = baseTiers(next, 'Front', next.bases!)[1]!
    expect(sub.turnDegrees).toBe(90)
    expect(sub.x).toBeCloseTo(middle.x)
    expect(fromLeftOf(next, 'Front', next.bases!, 1)).toBe(0)
    expect(fromFrontOf(next, 'Front', next.bases!, 1)).toBe(50)
    const [auto] = piecesOf(placed(null, { onBase: 1 }), levelsOf(next, 'Front'), PROPS[0])
    expect(auto!.turn).toBe(90)
    expect(fitWarnings(next.placements[0]!, levelsOf(next, 'Front'), PROPS[0])).toEqual(fitWarnings(on.placements[0]!, levelsOf(on, 'Front'), PROPS[0]))
  })
  it('compares footprints once a base stands in a row of its own', () => {
    const two = [base({ widthMm: 1000, fromLeftMm: 0, fromFrontMm: 0 }), base({ widthMm: 1000, fromLeftMm: 0, fromFrontMm: 300 })]
    expect(baseWarnings(wide, 'Front', two)).toEqual([])
    expect(baseWarnings(wide, 'Front', [two[0]!, { ...two[1]!, fromFrontMm: 100 }])).toEqual(['Base 1 and base 2 overlap.'])
  })
})
