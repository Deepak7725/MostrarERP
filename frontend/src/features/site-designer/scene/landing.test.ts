import { describe, expect, it } from 'vitest'
import type { UnitTypeOption } from '../siteDesignsApi'
import { judgeOf, stickOuts } from '../stickOut'
import type { GroupHit } from './drag'
import { boxesOf, magnetMm, screenStep, shortReason, startMove, thingMover, unitMover, withUnit, type Landing, type Mover } from './landing'
import type { SceneShop, SceneUnit } from './look'

const bust = { id: 7, lengthMm: 200, widthMm: 150, heightMm: 120 }
const types = [{ id: 1, glass: 'Box', name: 'Counter' }, { id: 2, glass: 'Front', name: 'Showcase' }] as UnitTypeOption[]
// The usual front counter: its deck is 1988 mm across (from -994) and 488 mm deep (from -244).
const unit = (more: object = {}) => ({
  unitTypeId: 1, code: 'C1', name: 'Counter', widthMm: 2000, heightMm: 1050, depthMm: 500, baseHeightMm: 900, glassHeightMm: 150, shelfHeights: [], pillarAfterMm: 0, fromLeftMm: 0,
  xMm: 2500, yMm: 2000, rotationDegrees: 0, boardCount: 0, boardLengthMm: null, boardWidthMm: null, topShape: 'Flat', fromFloorMm: null, placements: [], bases: [], trays: [], ...more,
}) as unknown as SceneUnit
const row = (positions: { x: number; z: number }[] | null, quantity = positions?.length ?? 1, more: object = {}) => ({ id: null, propId: 7, shelf: 0, board: 0, onBase: 0, quantity, positions, bodyColourId: null, metalColourId: null, ...more })
const tray = (more: object = {}) => ({ shelf: 0, onBase: 0, count: 1, padType: 'RingSlot', widthMm: 350, depthMm: 250, heightMm: 40, rows: 4, columns: 5, colourId: null, padColourId: null, fromLeftMm: 0, ...more })
const base = (fromLeftMm: number | null, more: object = {}) => ({ onBase: 0, shelf: 0, shape: 'Rectangle', widthMm: 300, depthMm: 300, heightMm: 50, tiers: 1, stepMm: 40, colourId: null, printBackdropId: null, printOn: 'None', fromLeftMm, ...more })
const wall = (lengthMm: number, units: object[] = [], openings: object[] = []) => ({ name: '', lengthMm, heightMm: 3000, cornerDegrees: 90, colourId: null, openings, units })
const shopOf = (freeUnits: SceneUnit[], first: object = wall(5000)) => ({ walls: [first, wall(4000), wall(5000), wall(4000)], freeUnits, themeId: null, wallThicknessMm: 230 }) as unknown as SceneShop

/** One drag, with what was written at the end. */
const start = (mover: Mover | null) => {
  const put: [number, number, string | null][] = []
  return { move: startMove(mover!, (at, refused) => put.push([at.dx, at.dz, refused])), put }
}
const thing = (u: SceneUnit, hit: Partial<GroupHit>) => {
  const shop = shopOf([u])
  const all = { unit: 'freeUnits.0', rotationY: 0, ...hit } as GroupHit
  const judge = judgeOf(shop, types, [bust])
  const mover = thingMover(u, 'Box', [bust], all, (next) => judge('freeUnits.0', next))
  return { ...start(mover), mover: mover!, refusedAfter: (dx: number, dz: number) => stickOuts(withUnit(shop, 'freeUnits.0', mover!.look({ dx, dz })), types, [bust]) }
}
const whole = (shop: SceneShop, path: GroupHit['unit']) => start(unitMover(shop, types, path, judgeOf(shop, types, [bust])))
const words = (l: Landing) => l.guides.map((g) => g.word)

