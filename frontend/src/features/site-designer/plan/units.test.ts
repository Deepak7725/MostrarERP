import { describe, expect, it } from 'vitest'
import { stickOuts } from '../stickOut'
import type { SceneUnit } from '../scene/look'
import { roomWalls } from './rooms'
import { inRoom, tracePlan } from './plan'
import { besideSpots, freeSpot, inShop, behind, freeTypes, isDrawerUnit, wallTypes, codeLetter, planUnits, shapeGap, slideWallUnit, wallGaps, copyOnto, fillWall, fillWithTowers, unitLayout, freeOnWall, freeStretches, freeUnitCorners, leftovers, nextCode, rowAfterEdit, shapesOverlap, shiftAfter, turn, wallBlocks, wallUnitCorners, wallUnitWarnings } from './units'

describe('Fill wall (task D.3)', () => {
  it('fills CMR wall A with 12 units of 1490 and 42 mm pillars, 418 mm left over', () => {
    const units = fillWall(18760, [], 1490, 42)
    expect(units).toHaveLength(12)
    expect(units[1]!.fromLeftMm).toBe(1532)
    expect(units[11]).toMatchObject({ fromLeftMm: 16852, pillarAfterMm: 0 })
    expect(units.slice(0, 11).every((u) => u.pillarAfterMm === 42)).toBe(true)
    expect(leftovers(18760, [], units)).toEqual([{ start: 0, end: 18760, mm: 418 }])
  })

  it('fills each free stretch between openings on its own', () => {
    const openings = [{ fromLeftMm: 5000, widthMm: 1800 }]
    expect(freeStretches(10000, openings)).toEqual([{ start: 0, end: 5000 }, { start: 6800, end: 10000 }])
    const units = fillWall(10000, openings, 1490, 42)
    expect(units.map((u) => u.fromLeftMm)).toEqual([0, 1532, 3064, 6800, 8332])
    expect(leftovers(10000, openings, units).map((l) => l.mm)).toEqual([5000 - 3 * 1490 - 2 * 42, 3200 - 2 * 1490 - 42])
  })

  it('warns about a unit past the end, over an opening or overlapping another', () => {
    const w = wallUnitWarnings(3000, [{ fromLeftMm: 2000, widthMm: 500, name: 'Door' }], [
      { fromLeftMm: 0, widthMm: 1000, pillarAfterMm: 0 },
      { fromLeftMm: 900, widthMm: 1200, pillarAfterMm: 0 },
      { fromLeftMm: 2600, widthMm: 600, pillarAfterMm: 0 },
    ])
    expect(w[0]).toEqual(['Overlaps another unit.'])
    expect(w[1]).toEqual(['Covers Door.', 'Overlaps another unit.'])
    expect(w[2]).toEqual(['Runs 200 mm past the end of the wall.'])
  })

  it('warns about an opening only when the unit is at its height', () => {
    const door = { fromLeftMm: 1000, widthMm: 2000, fromFloorMm: 0, heightMm: 2400, name: 'Door' }
    const window = { fromLeftMm: 1000, widthMm: 2000, fromFloorMm: 600, heightMm: null, name: 'Window' } // no height = to the ceiling
    const w = wallUnitWarnings(4000, [door], [
      { fromLeftMm: 1200, widthMm: 500, pillarAfterMm: 0, heightMm: 430, fromFloorMm: 2400 },
      { fromLeftMm: 1800, widthMm: 500, pillarAfterMm: 0, heightMm: 430, fromFloorMm: 2000 },
    ])
    expect(w).toEqual([[], ['Covers Door.']])
    expect(wallUnitWarnings(4000, [window], [{ fromLeftMm: 1200, widthMm: 500, pillarAfterMm: 0, heightMm: 430, fromFloorMm: 3500 }])).toEqual([['Covers Window.']])
  })

  it('does not warn about boxes in rows one above the other (task D.11)', () => {
    const w = wallUnitWarnings(3000, [], [
      { fromLeftMm: 0, widthMm: 600, pillarAfterMm: 0, heightMm: 600, fromFloorMm: 900 },
      { fromLeftMm: 0, widthMm: 600, pillarAfterMm: 0, heightMm: 600, fromFloorMm: 1600 },
      { fromLeftMm: 300, widthMm: 600, pillarAfterMm: 0, heightMm: 600, fromFloorMm: 1300 },
      { fromLeftMm: 1000, widthMm: 600, pillarAfterMm: 0, heightMm: 1000, fromFloorMm: null },
      { fromLeftMm: 1000, widthMm: 600, pillarAfterMm: 0, heightMm: 600, fromFloorMm: 1000 },
    ])
    expect(w[0]).toEqual(['Overlaps another unit.'])
    expect(w[1]).toEqual(['Overlaps another unit.'])
    expect(w[2]).toEqual(['Overlaps another unit.'])
    expect(w[3]).toEqual([])
    expect(w[4]).toEqual([])
  })

  it('moves only the same-height row, and only when a unit gets wider, not when it is moved', () => {
    const row = [
      { fromLeftMm: 0, widthMm: 500, pillarAfterMm: 0, heightMm: 430, fromFloorMm: 3650 },
      { fromLeftMm: 500, widthMm: 500, pillarAfterMm: 0, heightMm: 430, fromFloorMm: 3650 },
      { fromLeftMm: 600, widthMm: 600, pillarAfterMm: 0, heightMm: 1300, fromFloorMm: 1000 },
    ]
    // The first box widened from 500 to 600: the box beside it moves, the pill below does not.
    const wider = rowAfterEdit([{ ...row[0]!, widthMm: 600 }, row[1]!, row[2]!], 0, { from: 0, end: 500, pillar: 0 }, 14000)
    expect(wider.map((u) => u.fromLeftMm)).toEqual([0, 600, 600])
    // A new unit added at 1,000 and moved to 5,000 pushes nothing (it used to move every unit after 1,000 by 4,000).
    const added = [...row, { fromLeftMm: 5000, widthMm: 600, pillarAfterMm: 0, heightMm: 430, fromFloorMm: 3650 }]
    expect(rowAfterEdit(added, 3, { from: 1000, end: 1600, pillar: 0 }, 14000)).toBe(added)
  })

  it('moves the rest of the row when a unit gets wider', () => {
    const units = fillWall(18760, [], 1490, 42)
    const moved = shiftAfter(units, 0, 1490, 100, 18760)
    expect(moved[0]!.fromLeftMm).toBe(0)
    expect(moved[1]!.fromLeftMm).toBe(1632)
    expect(moved[11]!.fromLeftMm).toBe(16952)
  })
})

