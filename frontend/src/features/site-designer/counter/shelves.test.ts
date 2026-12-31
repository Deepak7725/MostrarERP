import { describe, expect, it } from 'vitest'
import type { UnitValues } from '../siteDesignSchema'
import { countTrays } from '../scene/trays'
import { addBase, addLike, addTray, BY_HAND, dropBase, dropProp, dropTray, onBaseCount, singleTrays, sizeBase } from './arrange'
import { crossing, type Crossing } from './counterDrag'
import { lostText, nameOf, plainNames, thingsOn, turnText } from './names'
import { addShelf, clearShelf, copyShelf, evenShelves, fullDepth, gapOf, groundsOf, groundShelf, levelName, lift, lookOf, moveShelf, onShelf, peopleText, problems, put, removeShelf, roomOf, sceneOf, setLook, setShelfDepth, setSize, shelvesOf, withLook } from './shelves'
import { baseType, box, boxEnv, bust, neck, ring, trayType, wall, wallEnv as env } from './testUnit'

const like = (propId: number, bodyColourId: number | null = null) => ({ propId, bodyColourId, metalColourId: null })
const colours = { colourId: null, padColourId: null }
const add = (u: UnitValues, shelf: number, propId: number, n = 1): UnitValues => {
  let now = u
  for (let i = 0; i < n; i++) {
    const next = addLike(now, env, shelf, like(propId))
    if (!next.unit) throw new Error(next.why)
    now = next.unit
  }
  return now
}
/** A shelf with something of everything: a base with rings on it, necks beside it, a tray and a look. */
const full = (u: UnitValues, shelf: number) => {
  const based = addBase(add(u, shelf, neck.id, 2), env, shelf, { ...baseType, widthMm: 300 }, 7).unit!
  const rings = addLike(based, env, shelf, like(ring.id, 9), based.bases.length - 1).unit!
  return withLook(addTray(rings, env, shelf, trayType, colours).unit!, shelf, { backPanel: 'Arch', backColourId: 4 })
}
const things = (u: UnitValues, shelf: number) => {
  const { bases, trays, placements } = onShelf(u, shelf)
  return { bases: bases.length, trays: trays.reduce((n, t) => n + t.count, 0), props: placements.reduce((n, p) => n + p.quantity, 0) }
}

describe('shelves in and out', () => {
  it('+ keeps even gaps even; everything stays on its own shelf', () => {
    const one = addShelf(wall(), env)
    expect(one).toMatchObject({ shelf: 1 })
    expect(shelvesOf(one.unit!)).toEqual([600])
    const two = addShelf(one.unit!, env).unit!
    expect(shelvesOf(two)).toEqual([400, 800])
  })

  it('uneven: the new one goes in the middle of the tallest gap, and every number above it moves up', () => {
    const u = full(full(wall(250, 1000), 0), 1)
    const before = [0, 1].map((s) => things(u, s))
    const next = addShelf({ ...withLook(u, 2, { lit: true }) }, env)
    expect(next.shelf).toBe(2)
    expect(shelvesOf(next.unit!)).toEqual([250, 630, 1000])
    expect([0, 1].map((s) => things(next.unit!, s))).toEqual(before)
    expect(lookOf(next.unit!, 3).lit).toBe(true)
    expect(lookOf(next.unit!, 2)).toMatchObject({ backPanel: 'None', lit: null })
  })

  it('a shelf taken out from the middle: placements, bases with their things, trays and looks all keep their shelf', () => {
    const u = full(full(withLook(wall(300, 600, 900), 1, { lit: true }), 0), 3)
    const { unit, left } = removeShelf(u, env, 1, 'remove')
    expect(left).toEqual([])
    expect(shelvesOf(unit)).toEqual([600, 900])
    expect(things(unit, 2)).toEqual(things(u, 3))
    expect(things(unit, 0)).toEqual(things(u, 0))
    expect(lookOf(unit, 2)).toMatchObject({ backPanel: 'Arch', backColourId: 4 })
    expect(unit.shelfLooks!.some((l) => l.lit)).toBe(false)
    const rings = unit.placements.filter((p) => p.propId === ring.id)
    expect(rings.map((p) => groundShelf(p, unit.bases)).sort()).toEqual([0, 2])
  })

  it('its things go down, as many as fit; or with it', () => {
    const u = add(add(wall(450, 900), 1, bust.id, 3), 0, bust.id, 2)
    const down = removeShelf(u, env, 1, 'down')
    expect(down.left).toEqual([])
    expect(things(down.unit, 0).props).toBe(5)
    expect(things(removeShelf(u, env, 1, 'remove').unit, 0).props).toBe(2)
  })

  it('even gaps are refused with the reason when something is too tall for them', () => {
    const u = add(wall(200, 400), 2, bust.id)
    expect(shelvesOf(evenShelves(wall(200, 400), env).unit!)).toEqual([400, 800])
    const tight = add(wall(200, 400, 600, 800 - 20), 4, bust.id)
    expect(evenShelves(u, env).unit && shelvesOf(evenShelves(u, env).unit!)).toEqual([400, 800])
    expect(evenShelves(tight, env).why).toMatch(/Too tall/)
  })

  it('a front counter with 15 cm of glass still takes no tall bust, and says so', () => {
    expect(roomOf(box(), boxEnv)).toBe(148)
    const { why } = addLike(box(), boxEnv, 0, like(bust.id))
    expect(peopleText(why!, box(), boxEnv, 'cm')).toBe('Too tall: 38 cm, room for 14.8 cm')
    expect(levelName(0, 1, 'Box')).toBe('Glass top')
  })
})

