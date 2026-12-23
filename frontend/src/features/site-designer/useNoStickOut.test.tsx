import { act, renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, it, vi } from 'vitest'
import { toValues, type SiteDesignValues } from './siteDesignSchema'
import { useNoStickOut } from './stickOut'

vi.mock('../../shared/ui', () => ({ useToast: () => vi.fn() }))

it('checks the very first change after a save too (task F.32)', () => {
  const unit = { id: 1, unitTypeId: 1, name: 'Shelf', code: 'S1', widthMm: 900, heightMm: 2100, depthMm: 450, baseHeightMm: 100, glassHeightMm: 0, shelfHeights: '', pillarAfterMm: 0, fromLeftMm: 0, boardCount: 0, onWall: false, fromFloorMm: null, topShape: 'Flat', placements: [], bases: [], trays: [] }
  const walls = [{ id: 1, name: 'Back', lengthMm: 3000, heightMm: 2400, cornerDegrees: 90, openings: [], units: [unit] }]
  const { result } = renderHook(() => {
    const form = useForm<SiteDesignValues>({ defaultValues: { ...toValues(null, null), walls } as unknown as SiteDesignValues })
    return { form, guard: useNoStickOut(form, [{ id: 1, glass: 'Front' }], []) }
  })
  act(() => result.current.guard.restart())
  act(() => result.current.form.setValue('walls.0.units.0.fromLeftMm', 2500))
  let kept = true
  act(() => { kept = result.current.guard.check() })
  expect(kept).toBe(false)
  expect(result.current.form.getValues('walls.0.units.0.fromLeftMm')).toBe(0)
})
