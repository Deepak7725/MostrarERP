import { act, renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteDesignValues } from './siteDesignSchema'
import type { UnitTypeOption } from './siteDesignsApi'
import { useNoStickOut } from './stickOut'
import { useUnitMoves } from './useUnitMoves'

const toast = vi.fn()
vi.mock('../../shared/ui', () => ({ useToast: () => toast }))

// A 5 × 4 m room with a 1500 × 500 counter in the middle, another beside it, and two showcases on the first wall.
const unit = (code: string, more: object) => ({ id: 1, unitTypeId: 1, code, name: 'Counter', widthMm: 1500, depthMm: 500, heightMm: 1000, baseHeightMm: 900, glassHeightMm: 100, shelfHeights: '', pillarAfterMm: 0, fromLeftMm: 0, xMm: 0, yMm: 0, rotationDegrees: 0, boardCount: 0, onWall: false, fromFloorMm: null, topShape: 'Flat', placements: [], bases: [], trays: [{ id: 9, count: 1, widthMm: 200, depthMm: 200, heightMm: 30, shelf: 0, onBase: 0, rows: 1, columns: 1, padType: 'Ring', standing: false, fromLeftMm: 0, fromFrontMm: null }], ...more })
const wall = (lengthMm: number, units: object[] = []) => ({ id: null, name: '', lengthMm, heightMm: 3000, cornerDegrees: 90, openings: [], units })
const values = () => ({
  walls: [wall(5000, [unit('S1', { fromLeftMm: 0, widthMm: 1000 }), unit('S2', { fromLeftMm: 2000, widthMm: 1000 })]), wall(4000), wall(5000), wall(4000)],
  freeUnits: [unit('C1', { xMm: 2500, yMm: 2000 }), unit('C2', { xMm: 2500, yMm: 3000 })],
}) as unknown as SiteDesignValues