describe('where a dragged thing lands (task F.52)', () => {
  it('goes with the finger; over red it waits on the last spot that fits, not at the start', () => {
    const { move, put } = thing(unit({ placements: [row([{ x: 0, z: 0 }, { x: 400, z: 0 }])] }), { placement: 0, piece: 0 })
    expect(move.to(-300, 0, 0)).toMatchObject({ dx: -300, dz: 0, why: null, good: { dx: -300, dz: 0 } })
    expect(move.to(300, 0, 0)).toMatchObject({ dx: 300, why: 'Something is in the way', good: { dx: 200, dz: 0 } }) // touching the other one
    move.end()
    expect(put).toEqual([[200, 0, 'Something is in the way']])
  })

  it('may go past a neighbour to a free spot on its other side', () => {
    const { move, put } = thing(unit({ placements: [row([{ x: 0, z: 0 }, { x: 300, z: 0 }])] }), { placement: 0, piece: 0 })
    expect(move.to(300, 0, 0).why).not.toBeNull()
    expect(move.to(600, 0, 0)).toMatchObject({ why: null, good: { dx: 600, dz: 0 } })
    move.end()
    expect(put).toEqual([[600, 0, null]]) // red on the way does not count
  })

  it('off the edge is red, and the green copy slides along the edge with the finger', () => {
    const { move } = thing(unit({ placements: [row([{ x: 0, z: 0 }])] }), { placement: 0, piece: 0 })
    expect(move.to(100, 900, 0)).toMatchObject({ why: 'Off the edge', good: { dx: 100, dz: 170 } })
    expect(move.to(250, 900, 0)).toMatchObject({ why: 'Off the edge', good: { dx: 250, dz: 170 } })
  })

  it('a whole row does not go over other props of the same level, which the check does not see', () => {
    const { move } = thing(unit({ placements: [row([{ x: -500, z: 0 }]), row([{ x: 0, z: 0 }])] }), { placement: 0 })
    expect(move.to(500, 0, 0)).toMatchObject({ why: 'Something is in the way', good: { dx: 300, dz: 0 } })
  })

  it('props that overlap already can be pulled apart, not pushed further together with a third', () => {
    const { move } = thing(unit({ placements: [row([{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: -205, z: 0 }])] }), { placement: 0, piece: 0 })
    expect(move.to(-10, 0, 0).why).toBe('Something is in the way')
    expect(move.to(0, 160, 0).why).toBeNull()
  })

  it('trays: seen packed as they land, red past the left end too', () => {
    const { move, mover } = thing(unit({ trays: [tray({ count: 2, fromLeftMm: null })] }), { tray: 0 })
    expect(move.to(50, 0, 0)).toMatchObject({ why: null })
    expect(mover.look({ dx: 50, dz: 0 }).trays![0]!.fromLeftMm).toBe(372) // spread: 322 from the left end
    expect(move.to(-600, 0, 0)).toMatchObject({ why: 'Off the edge', good: { dx: -320, dz: 0 } })
    expect(move.to(1200, 0, 0).why).toBe('Off the edge')
  })

  it('a base moves left and right only and takes what is on it along; its own load does not hold it', () => {
    const { move, mover } = thing(unit({ bases: [base(500), base(1000)], placements: [row([{ x: -344, z: 0 }], 1, { onBase: 1 })] }), { base: 0 })
    expect(move.to(100, 300, 0)).toMatchObject({ dx: 100, dz: 0, why: null })
    expect(mover.look({ dx: 100, dz: 0 }).placements[0]!.positions).toEqual([{ x: -244, z: 0 }])
    expect(move.to(300, 0, 0)).toMatchObject({ why: 'Something is in the way', good: { dx: 200, dz: 0 } })
    expect(move.to(-900, 0, 0)).toMatchObject({ why: 'Off the edge', good: { dx: -500, dz: 0 } })
  })

  it('a base stops at a tray and at a prop on the deck; a sub-base stays on its base', () => {
    const beside = thing(unit({ bases: [base(500)], trays: [tray()], placements: [row([{ x: 300, z: 0 }])] }), { base: 0 })
    expect(beside.move.to(-200, 0, 0)).toMatchObject({ good: { dx: -150, dz: 0 } })
    expect(beside.move.to(500, 0, 0)).toMatchObject({ good: { dx: 390, dz: 0 } })
    const sub = thing(unit({ bases: [base(500), base(0, { onBase: 1, widthMm: 100 })] }), { base: 1 })
    expect(sub.move.to(400, 0, 0)).toMatchObject({ why: 'Off the edge', good: { dx: 200, dz: 0 } })
  })

  it('green always passes the check made on release', () => {
    const u = unit({ trays: [tray(), tray({ fromLeftMm: 400 })], bases: [base(900, { heightMm: 20 })], placements: [row([{ x: 500, z: 0 }, { x: 750, z: 40 }]), row([{ x: 100, z: 60 }], 1, { onBase: 1 })] })
    for (const hit of [{ tray: 0 }, { base: 0 }, { placement: 0 }, { placement: 0, piece: 1 }]) {
      const { move, refusedAfter } = thing(u, hit)
      for (let dx = -1200; dx <= 1200; dx += 90) for (const dz of [-120, 0, 70]) {
        const at = move.to(dx, dz, 30)
        expect(refusedAfter(at.good.dx, at.good.dz)).toEqual([])
        if (!at.why) expect(refusedAfter(at.dx, at.dz)).toEqual([])
      }
    }
  })
})

