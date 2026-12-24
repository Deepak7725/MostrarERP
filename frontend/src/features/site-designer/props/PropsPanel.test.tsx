import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../shared/ui'
import type { Library } from '../scene/look'
import { newUnit, type SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { PropsPanel } from './PropsPanel'

vi.mock('../scene/UnitPreviewBox', () => ({ WithUnitPreview: () => null, WithShopPreview: () => null })) // no WebGL here

const type = { id: 1, name: 'Showcase', glass: 'Front', widthMm: 1200, heightMm: 2100, depthMm: 600, baseHeightMm: 900, glassHeightMm: 900, shelfHeights: [], boardCount: 0, onWall: false } as unknown as UnitTypeOption
const library = { props: [{ id: 1, productName: 'Neck', variantLabel: 'H 30', lengthMm: 100, widthMm: 100, heightMm: 300, isActive: true }], colours: [], themes: [], backdrops: [], baseTypes: [], trayTypes: [] } as unknown as Library

it('a row has Arrange, no Place chips, and shows its margins when one is wrong (task F.52)', async () => {
  const onArrange = vi.fn()
  let form!: UseFormReturn<SiteDesignValues>
  function Page() {
    form = useForm<SiteDesignValues>({ defaultValues: { walls: [], themeId: null, freeUnits: [{ ...newUnit(type, 'C1'), shelfHeights: '', placements: [{ id: null, propId: 1, shelf: 0, board: 0, onBase: 0, quantity: 5, positions: null, bodyColourId: null, metalColourId: null, marginLeftMm: null, marginRightMm: null, gapMm: null }] }] } as unknown as SiteDesignValues })
    return <PropsPanel form={form} unitTypes={[type]} library={library} propTypes={[]} unit="freeUnits.0" onUnit={() => {}} check={() => true} open={{ kind: 'placement', index: 0 } as never} onOpen={() => {}} onRemove={() => {}} onArrange={onArrange} />
  }
  render(<ToastProvider><Page /></ToastProvider>)
  await userEvent.click(screen.getByRole('button', { name: 'Arrange…' }))
  expect(onArrange).toHaveBeenCalledWith('freeUnits.0', 0)
  expect(screen.queryByText('Place')).toBeNull()
  const margins = screen.getByText('More options').closest('details')!
  expect(margins.open).toBe(false)
  act(() => form.setError('freeUnits.0.placements.0.marginLeftMm', { message: 'Too large' }))
  expect(margins.open).toBe(true)
})