describe('sizes stop at the last one that fits', () => {
  it('a shelf over busts goes no lower than they are tall, never past its neighbour', () => {
    const u = add(wall(500, 900), 0, bust.id, 2)
    const low = moveShelf(u, env, 1, 200)
    expect(low.value).toBe(390)
    expect(peopleText(low.why!, u, env, 'cm')).toMatch(/^Bust needs 38 cm\. There is .* on Shelf 1\.$/)
    expect(moveShelf(u, env, 1, 2000)).toMatchObject({ value: 840 })
    const gap = gapOf(u, env, 0)!
    expect(gap.value).toBe(Math.round(groundsOf(u, env)[0]!.clear)) // the number in the picture
    const less = gap.set(gap.value - 80)
    expect(less).toMatchObject({ value: gap.value - 80, why: null })
    expect(Math.round(groundsOf(less.unit, env)[0]!.clear)).toBe(less.value)
    const top = gapOf(u, env, 2)!
    expect(shelvesOf(top.set(top.value + 100).unit)).toEqual([500, 800])
  })

  it('narrower: the props close up first, then it stops', () => {
    const u = add(wall(600), 0, bust.id, 5)
    const s = setSize(u, env, 'widthMm', 1200)
    expect(s).toMatchObject({ value: 1200, why: null })
    expect(problems(u, s.unit, env)).toEqual([])
    const least = setSize(u, env, 'widthMm', 300)
    expect(least.value).toBeGreaterThan(300)
    expect(least.why).not.toBeNull()
    expect(problems(u, least.unit, env)).toEqual([])
  })

  it('higher: the glass follows and even shelves stay even', () => {
    const { unit } = setSize(wall(400, 800), env, 'heightMm', 2525)
    expect(unit.glassHeightMm).toBe(1500)
    expect(shelvesOf(unit)).toEqual([500, 1000])
    expect(setSize(wall(400, 800), env, 'baseHeightMm', 450).unit.glassHeightMm).toBe(1500)
  })

  it('the glass stays: a base pushed up comes down again', () => {
    for (const [u, e] of [[wall(), env], [box(), boxEnv]] as const) {
      const up = setSize(u, e, 'baseHeightMm', 9999)
      expect(up.unit.glassHeightMm).toBe(100)
      expect(setSize(up.unit, e, 'baseHeightMm', u.baseHeightMm).unit).toEqual(u)
      expect(setSize(u, e, 'heightMm', 0).unit.glassHeightMm).toBe(100)
    }
  })

  it('full depth is the real one, can be chosen again, and follows the counter', () => {
    const u = wall(600)
    const deep = (x: UnitValues) => { const l = groundsOf(x, env)[1]!; return l.z1 - l.z0 }
    expect(fullDepth(u, env, 1)).toBe(Math.floor(deep(u)))
    const near = setShelfDepth(setShelfDepth(u, env, 1, 300).unit, env, 1, fullDepth(u, env, 1) - 6)
    expect(near).toMatchObject({ value: fullDepth(u, env, 1), why: null, unit: { shelfLooks: [] } })
    const wider = setSize(near.unit, env, 'depthMm', 900).unit
    expect(deep(wider)).toBe(deep(u) + 300)
    expect(deep(setShelfDepth(u, env, 1, fullDepth(u, env, 1) - 20).unit)).toBeLessThan(deep(u)) // every step before it does something
  })

  it('shelf depth is kept as a look of that shelf; the full depth is none', () => {
    const s = setShelfDepth(wall(600), env, 1, 300)
    expect(lookOf(s.unit, 1).depthMm).toBe(300)
    expect(setShelfDepth(s.unit, env, 1, 9999).unit.shelfLooks).toEqual([])
  })
})

