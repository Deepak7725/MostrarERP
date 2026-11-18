import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DataTable, Field, Input, PasswordInput, ThemeToggle, type Column } from './index'

describe('ThemeToggle', () => {
  it('cycles system → light → dark → system and saves the choice', async () => {
    const user = userEvent.setup()
    render(<ThemeToggle />)
    const button = screen.getByRole('button', { name: /follow system/i })

    await user.click(button)
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    expect(localStorage.getItem('mostrar.theme')).toBe('light')

    await user.click(screen.getByRole('button', { name: /theme: light/i }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')

    await user.click(screen.getByRole('button', { name: /theme: dark/i }))
    expect(document.documentElement).not.toHaveAttribute('data-theme')
    expect(localStorage.getItem('mostrar.theme')).toBeNull()
  })
})

describe('Field', () => {
  it('connects the label, hint and error to the input', () => {
    render(
      <Field label="Mobile number" required hint="10 digits" error="Already used">
        <Input />
      </Field>,
    )
    const input = screen.getByLabelText(/mobile number/i)
    expect(input).toBeRequired()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('10 digits Already used')
  })
})

describe('PasswordInput', () => {
  it('hides the password until the eye button is pressed', async () => {
    const user = userEvent.setup()
    render(
      <Field label="Password">
        <PasswordInput defaultValue="Owner#2026" />
      </Field>,
    )
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('type', 'password')

    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(input).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true')
  })
})

interface Row {
  no: string
  total: number
}

const columns: Column<Row>[] = [
  { id: 'no', header: 'Quotation', value: (r) => r.no, primary: true },
  { id: 'total', header: 'Total', value: (r) => r.total, align: 'end', sortable: true },
]

describe('DataTable', () => {
  it('labels every cell for the phone card layout', () => {
    render(<DataTable caption="Quotes" columns={columns} data={[{ no: 'QT/1', total: 5 }]} getRowId={(r) => r.no} />)
    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell')
    expect(cells.map((c) => c.getAttribute('data-label'))).toEqual(['Quotation', 'Total'])
  })

  it('sorts a sortable column when its header is clicked', async () => {
    const user = userEvent.setup()
    const data = [
      { no: 'B', total: 20 },
      { no: 'A', total: 5 },
      { no: 'C', total: 300 },
    ]
    render(<DataTable caption="Quotes" columns={columns} data={data} getRowId={(r) => r.no} />)
    const firstColumn = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].textContent)

    expect(firstColumn()).toEqual(['B', 'A', 'C'])
    await user.click(screen.getByRole('button', { name: /total/i }))
    const header = screen.getByRole('columnheader', { name: /total/i })
    const ascending = header.getAttribute('aria-sort') === 'ascending'
    expect(firstColumn()).toEqual(ascending ? ['A', 'B', 'C'] : ['C', 'B', 'A'])
  })

  it('shows the empty state when there are no rows', () => {
    render(<DataTable caption="Quotes" columns={columns} data={[]} getRowId={(r) => r.no} empty={<p>No quotations yet</p>} />)
    expect(screen.getByText('No quotations yet')).toBeInTheDocument()
  })
})
