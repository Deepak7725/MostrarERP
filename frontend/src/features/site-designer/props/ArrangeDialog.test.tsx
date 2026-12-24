import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../shared/ui'
import type { Library } from '../scene/look'
import { newUnit, type SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { ArrangeDialog } from './ArrangeDialog'

vi.mock('../scene/UnitPreviewBox', () => ({ WithUnitPreview: () => <p>One unit</p> })) // no WebGL here

Element.prototype.hasPointerCapture ??= () => false // a tap on a message's button
const type = { id: 1, name: 'Showcase', glass: 'Front', widthMm: 1200, heightMm: 2100, depthMm: 600, baseHeightMm: 900, glassHeightMm: 900, shelfHeights: [450], boardCount: 0, onWall: false } as unknown as UnitTypeOption
const library = { props: [{ id: 1, productName: 'Neck', variantLabel: 'H 30', lengthMm: 100, widthMm: 100, heightMm: 300, isActive: true }] } as unknown as Library
const row = (quantity: number, over: object = {}) => ({ id: null, propId: 1, shelf: 0, board: 0, onBase: 0, quantity, positions: null, bodyColourId: null, metalColourId: null, ...over })

let form: UseFormReturn<SiteDesignValues>
const show = (units: object[][]) => {
  const close = vi.fn()
  function Page() {
    const [open, setOpen] = useState(true)
    form = useForm<SiteDesignValues>({ defaultValues: { walls: [], themeId: null, freeUnits: units.map((placements, i) => ({ ...newUnit(type, `C${i + 1}`), widthMm: 1200, heightMm: 2100, depthMm: 600, baseHeightMm: 900, glassHeightMm: 900, shelfHeights: '450', unitTypeId: 1, placements })) } as unknown as SiteDesignValues })
    return open && <ArrangeDialog form={form} path="freeUnits.0" index={0} unitTypes={[type]} library={library} check={() => true} onClose={() => { close(); setOpen(false) }} />
  }
  render(<ToastProvider><Page /></ToastProvider>)
  return close
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const placed = (unit = 0) => form.getValues(`freeUnits.${unit}.placements`)

it('opens with a pattern that shows every prop, and Place puts exactly that, with Undo', async () => {
  const close = show([[row(7)]])
  expect(button('Curve')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('status')).toHaveTextContent('All 7 fit.')
  await userEvent.click(button('V'))
  expect(placed()[0]!.positions).toBeNull() // nothing changes before Place
  await userEvent.click(button('Place'))
  expect(close).toHaveBeenCalled()
  expect([placed()[0]!.quantity, placed()[0]!.positions!.length]).toEqual([7, 7])
  await userEvent.click(button('Undo'))
  expect(placed()[0]).toMatchObject({ quantity: 7, positions: null })
})

it('never lowers the count without saying so on the button', async () => {
  show([[row(60)]])
  await userEvent.click(button(/^Rows/))
  expect(screen.getByRole('status')).toHaveTextContent(/Only 55 of 60 fit/)
  expect(screen.queryByRole('button', { name: 'Place' })).toBeNull()
  await userEvent.click(button('Place 55, remove 5'))
  expect(placed()[0]!.quantity).toBe(55)
  await userEvent.click(button('Undo'))
  expect(placed()[0]!.quantity).toBe(60)
})

it('a row placed by hand opens as it stands, and the align buttons tidy it', async () => {
  show([[row(3, { positions: [{ x: -300, z: 0 }, { x: 0, z: 20 }, { x: 200, z: -10 }] })]])
  expect(button('As now')).toHaveAttribute('aria-pressed', 'true')
  expect(button('Place')).toBeDisabled()
  await userEvent.click(button('Front'))
  await userEvent.click(button('Equal gaps'))
  await userEvent.click(button('Place'))
  expect(placed()[0]!.positions).toEqual([{ x: -300, z: 20 }, { x: -50, z: 20 }, { x: 200, z: 20 }])
})

it('puts the pattern on every unit of the type, with their own counts, and names what stays', async () => {
  show([[row(7), row(5, { shelf: 1 })], [row(2)], [row(9)]])
  await userEvent.click(within(screen.getByRole('radiogroup', { name: 'Use on' })).getByRole('radio', { name: 'All 3 × Showcase' }))
  expect(screen.getByRole('status')).toHaveTextContent('Fits on 3 of 4 levels. Stay as they are: C2 Deck.')
  await userEvent.click(button('Place on 3 levels'))
  expect([0, 1, 2].map((u) => placed(u).map((p) => p.quantity))).toEqual([[7, 5], [2], [9]])
  expect(placed(1)[0]!.positions).toBeNull()
  await userEvent.click(button('Undo'))
  expect([0, 2].flatMap((u) => placed(u).map((p) => p.positions))).toEqual([null, null, null])
})

it('greys what does not suit, with the reason, and a control that would change nothing', async () => {
  show([[row(8)]])
  expect(button(/Circle/)).toBeDisabled()
  expect(button(/Circle/)).toHaveTextContent('Only for low props')
  expect(button(/Pyramid/)).toHaveTextContent('Needs 7 or 9')
  for (let i = 0; i < 30 && !(button('Closer') as HTMLButtonElement).disabled; i++) await act(() => userEvent.click(button('Closer')))
  expect(button('Closer')).toBeDisabled()
  expect(screen.getByRole('status')).toHaveTextContent('All 8 fit.')
})

it('Undo keeps what was changed on other levels since, and says so when the level itself changed', async () => {
  show([[row(7), row(3, { shelf: 1 })]])
  await userEvent.click(button('V'))
  await userEvent.click(button('Place'))
  act(() => form.setValue('freeUnits.0.placements', [placed()[0]!, { ...placed()[1]!, quantity: 9 }, row(2, { shelf: 1 })] as never))
  await userEvent.click(button('Undo'))
  expect(placed().map((p) => [p.shelf, p.quantity, p.positions]).sort()).toEqual([[0, 7, null], [1, 2, null], [1, 9, null]])
})

it('Undo does not touch a level that was changed again', async () => {
  show([[row(7)]])
  await userEvent.click(button('Place'))
  act(() => form.setValue('freeUnits.0.placements', [{ ...placed()[0]!, quantity: 2, positions: null }] as never))
  await userEvent.click(button('Undo'))
  expect(placed()[0]!.quantity).toBe(2)
  expect(screen.getByText('Not put back on C1 Deck')).toBeInTheDocument()
})

it('the keyboard starts inside the box when Place is grey', () => {
  show([[row(1, { positions: [{ x: 0, z: 0 }] })]])
  expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
})