describe('codes, turning and shapes', () => {
  it('suggests the next code for the type letter', () => {
    expect(codeLetter('Wall showcase')).toBe('W')
    expect(codeLetter('Other')).toBe('O')
    expect(nextCode('C', ['C12', 'W3', 'c7', null, 'C12a'])).toBe('C13')
    expect(nextCode('N', [])).toBe('N1')
    expect(turn(350, 15)).toBe(5)
    expect(turn(0, -15)).toBe(345)
  })

  it('finds overlapping units on the plan, not ones side by side', () => {
    const a = { x: 0, y: 0 }
    const b = { x: 10000, y: 0 }
    const w1 = wallUnitCorners(a, b, { fromLeftMm: 0, widthMm: 1000, depthMm: 600 })
    const w2 = wallUnitCorners(a, b, { fromLeftMm: 1000, widthMm: 1000, depthMm: 600 })
    expect(w1[3]).toEqual({ x: 0, y: 600 }) // depth goes into the room (down the screen)
    expect(shapesOverlap(w1, w2)).toBe(false)
    const counter = freeUnitCorners({ xMm: 900, yMm: 800, widthMm: 1200, depthMm: 600, rotationDegrees: 45 })
    expect(shapesOverlap(w1, counter)).toBe(true)
    expect(shapesOverlap(w1, freeUnitCorners({ xMm: 5000, yMm: 3000, widthMm: 1200, depthMm: 600, rotationDegrees: 30 }))).toBe(false)
  })
})

