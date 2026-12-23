import { act, renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, it, vi } from 'vitest'
import type { SiteDesignValues } from './siteDesignSchema'
import { putBackOnUnits, wallNow } from './unitByCode'

const unit = (code: string) => ({ code, placements: [] })
const setup = (walls: object[]) => renderHook(() => useForm<SiteDesignValues>({ defaultValues: { walls, freeUnits: [] } as unknown as SiteDesignValues })).result.current

it('finds a wall again by its id, else its name, after walls moved (task F.33)', () => {
  const form = setup([{ id: 2, name: 'Back' }, { id: 1, name: 'Back' }, { id: null, name: 'New' }])
  expect(wallNow(form, 0, { id: 1, name: 'Back' })).toBe(1)
  expect(wallNow(form, 0, { id: null, name: 'New' })).toBe(2)
  expect(wallNow(form, 0, { id: 7, name: 'Gone' })).toBe(-1)
})

it('Undo on several units puts each back where it is now and names the ones that are gone (task F.33)', () => {
  const form = setup([{ id: 2, name: 'Right', units: [unit('B1')] }, { id: 1, name: 'Back', units: [unit('A2')] }])
  const toast = vi.fn()
  const old = { placements: [{ quantity: 5 }] as never }
  act(() => putBackOnUnits(form, toast, [{ path: 'walls.0.units.0', code: 'A1', old }, { path: 'walls.0.units.1', code: 'A2', old }]))
  expect(form.getValues('walls').map((w) => w.units[0]!.placements)).toEqual([[], [{ quantity: 5 }]])
  expect(toast.mock.lastCall![0].title).toBe('Not put back on A1')
})
