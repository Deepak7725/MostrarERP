import { describe, expect, it } from 'vitest'
import { advanceDue, orderButtons } from './orderActions'

const can = { resume: false, receive: true, jobCard: true, invoice: true, challan: false }
const due = { advanceRequired: 500, advanceReceived: 499.99, leftToReceive: 500.01 }
const paid = { advanceRequired: 500, advanceReceived: 500, leftToReceive: 500 }

describe('the buttons of an order', () => {
  it('leads with the next step and keeps the others in the same order', () => {
    expect(orderButtons({ status: 'Confirmed', ...due }, can)).toEqual({ main: 'receive', others: ['jobCard', 'invoice'] })
    expect(orderButtons({ status: 'Confirmed', ...paid }, can)).toEqual({ main: 'jobCard', others: ['receive', 'invoice'] })
    expect(orderButtons({ status: 'InProduction', ...paid }, can)).toEqual({ main: 'invoice', others: ['receive', 'jobCard'] })
    expect(orderButtons({ status: 'Dispatched', ...paid }, { ...can, jobCard: false, invoice: false, challan: false })).toEqual({ main: 'receive', others: [] })
  })

  it('asks for no advance once the invoice was paid instead', () => {
    const settled = { advanceRequired: 500, advanceReceived: 0, leftToReceive: 0 }
    expect(advanceDue(settled)).toBe(0)
    expect(orderButtons({ status: 'Confirmed', ...settled }, { ...can, receive: false }).main).toBe('jobCard')
    expect(advanceDue({ ...settled, leftToReceive: 200 })).toBe(200)
  })

  it('an order on hold is resumed first', () => {
    expect(orderButtons({ status: 'OnHold', ...due }, { resume: true, receive: true, jobCard: false, invoice: false, challan: false })).toEqual({ main: 'resume', others: ['receive'] })
  })

  it('a Ready order goes out before it is billed, after the advance is in', () => {
    const ready = { ...can, jobCard: false, challan: true }
    expect(orderButtons({ status: 'Ready', ...paid }, ready)).toEqual({ main: 'challan', others: ['receive', 'invoice'] })
    expect(orderButtons({ status: 'Ready', ...due }, ready)).toEqual({ main: 'receive', others: ['challan', 'invoice'] })
  })

  it('skips what the person may not do', () => {
    expect(orderButtons({ status: 'Confirmed', ...due }, { ...can, receive: false }).main).toBe('jobCard')
    expect(orderButtons({ status: 'Closed', ...paid }, { resume: false, receive: false, jobCard: false, invoice: false, challan: false })).toEqual({ main: null, others: [] })
  })
})