describe('guide lines, the gentle snap and the distance (task F.52)', () => {
  it('pulls a prop in line with another one and to the middle, only when near', () => {
    const { move } = thing(unit({ placements: [row([{ x: -400, z: -100 }]), row([{ x: 300, z: 25 }])] }), { placement: 0, piece: 0 })
    expect(move.to(0, 110, 20)).toMatchObject({ dx: 0, dz: 100 }) // z 10 → the middle is nearer than 25
    expect(words(move.to(0, 110, 20))).toEqual(['Middle'])
    expect(move.to(0, 120, 10)).toMatchObject({ dz: 125 })
    expect(words(move.to(0, 120, 10))).toEqual(['In line'])
    expect(move.to(50, 60, 10)).toMatchObject({ dx: 50, dz: 60, guides: [] })
  })

  it('never pulls by more than a quarter of the thing, nor onto a spot that does not fit', () => {
    const small = { ...bust, id: 8, lengthMm: 40, widthMm: 40 }
    const u = unit({ placements: [{ ...row([{ x: -100, z: 100 }]), propId: 8 }] })
    const move = startMove(thingMover(u, 'Box', [small], { unit: 'freeUnits.0', placement: 0, piece: 0, rotationY: 0 }, () => [])!, () => {})
    expect(move.to(80, 0, 30).dx).toBe(80) // 20 from the middle, a quarter of 40 is 10
    expect(move.to(90, 0, 30).dx).toBe(100)
    // The middle is taken by a tray 10 mm further: it stays where the finger is.
    const beside = thing(unit({ trays: [tray({ fromLeftMm: 1100 })], placements: [row([{ x: -400, z: 0 }])] }), { placement: 0, piece: 0 })
    expect(beside.move.to(400, 60, 30)).toMatchObject({ dx: 400, why: null })
  })

  it('tells how far the nearest thing or edge is', () => {
    const { move } = thing(unit({ placements: [row([{ x: 0, z: 0 }, { x: 260, z: 0 }])] }), { placement: 0, piece: 0 })
    expect(move.to(-10, 0, 0).near).toEqual({ mm: 70, to: 'the next one' })
    expect(move.to(-10, -160, 0).near).toEqual({ mm: 9, to: 'the edge' })
  })

  it('the snap is 10 screen px, never under 10 or over 30 mm', () => {
    expect([0.2, 2, 9].map(magnetMm)).toEqual([10, 20, 30])
  })
})

it('measures trays as they are packed there, and a sub-base from the top it stands on, not the niche (task F.52)', () => {
  const trays = thing(unit({ trays: [tray({ count: 4, widthMm: 200, depthMm: 100, fromLeftMm: 900, fromFrontMm: 200 })] }), { tray: 0 })
  const at = trays.move.to(400, 0, 0)
  expect(at.why).toBeNull()
  const moved = trays.mover.look(at)
  const [box] = boxesOf(moved, 'Box', [bust], { unit: 'freeUnits.0', rotationY: 0, tray: 0 })
  expect(box!.x1 - box!.x0).not.toBe(trays.mover.box.x1 - trays.mover.box.x0) // two rows now
  expect(at.near!.mm).toBe(Math.round(Math.min(994 - box!.x1, box!.x0 + 994, 244 - box!.z1, box!.z0 + 244)))

  const niche = unit({ nichesAcross: 3, nichesDown: 2, widthMm: 1800, heightMm: 2000, bases: [base(50, { widthMm: 400, depthMm: 300 }), base(150, { onBase: 1, widthMm: 100, depthMm: 100 })] })
  const sub = thingMover(niche, 'Front', [bust], { unit: 'freeUnits.0', rotationY: 0, base: 1 }, () => [])!
  expect(sub.near({ dx: -140, dz: 0 })).toEqual({ mm: 10, to: 'the edge' })
  expect(sub.marks.filter((m) => m.word === 'Middle')).toHaveLength(1)
})

