import { useState } from 'react'
import { expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { ApiError } from '../api/http'
import { RecordError } from '../records/RecordError'
import { DataTable, Dialog, isFinished, LineCell, LinesTable, MoreMenu, NextStep, Select } from './index'

// Task H.5 "Clean and consistent".

it('line table: named, false columns left out, and each cell carries its label for phones', () => {
  render(
    <LinesTable caption="Order lines" columns={['Item', { header: 'Qty', num: true }, false]}>
      <tr><LineCell wide>Tray</LineCell><LineCell num label="Qty">4</LineCell></tr>
    </LinesTable>,
  )
  const table = screen.getByRole('table', { name: 'Order lines' })
  expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Item', 'Qty'])
  expect(within(table).getByText('4').closest('td')).toHaveAttribute('data-label', 'Qty')
})

it('money column: Indian grouping, and a dash when there is no amount', () => {
  const rows = [{ id: 1, total: 125000 }, { id: 2, total: null }]
  render(<DataTable caption="Bills" columns={[{ id: 'total', header: 'Total', money: (r) => r.total }]} data={rows} getRowId={(r) => String(r.id)} />)
  expect(screen.getAllByText('₹1,25,000.00').length).toBeGreaterThan(0)
  expect(screen.getAllByText('—').length).toBeGreaterThan(0)
})

it('the size of a Select is the size of its box, so the arrow stays inside', () => {
  render(<Select aria-label="GST" className="small"><option>18%</option></Select>)
  const select = screen.getByRole('combobox')
  expect(select).not.toHaveClass('small')
  expect(select.parentElement).toHaveClass('small')
})

it('a record that was called off says Stopped, not All done', () => {
  const state = { kind: 'stopped', text: 'This order was cancelled.' } as const
  render(<NextStep state={state} />)
  expect(screen.getByText('Stopped.')).toBeInTheDocument()
  expect(screen.queryByText(/All done/)).toBeNull()
  expect(isFinished(state)).toBe(true)
})

it('record error: gone or refused says so; anything else asks again', async () => {
  let calls = 0
  function Page() {
    const { data, error } = useQuery({ queryKey: ['record'], queryFn: () => (++calls === 1 ? Promise.reject(new ApiError(503, {})) : Promise.resolve('SO/0012')), retry: false })
    return data ? <p>{data}</p> : error && <RecordError title="Could not open this order" error={error} />
  }
  const wrap = (node: React.ReactNode) => <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>
  const gone = render(wrap(<RecordError title="Could not open this order" error={new ApiError(404, {})} />))
  expect(screen.getByText(/may have been deleted/)).toBeInTheDocument()
  expect(screen.queryByRole('button')).toBeNull()
  gone.unmount()

  render(wrap(<Page />))
  await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('SO/0012')).toBeInTheDocument()
})

function Boxes({ removeOpener = false }: { removeOpener?: boolean }) {
  const [open, setOpen] = useState(false)
  const [gone, setGone] = useState(false)
  return (
    <main id="content" tabIndex={-1}>
      {!gone && <button onClick={() => setOpen(true)}>Rename</button>}
      <MoreMenu items={[{ label: 'Cancel order', onSelect: () => setOpen(true) }]} />
      {open && (
        <Dialog open title="Why?" onOpenChange={(o) => { setOpen(o); setGone(removeOpener) }}>
          {/* eslint-disable-next-line jsx-a11y/no-autofocus -- as many boxes do: it takes the focus before Radix looks */}
          <input autoFocus aria-label="Reason" />
        </Dialog>
      )}
    </main>
  )
}

it('closing a box gives the focus back to what opened it, without the page saying where', async () => {
  render(<Boxes />)
  await userEvent.click(screen.getByRole('button', { name: 'Rename' }))
  expect(screen.getByLabelText('Reason')).toHaveFocus()
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Rename' })).toHaveFocus())

  screen.getByRole('button', { name: 'More' }).focus()
  await userEvent.keyboard('{Enter}')
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Cancel order' }))
  await screen.findByLabelText('Reason')
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.getByRole('button', { name: 'More' })).toHaveFocus())
})

it('when what opened the box is gone, the focus goes to the page', async () => {
  render(<Boxes removeOpener />)
  await userEvent.click(screen.getByRole('button', { name: 'Rename' }))
  fireEvent.keyDown(screen.getByLabelText('Reason'), { key: 'Escape' })
  await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
})
