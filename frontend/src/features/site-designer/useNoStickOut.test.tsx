import { act, renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, it, vi } from 'vitest'
import { toValues, type SiteDesignValues } from './siteDesignSchema'
import { useNoStickOut } from './stickOut'
import { unitLayout } from './plan/units'

vi.mock('./plan/units', async (real) => { const m = await real<typeof import('./plan/units')>(); return { ...m, unitLayout: vi.fn(m.unitLayout) } })
vi.mock('../../shared/ui', () => ({ useToast: () => vi.fn() }))

const unit = { id: 1, unitTypeId: 1, name: 'Shelf', code: 'S1', widthMm: 900, heightMm: 2100, depthMm: 450, baseHeightMm: 100, glassHeightMm: 0, shelfHeights: '', pillarAfterMm: 0, fromLeftMm: 0, boardCount: 0, onWall: false, fromFloorMm: null, topShape: 'Flat', placements: [], bases: [], trays: [] }
const setup = (units: object[]) => renderHook(() => {
  const walls = [{ id: 1, name: 'Back', lengthMm: 3000, heightMm: 2400, cornerDegrees: 90, openings: [], units }]
  const form = useForm<SiteDesignValues>({ defaultValues: { ...toValues(null, null), walls } as unknown as SiteDesignValues })
  return { form, guard: useNoStickOut(form, [{ id: 1, glass: 'Front' }], []) }
}).result
const change = (result: ReturnType<typeof setup>, name: `walls.0.units.${number}.fromLeftMm`, to: number) => {
  let kept = true
  act(() => { result.current.form.setValue(name, to); kept = result.current.guard.check() })
  return kept
}

it('lets a design that already sticks out be put right step by step, but not get a new problem (task F.33)', () => {
  const result = setup([{ ...unit, fromLeftMm: 2390 }, { ...unit, code: 'S2', id: 2 }])
  expect(change(result, 'walls.0.units.0.fromLeftMm', 2200)).toBe(true) // 290 mm over → 100 mm over
  expect(change(result, 'walls.0.units.1.fromLeftMm', 2500)).toBe(false)
  expect(change(result, 'walls.0.units.0.fromLeftMm', 2100)).toBe(true)
  expect(change(result, 'walls.0.units.0.fromLeftMm', 2200)).toBe(false) // put right once, it stays right
})

it('works out the problems once for a change that is kept (task F.49)', () => {
  const result = setup([unit])
  vi.mocked(unitLayout).mockClear()
  expect(change(result, 'walls.0.units.0.fromLeftMm', 100)).toBe(true)
  expect(unitLayout).toHaveBeenCalledTimes(1)
})

it('checks the very first change after a save too (task F.32)', () => {
  const result = setup([unit])
  act(() => result.current.guard.restart())
  act(() => result.current.form.setValue('walls.0.units.0.fromLeftMm', 2500))
  let kept = true
  act(() => { kept = result.current.guard.check() })
  expect(kept).toBe(false)
  expect(result.current.form.getValues('walls.0.units.0.fromLeftMm')).toBe(0)
})

it('keeps a base whose shelf goes, and Save waits until it is moved (task F.36)', () => {
  const base = { onBase: 0, shelf: 2, shape: 'Rectangle', widthMm: 300, depthMm: 200, heightMm: 50, tiers: 1, stepMm: 40, fromLeftMm: null }
  const result = setup([{ ...unit, shelfHeights: '400, 800', bases: [base], trays: [{ shelf: 0, onBase: 1, count: 1, widthMm: 100, depthMm: 100, heightMm: 20 }], placements: [{ propId: 7, shelf: 0, board: 0, onBase: 1, quantity: 1, positions: null }] } as never])
  const set = (name: never, to: unknown) => {
    let kept = true
    act(() => { result.current.form.setValue(name, to as never); kept = result.current.guard.check() })
    return kept
  }
  expect(set('walls.0.units.0.shelfHeights' as never, '400')).toBe(true)
  expect(result.current.form.getValues('walls.0.units.0.bases' as never)).toMatchObject([{ shelf: 2 }])
  expect(result.current.guard.stillSticksOut(result.current.form.getValues())).toBe('Nothing may stick out. Fix these first: Back · S1: Base 1: Shelf 2 is not on this unit any more: choose another level under On.')
  expect(set('walls.0.units.0.bases.0.shelf' as never, 1)).toBe(true)
  expect(result.current.guard.stillSticksOut(result.current.form.getValues())).toBeNull()
  expect(set('walls.0.units.0.bases.0.heightMm' as never, 1700)).toBe(false) // too tall for the shelf: refused as before
})

it('refuses shelf heights it cannot read, and a board that goes, instead of calling the shelf gone (task F.36, review)', () => {
  const base = { onBase: 0, shelf: 2, shape: 'Rectangle', widthMm: 300, depthMm: 200, heightMm: 50, tiers: 1, stepMm: 40, fromLeftMm: null }
  const result = setup([{ ...unit, shelfHeights: '400, 800', boardCount: 2, boardLengthMm: 300, boardWidthMm: 200, bases: [base], placements: [{ propId: 7, shelf: 0, board: 2, onBase: 0, quantity: 1, positions: null }] } as never])
  const set = (name: string, to: unknown) => {
    let kept = true
    act(() => { result.current.form.setValue(name as never, to as never); kept = result.current.guard.check() })
    return kept
  }
  expect(set('walls.0.units.0.shelfHeights', '400; 800')).toBe(false)
  expect(result.current.form.getValues('walls.0.units.0.shelfHeights' as never)).toBe('400, 800')
  expect(set('walls.0.units.0.boardCount', 1)).toBe(false)
})

it('keeps a base whose shelf goes although another unit has shelf heights it cannot read (task F.36, last look)', () => {
  const base = { onBase: 0, shelf: 2, shape: 'Rectangle', widthMm: 300, depthMm: 200, heightMm: 50, tiers: 1, stepMm: 40, fromLeftMm: null }
  const result = setup([{ ...unit, shelfHeights: '400, 800', bases: [base] }, { ...unit, id: 2, code: 'S2', fromLeftMm: 1000, shelfHeights: '300; 600' }])
  let kept = false
  act(() => { result.current.form.setValue('walls.0.units.0.shelfHeights', '400'); kept = result.current.guard.check() })
  expect(kept).toBe(true)
})