describe('moving units in 3D (task F.30)', () => {
  beforeEach(() => toast.mockClear())
  const setup = () => {
    const { result } = renderHook(() => {
      const form = useForm<SiteDesignValues>({ defaultValues: values() })
      return { form, moves: useUnitMoves(form, [{ id: 1, glass: 'Box', name: 'Counter' }] as UnitTypeOption[], [], () => true).in3d }
    })
    return { get: () => result.current.form.getValues(), moves: () => result.current.moves, undo: () => act(() => toast.mock.lastCall![0].action.onClick()) }
  }
  const drag = (moves: ReturnType<ReturnType<typeof setup>['moves']>, path: 'freeUnits.0' | 'freeUnits.1' | 'walls.0.units.0', dx: number, dy: number) =>
    act(() => { moves.start(path); moves.moveBy(path, dx, dy); moves.end(path) })

  it('slides a counter over the floor; Undo puts it back', () => {
    const { get, moves, undo } = setup()
    drag(moves(), 'freeUnits.0', 300, -200)
    expect(get().freeUnits[0]).toMatchObject({ xMm: 2800, yMm: 1800 })
    undo()
    expect(get().freeUnits[0]).toMatchObject({ xMm: 2500, yMm: 2000 })
  })

  it('stops a counter against the next one and against a wall', () => {
    const { get, moves } = setup()
    drag(moves(), 'freeUnits.0', 0, 700)
    expect(get().freeUnits[0]!.yMm).toBe(2500)
    drag(moves(), 'freeUnits.0', 3000, 0)
    expect(get().freeUnits[0]!.xMm).toBeGreaterThan(4200)
    expect(get().freeUnits[0]!.xMm).toBeLessThanOrEqual(4250)
  })

  it('stops against the wall however far the finger goes, and never jumps over it (task F.32)', () => {
    for (const dx of [3000, 7000, -7000]) {
      const { get, moves } = setup()
      drag(moves(), 'freeUnits.0', dx, 0)
      expect(Math.abs(get().freeUnits[0]!.xMm - 2500)).toBeGreaterThan(1700)
      expect(Math.abs(get().freeUnits[0]!.xMm - 2500)).toBeLessThanOrEqual(1750)
    }
  })

  it('Undo finds its own unit after one before it was removed, and does nothing when it is gone (task F.32)', () => {
    const { get, moves } = setup()
    drag(moves(), 'freeUnits.1', 300, 0)
    const undoMove = toast.mock.lastCall![0].action.onClick
    act(() => moves().remove('freeUnits.0'))
    act(() => undoMove())
    expect(get().freeUnits).toHaveLength(1)
    expect(get().freeUnits[0]).toMatchObject({ code: 'C2', xMm: 2500 })
    act(() => moves().remove('freeUnits.0'))
    act(() => undoMove())
    expect(get().freeUnits).toHaveLength(0)
  })

  it('a pinch puts the unit back where the drag began (task F.32)', () => {
    const { get, moves } = setup()
    act(() => { moves().start('freeUnits.0'); moves().moveBy('freeUnits.0', 300, 0); moves().cancel('freeUnits.0') })
    expect(get().freeUnits[0]!.xMm).toBe(2500)
    expect(toast).not.toHaveBeenCalled()
  })

  it('moves a wall unit along its wall only, up to the next unit', () => {
    const { get, moves } = setup()
    drag(moves(), 'walls.0.units.0', 5000, 400)
    expect(get().walls[0]!.units[0]!.fromLeftMm).toBe(4000)
    drag(moves(), 'walls.0.units.0', -5000, 0)
    expect(get().walls[0]!.units[0]!.fromLeftMm).toBe(0)
  })

  it('turns a counter only where there is room, copies it without saved ids, and removes it with Undo', () => {
    const { get, moves, undo } = setup()
    drag(moves(), 'freeUnits.0', 0, 300)
    act(() => moves().turnBy('freeUnits.0', 90))
    expect(get().freeUnits[0]!.rotationDegrees).toBe(0) // 1500 long: it would run into C2
    expect(toast.mock.lastCall![0].title).toBe('C1 not turned')
    let copy: unknown = null
    act(() => { copy = moves().duplicate('freeUnits.0') })
    expect(copy).toMatchObject({ unit: 'freeUnits.1' })
    expect(get().freeUnits[1]).toMatchObject({ id: null, trays: [{ id: null }] })
    act(() => moves().remove('freeUnits.0'))
    expect(get().freeUnits).toHaveLength(2)
    undo()
    expect(get().freeUnits[0]!.code).toBe('C1')
  })
})

