import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { counterMotion, type Placed } from './motion'
import { drop, easeSizes, FOV, matchThings, stageColours, stageView, type Thing } from './stage'

const thing = (x: number, y = 1, kind = 'bust', level = 1): Thing => ({ kind, level, x, y, z: 0 })

describe('matchThings', () => {
  it('sees one new piece in a row, whatever its number', () => {
    expect(matchThings([thing(0), thing(1)], [thing(0.5), thing(0), thing(1)])).toEqual({ from: [null, 0, 1], gone: [] })
  })
  it('keeps everything when a shelf is put in between (levels renumbered)', () => {
    const before = [thing(0, 1, 'bust', 1), thing(0, 2, 'bust', 2)]
    expect(matchThings(before, [thing(0, 1, 'bust', 1), thing(0, 2, 'bust', 3)])).toEqual({ from: [0, 1], gone: [] })
  })
  it('goes along with its shelf when that moves', () => {
    expect(matchThings([thing(0, 1), thing(0, 2)], [thing(0, 1), thing(0, 2.3)]).from).toEqual([0, 1])
  })
  it('spreads a row anew instead of dropping it again', () => {
    expect(matchThings([thing(-0.2), thing(0.2)], [thing(-0.3), thing(0), thing(0.3)])).toEqual({ from: [0, null, 1], gone: [] })
  })
  it('says which are gone, and never makes one prop into another', () => {
    expect(matchThings([thing(0), thing(1)], [thing(0), thing(1, 1, 'tray')])).toEqual({ from: [0, null], gone: [1] })
  })
})

it('eases sizes and arrives', () => {
  let now = [1000, 500]
  const to = [1500, 500]
  let steps = 0
  while (now !== to && steps++ < 60) now = easeSizes(now, to, 1 / 60)
  expect(now).toBe(to)
  expect(steps).toBeGreaterThan(10)
  expect(steps).toBeLessThan(35)
  expect(easeSizes([1, 2], [1, 2, 3], 0.01)).toEqual([1, 2, 3]) // another number of shelves: at once
})

it('drops in from above, a little over its size, and ends exactly in place', () => {
  expect(drop(0).scale).toBe(0)
  expect(Math.max(...Array.from({ length: 50 }, (_, i) => drop(i / 50).scale))).toBeGreaterThan(1.02)
  expect(drop(1)).toEqual({ lift: 0, scale: 1 })
})

it('fits the whole box in a phone and in a wide screen', () => {
  const box = { x0: -745, x1: 745, y0: 0, y1: 2225, z0: -300, z1: 300 }
  for (const aspect of [0.5, 1, 2.4]) {
    const v = stageView(box, aspect, { yaw: 0.2, pitch: 0.3 }, 0.9, 0.8)
    const camera = new PerspectiveCamera(FOV, aspect, 0.05, 100)
    camera.position.set(...v.position)
    camera.lookAt(...v.target)
    camera.updateMatrixWorld()
    const on = [box.x0, box.x1].flatMap((x) => [box.y0, box.y1].flatMap((y) => [box.z0, box.z1].map((z) => new Vector3(x, y, z).divideScalar(1000).project(camera))))
    const [w, h] = [Math.max(...on.map((p) => Math.abs(p.x))), Math.max(...on.map((p) => Math.abs(p.y)))]
    expect(w).toBeLessThan(0.901)
    expect(h).toBeLessThan(0.801)
    expect(Math.max(w / 0.9, h / 0.8)).toBeGreaterThan(0.98)
  }
})

it('keeps the stage dark for every counter colour', () => {
  for (const hex of ['#FFFFFF', '#8A5A33', '#FF0000', '#1F2F5C', '#000000'])
    for (const c of stageColours(hex)) expect(Number(/, ([\d.]+)%\)$/.exec(c)![1])).toBeLessThanOrEqual(33)
})

describe('counterMotion', () => {
  const placed = (placement: number, x: number): Placed => ({ ...thing(x), hit: { unit: 'freeUnits.0', placement, piece: 0, rotationY: 0 } })
  it('moves only what is new, then rests; nothing at all with less motion', () => {
    const wake = vi.fn()
    const m = counterMotion(wake)
    m.change([placed(0, 0)], [placed(0, 0), placed(1, 0.4)], false)
    expect(m.motion.moving()).toBe(true)
    m.tick(10_000)
    m.change([placed(0, 0), placed(1, 0.4)], [placed(0, 0)], false) // undone at once: no ghost of it stays
    expect(m.motion.moving()).toBe(false)
    m.setCalm(true)
    expect(m.change([placed(0, 0)], [placed(1, 5)], false)).toEqual([])
    expect(m.motion.moving()).toBe(false)
  })
})
