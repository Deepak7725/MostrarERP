import { act, renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesignProp } from '../../design-library/designLibraryApi'
import type { GroupHit } from '../scene/drag'
import type { SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { useNoStickOut } from '../stickOut'
import { useGroupDrag } from './useGroupDrag'

const toast = vi.fn()
vi.mock('../../../shared/ui', () => ({ useToast: () => toast }))

const bust = { id: 7, productName: 'Bust', variantLabel: '20 cm', lengthMm: 200, widthMm: 150, heightMm: 120 } as DesignProp
const row = (quantity: number) => ({ id: 5, propId: 7, shelf: 0, board: 0, onBase: 0, quantity, positions: null, bodyColourId: null, metalColourId: null })
const counter = { unitTypeId: 1, widthMm: 2000, heightMm: 1050, depthMm: 500, baseHeightMm: 900, glassHeightMm: 150, shelfHeights: '', boardCount: 0, bases: [], trays: [], placements: [row(3)] }

describe('removing in 3D (task F.25)', () => {
  beforeEach(() => toast.mockClear())
  const setup = (more: object = {}) => {
    const { result } = renderHook(() => {
      const form = useForm<SiteDesignValues>({ defaultValues: { walls: [], freeUnits: [{ ...counter, ...more }] } as unknown as SiteDesignValues })
      return { form, drag: useGroupDrag(form, [{ id: 1, glass: 'Box' }] as UnitTypeOption[], [bust], () => true) }
    })
    const list = () => result.current.form.getValues('freeUnits.0.placements')
    const remove = (piece?: number) => act(() => result.current.drag.onRemove({ unit: 'freeUnits.0', placement: 0, piece, rotationY: 0 }))
    const removeHit = (hit: Partial<GroupHit>, one?: boolean) => act(() => result.current.drag.onRemove({ unit: 'freeUnits.0', rotationY: 0, ...hit }, one))
    const undo = (call: number) => act(() => toast.mock.calls[call]![0].action.onClick())
    return { form: () => result.current.form, list, remove, removeHit, undo }
  }

  it('removes one prop, the others stay where they stand; Undo gives the even row back', () => {
    const { list, remove, undo } = setup()
    remove(1)
    expect(list()).toMatchObject([{ quantity: 2 }])
    expect(list()[0]!.positions).toHaveLength(2)
    expect(toast.mock.calls[0]![0].title).toBe('Bust · 20 cm removed')
    undo(0)
    expect(list()).toMatchObject([{ quantity: 3, positions: null }])
  })

  it('removes the whole row and puts it back', () => {
    const { list, remove, undo } = setup()
    remove()
    expect(list()).toEqual([])
    undo(0)
    expect(list()).toMatchObject([{ quantity: 3, positions: null }])
  })

  it('removes a base on a shelf with what is on it, the deck base stays; Undo gives it back on its shelf (task F.36)', () => {
    const base = (onBase: number, widthMm: number, shelf = 0) => ({ onBase, shelf, shape: 'Rectangle', widthMm, depthMm: 200, heightMm: 40, tiers: 1, stepMm: 20, fromLeftMm: null })
    const { form, removeHit, undo } = setup({
      glassHeightMm: 1000, heightMm: 2000, shelfHeights: '400, 800', bases: [base(0, 600, 2), base(1, 200), base(0, 400)],
      trays: [{ shelf: 0, onBase: 1, count: 1, widthMm: 200, depthMm: 150, heightMm: 30 }], placements: [{ ...row(1), onBase: 2 }, { ...row(2), onBase: 3 }],
    })
    const before = structuredClone(form().getValues('freeUnits.0'))
    removeHit({ base: 0 })
    const left = form().getValues('freeUnits.0')
    expect(left.bases).toMatchObject([{ onBase: 0, shelf: 0, widthMm: 400, fromLeftMm: null }]) // the deck is not touched
    expect([left.trays, left.placements]).toMatchObject([[], [{ onBase: 1, quantity: 2 }]])
    undo(0)
    expect(form().getValues('freeUnits.0')).toEqual(before)
  })

  it('removes a base with everything on it, also from a full deck; the other base stays where it stood', () => {
    const base = (onBase: number, widthMm: number) => ({ onBase, shape: 'Rectangle', widthMm, depthMm: 200, heightMm: 40, tiers: 1, stepMm: 20, fromLeftMm: null })
    const { form, removeHit, undo } = setup({
      bases: [base(0, 600), base(1, 200), base(0, 400)], trays: [{ shelf: 0, onBase: 1, count: 1, widthMm: 200, depthMm: 150, heightMm: 30 }],
      placements: [{ ...row(1), onBase: 2 }, { ...row(2), onBase: 3 }],
    })
    const before = structuredClone(form().getValues('freeUnits.0'))
    removeHit({ base: 0 })
    const left = form().getValues('freeUnits.0')
    expect(left.bases).toMatchObject([{ onBase: 0, widthMm: 400, fromLeftMm: 1259 }]) // (1988 - 1000) / 3 gaps: where it stood when spread, not spread again
    expect(left.trays).toEqual([])
    expect(left.placements).toMatchObject([{ onBase: 1, quantity: 2 }])
    expect(toast.mock.calls[0]![0]).toMatchObject({ title: 'Base 1 removed', description: 'With everything on it.' })
    act(() => form().setValue('freeUnits.0.bases.0.heightMm', 60)) // changed since: Undo keeps it and adds the base back
    undo(0)
    const back = form().getValues('freeUnits.0')
    expect(back.bases).toMatchObject([{ widthMm: 400, heightMm: 60 }, { onBase: 0, widthMm: 600 }, { onBase: 2, widthMm: 200 }])
    expect(back.trays).toMatchObject([{ onBase: 2 }])
    expect(back.placements).toMatchObject([{ onBase: 1 }, { onBase: 3 }])
    expect(before.bases).toHaveLength(3)
  })

  it('removes one tray of a group, or the group', () => {
    const { form, removeHit, undo } = setup({ trays: [{ shelf: 0, onBase: 0, count: 3, widthMm: 300, depthMm: 200, heightMm: 30 }] })
    const trays = () => form().getValues('freeUnits.0.trays')
    removeHit({ tray: 0 }, true)
    expect(trays()).toMatchObject([{ count: 2 }])
    undo(0)
    expect(trays()).toMatchObject([{ count: 3 }])
    removeHit({ tray: 0 })
    expect(trays()).toEqual([])
    undo(1)
    expect(trays()).toMatchObject([{ count: 3 }])
  })

  it('an older Undo puts back only its own prop', () => {
    const { list, remove, undo } = setup()
    remove(0)
    remove(0)
    undo(0)
    expect(list()).toMatchObject([{ quantity: 2 }])
    undo(1)
    expect(list()).toMatchObject([{ quantity: 3 }])
    expect(new Set(list()[0]!.positions!.map((q) => q.x)).size).toBe(3)
  })
})

describe('up and down a level in 3D (task F.37)', () => {
  beforeEach(() => toast.mockClear())
  const case3 = { ...counter, glassHeightMm: 1100, heightMm: 2000, shelfHeights: '400, 800' }
  const setup = (more: object = {}) => {
    const { result } = renderHook(() => {
      const form = useForm<SiteDesignValues>({ defaultValues: { walls: [], freeUnits: [{ ...case3, ...more }] } as unknown as SiteDesignValues })
      return { form, drag: useGroupDrag(form, [{ id: 1, glass: 'Box' }] as UnitTypeOption[], [bust], () => true) }
    })
    const now = () => result.current.form.getValues('freeUnits.0')
    const followed: GroupHit[] = []
    const level = (hit: Partial<GroupHit>, way: 1 | -1) => act(() => result.current.drag.onLevel({ unit: 'freeUnits.0', rotationY: 0, ...hit }, way, (to) => followed.push(to)))
    const undo = (call: number) => act(() => toast.mock.calls[call]![0].action.onClick())
    return { form: () => result.current.form, drag: () => result.current.drag, now, level, undo, followed }
  }
  const count = (u: { placements: { quantity: number }[] }) => u.placements.reduce((n, p) => n + p.quantity, 0)

  it('takes one prop up twice; the Undos step back exactly', () => {
    const { now, level, undo, followed } = setup()
    const start = structuredClone(now())
    level({ placement: 0, piece: 0 }, 1)
    expect(now().placements).toMatchObject([{ shelf: 0, quantity: 2 }, { shelf: 1, quantity: 1 }])
    const mid = structuredClone(now())
    level(followed[0]!, 1)
    expect(now().placements).toMatchObject([{ shelf: 0, quantity: 2 }, { shelf: 2, quantity: 1 }])
    expect(toast.mock.calls[1]![0].title).toBe('Bust · 20 cm moved to Shelf 2')
    undo(1)
    expect(now()).toEqual(mid)
    undo(0)
    expect(now()).toEqual(start)
    expect(followed.at(-1)).toMatchObject({ placement: 0, piece: 0 })
  })

  it('Undo brings back only that prop when other things changed since', () => {
    const { form, now, level, undo } = setup({ placements: [row(3), { ...row(1), id: 6, shelf: 1 }] })
    level({ placement: 0, piece: 1 }, 1)
    expect(now().placements).toMatchObject([{ quantity: 2 }, { quantity: 2 }])
    act(() => form().setValue('freeUnits.0.trays', [{ shelf: 2, onBase: 0, count: 1, widthMm: 300, depthMm: 200, heightMm: 30 }] as never))
    undo(0)
    expect(now().placements).toMatchObject([{ shelf: 0, quantity: 3 }, { shelf: 1, quantity: 1 }])
    expect(now().trays).toHaveLength(1)
  })

  it('Undo never puts a prop into another that took its place', () => {
    const { form, now, level, undo } = setup({ placements: [row(1)] })
    level({ placement: 0 }, 1)
    act(() => form().setValue('freeUnits.0.placements', [...now().placements, { ...row(1), id: 9, bodyColourId: 3 }] as never))
    undo(0)
    expect(now().placements).toMatchObject([{ shelf: 1 }, { shelf: 0 }])
    expect(toast.mock.lastCall![0].title).toBe('Bust · 20 cm row not put back')
  })

  it('an old drag Undo leaves a row alone that lost a prop to another level', () => {
    const { drag, now, level, undo } = setup({ placements: [{ ...row(3), positions: [{ x: -400, z: 0 }, { x: 0, z: 0 }, { x: 400, z: 0 }] }] })
    const hit = { unit: 'freeUnits.0', rotationY: 0, placement: 0, piece: 0 } as const
    act(() => { const move = drag().begin(hit)!; move.to(50, 0, 0); move.end() })
    level(hit, 1)
    undo(0)
    expect(now().placements[0]).toMatchObject({ quantity: 2 })
    expect(now().placements[0]!.positions).toHaveLength(2)
    expect(toast.mock.lastCall![0]).toMatchObject({ tone: 'error', description: 'It has changed since.' })
    expect(count(now())).toBe(3)
  })

  it('takes a base up with what is on it; Undo after a new prop keeps that prop', () => {
    const base = (onBase: number, widthMm: number) => ({ onBase, shelf: 0, shape: 'Rectangle', widthMm, depthMm: 300, heightMm: 40, tiers: 1, stepMm: 20, fromLeftMm: null })
    const { form, now, level, undo } = setup({ bases: [base(0, 600), base(0, 400)], placements: [{ ...row(1), onBase: 1, positions: [{ x: -330, z: 0 }] }] })
    const start = structuredClone(now())
    level({ base: 0 }, 1)
    expect(now().bases.map((b) => b.shelf)).toEqual([1, 0])
    expect(toast.mock.lastCall![0]).toMatchObject({ title: 'Base 1 moved to Shelf 1', description: 'With everything on it.' })
    act(() => form().setValue('freeUnits.0.placements.0.bodyColourId', 4))
    undo(0)
    expect(now().bases).toEqual(start.bases)
    expect(now().placements).toEqual([{ ...start.placements[0], bodyColourId: 4 }])
  })

  it('moves trays and their Undo; says why when there is nowhere to go', () => {
    const { now, level, undo } = setup({ placements: [], trays: [{ shelf: 0, onBase: 0, count: 3, widthMm: 300, depthMm: 200, heightMm: 30, fromLeftMm: 100, fromFrontMm: 20 }] })
    level({ tray: 0 }, 1)
    expect(now().trays[0]).toMatchObject({ shelf: 1, count: 3 })
    undo(0)
    expect(now().trays[0]).toMatchObject({ shelf: 0, fromLeftMm: 100, fromFrontMm: 20 })
    level({ tray: 0 }, -1)
    expect(toast.mock.lastCall![0]).toMatchObject({ title: 'Trays 1 not moved', description: 'There is no lower level for it.' })
  })

  it('review: Undo never puts a thing on a shelf that is gone', () => {
    const { form, now, level, undo } = setup({ placements: [{ ...row(1), shelf: 2 }] })
    level({ placement: 0 }, -1)
    act(() => form().setValue('freeUnits.0.shelfHeights', '400'))
    undo(0)
    expect(now().placements[0]).toMatchObject({ shelf: 1 })
    expect(toast.mock.lastCall![0].title).toBe('Bust · 20 cm row not put back')
  })

  it('review: Undo still works after a save, whatever order the saved fields come in', () => {
    const { form, now, level, undo } = setup({ placements: [row(1), { ...row(1), id: null, shelf: 2 }] })
    level({ placement: 0 }, 1)
    const saved = now().placements.map((p, i) => ({ gapMm: null, ...Object.fromEntries(Object.entries(p).reverse()), id: 50 + i }))
    act(() => form().setValue('freeUnits.0.placements', saved as never))
    undo(0)
    expect(now().placements).toMatchObject([{ id: 50, shelf: 0 }, { id: 51, shelf: 2 }])
  })

  it('review: tells which thing moved, so an Undo never takes the choice from another one', () => {
    const calls: [GroupHit, GroupHit][] = []
    const { drag, undo } = setup({ placements: [row(3), { ...row(1), id: 6, shelf: 1 }] })
    act(() => drag().onLevel({ unit: 'freeUnits.0', rotationY: 0, placement: 0, piece: 0 }, 1, (to, from) => calls.push([to, from])))
    undo(0)
    expect(calls.map((c) => c.map((h) => [h.placement, h.piece]))).toEqual([[[1, 1], [0, 0]], [[0, 0], [1, 1]]])
  })

  it('review: Undo of trays keeps a price typed since; a new sub-base without a shelf is the same after a save', () => {
    const sub = (more: object) => ({ onBase: 1, shape: 'Rectangle', widthMm: 100, depthMm: 100, heightMm: 40, tiers: 1, stepMm: 20, fromLeftMm: 0, ...more })
    const main = { onBase: 0, shelf: 0, shape: 'Rectangle', widthMm: 900, depthMm: 400, heightMm: 40, tiers: 1, stepMm: 20, fromLeftMm: null }
    const { form, now, level, undo } = setup({ placements: [], bases: [main, sub({})], trays: [{ shelf: 0, onBase: 1, count: 1, widthMm: 300, depthMm: 200, heightMm: 30, rate: 250, fromLeftMm: 500 }] })
    level({ tray: 0 }, 1)
    expect(now().trays[0]).toMatchObject({ shelf: 1, onBase: 0 })
    act(() => { form().setValue('freeUnits.0.trays.0.rate', 300); form().setValue('freeUnits.0.bases', [main, sub({ shelf: 0 })] as never) })
    undo(0)
    expect(now().trays[0]).toMatchObject({ shelf: 0, onBase: 1, fromLeftMm: 500, rate: 300 })
  })
})

describe('see where it lands (task F.52)', () => {
  beforeEach(() => toast.mockClear())
  const setup = (more: object = {}, inform = () => {}) => {
    const { result } = renderHook(() => {
      const form = useForm<SiteDesignValues>({ defaultValues: { walls: [], freeUnits: [{ ...counter, code: 'C1', ...more }] } as unknown as SiteDesignValues })
      const types = [{ id: 1, glass: 'Box' }] as UnitTypeOption[]
      const { check } = useNoStickOut(form, types, [bust])
      return { form, drag: useGroupDrag(form, types, [bust], (o) => { inform(); return check(o) }) }
    })
    return { form: () => result.current.form, begin: (hit: Partial<GroupHit>) => result.current.drag.begin({ unit: 'freeUnits.0', rotationY: 0, ...hit }), now: () => result.current.form.getValues('freeUnits.0') }
  }
  const undo = () => act(() => toast.mock.lastCall![0].action.onClick())

  it('writes and checks the design once, on release; one Undo gives the even row back', () => {
    const checks = vi.fn()
    const { begin, now } = setup({}, checks)
    const start = structuredClone(now())
    const move = begin({ placement: 0, piece: 0 })!
    checks.mockClear()
    for (let dx = 0; dx <= 300; dx += 10) move.to(dx, 20, 10)
    expect(now()).toEqual(start)
    expect(checks).not.toHaveBeenCalled()
    act(() => move.end())
    expect(checks).toHaveBeenCalledTimes(1)
    expect(now().placements[0]!.positions![0]).toEqual({ x: -363, z: 20 })
    expect(toast).toHaveBeenCalledTimes(1)
    undo()
    expect(now()).toEqual(start)
  })

  it('a base takes its props along; trays land packed; the Undos put them back', () => {
    const base = { onBase: 0, shelf: 0, shape: 'Rectangle', widthMm: 400, depthMm: 200, heightMm: 20, tiers: 1, stepMm: 20, fromLeftMm: 100 }
    const { begin, now } = setup({ bases: [base], trays: [{ shelf: 0, onBase: 0, count: 2, widthMm: 200, depthMm: 150, heightMm: 30, fromLeftMm: 800, fromFrontMm: null }], placements: [{ ...row(1), onBase: 1, positions: [{ x: -694, z: 0 }] }] })
    const start = structuredClone(now())
    act(() => { const move = begin({ base: 0 })!; move.to(50, 0, 0); move.end() })
    expect(now()).toMatchObject({ bases: [{ fromLeftMm: 150 }], placements: [{ positions: [{ x: -644, z: 0 }] }] })
    undo()
    act(() => { const move = begin({ tray: 0 })!; move.by(10, 0); move.by(10, 0); move.end() })
    expect(now().trays).toMatchObject([{ fromLeftMm: 820 }])
    undo()
    expect(now()).toEqual(start)
  })

  it('says why when it did not move, and leaves alone what changed meanwhile', () => {
    const { form, begin, now } = setup({ placements: [{ ...row(2), positions: [{ x: 0, z: 0 }, { x: 200, z: 0 }] }] })
    act(() => { const move = begin({ placement: 0, piece: 0 })!; move.by(10, 0); move.end() })
    expect(toast.mock.lastCall![0]).toMatchObject({ title: 'Bust · 20 cm not moved', description: 'Something is in the way.' })
    const move = begin({ placement: 0, piece: 0 })!
    act(() => { move.to(-100, 0, 0); form().setValue('freeUnits.0.placements', [row(3)] as never); move.end() })
    expect(now().placements).toMatchObject([{ quantity: 3, positions: null }])
    expect(toast.mock.lastCall![0].description).toBe('It has changed since.')
  })

  it('an arrow that cannot go further leaves the Undo of the tap before', () => {
    const { begin } = setup()
    act(() => { const move = begin({ placement: 0, piece: 1 })!; move.by(10, 0); move.end() })
    act(() => { const move = begin({ placement: 0, piece: 1 })!; move.by(9000, 0); move.end() })
    const [moved, refused] = toast.mock.calls.map(([t]) => t)
    expect(moved.instead).toBeTruthy()
    expect(refused).toMatchObject({ tone: 'error' })
    expect(refused.instead).toBeUndefined()
  })

  it('an L counter and a Dikko row do not move, as before', () => {
    const l = setup({ topShape: 'LShape', arm1DepthMm: 500, arm2DepthMm: 500, depthMm: 1500 })
    expect(l.begin({ placement: 0 })).toBeNull()
  })
})