describe('up and down a wall (task F.37)', () => {
  beforeEach(() => toast.mockClear())
  const setup = (units: object[], heightMm = 3000) => {
    const { result } = renderHook(() => {
      const form = useForm<SiteDesignValues>({ defaultValues: { ...values(), walls: [{ ...wall(5000, units), heightMm }, wall(4000), wall(5000), wall(4000)] } as unknown as SiteDesignValues })
      const types = [{ id: 1, glass: 'Front', name: 'Showcase' }] as UnitTypeOption[]
      const { check } = useNoStickOut(form, types, [])
      return { form, moves: useUnitMoves(form, types, [], check).in3d }
    })
    const at = () => { const { onWall, fromFloorMm } = result.current.form.getValues('walls.0.units.0'); return [onWall, fromFloorMm] }
    /** One press that makes up to `steps` steps, as the arrow does: it ends when refused. */
    const hold = (by: number, steps = 1) => act(() => {
      const m = result.current.moves
      m.liftStart('walls.0.units.0')
      for (let n = 0; n < steps && m.lift('walls.0.units.0', by); n++) { /* held */ }
      m.liftEnd()
    })
    return { form: () => result.current.form, moves: () => result.current.moves, at, hold, undo: (call: number) => act(() => toast.mock.calls[call]![0].action.onClick()) }
  }

  it('leaves the floor, and stands on it again at 0', () => {
    const { at, hold } = setup([unit('S1', { fromFloorMm: 900 })]) // an old number its box still keeps
    hold(10)
    expect(at()).toEqual([true, 10])
    hold(-10, 5)
    expect(at()).toEqual([false, null])
    expect(toast.mock.lastCall![0].title).toBe('S1 stands on the floor')
    hold(-10)
    expect(toast.mock.lastCall![0]).toMatchObject({ title: 'S1 not moved', description: 'It stands on the floor.' })
  })

  it('stops exactly at the wall top; one hold is one Undo; an older drag Undo leaves the height', () => {
    const { form, moves, at, hold, undo } = setup([unit('S1', {})], 2743)
    act(() => { moves().start('walls.0.units.0'); moves().moveBy('walls.0.units.0', 500, 0); moves().end('walls.0.units.0') })
    hold(10, 1000)
    expect(at()).toEqual([true, 1743])
    expect(toast).toHaveBeenCalledTimes(2)
    undo(0)
    expect(form().getValues('walls.0.units.0.fromLeftMm')).toBe(0)
    expect(at()).toEqual([true, 1743])
    undo(1)
    expect(at()).toEqual([false, null])
  })

  it('two Undos tapped oldest first: the unit stays where the first one put it', () => {
    const { at, hold, undo } = setup([unit('S1', {})])
    hold(10)
    hold(10)
    undo(0)
    expect(at()).toEqual([false, null])
    undo(1)
    expect(at()).toEqual([false, null])
    expect(toast.mock.lastCall![0].title).toBe('S1 was already put back')
    hold(10) // a new step has its own Undo
    expect(at()).toEqual([true, 10])
    undo(3)
    expect(at()).toEqual([false, null])
  })

  it('never goes higher when it is above the wall already, but comes down', () => {
    const { at, hold } = setup([unit('S1', { onWall: true, fromFloorMm: 2500 })])
    hold(10)
    expect(at()).toEqual([true, 2500])
    hold(-10)
    expect(at()).toEqual([true, 2490])
  })

  it('stops right against the unit above and below it, whatever the sizes', () => {
    const { at, hold } = setup([unit('S1', { onWall: true, fromFloorMm: 1200 }), unit('S2', { heightMm: 913 }), unit('S3', { heightMm: 500, onWall: true, fromFloorMm: 2346 })])
    hold(10, 100)
    expect(at()).toEqual([true, 1346])
    expect(toast.mock.lastCall![0].description).toBe('Another unit or an opening is in the way.')
    hold(-10, 100)
    expect(at()).toEqual([true, 913])
  })

  it('review: a second arrow or another unit during a hold: still one Undo, back to where the hold began', () => {
    const { form, moves, at, undo } = setup([unit('S1', {}), unit('S2', { fromLeftMm: 1500 })])
    act(() => {
      const [m, a, b] = [moves(), 'walls.0.units.0', 'walls.0.units.1'] as const
      m.liftStart(a)
      m.lift(a, 10); m.lift(a, 10)
      m.liftStart(a) // Down pressed too
      m.lift(a, -10)
      expect(m.lift(b, 10)).toBe(false)
      m.liftEnd()
      m.liftEnd()
    })
    expect(at()).toEqual([true, 10])
    expect(form().getValues('walls.0.units.1.onWall')).toBeFalsy()
    expect(toast).toHaveBeenCalledTimes(1)
    undo(0)
    expect(at()).toEqual([false, null])
  })

  it('a long hold goes faster after 10 steps, also when the tablet is slow', () => {
    const { at, moves } = setup([unit('S1', {})])
    let ms = 0
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (ms += 200))
    act(() => { moves().liftStart('walls.0.units.0'); for (let n = 0; n < 12; n++) moves().lift('walls.0.units.0', 10); moves().liftEnd() })
    clock.mockRestore()
    expect(at()).toEqual([true, 200])
  })
})
