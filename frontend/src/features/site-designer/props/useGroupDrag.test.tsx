import { act, renderHook } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesignProp } from '../../design-library/designLibraryApi'
import type { GroupHit } from '../scene/drag'
import type { SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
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