describe('one shelf onto others', () => {
  it('bases keep their things and numbers, colours and look go along, ids do not', () => {
    const u = full(wall(450, 900), 1)
    const saved = { ...u, bases: u.bases.map((b, i) => ({ ...b, id: 100 + i })) }
    const { unit, left } = copyShelf(saved, env, 1, [0, 2])
    expect(left).toEqual([])
    for (const s of [0, 1, 2]) expect(things(unit, s)).toEqual(things(u, 1))
    expect(unit.bases.map((b) => b.id)).toEqual([100, null, null])
    expect(unit.placements.filter((p) => p.propId === ring.id).map((p) => p.onBase).sort()).toEqual([1, 2, 3])
    expect(unit.placements.filter((p) => p.propId === ring.id).every((p) => p.bodyColourId === 9)).toBe(true)
    expect(lookOf(unit, 2)).toMatchObject({ backPanel: 'Arch', backColourId: 4 })
    expect(problems(u, unit, env)).toEqual([])
  })

  it('what does not fit is counted and left out', () => {
    const u = add(add(wall(200), 1, bust.id, 3), 1, ring.id, 2)
    const { unit, left } = copyShelf(u, env, 1, [0])
    expect(left).toEqual([{ shelf: 0, things: [{ kind: 'prop', id: bust.id, n: 3 }] }])
    expect(things(unit, 0).props).toBe(2)
  })

  it('a base with only trays, put beside the same one, leaves nothing out', () => {
    const based = addBase(wall(600), env, 0, { ...baseType, widthMm: 400 }, null).unit!
    const left = { ...based, bases: [{ ...based.bases[0]!, fromLeftMm: 0 }] }
    const u = addTray(left, env, 0, trayType, colours, 0).unit!
    expect(u.trays[0]!.onBase).toBe(1)
    const twice = put(u, env, 0, lift(u, 0, 0))
    expect(twice.left).toEqual([])
    expect(things(twice.unit, 0)).toEqual({ bases: 2, trays: 2, props: 0 })
  })

  it('emptying a shelf leaves the others alone', () => {
    const u = full(full(wall(600), 0), 1)
    const next = clearShelf(u, 0)
    expect(things(next, 0)).toEqual({ bases: 0, trays: 0, props: 0 })
    expect(things(next, 1)).toEqual(things(u, 1))
    expect(problems(u, next, env)).toEqual([])
  })
})