describe('unitLayout', () => {
  it('flags units of two walls that clash in a corner, and a counter on top of a wall unit', () => {
    const unit = (fromLeftMm: number) => ({ fromLeftMm, widthMm: 1000, depthMm: 600, pillarAfterMm: 0 })
    const room = [
      { lengthMm: 5000, cornerDegrees: 90, openings: [], units: [unit(4000)] },
      { lengthMm: 3000, cornerDegrees: 90, openings: [], units: [unit(0), unit(1500)] },
      { lengthMm: 5000, cornerDegrees: 90, openings: [], units: [] },
      { lengthMm: 3000, cornerDegrees: 90, openings: [], units: [] },
    ]
    const counter = { xMm: 2500, yMm: 1500, widthMm: 1200, depthMm: 600, rotationDegrees: 0 }
    const onUnit = { xMm: 4800, yMm: 2000, widthMm: 600, depthMm: 600, rotationDegrees: 0 }
    const out = unitLayout(room, [counter, onUnit])
    expect(out.wallWarnings[0]).toEqual([['Overlaps another unit.']])
    expect(out.wallWarnings[1]).toEqual([['Overlaps another unit.'], ['Overlaps another unit.']])
    expect(out.freeWarnings).toEqual([[], ['Overlaps another unit.']])
  })
})

describe('round, oval and hexagon counters (task D.16)', () => {
  const round = (xMm: number) => ({ xMm, yMm: 2000, widthMm: 1200, depthMm: 1200, rotationDegrees: 0, topShape: 'Circle' as const, glass: 'Box' as const })

  it('draws the true outline of a counter, and four corners for anything else', () => {
    expect(freeUnitCorners(round(1000))).toHaveLength(72)
    expect(freeUnitCorners({ ...round(0), widthMm: 1800, depthMm: 900, topShape: 'Hexagon' })).toHaveLength(6)
    expect(freeUnitCorners({ ...round(0), glass: 'Front' })).toHaveLength(4)
  })

  it('warns only when two round counters overlap, not 50 mm apart', () => {
    expect(unitLayout([], [round(1000), round(2250)]).freeWarnings).toEqual([[], []])
    expect(unitLayout([], [round(1000), round(2195)]).freeWarnings).toEqual([['Overlaps another unit.'], ['Overlaps another unit.']])
    // Corner to corner: squares this size would overlap; the round ones (1,273 mm apart) do not.
    expect(shapesOverlap(freeUnitCorners(round(1000)), freeUnitCorners({ ...round(1000), xMm: 1900, yMm: 2900 }))).toBe(false)
  })
})

describe('L-shaped counters (task D.17)', () => {
  const ell = { xMm: 0, yMm: 0, widthMm: 2400, depthMm: 1500, rotationDegrees: 0, topShape: 'LShape' as const, glass: 'Box' as const, arm1DepthMm: 600, arm2DepthMm: 600, cornerSide: 'Left' as const }
  const box = (xMm: number, yMm: number) => ({ xMm, yMm, widthMm: 400, depthMm: 400, rotationDegrees: 0, glass: 'Box' as const })

  it('draws one L: arm 1 along the front (plan y down), arm 2 on the corner side', () => {
    expect(freeUnitCorners(ell)).toEqual([
      { x: -1200, y: -750 }, { x: -600, y: -750 }, { x: -600, y: 150 }, { x: 1200, y: 150 }, { x: 1200, y: 750 }, { x: -1200, y: 750 },
    ])
    expect(freeUnitCorners({ ...ell, cornerSide: 'Right' })[1]).toEqual({ x: 600, y: -750 })
    expect(freeUnitCorners({ ...ell, glass: 'Front' })).toHaveLength(4) // a wall showcase stays a rectangle
  })

  it('warns only when a unit is pushed into an arm, not when it stands in the open corner', () => {
    expect(unitLayout([], [ell, box(300, -300)]).freeWarnings).toEqual([[], []])
    expect(unitLayout([], [ell, box(300, 100)]).freeWarnings).toEqual([['Overlaps another unit.'], ['Overlaps another unit.']])
    expect(unitLayout([], [ell, box(-700, -300)]).freeWarnings[0]).toEqual(['Overlaps another unit.'])
  })
})

