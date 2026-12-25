import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { quickLabel, quickRanges, rangeProblem, rangeText, todayIst } from '../lib/dateRange'
import { DataTable, DateRange, filtersOn, SearchInput, Toolbar, type Column } from './index'
import { phoneRole } from './Table/phoneRole'

// Task H.7 "Premium lists": the date range, the phone rows and the Filters button.

it('quick choices are whole months, also over a year end and in a leap February', () => {
  const at = (today: string) => quickRanges(today).map(({ from, to }) => `${from}/${to}`)
  expect(at('2026-12-25')).toEqual(['2026-12-01/2026-12-31', '2026-11-01/2026-11-30', '2026-10-01/2026-12-31', '/'])
  expect(at('2027-01-31')).toEqual(['2027-01-01/2027-01-31', '2026-12-01/2026-12-31', '2026-11-01/2027-01-31', '/'])
  expect(at('2028-02-29')).toEqual(['2028-02-01/2028-02-29', '2028-01-01/2028-01-31', '2027-12-01/2028-02-29', '/'])
})

it('today is the day in India: late evening in UTC is already tomorrow', () => {
  expect(todayIst(new Date('2026-12-31T18:29:00Z'))).toBe('2026-12-31')
  expect(todayIst(new Date('2026-12-31T18:30:00Z'))).toBe('2027-01-01')
})

it('says a range in words', () => {
  const text = (from: string, to: string) => rangeText({ from, to }, '2026-12-25')
  expect(text('', '')).toBe('All dates')
  expect(text('2026-12-01', '2026-12-31')).toBe('This month')
  expect(text('2026-12-01', '2026-12-25')).toBe('This month') // the dashboard's links stop at today
  expect(quickLabel({ from: '2026-11-01', to: '2026-12-25' }, '2026-12-25')).toBeUndefined()
  expect(text('2026-11-05', '2026-12-02')).toBe('05-Nov-2026 to 02-Dec-2026')
  expect(text('2026-11-05', '2026-11-05')).toBe('05-Nov-2026')
  expect(text('2026-11-05', '')).toBe('From 05-Nov-2026')
  expect(text('', '2026-11-05')).toBe('Up to 05-Nov-2026')
})

it('says why typed dates cannot be used', () => {
  expect(rangeProblem({ from: '2026-12-05', to: '2026-12-01' })).toBe('“To” is before “From”.')
  expect(rangeProblem({ from: '0202-12-05', to: '' })).toMatch(/whole year/)
  expect(rangeProblem({ from: '2026-12-05', to: '' })).toBeUndefined()
  expect(rangeProblem({ from: '2026-12-05', to: '' }, true)).toBe('Choose both dates.')
})

it('date range: a quick choice and typed dates; a wrong order keeps the dates of the list', async () => {
  const onChange = vi.fn()
  function Page() {
    const [range, setRange] = useState({ from: '', to: '' })
    return <DateRange label="Invoice date" {...range} onChange={(r) => { setRange(r); onChange(r) }} />
  }
  render(<Page />)
  await userEvent.click(screen.getByRole('button', { name: 'Invoice date: All dates' }))
  await userEvent.click(screen.getByRole('button', { name: /^Last month/ }))
  expect(onChange).toHaveBeenLastCalledWith({ from: quickRanges(todayIst())[1].from, to: quickRanges(todayIst())[1].to })
  expect(screen.queryByLabelText('From')).toBeNull()

  await userEvent.click(screen.getByRole('button', { name: 'Invoice date: Last month' }))
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2020-03-05' } })
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2020-03-20' } })
  expect(onChange).toHaveBeenLastCalledWith({ from: '2020-03-05', to: '2020-03-20' })
  onChange.mockClear()
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2020-03-01' } })
  expect(screen.getByRole('alert')).toHaveTextContent('“To” is before “From”.')
  expect(onChange).not.toHaveBeenCalled()
  await userEvent.keyboard('{Escape}')
  expect(screen.getByRole('button', { name: 'Invoice date: 05-Mar-2020 to 20-Mar-2020' })).toHaveFocus()
})

it('a column that says nothing keeps its place: title, status, actions, or a value with its word', () => {
  expect(phoneRole({ id: 'number', primary: true })).toBe('title')
  expect(phoneRole({ id: 'status' })).toBe('status')
  expect(phoneRole({ id: 'actions' })).toBe('actions')
  expect(phoneRole({ id: 'dueDate' })).toBe('fact')
  expect(phoneRole({ id: 'dueDate', phone: 'plain' })).toBe('plain')
})

it('phone rows: each cell has its role, blanks are marked, and it is still a table', () => {
  const columns: Column<{ id: number; due: string | null }>[] = [
    { id: 'name', header: 'Customer', primary: true, value: () => 'Devi Jewellers' },
    { id: 'due', header: 'Due', cell: (r) => r.due ?? '—' },
    { id: 'boxes', header: 'Boxes', value: () => 0 },
    { id: 'source', header: 'Source', phone: 'hidden', value: () => 'Instagram' },
  ]
  render(<DataTable caption="Bills" columns={columns} data={[{ id: 1, due: null }]} getRowId={(r) => String(r.id)} />)
  const table = screen.getByRole('table', { name: 'Bills' })
  expect(table).toHaveAttribute('role', 'table') // display: flex on phones would drop the browser's own
  const cells = within(table).getAllByRole('cell')
  expect(cells.map((c) => /title|fact|hidden/.exec(c.className)?.[0])).toEqual(['title', 'fact', 'fact', 'hidden'])
  expect(cells.map((c) => c.hasAttribute('data-blank'))).toEqual([false, true, false, false])
})

it('the Filters button counts filters, a date range as one, never the search', async () => {
  const start = { search: '', status: 'open', from: '', to: '', off: false }
  expect(filtersOn(start, start)).toBe(0)
  expect(filtersOn({ ...start, search: 'devi', status: 'all', from: '2026-12-01', to: '2026-12-31' }, start)).toBe(2)
  expect(filtersOn({ ...start, to: '2026-12-31', off: true }, start)).toBe(2)

  render(<Toolbar filtersOn={2} tools={<button>Export</button>}><SearchInput value="" onChange={() => {}} /></Toolbar>)
  const button = screen.getByRole('button', { name: 'Filters (2)', hidden: true })
  await userEvent.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
})
