import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button, Dialog, Field, Input, Tabs, TabsContent, TabsList, TabsTrigger } from './index'
import { ToastProvider } from './Toast/Toast'
import { useToast } from './Toast/toastContext'

// UX task (9 Dec 2026): fewer scrolls and clicks.

function OrderTabs({ withFiles = true }: { withFiles?: boolean }) {
  return (
    <Tabs remember="order" defaultValue="lines">
      <TabsList aria-label="Order">
        <TabsTrigger value="lines">Lines</TabsTrigger>
        {withFiles && <TabsTrigger value="files">Files</TabsTrigger>}
      </TabsList>
      <TabsContent value="lines">Lines here</TabsContent>
      {withFiles && <TabsContent value="files">Files here</TabsContent>}
    </Tabs>
  )
}

describe('Tabs remember', () => {
  it('reopens on the last tab used, and falls back when that tab is not there', async () => {
    const user = userEvent.setup()
    const first = render(<OrderTabs />)
    await user.click(screen.getByRole('tab', { name: 'Files' }))
    first.unmount()

    const again = render(<OrderTabs />)
    expect(screen.getByText('Files here')).toBeInTheDocument()
    again.unmount()

    render(<OrderTabs withFiles={false} />)
    expect(screen.getByText('Lines here')).toBeInTheDocument()
  })
})

describe('Dialog onSubmit', () => {
  it('saves on Enter in a field, and the submit does not reach a form behind it', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    const pageSave = vi.fn((e: React.FormEvent) => e.preventDefault())
    render(
      <form onSubmit={pageSave}>
        <Dialog open title="Adjust stock" onSubmit={save} footer={<Button type="submit" variant="primary">Save</Button>}>
          <Field label="Quantity">
            <Input />
          </Field>
        </Dialog>
      </form>,
    )
    await user.type(screen.getByLabelText('Quantity'), '5{Enter}')
    expect(save).toHaveBeenCalledTimes(1)
    expect(pageSave).not.toHaveBeenCalled()
  })
})

// Task F.48: a tap beside the box must not throw away what was typed.
describe('Dialog and a tap outside', () => {
  it('stays open with its text; Esc and the X still close it', async () => {
    const user = userEvent.setup()
    const change = vi.fn()
    render(<Dialog open onOpenChange={change} title="Edit order"><Field label="Notes"><Input /></Field></Dialog>)
    await user.type(screen.getByLabelText('Notes'), 'Call first')
    await new Promise((r) => setTimeout(r, 10)) // Radix listens for outside taps one tick after opening
    await user.pointer({ keys: '[TouchA]', target: document.querySelector('.overlay')! })
    await user.click(document.querySelector('.overlay')!)
    expect(change).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Notes')).toHaveValue('Call first')
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(change).toHaveBeenCalledTimes(2)
  })
})

function RemoveWall({ onUndo }: { onUndo: () => void }) {
  const toast = useToast()
  return <button onClick={() => toast({ tone: 'info', title: 'Wall A removed', action: { label: 'Undo', onClick: onUndo } })}>Remove</button>
}

describe('Toast action', () => {
  it('runs Undo and closes the toast', () => {
    const undo = vi.fn()
    render(<ToastProvider><RemoveWall onUndo={undo} /></ToastProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(undo).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Wall A removed')).toBeNull()
  })
})