describe('Fill wall at a slanted corner (task D.19)', () => {
  const wall = (lengthMm: number, cornerDegrees: number, units: ReturnType<typeof fillWall> = []) =>
    ({ lengthMm, cornerDegrees, openings: [], units: units.map((u) => ({ ...u, depthMm: 600 })) })
  const unit = { widthMm: 1200, depthMm: 600 }

  it('keeps clear of the units already on the next wall, so nothing overlaps', () => {
    for (const corner of [120, 90, 60]) {
      const a = fillWall(4926, [], 1200, 42) // 4 units right up to the corner
      const b = fillWall(6000, wallBlocks([wall(4926, corner, a), wall(6000, 90)], 1, [], unit), 1200, 42)
      expect(b[0]!.fromLeftMm).toBeGreaterThan(0)
      expect(b[0]!.fromLeftMm).toBeLessThan(1500)
      expect(b).toHaveLength(4)
      const layout = unitLayout([wall(4926, corner, a), wall(6000, 90, b)], [])
      expect(layout.wallWarnings.flat().flat()).toEqual([])
    }
  })

  it('needs no room where the next wall is empty or turns away', () => {
    expect(wallBlocks([wall(6000, 120), wall(6000, 90)], 1, [], unit)).toEqual([])
    expect(wallBlocks([wall(4926, 270, fillWall(4926, [], 1200, 42)), wall(6000, 90)], 1, [], unit)).toEqual([])
  })
})

describe('Duplicate and Copy units from (task D.22)', () => {
  const row = [
    { fromLeftMm: 0, widthMm: 1000, pillarAfterMm: 42 },
    { fromLeftMm: 1042, widthMm: 1000, pillarAfterMm: 0 },
  ]

  const on = (lengthMm: number, openings: { fromLeftMm: number; widthMm: number; fromFloorMm?: number; heightMm?: number }[], units: { fromLeftMm: number; widthMm: number; pillarAfterMm: number; heightMm?: number; fromFloorMm?: number }[], k: number) =>
    freeOnWall([{ lengthMm, cornerDegrees: 90, openings, units: units.map((u) => ({ ...u, depthMm: 450 })) }], 0, [], { ...units[k]!, depthMm: 450 }, units[k])

  it('puts the copy right after the unit when that is free', () => {
    expect(on(5000, [], row, 1)).toBe(2042)
  })

  it('takes the nearest gap that fits when the space after is taken, else null', () => {
    expect(on(5000, [], row, 0)).toBe(2042)
    expect(on(2500, [], row, 0)).toBeNull()
    // A door from 2100: the gap after it fits, the stretch before it does not.
    expect(on(5000, [{ fromLeftMm: 2100, widthMm: 1500, fromFloorMm: 0, heightMm: 2400 }], row, 1)).toBe(3600)
    // Near the end of the wall: the gap on its left, a pillar between them, not the far end of the wall.
    expect(on(6000, [], [{ fromLeftMm: 4468, widthMm: 1490, pillarAfterMm: 42 }], 0)).toBe(2936)
    // An exact gap is used even when the copy's own pillar has no room.
    expect(on(4470, [], [{ fromLeftMm: 0, widthMm: 1490, pillarAfterMm: 0 }, { fromLeftMm: 2980, widthMm: 1490, pillarAfterMm: 42 }], 1)).toBe(1490)
  })

  it('puts a free-standing copy touching it: right, left, back, front along its angle (task F.4)', () => {
    const u = { xMm: 2000, yMm: 1000, widthMm: 1200, depthMm: 600, rotationDegrees: 0 }
    expect(besideSpots(u)).toEqual([{ xMm: 3200, yMm: 1000 }, { xMm: 800, yMm: 1000 }, { xMm: 2000, yMm: 1600 }, { xMm: 2000, yMm: 400 }])
    expect(besideSpots({ ...u, rotationDegrees: 90 })[0]).toEqual({ xMm: 2000, yMm: 2200 })
  })

  it('lets a hanging box go above a door', () => {
    const box = [{ fromLeftMm: 0, widthMm: 400, pillarAfterMm: 100, heightMm: 400, fromFloorMm: 2500 }]
    expect(on(1000, [{ fromLeftMm: 500, widthMm: 500, fromFloorMm: 0, heightMm: 2400 }], box, 0)).toBe(500)
  })

  it('copies units at the same From left and leaves out what does not fit', () => {
    const units = [...row, { fromLeftMm: 3000, widthMm: 1000, pillarAfterMm: 0 }]
    const { fit, out } = copyOnto(3500, [{ fromLeftMm: 1500, widthMm: 300 }], units, () => [])
    expect(fit).toEqual([units[0]])
    expect(out).toEqual([units[1], units[2]])
    expect(copyOnto(5000, [], units, () => [{ fromLeftMm: 0, widthMm: 500 }]).out).toEqual([units[0]])
  })
})

