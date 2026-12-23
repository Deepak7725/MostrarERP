import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { DesignProp } from '../../design-library/designLibraryApi'
import type { Library } from '../scene/look'
import type { SceneBase } from '../scene/bases'
import type { SceneTray } from '../scene/trays'
import { PropChoice } from './PropChoice'
import { PropCount } from './PropCount'
import type { Level } from './props'

const prop = (id: number, productName: string, heightMm: number) =>
  ({ id, productName, variantLabel: 'Small', propTypeId: 1, heightMm, isActive: true }) as DesignProp
const props = [prop(1, 'Jumana Neck', 200), prop(2, 'Stud Stand', 100), prop(3, 'Tower', 900)]

describe('PropChoice search (task F.41)', () => {
  const open = (onChange = vi.fn()) => {
    render(<PropChoice level={{ label: 'Deck', clear: 300 } as Level} props={props} propTypes={[{ id: 1, name: 'Necklace' }]} value={props[0]} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Prop for Deck' }))
    return screen.getByRole('searchbox', { name: 'Search props' })
  }
  const names = () => screen.queryAllByRole('listitem').map((x) => x.textContent)

  it('finds by name in any case, keeps the picked prop marked, and starts clean when opened again', () => {
    const onChange = vi.fn()
    const box = open(onChange)
    expect(box).toHaveFocus()
    expect(names()).toHaveLength(3)
    fireEvent.change(box, { target: { value: ' JUMANA ' } })
    expect(names()).toHaveLength(1)
    expect(screen.getByRole('button', { name: /Jumana/ })).toHaveAttribute('aria-current', 'true')
    fireEvent.change(box, { target: { value: 'stud' } })
    fireEvent.click(screen.getByRole('button', { name: /Stud/ }))
    expect(onChange).toHaveBeenCalledWith(props[1])
    fireEvent.click(screen.getByRole('button', { name: 'Prop for Deck' }))
    expect(names()).toHaveLength(3)
  })

  it('says in words that nothing was found, or that it is too tall', () => {
    const box = open()
    fireEvent.change(box, { target: { value: 'xyz' } })
    expect(screen.getByRole('status')).toHaveTextContent('No prop has “xyz” in its name.')
    fireEvent.change(box, { target: { value: 'tower' } })
    expect(screen.getByRole('status')).toHaveTextContent('No prop with this name fits this level.')
    expect(screen.getByRole('button', { name: /Tower/ })).toBeDisabled()
  })
})

describe('PropCount (task F.41)', () => {
  const library = { props: [], colours: [], themes: [], backdrops: [] } as unknown as Library
  const base = (rate?: number) => ({ baseTypeId: 1, shape: 'Box', widthMm: 100, depthMm: 100, heightMm: 50, tiers: 1, colourId: null, printOn: 'None', rate }) as unknown as SceneBase
  const tray = { trayTypeId: 1, padType: 'RingSlot', widthMm: 100, depthMm: 100, heightMm: 30, rows: 1, columns: 1, count: 1, rate: 0 } as unknown as SceneTray

  it('shows a real price, nothing for no price, and "1 tray, 1 pad"', () => {
    render(<PropCount placements={[]} library={library} themeId={null} bases={[base(0), base(250)]} trays={[tray]} />)
    expect(screen.getByText('₹250.00')).toBeInTheDocument()
    expect(screen.queryByText('₹0.00')).toBeNull()
    expect(screen.getByRole('table', { name: 'Tray count (1 tray, 1 pad)' })).toBeInTheDocument()
  })
})
