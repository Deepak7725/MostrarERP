import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MoreMenu } from './ListTools'

describe('MoreMenu', () => {
  it('lists only what the person may do, and runs it', () => {
    const onSelect = vi.fn()
    render(<MoreMenu items={[false, { label: 'Cancel order', onSelect }]} />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'More' }), { key: 'Enter' })
    expect(screen.getAllByRole('menuitem')).toHaveLength(1)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Cancel order' }))
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('shows no button when nothing is left', () => {
    render(<MoreMenu items={[false, null]} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
