import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { expect, it } from 'vitest'
import { ToastProvider } from '../../../shared/ui'
import type { Library } from '../scene/look'
import type { SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { BasesPanel } from './BasesPanel'
import { TraysPanel } from './TraysPanel'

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

// Task F.41: adding on a full unit, through the real buttons.
const PROPS = [{ id: 7, lengthMm: 100, widthMm: 100, heightMm: 60, isActive: true }]
const size = { widthMm: 300, depthMm: 200, heightMm: 50, rate: 10, isActive: true }
const full = {
  props: PROPS, backdrops: [], themes: [{ id: 1, picks: { PropBody: 1, BackPanel: 1, Board: 1 }, backdropId: null }],
  colours: [{ id: 1, hex: '#1F2A44', material: 'Velvet', usedFor: ['Prop', 'Board'], isActive: true }, { id: 2, hex: '#D8C3A5', material: 'Velvet', usedFor: ['Prop', 'Board'], isActive: true }],
  baseTypes: [{ id: 3, name: 'Riser', shape: 'Rectangle', tiers: 1, stepMm: 40, isSubBase: false, ...size }, { id: 5, name: 'Wide', shape: 'Rectangle', tiers: 1, stepMm: 40, isSubBase: false, ...size, widthMm: 2500 }],
  trayTypes: [{ id: 4, name: 'Ring tray', padType: 'RingSlot', rows: 2, columns: 2, ...size }],
} as unknown as Library
const rowOn = (shelf: number, more = {}) => ({ id: shelf + 1, propId: 7, shelf, board: 0, onBase: 0, quantity: 10, positions: null, bodyColourId: null, metalColourId: null, ...more })
const setupFull = (unit: object) => {
  const { result } = renderHook(() => useForm<SiteDesignValues>({ defaultValues: { themeId: '1', walls: [], freeUnits: [{ ...showcase, bases: [], ...unit }] } as unknown as SiteDesignValues }))
  const shared = { form: result.current, path: 'freeUnits.0' as const, unitTypes: [{ id: 1, glass: 'Front' }] as UnitTypeOption[], library: full, lines: { open: { kind: 'base', index: 0 }, onOpen: () => {} } as never }
  render(<ToastProvider><BasesPanel {...shared} /><TraysPanel {...shared} check={() => true} /></ToastProvider>)
  return result.current
}
const things = (form: UseFormReturn<SiteDesignValues>) => structuredClone((({ bases, trays, placements }) => ({ bases, trays, placements }))(form.getValues('freeUnits.0')))

it('a new base on a full unit takes the props under it on top, in a colour that shows; Undo puts all back', () => {
  const form = setupFull({ placements: [0, 1, 2].map((s) => rowOn(s)) })
  const before = things(form)
  fireEvent.click(screen.getByRole('button', { name: /Riser/ }))
  const { bases, placements } = form.getValues('freeUnits.0')
  expect(bases).toMatchObject([{ shelf: 0, colourId: 2 }])
  expect(placements.some((p) => p.onBase === 1 && p.id === null)).toBe(true)
  expect(screen.getByText(/props now stand on it/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(things(form)).toEqual(before)
})

it('a sub-base does the same with the props on its base, and Undo', () => {
  const form = setupFull({ bases: [{ ...base(0, 0), fromLeftMm: 100 }], placements: [rowOn(0, { onBase: 1, quantity: 3 })] })
  const before = things(form)
  fireEvent.click(screen.getByRole('button', { name: 'Add sub-base' }))
  expect(form.getValues('freeUnits.0.bases')).toMatchObject([{ onBase: 0, colourId: null }, { onBase: 1, colourId: 2 }])
  expect(form.getValues('freeUnits.0.placements').some((p) => p.onBase === 2)).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(things(form)).toEqual(before)
})

it('no room: a plain message and nothing changes, for a base and for trays', () => {
  const form = setupFull({ placements: [0, 1, 2].map((s) => rowOn(s, { quantity: 30 })) })
  const before = things(form)
  fireEvent.click(screen.getByRole('button', { name: /Wide/ }))
  expect(screen.getByText('No room for this base')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Ring tray/ }))
  expect(screen.getByText('No room for these trays')).toBeInTheDocument()
  expect(things(form)).toEqual(before)
})

it('new trays and their pads start in colours that show', () => {
  const form = setupFull({})
  fireEvent.click(screen.getByRole('button', { name: /Ring tray/ }))
  expect(form.getValues('freeUnits.0.trays')).toMatchObject([{ shelf: 0, colourId: 2, padColourId: null }])
})

it('new trays stay inside one niche opening', () => {
  const form = setupFull({ baseHeightMm: 300, glassHeightMm: 0, shelfHeights: '', nichesAcross: 2, nichesDown: 2 })
  fireEvent.click(screen.getByRole('button', { name: /Ring tray/ }))
  expect(form.getValues('freeUnits.0.trays')).toHaveLength(1)
})

it('the bin of a base on a full deck works: one message, prices kept, and Undo puts all back', () => {
  const form = setupFull({ placements: [rowOn(0, { quantity: 40 }), rowOn(1, { quantity: 40 }), rowOn(2, { quantity: 40 })] })
  fireEvent.click(screen.getByRole('button', { name: /Riser/ }))
  const before = things(form)
  expect(before.bases).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Remove Base 1' }))
  expect(form.getValues('freeUnits.0.bases')).toEqual([])
  expect(screen.getByText('Base 1 removed')).toBeInTheDocument()
  const undo = screen.getAllByRole('button', { name: 'Undo' })
  fireEvent.click(undo[undo.length - 1]!)
  expect(things(form)).toEqual(before)
})