describe('tidy shelves', () => {
  it('props are balanced left and right, tall ones behind', () => {
    const u = add(add(wall(600), 0, bust.id, 3), 0, ring.id, 4)
    const [busts, rings] = [bust, ring].map((p) => u.placements.find((x) => x.propId === p.id)!.positions!)
    for (const row of [busts!, rings!]) expect(Math.abs(row.reduce((s, q) => s + q.x, 0))).toBeLessThanOrEqual(row.length)
    expect(Math.max(...busts!.map((q) => q.z))).toBeLessThan(Math.min(...rings!.map((q) => q.z)))
    expect(dropProp(u, env, 0).placements.find((x) => x.propId === bust.id)!.positions!.reduce((s, q) => s + q.x, 0)).toBe(0)
  })

  it('fills up, then says there is no room', () => {
    let u = wall(600)
    let n = 0
    for (let r = addLike(u, env, 0, like(bust.id)); r.unit && n < 200; r = addLike(u, env, 0, like(bust.id))) { u = r.unit; n++ }
    expect(n).toBeGreaterThanOrEqual(21) // 7 across, 3 deep
    expect(addLike(u, env, 0, like(bust.id)).why).toBe('No room left')
    expect(problems(wall(600), u, env)).toEqual([])
  })

  it('what was moved by hand stays when one more is added', () => {
    const u = add(wall(600), 0, bust.id, 2)
    const moved = { ...u, placements: u.placements.map((p) => ({ ...p, positions: [{ x: -600, z: 150 }, p.positions![1]!] })) }
    expect(addLike(moved, env, 0, like(bust.id)).unit!.placements[0]!.positions).toEqual(expect.arrayContaining([{ x: -600, z: 150 }]))
  })

  it('a base stands under the props there; taking it away puts them back on the shelf', () => {
    const u = addBase(add(wall(600), 0, bust.id, 1), env, 0, { ...baseType, widthMm: 1200 }, null)
    expect(u.up).toBe(1)
    expect(onBaseCount(u.unit!, 0)).toBe(1)
    expect(dropBase(u.unit!, env, 0, 'remove').unit).toMatchObject({ bases: [], placements: [] })
    const down = dropBase(u.unit!, env, 0, 'down')
    expect(down.left).toEqual([])
    expect(things(down.unit, 0)).toEqual({ bases: 0, trays: 0, props: 1 })
  })

  it('a base grows until it touches the end of the shelf', () => {
    const u = addBase(wall(600), env, 1, baseType, null).unit!
    const s = sizeBase(u, env, 0, 'widthMm', 5000)
    expect(s.value).toBeGreaterThan(1400)
    expect(s.value).toBeLessThanOrEqual(groundsOf(u, env)[1]!.x1 * 2)
  })

  it('trays lie in front round the middle, tall props behind them round the middle, low ones beside them as mirrors', () => {
    const middle = (u: UnitValues, id: number) => { const at = u.placements.find((p) => p.propId === id)!.positions!; return at.reduce((n, q) => n + q.x, 0) / at.length }
    let u = add(wall(600), 0, bust.id, 3)
    const other = { ...trayType, id: 7, widthMm: 180 }
    for (const t of [trayType, trayType, other]) {
      u = addTray(u, env, 0, t, colours).unit!
      const [l, wide] = [groundsOf(u, env)[0]!, u.trays.reduce((n, x) => n + x.count * x.widthMm, 0) + 20 * (u.trays.length - 1)]
      expect(Math.abs(u.trays[0]!.fromLeftMm! + wide / 2 - (l.x1 - l.x0) / 2)).toBeLessThanOrEqual(1)
      expect(Math.abs(middle(u, bust.id))).toBeLessThanOrEqual(1)
    }
    u = add(u, 0, ring.id, 2)
    expect(Math.abs(middle(u, ring.id))).toBeLessThanOrEqual(1)
    const [busts, rings] = [bust, ring].map((p) => u.placements.find((x) => x.propId === p.id)!.positions!)
    expect(Math.min(...rings!.map((q) => q.z))).toBeGreaterThan(Math.max(...busts!.map((q) => q.z)))
    const wider = setSize(u, env, 'widthMm', 1800).unit
    expect(wider.trays[0]!.fromLeftMm! - u.trays[0]!.fromLeftMm!).toBeCloseTo((1800 - 1490) / 2, -1)
  })

  it('what was dragged stays when trays come, and dragged trays stay when one more comes', () => {
    const u = add(wall(600), 0, bust.id, 2)
    const mine = [{ x: -600, z: -150 }, { x: 610, z: -140 }]
    const moved = { ...u, placements: u.placements.map((p) => ({ ...p, positions: mine })) }
    const one = addTray(moved, env, 0, trayType, colours).unit!
    expect(one.placements[0]!.positions).toEqual(mine)
    const dragged = { ...one, trays: [{ ...one.trays[0]!, fromLeftMm: 100 }] }
    expect(addTray(dragged, env, 0, trayType, colours).unit!.trays).toMatchObject([{ count: 1, fromLeftMm: 100 }, { count: 1 }])
  })

  it('each tray is one of its own, in one row at the front; props step back for them', () => {
    const u = add(wall(600), 0, bust.id, 4)
    const two = addTray(addTray(u, env, 0, trayType, colours).unit!, env, 0, trayType, colours).unit!
    expect(two.trays.map((t) => [t.count, t.fromFrontMm])).toEqual([[1, 0], [1, 0]])
    expect(things(two, 0).props).toBe(4)
    expect(problems(u, two, env)).toEqual([])
  })
})

it('a standing panel and the scene get the looks', () => {
  const { unit } = setLook(wall(600), env, 1, { backPanel: 'Fluted' })
  expect(sceneOf(unit!).shelfLooks).toMatchObject([{ shelf: 1, backPanel: 'Fluted' }])
})

it('the checks speak of Shelf 1 for the bottom', () => {
  expect(peopleText('Too tall for Shelf 1: 550 mm, room for 480 mm.', wall(500), env, 'cm')).toBe('Too tall for Shelf 2: 55 cm, room for 48 cm.')
  expect(peopleText('The bases need 900 mm across; the deck has 800 mm.', wall(500), env, 'cm')).toBe('The bases need 90 cm across; Shelf 1 has 80 cm.')
})

