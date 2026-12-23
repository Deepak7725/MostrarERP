import { expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DesignViews } from './DesignViews'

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
