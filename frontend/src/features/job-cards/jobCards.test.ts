import { describe, expect, it } from 'vitest'
import type { Order } from '../orders/ordersApi'
import { cardFromOrder, componentsFromOrder, jobCardSchema, newComponent, toInput } from './jobCardSchema'

describe('job card form', () => {
  const valid = { title: 'Counter 1', targetDate: '2026-12-20', notes: '', components: [{ ...newComponent(), name: 'Main base', size: '86.4 × 40.4 × 1' }] }

  it('accepts a card with one component and sends blanks as null', () => {
    const parsed = jobCardSchema.parse(valid)
    expect(toInput(parsed)).toEqual({
      title: 'Counter 1',
      targetDate: '2026-12-20',
      notes: null,
      components: [{ name: 'Main base', size: '86.4 × 40.4 × 1', quantity: 1, material: null, finish: null, notes: null }],
    })
  })

  it('asks for a title, a component name and a whole quantity of 1 or more', () => {
    const bad = jobCardSchema.safeParse({ ...valid, title: ' ', components: [{ ...newComponent(), name: '', quantity: '0' }] })
    expect(bad.success).toBe(false)
    const messages = bad.error?.issues.map((i) => i.message)
    expect(messages).toContain('Enter a title, for example Counter 1, main showcase.')
    expect(messages).toContain('Enter the component name.')
    expect(messages).toContain('Enter a whole number of 1 or more.')
    expect(jobCardSchema.safeParse({ ...valid, components: [] }).success).toBe(false)
  })

  it('copies one component per ordered product, never fewer than 1 piece', () => {
    const order = { lines: [
      { description: 'Counter set', quantity: 0.4, finish: 'Matt', colour: 'Navy', variantLabel: 'Standard', lengthMm: 300, widthMm: 120, heightMm: 300 },
      { description: 'Ring block', quantity: 9, finish: null, colour: null, variantLabel: null, lengthMm: null, widthMm: null, heightMm: null },
    ] } as unknown as Order
    expect(componentsFromOrder(order, 'cm')).toEqual([
      { name: 'Counter set', size: '30 × 12 × 30 cm', quantity: '1', material: '', finish: 'Matt Navy', notes: 'Standard' },
      { name: 'Ring block', size: '', quantity: '9', material: '', finish: '', notes: '' },
    ])
  })

  it('Start making: a long description is split into name and notes, and the card always fits the form', () => {
    const line = (description: string) => ({ description, quantity: 1, finish: 'F'.repeat(100), colour: 'Navy', variantLabel: 'Large', lengthMm: null, widthMm: null, heightMm: null })
    const order = { number: 'SO/0007', customerName: 'S'.repeat(150), lines: [
      line('Wall unit\r\nWith lights\nGlass doors'), line(`${'Counter '.repeat(20)}end`), line(`A\n${'x'.repeat(498)}`), line('y'.repeat(500)),
    ] } as unknown as Order
    const card = cardFromOrder(order, '2027-01-20')
    expect(card.title).toHaveLength(150)
    expect(card.title).toMatch(/… · SO\/0007$/)
    expect(card.components[0]).toMatchObject({ name: 'Wall unit', notes: 'Large · With lights · Glass doors' })
    expect(card.components[1]).toMatchObject({ name: 'Counter '.repeat(18).trim(), notes: 'Large · Counter Counter end' })
    expect(card.components[2].notes).toMatch(/…$/)
    expect(jobCardSchema.safeParse({ ...card, notes: '', components: card.components.map((c) => ({ ...c, quantity: '1', size: '', material: '' })) }).success).toBe(true)
  })
})
