import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { StatusSteps } from './Detail'

const steps = ['Draft', 'Sent', 'Approved', 'Converted to order']

describe('StatusSteps', () => {
  it('shows the step in progress as current, not done', () => {
    render(<StatusSteps steps={steps} current={1} />)
    expect(screen.getByText('Sent').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('Sent').closest('li')).not.toHaveTextContent('(done)')
  })

  it('ticks the last step once it is reached', () => {
    render(<StatusSteps steps={steps} current={3} />)
    expect(screen.getByText('Converted to order').closest('li')).toHaveTextContent('(done)')
  })

  it('does not tick a last step that was stopped', () => {
    render(<StatusSteps steps={steps} current={3} stopped />)
    expect(screen.getByText('Converted to order').closest('li')).not.toHaveTextContent('(done)')
  })
})