describe('things on a base (what everyone tries first)', () => {
  const based = () => addBase(wall(600), env, 0, baseType, null).unit! // 600 × 300, in the middle of Shelf 1
  const hit = (placement: number, piece = 0) => ({ unit: 'freeUnits.0' as const, placement, piece, rotationY: 0 })

  it('dropped with its middle over the base it stands on it; dragged off, on the shelf', () => {
    const u = addLike(based(), env, 0, like(bust.id)).unit! // beside the base or in front: on the shelf
    expect(u.placements).toMatchObject([{ onBase: 0 }])
    const on = crossing(u, env, hit(0), { x: 40, z: 5 }, 30) as Crossing
    expect(on.unit.placements).toMatchObject([{ propId: bust.id, onBase: 1, quantity: 1 }])
    expect(on.spot).toEqual({ x: 40, z: 6 }) // near the middle front to back it goes there
    expect(on.look.placements[0]).toMatchObject({ onBase: 1, positions: [on.spot] }) // the see-through copy keeps its number
    expect(problems(u, on.unit, env)).toEqual([])
    expect(crossing(on.unit, env, on.hit, { x: 100, z: 0 })).toBeNull() // still on it
    const off = crossing(on.unit, env, on.hit, { x: -550, z: 0 }) as Crossing
    expect(off.unit.placements).toMatchObject([{ onBase: 0, positions: [{ x: -550, z: 0 }] }])
  })

  it('one of three moves, the others stay; a taken spot gives the nearest free one', () => {
    const u = add(based(), 0, neck.id, 3)
    const first = crossing(u, env, hit(0, 1), { x: 0, z: 0 }) as Crossing
    expect(first.unit.placements.map((p) => [p.onBase, p.quantity])).toEqual([[0, 2], [1, 1]])
    expect(first.unit.placements[0]!.positions).toEqual(u.placements[0]!.positions!.filter((_, i) => i !== 1))
    const second = crossing(first.unit, env, hit(0, 0), { x: 0, z: 0 }) as Crossing
    expect(second.unit.placements.find((p) => p.onBase === 1)!.quantity).toBe(2)
    expect(problems(u, second.unit, env)).toEqual([])
  })

  it('too big for the base: said, never put on the shelf instead', () => {
    const u = addBase(wall(600), env, 0, { ...baseType, widthMm: 100, depthMm: 100 }, null).unit!
    expect(addLike(u, env, 0, like(bust.id), 0)).toEqual({ why: 'Too big for this base' })
    expect(addTray(u, env, 0, trayType, colours, 0)).toEqual({ why: 'Too big for this base' })
    const on = addLike(u, env, 0, like(bust.id)).unit!
    expect(crossing(on, env, hit(0), { x: 0, z: 0 })).toEqual({ why: 'Too big for this base' })
  })

  it('a tray goes on and off a base like a prop', () => {
    const u = addTray(based(), env, 0, trayType, colours).unit!
    const on = crossing(u, env, { unit: 'freeUnits.0', tray: 0, rotationY: 0 }, { x: 0, z: 0 }) as Crossing
    expect(on.unit.trays).toMatchObject([{ onBase: 1, fromLeftMm: 175 }])
  })
})

describe('trays one by one', () => {
  it('the middle one goes alone, and the rest close up; the quotation still counts them as one line', () => {
    let u = wall(600)
    for (let i = 0; i < 3; i++) u = addTray(u, env, 0, trayType, colours).unit!
    expect(countTrays(sceneOf(u).trays!)).toMatchObject([{ count: 3 }])
    const two = dropTray(u, env, 1)
    expect(two.trays).toHaveLength(2)
    expect(two.trays[1]!.fromLeftMm! - two.trays[0]!.fromLeftMm!).toBe(trayType.widthMm + 20)
  })

  it('a counter saved with two in one row opens with two, where they stood', () => {
    const one = addTray(wall(600), env, 0, trayType, colours).unit!
    const saved = { ...one, trays: [{ ...one.trays[0]!, id: 9, count: 2, fromLeftMm: 100, fromFrontMm: 30 }] }
    expect(singleTrays(saved, env).trays).toMatchObject([{ id: 9, count: 1, fromLeftMm: 100, fromFrontMm: 30 }, { id: null, count: 1, fromLeftMm: 350, fromFrontMm: 30 }])
    expect(singleTrays(one, env)).toBe(one)
  })
})

