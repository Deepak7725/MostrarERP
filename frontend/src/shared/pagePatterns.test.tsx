import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fileNameOf, queryString } from './api/http'
import { restore, useListState } from './hooks/useListState'
import { formatFileSize } from './lib/format'
import { ActivityTimeline, DataTable, type Column } from './ui'

// Task 1.1 page patterns: list memory, server sorting, hidden columns, download names, notes.

describe('useListState', () => {
  beforeEach(() => localStorage.clear())
  const defaults = { filters: { roleId: '', includeInactive: false }, sort: 'fullName' }

  it('remembers search, filters, sort, page size and columns on this device, but not the page', () => {
    const { result, unmount } = renderHook(() => useListState('test.users', defaults))
    act(() => result.current.setSearch('priya'))
    act(() => result.current.setFilters({ roleId: '3' }))
    act(() => result.current.setSort('-mobile'))
    act(() => result.current.setPageSize(50))
    act(() => result.current.setHidden(['branch']))
    act(() => result.current.setPage(4))
    expect(result.current.isFiltered).toBe(true)
    unmount()

    const again = renderHook(() => useListState('test.users', defaults)).result.current
    expect(again).toMatchObject({ search: 'priya', filters: { roleId: '3', includeInactive: false }, sort: '-mobile', pageSize: 50, hidden: ['branch'], page: 1 })
  })

  it('goes back to page 1 on any change and clears only search and filters', () => {
    const { result } = renderHook(() => useListState('test.page', defaults))
    act(() => result.current.setPage(3))
    act(() => result.current.setFilters({ includeInactive: true }))
    expect(result.current.page).toBe(1)
    act(() => result.current.setSort('-fullName'))
    act(() => result.current.clear())
    expect(result.current).toMatchObject({ search: '', filters: defaults.filters, sort: '-fullName', isFiltered: false })
  })

  it('ignores saved values that no longer fit the list', () => {
    localStorage.setItem('mostrar.list.test.old', JSON.stringify({ filters: { roleId: 7, gone: 'x' }, pageSize: 33, sort: '', hidden: 'no' }))
    expect(restore('test.old', defaults)).toEqual({ search: '', filters: defaults.filters, sort: 'fullName', page: 1, pageSize: 25, hidden: [] })
    localStorage.setItem('mostrar.list.test.bad', '{not json')
    expect(restore('test.bad', defaults).sort).toBe('fullName')
  })
})

describe('DataTable on list pages', () => {
  interface Row {
    id: number
    name: string
    city: string
  }
  const columns: Column<Row>[] = [
    { id: 'name', header: 'Name', value: (r) => r.name, sortKey: 'fullName', hideable: false },
    { id: 'city', header: 'City', value: (r) => r.city, sortKey: 'city' },
  ]
  const rows = [{ id: 1, name: 'Priya', city: 'Thrissur' }]

  it('asks the server to sort: first click ascending, second descending', async () => {
    const user = userEvent.setup()
    const onSortChange = vi.fn()
    const { rerender } = render(<DataTable caption="People" columns={columns} data={rows} getRowId={(r) => String(r.id)} sort="fullName" onSortChange={onSortChange} />)
    expect(screen.getByRole('columnheader', { name: /name/i })).toHaveAttribute('aria-sort', 'ascending')
    await user.click(screen.getByRole('button', { name: /name/i }))
    expect(onSortChange).toHaveBeenLastCalledWith('-fullName')
    await user.click(screen.getByRole('button', { name: /city/i }))
    expect(onSortChange).toHaveBeenLastCalledWith('city')
    rerender(<DataTable caption="People" columns={columns} data={rows} getRowId={(r) => String(r.id)} sort="-city" onSortChange={onSortChange} />)
    expect(screen.getByRole('columnheader', { name: /city/i })).toHaveAttribute('aria-sort', 'descending')
  })

  it('leaves out hidden columns, except those that cannot be hidden', () => {
    render(<DataTable caption="People" columns={columns} data={rows} getRowId={(r) => String(r.id)} hiddenColumns={['city', 'name']} />)
    expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'City' })).not.toBeInTheDocument()
  })
})

describe('Activity timeline', () => {
  it('adds a call and clears the box; view-only people get no box', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn().mockResolvedValue(undefined)
    const { rerender } = render(<ActivityTimeline items={[]} total={0} canAdd onAdd={onAdd} />)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'Call')
    await user.type(screen.getByRole('textbox'), '  Spoke to Mr Raju ')
    await user.click(screen.getByRole('button', { name: 'Add call' }))
    expect(onAdd).toHaveBeenCalledWith('Call', 'Spoke to Mr Raju')
    expect(screen.getByRole('textbox')).toHaveValue('')

    rerender(<ActivityTimeline items={[]} total={0} canAdd={false} onAdd={onAdd} />)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByText('No activity yet')).toBeInTheDocument()
  })
})

describe('download helpers', () => {
  it('reads the file name the server sends', () => {
    expect(fileNameOf("attachment; filename=\"Users 19-Nov-2026.xlsx\"; filename*=UTF-8''Users%2019-Nov-2026.xlsx")).toBe('Users 19-Nov-2026.xlsx')
    expect(fileNameOf('attachment; filename=report.xlsx')).toBe('report.xlsx')
    expect(fileNameOf(null)).toBeNull()
  })

  it('puts only filled-in values on the address', () => {
    expect(queryString({ sort: '-name', search: ' ', roleId: '', includeInactive: false, page: 2, branch: null })).toBe('sort=-name&page=2')
    expect(queryString({ includeInactive: true, columns: 'a,b' })).toBe('includeInactive=true&columns=a%2Cb')
  })

  it('shows file sizes in B, KB and MB', () => {
    expect(formatFileSize(900)).toBe('900 B')
    expect(formatFileSize(842_000)).toBe('822 KB')
    expect(formatFileSize(2_410_000)).toBe('2.3 MB')
  })
})