describe('whole units (task F.52)', () => {
  const S = (code: string, fromLeftMm: number, more: object = {}) => unit({ unitTypeId: 2, code, widthMm: 1000, heightMm: 2100, fromLeftMm, ...more })

  it('a counter: red through a wall, on another unit and outside; green waits on this side', () => {
    const shop = shopOf([unit({ widthMm: 1500 }), unit({ code: 'C2', widthMm: 1500, yMm: 3000 })])
    const { move } = whole(shop, 'freeUnits.0')
    expect(move.to(0, 700, 0)).toMatchObject({ why: 'Another unit is there', good: { dx: 0, dz: 500 } })
    expect(move.to(0, 0, 0).why).toBeNull()
    expect(move.to(1900, 0, 0)).toMatchObject({ why: 'Goes through a wall', good: { dx: 1750, dz: 0 } })
    expect(move.to(7000, 0, 0)).toMatchObject({ why: 'Outside the shop', good: { dx: 1750, dz: 0 } })
  })

  it('a counter lines up with another one and with the middle of the room', () => {
    const { move } = whole(shopOf([unit({ widthMm: 1000, xMm: 1000, yMm: 1000 }), unit({ code: 'C2', widthMm: 1000, xMm: 1620, yMm: 3000 })]), 'freeUnits.0')
    const line = move.to(600, 0, 30)
    expect([line.dx, words(line)]).toEqual([620, ['In line']])
    expect(move.to(1490, 980, 30)).toMatchObject({ dx: 1500, dz: 1000 })
    expect(words(move.to(1490, 980, 30))).toEqual(['Middle', 'Middle'])
    expect(move.to(-400, 0, 0).near).toEqual({ mm: 100, to: 'the wall' })
  })

  it('a wall unit slides along its wall: ends, doors, pillars and other units', () => {
    const first = wall(5000, [S('S1', 0), S('S2', 2000, { pillarAfterMm: 50 })], [{ type: 'Door', name: 'Door', fromLeftMm: 4200, widthMm: 800, fromFloorMm: 0, heightMm: 2100 }])
    const { move, put } = whole(shopOf([], first), 'walls.0.units.0')
    expect(move.to(500, 300, 0)).toMatchObject({ dx: 500, dz: 0, why: null, near: { mm: 500, to: 'the end of the wall' } })
    expect(move.to(1300, 0, 0)).toMatchObject({ why: 'Another unit is there', good: { dx: 1000 } })
    expect(move.to(3040, 0, 20)).toMatchObject({ dx: 3050, why: null }) // past the pillar
    expect(move.to(3130, 0, 20)).toMatchObject({ dx: 3125 })
    expect(words(move.to(3130, 0, 20))).toEqual(['Middle']) // between the pillar and the door
    expect(move.to(3500, 0, 0)).toMatchObject({ why: 'Covers Door', good: { dx: 3200 } })
    expect(move.to(-200, 0, 0)).toMatchObject({ why: 'Past the end of the wall', good: { dx: 0 } })
    move.end()
    expect(put).toEqual([[0, 0, 'Past the end of the wall']])
  })

  it('stops at a counter in the corner, which only the whole check sees', () => {
    const shop = shopOf([unit({ widthMm: 1000, xMm: 4000, yMm: 700 })], wall(5000, [S('S1', 0)]))
    const { move } = whole(shop, 'walls.0.units.0')
    expect(move.to(3000, 0, 0)).toMatchObject({ why: 'Another unit is there', good: { dx: 2500 } })
  })
})