describe('fillWithTowers (task E.4)', () => {
  it('puts a tower in each corner and fills between them with a pillar beside each tower', () => {
    const units = fillWithTowers(6000, [], 1490, 42, 600, [], [])
    expect(units.map((u) => [u.fromLeftMm, u.widthMm, u.pillarAfterMm, u.tower])).toEqual([
      [0, 600, 42, true], [642, 1490, 42, false], [2174, 1490, 42, false], [3706, 1490, 42, false], [5400, 600, 0, true],
    ])
    expect(leftovers(6000, [], units).map((l) => l.mm)).toEqual([162])
  })

  it('leaves out a tower where an opening takes the corner, and keeps the corner clearance', () => {
    const units = fillWithTowers(6000, [{ fromLeftMm: 5000, widthMm: 1000 }], 1490, 42, 600, [{ fromLeftMm: 0, widthMm: 230 }], [])
    expect(units.filter((u) => u.tower).map((u) => u.fromLeftMm)).toEqual([230])
    expect(units.every((u) => u.fromLeftMm + u.widthMm <= 5000)).toBe(true)
  })
})

describe('free spots on a wall (task F.49)', () => {
  const show = { widthMm: 1490, depthMm: 600, heightMm: 2225, pillarAfterMm: 0 }
  const at = (fromLeftMm: number, more = {}) => ({ ...show, fromLeftMm, ...more })
  const wall = (lengthMm = 6000, units: ReturnType<typeof at>[] = [], openings: { fromLeftMm: number; widthMm: number }[] = [], cornerDegrees = 90) => ({ lengthMm, cornerDegrees, openings, units })
  const counter = (xMm: number, yMm: number, widthMm: number, depthMm: number, more = {}) => ({ xMm, yMm, widthMm, depthMm, rotationDegrees: 0, heightMm: 1000, glass: 'Box' as const, ...more })
  const cornerTaken = [wall(6000, []), wall(4000, [at(0)])] // the next wall's unit fills the end corner, 600 deep
  const free = (walls: ReturnType<typeof wall>[], units: ReturnType<typeof at>[], counters: ReturnType<typeof counter>[] = []) =>
    freeOnWall([{ ...walls[0]!, units }, ...walls.slice(1)], 0, counters, at(0), units.at(-1))

  it('a new unit goes beside the last one, else to the nearest free spot', () => {
    expect(free([wall()], [at(4510)])).toBe(3020) // not past the end of the wall
    expect(free([wall(6000, [], [{ fromLeftMm: 1600, widthMm: 900 }])], [at(0)])).toBe(2500) // past the door
    expect(free([wall(6000, [], [{ fromLeftMm: 1000, widthMm: 900 }])], [])).toBe(1900)
    expect(free([wall()], [], [counter(1000, 400, 2000, 500)])).toBe(2000)
    expect(free(cornerTaken, [at(1530), at(3020)])).toBe(40)
    expect(free(cornerTaken, [at(3020)])).toBe(1530)
    expect(free([wall()], [at(0)], [counter(2500, 400, 2000, 500)])).toBe(3500)
    expect(free([wall(2500)], [at(0)])).toBeNull()
  })

  it('sees the open corner of an L-shaped counter, a turned counter, and one that is too far away', () => {
    const ell = counter(2700, 900, 1800, 1800, { topShape: 'LShape' as const, arm1DepthMm: 600, arm2DepthMm: 600, cornerSide: 'Left' as const })
    expect(free([wall()], [at(0)], [ell])).toBe(2400)
    expect(free([wall()], [], [counter(300, 1000, 2000, 500, { rotationDegrees: 90 })])).toBe(550)
    expect(free([wall()], [], [counter(1000, 850, 2000, 500)])).toBe(0) // touches its front
  })

  it('stands clear of the next wall in a sharp corner, and nothing overlaps in any corner', () => {
    expect(freeOnWall([wall(4000, [], [], 60), wall(4000)], 1, [], at(0))).toBe(347) // 600 deep / tan 60°
    for (const corner of [45, 60, 90, 120, 135]) {
      const walls = [wall(4926, [at(3436)], [], corner), wall(6000)]
      const from = freeOnWall(walls, 1, [], at(0))!
      expect(unitLayout([walls[0]!, wall(6000, [at(from)])], []).wallWarnings.flat().flat()).toEqual([])
    }
  })

  it('a counter at any angle and place: a new unit and a filled wall never touch it (review)', () => {
    const unit = { widthMm: 1200, depthMm: 450, heightMm: 2100, pillarAfterMm: 0 }
    const clean = (units: { fromLeftMm: number }[], c: ReturnType<typeof counter>) =>
      unitLayout([wall(6000, units.map((u) => ({ ...unit, ...u }))), wall(4000), wall(6000), wall(4000)], [c]).wallWarnings.flat().flat()
    for (let turned = 0; turned < 180; turned += 15) {
      for (let x = 300; x <= 5700; x += 337) {
        for (let y = 350; y <= 900; y += 55) {
          const c = counter(x, y, 1200, 600, { rotationDegrees: turned })
          const walls = [wall(), wall(4000), wall(6000), wall(4000)]
          const from = freeOnWall(walls, 0, [c], unit)
          const filled = fillWall(6000, wallBlocks(walls, 0, [c], unit), 1200, 0)
          expect([turned, x, y, ...(from === null ? [] : clean([{ fromLeftMm: from }], c)), ...clean(filled, c)]).toEqual([turned, x, y])
        }
      }
    }
  })

  it('a hung unit may go above a counter', () => {
    expect(freeOnWall([wall()], 0, [counter(1000, 400, 2000, 500)], at(0, { heightMm: 600, fromFloorMm: 1200 }))).toBe(0)
  })

  it('Fill wall and Copy units leave out only what would hit a counter', () => {
    const near = counter(2600, 600, 600, 600)
    const unit = { widthMm: 900, depthMm: 450, heightMm: 2100, pillarAfterMm: 42 }
    const walls = [wall(3000)]
    const filled = fillWall(3000, wallBlocks(walls, 0, [near], unit), 900, 42)
    expect(filled.map((u) => u.fromLeftMm)).toEqual([0, 942])
    expect(unitLayout([{ ...walls[0]!, units: filled.map((u) => ({ ...u, depthMm: 450 })) }], [near]).wallWarnings.flat().flat()).toEqual([])
    expect(wallBlocks(walls, 0, [{ ...near, yMm: 800 }], unit)).toEqual([]) // 500 mm off the wall
    const units = [0, 942, 1884].map((fromLeftMm) => ({ ...unit, fromLeftMm }))
    expect(copyOnto(3000, [], units, (u) => wallBlocks(walls, 0, [near], u))).toEqual({ fit: units.slice(0, 2), out: units.slice(2) })
  })

  it('a corner tower that would have to stand past a counter is left out, so the units keep their wall (review)', () => {
    const [tower, unit] = [{ depthMm: 600, heightMm: 2100 }, { depthMm: 450, heightMm: 2100 }]
    const fill = (c: ReturnType<typeof counter>) => fillWithTowers(6000, [], 900, 42, 600, wallBlocks([wall()], 0, [c], tower), wallBlocks([wall()], 0, [c], unit))
    // The counter stands 500 mm off the wall: units fit behind it, a 600 mm deep tower does not.
    expect(fill(counter(2700, 800, 5000, 600)).map((u) => [u.fromLeftMm, u.tower])).toEqual([[0, false], [942, false], [1884, false], [2826, false], [3768, false], [5400, true]])
    expect(fill(counter(1600, 800, 3000, 600)).map((u) => [u.fromLeftMm, u.tower])).toEqual([[0, false], [942, false], [1884, false], [2826, false], [3768, false], [5400, true]])
  })

  it('corner towers with a counter by the wall: no unit and no pillar runs into it', () => {
    const blocks = [{ fromLeftMm: 2500, widthMm: 1000 }]
    const units = fillWithTowers(6000, [], 900, 42, 600, blocks, blocks)
    expect(units.map((u) => [u.fromLeftMm, u.pillarAfterMm])).toEqual([[0, 42], [642, 42], [1584, 0], [3500, 42], [4442, 42], [5400, 0]])
  })
})

