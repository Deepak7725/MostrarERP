import { describe, expect, it } from 'vitest'
import { contactSchema, customerSchema, formField, showroomSchema, toNewCustomerInput, type CustomerValues } from './customerSchema'

const valid: CustomerValues = {
  businessName: 'Ruby Jewels', gstin: '', pan: '', addressLine1: '12 Main Road', addressLine2: '', city: 'Coimbatore', pinCode: '',
  stateCode: '33', assignedToId: '1', paymentTermDays: '30', notes: '', isActive: true,
  contactName: 'Mr Raju', contactRole: '', contactMobile: '98470 12345', contactEmail: '',
  addShowroom: false, showroomName: '', showroomAddressLine1: '', showroomAddressLine2: '', showroomCity: '', showroomPinCode: '',
  showroomStateCode: '', showroomContactName: '', showroomContactMobile: '',
}

const errorsOf = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[] }> } }) =>
  result.success ? [] : result.error!.issues.map((i) => String(i.path[0])).sort()

describe('customer form rules (task 1.4)', () => {
  const adding = customerSchema(true)

  it('accepts the basic form with a first contact', () => {
    expect(errorsOf(adding.safeParse(valid))).toEqual([])
  })

  it('needs name, billing address, city, state and the first contact when adding', () => {
    const empty = { ...valid, businessName: '', addressLine1: ' ', city: '', stateCode: '', contactName: '', contactMobile: '123' }
    expect(errorsOf(adding.safeParse(empty))).toEqual(['addressLine1', 'businessName', 'city', 'contactMobile', 'contactName', 'stateCode'])
  })

  it('does not ask for a contact when editing', () => {
    expect(errorsOf(customerSchema(false).safeParse({ ...valid, contactName: '', contactMobile: '' }))).toEqual([])
  })

  it('checks the GSTIN check digit, PAN shape, PIN code and payment terms', () => {
    expect(errorsOf(adding.safeParse({ ...valid, gstin: '33ABCDE1234F1Z7', pan: 'abcde1234f' }))).toEqual([])
    expect(errorsOf(adding.safeParse({ ...valid, gstin: '33ABCDE1234F1Z5' }))).toEqual(['gstin'])
    expect(errorsOf(adding.safeParse({ ...valid, pan: 'ABC' }))).toEqual(['pan'])
    expect(errorsOf(adding.safeParse({ ...valid, pinCode: '012345' }))).toEqual(['pinCode'])
    expect(errorsOf(adding.safeParse({ ...valid, paymentTermDays: '400' }))).toEqual(['paymentTermDays'])
    expect(errorsOf(adding.safeParse({ ...valid, paymentTermDays: '' }))).toEqual(['paymentTermDays'])
  })

  it('asks for the showroom name only when a showroom is added', () => {
    expect(errorsOf(adding.safeParse({ ...valid, addShowroom: true }))).toEqual(['showroomName'])
    expect(errorsOf(adding.safeParse({ ...valid, addShowroom: true, showroomName: 'Town Hall', showroomContactMobile: '12' }))).toEqual(['showroomContactMobile'])
  })

  it('reads the state from a valid GSTIN and lets the showroom start from the billing address', () => {
    const input = toNewCustomerInput({ ...valid, stateCode: '29', gstin: '33ABCDE1234F1Z7', addShowroom: true, showroomName: 'Town Hall' }, true)
    expect(input.customer.stateCode).toBe('33')
    expect(input.customer.paymentTermDays).toBe(30)
    expect(input.contact).toMatchObject({ name: 'Mr Raju', isPrimary: true })
    expect(input.showroom).toMatchObject({ name: 'Town Hall', addressLine1: '12 Main Road', city: 'Coimbatore', stateCode: '33' })
    expect(toNewCustomerInput(valid, false).customer.assignedToId).toBeNull()
    expect(toNewCustomerInput(valid, true).showroom).toBeNull()
  })

  it('maps the server field names onto the form fields', () => {
    expect(formField('customer.gstin')).toBe('gstin')
    expect(formField('newCustomer.customer.businessName')).toBe('businessName')
    expect(formField('newCustomer.contact.mobile')).toBe('contactMobile')
    expect(formField('showroom.name')).toBe('showroomName')
    expect(formField('existingCustomerId')).toBe('existingCustomerId')
  })

  it('checks a contact and a showroom dialog', () => {
    expect(errorsOf(contactSchema.safeParse({ name: '', role: '', mobile: '1', email: 'x', isPrimary: false }))).toEqual(['email', 'mobile', 'name'])
    expect(errorsOf(contactSchema.safeParse({ name: 'Mrs Rani', role: 'Manager', mobile: '98470 55555', email: '', isPrimary: true }))).toEqual([])
    expect(errorsOf(showroomSchema.safeParse({ name: '', addressLine1: '', addressLine2: '', city: '', pinCode: '', stateCode: '', contactName: '', contactMobile: '9' })))
      .toEqual(['addressLine1', 'city', 'contactMobile', 'name', 'stateCode'])
  })
})