describe('the arrows (task F.52)', () => {
  it('10 mm a step from where it fits; a refused step says why and stays', () => {
    const { move, put } = thing(unit({ placements: [row([{ x: 0, z: 0 }, { x: 220, z: 0 }])] }), { placement: 0, piece: 0 })
    expect(move.by(10, 0)).toMatchObject({ dx: 10, why: null })
    expect(move.by(10, 0)).toMatchObject({ dx: 20, why: null })
    expect(move.by(10, 0)).toMatchObject({ dx: 30, why: 'Something is in the way', good: { dx: 20, dz: 0 } })
    move.end()
    expect(put).toEqual([[20, 0, 'Something is in the way']])
  })

  it('left and right are as seen on the screen, for a turned unit and from behind too', () => {
    const seen = (right: { x: number; z: number }, rotationY = 0, across = false) => (['left', 'right', 'away', 'near'] as const).map((w) => Object.values(screenStep(w, right, rotationY, across)))
    expect(seen({ x: 1, z: 0 })).toEqual([[-10, 0], [10, 0], [0, -10], [0, 10]])
    expect(seen({ x: -1, z: 0.2 })).toEqual([[10, 0], [-10, 0], [0, 10], [0, -10]]) // from behind
    expect(seen({ x: 0, z: -1 }, Math.PI / 2)).toEqual([[-10, 0], [10, 0], [0, -10], [0, 10]]) // a unit turned 90°, seen from its front
    expect(seen({ x: 0.2, z: -1 }, 0)).toEqual([[0, 10], [0, -10], [-10, 0], [10, 0]]) // from its side
    expect(seen({ x: -0.2, z: 1 }, 0, true).slice(0, 2)).toEqual([[10, 0], [-10, 0]]) // along a wall: only left and right
  })
})

describe('words and boxes (task F.52)', () => {
  it('every reason is short', () => {
    expect(shortReason(['A · C1: Trays 1 and Base 2 overlap: move one (From left, the margins or the elevation).'])).toBe('Something is in the way')
    expect(shortReason(['C1: Trays 1 crosses a niche divider: fit it inside one opening.'])).toBe('Crosses a divider')
    expect(shortReason(['C1: Some props stand off Deck.'])).toBe('Off the edge')
    expect(shortReason(['C1: Something new.'])).toBe('It does not fit here')
  })

  it('the box round a prop, its row, a tray group, a base and the unit, from the floor up', () => {
    const u = unit({ placements: [row([{ x: 0, z: 0 }, { x: 400, z: 0 }])], trays: [tray()], bases: [base(500)] })
    const box = (hit: Partial<GroupHit>) => boxesOf(u, 'Box', [bust], { unit: 'freeUnits.0', rotationY: 0, ...hit })
    expect(box({ placement: 0, piece: 1 })).toEqual([{ x0: 300, x1: 500, z0: -75, z1: 75, y0: 902, y1: 1022 }])
    expect(box({ placement: 0 })).toMatchObject([{ x0: -100, x1: 500 }])
    expect(box({ tray: 0 })).toMatchObject([{ x0: -994, x1: -644, y0: 902, y1: 942 }])
    expect(box({ base: 0 })).toMatchObject([{ x0: -494, x1: -194, y1: 952 }])
    expect(box({})).toEqual([{ x0: -1000, x1: 1000, z0: -250, z1: 250, y0: 0, y1: 1050 }])
    expect(box({ tray: 4 })).toEqual([])
  })
})

describe('a design that opens with a problem (task F.52)', () => {
  it('past the wall: never further past it', () => {
    const { move } = whole(shopOf([], wall(5000, [unit({ code: 'S1', widthMm: 1000, fromLeftMm: 4100 })])), 'walls.0.units.0')
    expect(move.to(3000, 0, 0)).toMatchObject({ why: 'Past the end of the wall', good: { dx: 0 } })
    expect(move.to(-50, 0, 0)).toMatchObject({ why: null, near: { mm: 0 } }) // a step back is fine
  })

  it('on one thing: not onto another', () => {
    const s = (code: string, fromLeftMm: number) => unit({ code, widthMm: 1000, fromLeftMm })
    expect(whole(shopOf([], wall(8000, [s('S1', 0), s('S2', 900), s('S3', 4000)])), 'walls.0.units.0').move.to(4300, 0, 0).why).toBe('Another unit is there')
    const c = (code: string, xMm: number, yMm: number) => unit({ code, widthMm: 1000, xMm, yMm })
    const { move } = whole(shopOf([c('C1', 1000, 1000), c('C2', 1300, 1000), c('C3', 3500, 3000)]), 'freeUnits.0')
    expect(move.to(2300, 2000, 0).why).toBe('Another unit is there')
    expect(move.to(100, 0, 0).why).toBeNull() // still on the first one: it can be pulled apart
    const trays = thing(unit({ bases: [base(0), base(900)], trays: [tray({ fromLeftMm: 200 })] }), { tray: 0 })
    expect(trays.move.to(700, 0, 0).why).toBe('Something is in the way')
    expect(trays.move.to(20, 0, 0).why).toBeNull()
  })
})

