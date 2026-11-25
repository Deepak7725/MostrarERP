import { describe, expect, it } from 'vitest'
import { enquiryAddress, personValue } from './websiteApi'

describe('Settings → Website (task 1.5)', () => {
  it('shows "First active Owner" when nobody is chosen', () => {
    expect(personValue(null)).toBe('')
    expect(personValue(12)).toBe('12')
  })

  it('gives the address the website form posts to', () => {
    expect(enquiryAddress('https://erp.mostrarpack.com')).toBe('https://erp.mostrarpack.com/api/public/enquiries')
  })
})
