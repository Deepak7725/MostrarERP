import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Field, Input, MoneyInput, NumberInput } from '../index'
import { LengthInput } from '../../length/LengthField'
import { installNumberKeys } from './numberKeys'

// E.3: short keypad. jsdom lays nothing out, so every box counts as visible here.
let stop: () => void
beforeEach(() => {
  stop = installNumberKeys()
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
})

function SizeForm({ onSave }: { onSave: () => void }) {
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave() }}>
      <Field label="Width"><LengthInput unit="mm" valueMm={1200} onChangeMm={() => {}} /></Field>
      <Field label="Quantity"><NumberInput defaultValue="2" /></Field>
      <Field label="Rate"><NumberInput disabled /></Field>
      <Field label="Note"><Input /></Field>
      <Field label="Price"><MoneyInput /></Field>
      <button type="submit">Save</button>
    </form>
  )
}

describe('number keypad keys', () => {
  it('number boxes open the number keypad', () => {
    render(<SizeForm onSave={() => {}} />)
    for (const name of ['Width', 'Quantity', 'Price']) expect(screen.getByLabelText(name)).toHaveAttribute('inputmode', 'decimal')
  })

  it('shows Next, or Done on the last box', () => {
    render(<SizeForm onSave={() => {}} />)
    fireEvent.focusIn(screen.getByLabelText('Width'))
    expect(screen.getByLabelText('Width')).toHaveAttribute('enterkeyhint', 'next')
    fireEvent.focusIn(screen.getByLabelText('Price'))
    expect(screen.getByLabelText('Price')).toHaveAttribute('enterkeyhint', 'done')
  })

  it('Enter moves to the next box, skipping disabled ones; on the last box it saves', () => {
    const onSave = vi.fn()
    render(<SizeForm onSave={onSave} />)
    const width = screen.getByLabelText('Width')
    width.focus()
    expect(fireEvent.keyDown(width, { key: 'Enter' })).toBe(false) // default (save) prevented
    expect(screen.getByLabelText('Quantity')).toHaveFocus()
    fireEvent.keyDown(screen.getByLabelText('Quantity'), { key: 'Enter' })
    expect(screen.getByLabelText('Note')).toHaveFocus()
    expect(fireEvent.keyDown(screen.getByLabelText('Price'), { key: 'Enter' })).toBe(true) // not prevented: the browser saves the form
  })

  it('leaves text boxes alone', () => {
    render(<SizeForm onSave={() => {}} />)
    expect(fireEvent.keyDown(screen.getByLabelText('Note'), { key: 'Enter' })).toBe(true)
  })
})