describe('Dragging on the plan (task E.5)', () => {
  // A 5,000 mm wall, a door at 2,000–3,000, two 1,000 units with 42 mm pillars at 0 and 3,500.
  const door = [{ fromLeftMm: 2000, widthMm: 1000, fromFloorMm: 0, heightMm: 2100 }]
  const row = [{ fromLeftMm: 0, widthMm: 1000, pillarAfterMm: 42 }, { fromLeftMm: 3500, widthMm: 1000, pillarAfterMm: 42 }]

  it('moves in 10 mm steps and is pulled to the next unit, past its pillar', () => {
    expect(slideWallUnit(5000, door, row, 1, 3733, 0)).toBe(3730)
    expect(slideWallUnit(5000, door, row, 1, 3995, 30)).toBe(4000) // wall end (5,000 − 1,000)
    expect(slideWallUnit(5000, [], row, 1, 1060, 30)).toBe(1042) // after unit 1's pillar
    expect(slideWallUnit(5000, [], row, 0, 2440, 30)).toBe(2458) // before unit 2, leaving its own 42 mm pillar
  })

  it('stops at a door or a neighbour instead of covering it, and never runs past the wall', () => {
    expect(slideWallUnit(5000, door, row, 1, 2500, 0)).toBe(3000) // the free spot nearest the finger
    expect(slideWallUnit(5000, door, row, 0, 1500, 0)).toBe(1000) // door edge
    expect(slideWallUnit(5000, door, row, 1, 9000, 0)).toBe(4000)
  })

  it('lets a niche hung above the door slide over it', () => {
    const niche = [{ fromLeftMm: 0, widthMm: 600, pillarAfterMm: 0, fromFloorMm: 2300, heightMm: 500 }]
    expect(slideWallUnit(5000, door, niche, 0, 2200, 0)).toBe(2200)
  })

  it('lets a unit that already overlaps be dragged out', () => {
    const stuck = [{ fromLeftMm: 0, widthMm: 1000, pillarAfterMm: 0 }, { fromLeftMm: 500, widthMm: 1000, pillarAfterMm: 0 }]
    expect(slideWallUnit(5000, [], stuck, 1, 800, 0)).toBe(800)
  })

  it('shows the free mm on each side', () => {
    expect(wallGaps(5000, door, row, 1)).toEqual([500, 500])
    expect(wallGaps(5000, door, row, 0)).toEqual([0, 1000])
  })

  it('measures the gap between shapes and to a wall', () => {
    const a = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]
    const b = a.map((p) => ({ x: p.x + 400, y: p.y + 50 }))
    expect(shapeGap(a, b)).toBe(300)
    expect(shapeGap(a, [{ x: -200, y: -500 }, { x: -200, y: 500 }])).toBe(200)
  })

  it('refuses a free counter on top of another, allows one beside it', () => {
    const counter = { unitTypeId: 1, code: 'C1', name: 'Counter', widthMm: 1000, depthMm: 600, rotationDegrees: 0, fromLeftMm: 0, pillarAfterMm: 0, xMm: 2000, yMm: 2000 }
    const room = [0, 1, 2, 3].map(() => ({ lengthMm: 6000, cornerDegrees: 90, openings: [], units: [] }))
    const { canPlace } = planUnits(room, [counter, { ...counter, code: 'C2', xMm: 4000 }], [{ id: 1, planColour: '#999999' }])
    expect(canPlace(0, { xMm: 3500 })).toBe(false)
    expect(canPlace(0, { xMm: 3000 })).toBe(true) // sides touch
    expect(canPlace(0, { rotationDegrees: 90 })).toBe(true)
  })
})

