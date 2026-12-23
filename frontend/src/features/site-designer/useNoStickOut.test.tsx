import { act, renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, it, vi } from 'vitest'
import { toValues, type SiteDesignValues } from './siteDesignSchema'
import { useNoStickOut } from './stickOut'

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

it('checks the very first change after a save too (task F.32)', () => {
  const result = setup([unit])
  act(() => result.current.guard.restart())
  act(() => result.current.form.setValue('walls.0.units.0.fromLeftMm', 2500))
  let kept = true
  act(() => { kept = result.current.guard.check() })
  expect(kept).toBe(false)
  expect(result.current.form.getValues('walls.0.units.0.fromLeftMm')).toBe(0)
})
