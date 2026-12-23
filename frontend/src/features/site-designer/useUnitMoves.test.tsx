import { act, renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteDesignValues } from './siteDesignSchema'
import type { UnitTypeOption } from './siteDesignsApi'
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