describe('a free spot for a new free-standing unit (task F.44)', () => {
  const types = [{ id: 1, glass: 'Front' as const }, { id: 2, glass: 'Box' as const }]
  const unit = (more = {}) => ({
    unitTypeId: 2, name: 'Counter', code: 'C1', widthMm: 1200, heightMm: 1000, depthMm: 600, baseHeightMm: 900, glassHeightMm: 100, shelfHeights: [], boardCount: 0,
    pillarAfterMm: 0, fromLeftMm: 0, xMm: 3000, yMm: 3000, rotationDegrees: 0, fromFloorMm: null, placements: [], glass: 'Box' as const, ...more,
  }) as unknown as SceneUnit & { glass: 'Box' }
  const wall = (lengthMm: number, cornerDegrees = 90, units: SceneUnit[] = []) => ({ name: '', lengthMm, heightMm: 3000, cornerDegrees, colourId: null, openings: [], units })
  const room = (t: Parameters<typeof roomWalls>[0], w = 6000, d = 6000) => roomWalls(t, w, d).map((x) => wall(x.lengthMm, x.cornerDegrees))
  const shelf = unit({ unitTypeId: 1, glass: undefined, name: 'Shelf', code: 'S1', heightMm: 2100, depthMm: 450, baseHeightMm: 100 })
  const problems = (walls: ReturnType<typeof room>, freeUnits: SceneUnit[]) =>
    stickOuts({ walls, freeUnits, themeId: null, floorColourId: null, ceilingColourId: null, wallColourId: null, wallThicknessMm: 230 }, types, [])

  it.each(['Rectangle', 'LShape', 'UShape', 'Corridor'] as const)('%s: fills the shop with counters, all inside and clear, then says no room', (template) => {
    const walls = room(template)
    walls[0]!.units = [shelf]
    const { points } = tracePlan(walls)
    const free: SceneUnit[] = []
    for (let spot; (spot = freeSpot(walls, free, unit())) !== null;) {
      free.push(unit({ ...spot }))
      expect(inRoom([...points, points[0]!], { x: spot.xMm, y: spot.yMm })).toBe(true)
    }
    expect(free.length).toBeGreaterThan(5)
    expect(problems(walls, free)).toEqual([])
  })

  it('starts in the exact middle when it is free, and takes a given spot first', () => {
    expect(freeSpot(room('Rectangle'), [], unit())).toEqual({ xMm: 3000, yMm: 3000, rotationDegrees: 0 })
    expect(freeSpot(room('Rectangle'), [], unit(), [{ xMm: 100, yMm: 100, rotationDegrees: 0 }, { xMm: 2000, yMm: 2000, rotationDegrees: 45 }]))
      .toEqual({ xMm: 2000, yMm: 2000, rotationDegrees: 45 })
  })

  it('turns 90° when only that fits, and finds nothing in a room that is too small', () => {
    expect(freeSpot(room('Rectangle', 1000, 4000), [], unit({ xMm: 500, yMm: 2000 }))).toEqual({ xMm: 500, yMm: 2000, rotationDegrees: 90 })
    expect(freeSpot(room('Rectangle', 1000, 1000), [], unit({ xMm: 500, yMm: 500 }))).toBeNull()
  })

  it('stands on the room side while only one or two walls are drawn', () => {
    for (const walls of [[wall(4000)], [wall(4000), wall(3000)]]) {
      const spot = freeSpot(walls, [], unit({ xMm: 4000, yMm: 0 }))!
      expect(inShop(tracePlan(walls), { x: spot.xMm, y: spot.yMm })).toBe(true)
      expect(spot.yMm).toBeGreaterThan(0)
      expect(problems(walls, [unit({ ...spot })])).toEqual([])
    }
  })

  it('keeps both arms of an L-shaped counter clear', () => {
    const ell = unit({ widthMm: 1800, depthMm: 1800, topShape: 'LShape', arm1DepthMm: 600, arm2DepthMm: 600, cornerSide: 'Left' })
    const walls = room('LShape')
    expect(problems(walls, [{ ...ell, ...freeSpot(walls, [], ell)! }])).toEqual([])
  })
})