it('spread trays not moved yet are shown as they stand; a row is measured from its props (task F.52)', () => {
  const spread = unit({ trays: [tray({ count: 2, widthMm: 140, depthMm: 120, fromLeftMm: null })] })
  expect(thing(spread, { tray: 0 }).mover.look({ dx: 0, dz: 0 })).toBe(spread)
  const gap = thing(unit({ placements: [row([{ x: -600, z: 0 }, { x: 600, z: 0 }]), row([{ x: 0, z: 0 }])] }), { placement: 0 })
  expect(gap.mover.near({ dx: -10, dz: 0 })).toEqual({ mm: 169, to: 'the edge' })
})

// A small copy of the tester's random run: whatever is dragged wherever, where it lands passes the check, and green does too.
it('random shops: green and the landing spot always pass the final check (task F.52)', () => {
  let seed = 7
  const pick = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n }
  for (let k = 0; k < 60; k++) {
    const things = {
      bases: [base(pick(400), { widthMm: 200 + pick(300) }), base(900 + pick(300)), base(pick(60), { onBase: 1, widthMm: 80, depthMm: 80, heightMm: 20 })],
      trays: [tray({ count: 1 + pick(3), widthMm: 150, depthMm: 100, fromLeftMm: 1300 + pick(200), fromFrontMm: pick(50) })],
      placements: [row([{ x: 700, z: -150 }, { x: 900, z: -150 }]), row([{ x: -100, z: 150 }])],
    }
    const u = unit({ code: 'C1', rotationDegrees: pick(24) * 15, ...things })
    const at = (n: number, fromLeftMm: number) => unit({ unitTypeId: 2, code: `S${n}`, heightMm: 2100, widthMm: 600 + pick(300), fromLeftMm, pillarAfterMm: pick(2) * 50 })
    const shop = shopOf([u, unit({ code: 'C2', widthMm: 800, xMm: 1200, yMm: 3300 })], wall(5000, [at(1, 0), at(2, 1000), at(3, 2200 + pick(500))], [{ type: 'Door', name: 'Door', fromLeftMm: 4000, widthMm: 900, heightMm: 2100, sillMm: 0 }]))
    const judge = judgeOf(shop, types, [bust])
    const had = stickOuts(shop, types, [bust]).length
    const hit = { unit: 'freeUnits.0', rotationY: 0, ...[{ base: pick(3) }, { tray: 0 }, { placement: 0 }, { placement: pick(2), piece: 0 }][pick(4)] } as GroupHit
    const path = (['freeUnits.0', 'walls.0.units.1', 'freeUnits.1'] as const)[pick(3)]!
    const movers: [Mover, GroupHit['unit']][] = [[thingMover(u, 'Box', [bust], hit, (next) => judge('freeUnits.0', next))!, 'freeUnits.0'], [unitMover(shop, types, path, judge)!, path]]
    for (const [mover, where] of movers) {
      const { move } = start(mover)
      const problems = (dx: number, dz: number) => stickOuts(withUnit(shop, where, mover.look({ dx, dz })), types, [bust]).length
      for (let n = 0; n < 12; n++) {
        const l = move.to(pick(3000) - 1500, pick(1200) - 600, 10 + pick(20))
        expect(problems(l.good.dx, l.good.dz)).toBeLessThanOrEqual(had)
        if (!l.why) expect(problems(l.dx, l.dz)).toBeLessThanOrEqual(had)
        if (l.near) expect(l.near.mm).toBeGreaterThanOrEqual(0)
      }
    }
  }
}, 20_000)