describe('what was placed by hand', () => {
  /** Busts wall to wall but for gaps too small for one more. */
  const loose = () => {
    const u = add(wall(600), 0, bust.id, 5)
    return { ...u, placements: [{ ...u.placements[0]!, positions: [-580, -290, 0, 290, 580].map((x) => ({ x, z: 0 })) }] }
  }

  it('never moves for a new thing: refused with the reason when nothing fits', () => {
    const [u, big] = [loose(), { ...env, props: [{ ...bust, id: 8, lengthMm: 200, widthMm: 300 }, ...env.props] }]
    expect(addLike(u, big, 0, like(8))).toEqual({ why: BY_HAND })
    expect(addBase(u, env, 0, baseType, null)).toMatchObject({ why: BY_HAND })
    const more = addLike(u, env, 0, like(ring.id)).unit!
    expect(more.placements[0]!.positions).toEqual(u.placements[0]!.positions)
  })

  it('narrower: it closes up in the same order, then the least width is said', () => {
    const u = loose()
    const s = setSize(u, env, 'widthMm', 1200)
    expect(s).toMatchObject({ value: 1200, why: null })
    const xs = s.unit.placements[0]!.positions!.map((q) => q.x)
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
    expect(problems(u, s.unit, env)).toEqual([])
    const least = setSize(u, env, 'widthMm', 800)
    expect(peopleText(least.why!, u, env, 'mm')).toBe(`Shelf 1 is too full for 800 mm. The least is ${least.value.toLocaleString('en-IN')} mm. Take something away.`)
    expect(peopleText(least.why!, u, env, 'cm')).toContain('80 cm')
  })

  it('narrower: a bust on a base stays on it, and wider again nothing runs into anything', () => {
    const two = addBase(addBase(wall(600), env, 0, { ...baseType, widthMm: 300 }, null).unit!, env, 0, { ...baseType, widthMm: 300 }, null).unit!
    const on = addLike(two, env, 0, like(ring.id), 1).unit!
    const moved = { ...on, bases: on.bases.map((b, i) => ({ ...b, fromLeftMm: i ? 1100 : 0 })) }
    const far = { ...moved, placements: moved.placements.map((p) => ({ ...p, positions: [{ x: 500, z: 10 }] })) }
    for (const mm of [1000, 2000]) {
      const s = setSize(far, env, 'widthMm', mm)
      expect(s).toMatchObject({ value: mm, why: null })
      expect(s.unit.placements).toMatchObject([{ onBase: 2 }])
      expect(problems(far, s.unit, env)).toEqual([])
    }
  })
})

describe('names', () => {
  it('bases are counted per shelf, and one alone has no number, also in the messages of the checks', () => {
    const small = { ...baseType, widthMm: 300 }
    const one = addBase(addBase(wall(600), env, 0, small, null).unit!, env, 0, small, null).unit!
    const u = addBase(one, env, 1, small, null).unit!
    const called = (base: number) => nameOf({ unit: 'freeUnits.0', rotationY: 0, base }, u, library, 'mm')
    expect([called(0), called(1), called(2)]).toEqual(['Base 1 · Low base', 'Base 2 · Low base', 'Low base'])
    expect(plainNames('Base 1 and base 3 overlap.', u, library, 'mm')).toBe('Base 1 · Low base and Low base overlap.')
  })
  it('a turn is said as it is seen from the front', () => {
    expect([0, 15, 180, 345].map(turnText)).toEqual(['Straight', '15° left', '180°', '15° right'])
  })
  const library = { colours: [], themes: [], backdrops: [], props: env.props, baseTypes: [baseType], trayTypes: [trayType] }
  it('says what was lost, and lists a shelf from left to right', () => {
    const left = [{ kind: 'tray' as const, id: 6, n: 1 }, { kind: 'tray' as const, id: 6, n: 1 }]
    expect(lostText(left, library, 'mm')).toBe('2 × Ring tray did not fit and were removed.')
    expect(lostText([], library, 'mm')).toBeUndefined()
    const u = add(addBase(wall(600), env, 0, baseType, null).unit!, 0, bust.id, 2)
    expect(thingsOn(u, env, library, 0, 'mm').map((t) => t.name)).toEqual(['Bust · Std (1)', 'Low base', 'Bust · Std (2)'])
    expect(thingsOn(u, env, library, 1, 'mm')).toEqual([])
  })
})
