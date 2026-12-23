import { useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Dialog } from '../Dialog/Dialog'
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

it('a box opened from More gives the focus back to it (task F.40)', async () => {
  function Page() {
    const [open, setOpen] = useState(false)
    const more = useRef<HTMLButtonElement>(null)
    return (
      <>
        <MoreMenu ref={more} items={[{ label: 'Print', onSelect: () => setOpen(true) }]} />
        {open && <Dialog open title="Print" returnTo={more} onOpenChange={setOpen}><button>Sheet</button></Dialog>}
      </>
    )
  }
  render(<Page />)
  await userEvent.click(screen.getByRole('button', { name: 'More' }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Print' }))
  await screen.findByRole('dialog')
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.getByRole('button', { name: 'More' })).toHaveFocus())
})
