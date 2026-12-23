import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { expect, it } from 'vitest'
import { ToastProvider } from '../../../shared/ui'
import type { Library } from '../scene/look'
import type { SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { BasesPanel } from './BasesPanel'

// Task F.36: the level in a base's line and its On box.
const base = (onBase: number, shelf: number) => ({ id: null, onBase, shelf, shape: 'Rectangle', widthMm: 300 - 100 * Number(onBase > 0), depthMm: 200, heightMm: 50, tiers: 1, stepMm: 40, colourId: null, printBackdropId: null, printOn: 'None', baseTypeId: null, rate: 0, fromLeftMm: null })
const showcase = { unitTypeId: 1, name: 'A', code: 'A1', widthMm: 1200, heightMm: 2100, depthMm: 600, baseHeightMm: 900, glassHeightMm: 1000, shelfHeights: '400, 800', boardCount: 0, trays: [], placements: [] }
const setup = (unit: object) => {
  const { result } = renderHook(() => useForm<SiteDesignValues>({ defaultValues: { walls: [], freeUnits: [{ ...showcase, ...unit }] } as unknown as SiteDesignValues }))
  render(<Panel form={result.current} />)
  return result.current
}
function Panel({ form }: { form: UseFormReturn<SiteDesignValues> }) {
  return <ToastProvider><BasesPanel form={form} path="freeUnits.0" unitTypes={[{ id: 1, glass: 'Front' }] as UnitTypeOption[]} library={{ props: [], backdrops: [], colours: [], themes: [], baseTypes: [], trayTypes: [] } as unknown as Library} lines={{ open: { kind: 'base', index: 0 }, onOpen: () => {} } as never} /></ToastProvider>
}

it('On moves the base with its sub-base, props and trays', () => {
  const form = setup({ bases: [base(0, 0), base(1, 0)], trays: [{ shelf: 0, onBase: 1, count: 1, widthMm: 50, depthMm: 50, heightMm: 20 }], placements: [{ propId: 7, shelf: 0, board: 0, onBase: 2, quantity: 1, positions: null }] })
  act(() => { fireEvent.change(screen.getByRole('combobox', { name: /^On/ }), { target: { value: '2' } }) })
  const u = form.getValues('freeUnits.0')
  expect(u.bases).toMatchObject([{ shelf: 2 }, { onBase: 1, shelf: 0 }])
  expect([u.trays[0], u.placements[0]]).toMatchObject([{ onBase: 1 }, { onBase: 2 }])
  expect(screen.getByText(/Shelf 2 · Rectangle/)).toBeInTheDocument()
})

it('names a gone shelf, and a deck that is not flat, for what they are', () => {
  const form = setup({ bases: [base(0, 3)] })
  expect(screen.getByText(/Shelf 3 \(gone\) · Rectangle/)).toBeInTheDocument()
  act(() => form.reset({ walls: [], freeUnits: [{ ...showcase, deckStyle: 'Stepped', bases: [base(0, 0)] }] } as unknown as SiteDesignValues))
  expect(screen.getByText(/^Deck · Rectangle/)).toBeInTheDocument()
  expect(screen.getByText('Bases need a flat deck.')).toBeInTheDocument()
  expect(screen.queryByText(/Shelf 0/)).toBeNull()
})
