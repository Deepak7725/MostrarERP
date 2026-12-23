import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DesignViews } from './DesignViews'

vi.mock('./ShopScene', () => ({ default: ({ touring, onTakeOver }: { touring?: boolean; onTakeOver?: () => void }) => <button onClick={onTakeOver}>{touring ? 'On tour' : 'Standing still'}</button> })) // no WebGL here

it('full screen steps aside for a dialog opened from the plan, then comes back', async () => {
  const view = (behindDialog: boolean) => (
    <DesignViews plan={<p>Plan</p>} shop={{ walls: [] } as never} library={{} as never} unitTypes={[]} eyeHeightMm={1600} emptyAction={<button>Start</button>} behindDialog={behindDialog} />
  )
  const { container, rerender } = render(view(false))
  await userEvent.click(screen.getByRole('button', { name: 'Full screen' }))
  expect(container.querySelector('[data-full]')).not.toBeNull()
  rerender(view(true))
  expect(container.querySelector('[data-full]')).toBeNull()
  rerender(view(false))
  expect(container.querySelector('[data-full]')).not.toBeNull()
  await userEvent.click(screen.getByRole('tab', { name: 'Elevation' }))
  expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
})

const four = (units: unknown[]) => ({ walls: [{ units }, { units: [] }, { units: [] }, { units: [] }], freeUnits: [] }) as never
const page = (units: unknown[], presentTitle?: string) => <DesignViews plan={<p>Plan</p>} shop={four(units)} library={{} as never} unitTypes={[]} eyeHeightMm={1600} presentTitle={presentTitle} />

it('a design with units opens on 3D, an empty one on the plan (task F.39)', () => {
  render(page([{}]))
  expect(screen.getByRole('tab', { name: '3D' })).toHaveAttribute('aria-selected', 'true')
  render(page([]))
  expect(screen.getAllByRole('tab', { name: '2D plan' })[1]).toHaveAttribute('aria-selected', 'true')
})

it('a new show3d number opens 3D and leaves full screen; the person switches freely after (task F.40)', async () => {
  const view = (show3d: number) => <DesignViews plan={<p>Plan</p>} shop={four([])} library={{} as never} unitTypes={[]} eyeHeightMm={1600} show3d={show3d} />
  const { container, rerender } = render(view(0))
  await userEvent.click(screen.getByRole('button', { name: 'Full screen' }))
  rerender(view(1))
  expect(screen.getByRole('tab', { name: '3D' })).toHaveAttribute('aria-selected', 'true')
  expect(container.querySelector('[data-full]')).toBeNull()
  await userEvent.click(screen.getByRole('tab', { name: '2D plan' }))
  rerender(view(1))
  expect(screen.getByRole('tab', { name: '2D plan' })).toHaveAttribute('aria-selected', 'true')
})

it('Present tours by itself until the picture is touched, and Play starts it again (task F.39)', async () => {
  render(page([{}], 'Sri Lakshmi'))
  await userEvent.click(screen.getByRole('button', { name: 'Present' }))
  expect(screen.getByRole('dialog', { name: 'Sri Lakshmi' })).toHaveTextContent('Ceiling lights are for the picture only.')
  await userEvent.click(await screen.findByRole('button', { name: 'On tour' }))
  expect(screen.getByRole('button', { name: 'Standing still' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Play tour' }))
  expect(screen.getByRole('button', { name: 'On tour' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})