describe('main unit types (task E.6)', () => {
  const t = (name: string, glass: 'Front' | 'Box' | 'AllRound', glassHeightMm: number, drawerCount = 0) => ({ name, glass, glassHeightMm, drawerCount })
  const six = [t('Shelf showcase', 'Front', 1200), t('Dikko board showcase', 'Front', 1200), t('Niches', 'Front', 1200), t('Front counter', 'Box', 150), t('Drawer unit', 'Box', 0, 3), t('High tower', 'AllRound', 1800)]

  it('shows wall units on a wall and counters free-standing; towers in both', () => {
    expect(wallTypes(six).map((x) => x.name)).toEqual(['Shelf showcase', 'Dikko board showcase', 'Niches', 'High tower'])
    expect(freeTypes(six).map((x) => x.name)).toEqual(['Front counter', 'Drawer unit', 'High tower'])
    expect(six.filter(isDrawerUnit).map((x) => x.name)).toEqual(['Drawer unit'])
  })

  it('puts the drawer unit flush behind the counter, facing the other way', () => {
    expect(behind({ xMm: 3000, yMm: 2000, depthMm: 500, rotationDegrees: 0 }, 500)).toEqual({ xMm: 3000, yMm: 1500, rotationDegrees: 180 })
    expect(behind({ xMm: 3000, yMm: 2000, depthMm: 500, rotationDegrees: 90 }, 500)).toEqual({ xMm: 3500, yMm: 2000, rotationDegrees: 270 })
  })
})
