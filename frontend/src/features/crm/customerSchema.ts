import { z } from 'zod'
import { isValidGstin, MOBILE_PATTERN } from '../../shared/lib/india'
import type { ContactInput, CustomerInput, NewCustomerInput, ShowroomInput } from './customersApi'

// Same rules as the API's validators (Application/Crm/CustomerContracts.cs). The server checks again.

const email = z.string().trim().max(200).refine((v) => v === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Enter a valid email, or leave it empty.')
const pin = z.string().trim().refine((v) => v === '' || /^[1-9][0-9]{5}$/.test(v), 'Enter a 6-digit PIN code, like 641105.')

/** The customer form. A new customer (or a converted lead) also holds its first contact and, optionally, its first showroom. */
export function customerSchema(isNew: boolean) {
  return z
    .object({
      businessName: z.string().trim().min(1, 'Enter the business name.').max(150, 'Use at most 150 characters.'),
      gstin: z.string().trim().toUpperCase().refine((v) => v === '' || isValidGstin(v), 'Enter a valid 15-character GSTIN, like 33ABCDE1234F1Z7.'),
      pan: z.string().trim().toUpperCase().refine((v) => v === '' || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v), 'Enter a valid 10-character PAN, like ABCDE1234F.'),
      addressLine1: z.string().trim().min(1, 'Enter the billing address.').max(200, 'Use at most 200 characters.'),
      addressLine2: z.string().trim().max(200, 'Use at most 200 characters.'),
      city: z.string().trim().min(1, 'Enter the city.').max(100, 'Use at most 100 characters.'),
      pinCode: pin,
      stateCode: z.string().min(1, 'Choose the state.'),
      assignedToId: z.string(),
      paymentTermDays: z.string().trim().refine((v) => /^\d{1,3}$/.test(v) && Number(v) <= 365, 'Enter 0 to 365 days.'),
      notes: z.string().trim().max(2000, 'Use at most 2000 characters.'),
      isActive: z.boolean(),
      // First contact and showroom: used only when adding.
      contactName: z.string().trim().max(100, 'Use at most 100 characters.'),
      contactRole: z.string().trim().max(100, 'Use at most 100 characters.'),
      contactMobile: z.string().trim(),
      contactEmail: email,
      addShowroom: z.boolean(),
      showroomName: z.string().trim().max(150, 'Use at most 150 characters.'),
      showroomAddressLine1: z.string().trim().max(200, 'Use at most 200 characters.'),
      showroomAddressLine2: z.string().trim().max(200, 'Use at most 200 characters.'),
      showroomCity: z.string().trim().max(100, 'Use at most 100 characters.'),
      showroomPinCode: pin,
      showroomStateCode: z.string(),
      showroomContactName: z.string().trim().max(100, 'Use at most 100 characters.'),
      showroomContactMobile: z.string().trim(),
    })
    .superRefine((v, ctx) => {
      const need = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
      if (isNew && v.contactName === '') need('contactName', "Enter the contact person's name.")
      if (isNew && !MOBILE_PATTERN.test(v.contactMobile)) need('contactMobile', 'Enter a 10-digit mobile number, like 98470 12345.')
      if (isNew && v.addShowroom && v.showroomName === '') need('showroomName', 'Enter the showroom name.')
      if (isNew && v.addShowroom && v.showroomContactMobile !== '' && !MOBILE_PATTERN.test(v.showroomContactMobile))
        need('showroomContactMobile', 'Enter a 10-digit mobile number, or leave it empty.')
    })
}

export type CustomerValues = z.infer<ReturnType<typeof customerSchema>>

const blank = (v: string) => v.trim() || null

/** The customer's own fields as the API wants them. The state follows the GSTIN when there is a valid one (the server does too). */
export function toCustomerInput(v: CustomerValues, canAssign: boolean, version: number | null): CustomerInput {
  const gstin = blank(v.gstin)
  return {
    businessName: v.businessName.trim(),
    gstin,
    pan: blank(v.pan),
    addressLine1: v.addressLine1.trim(),
    addressLine2: blank(v.addressLine2),
    city: v.city.trim(),
    pinCode: blank(v.pinCode),
    stateCode: gstin ? gstin.slice(0, 2) : v.stateCode,
    assignedToId: canAssign ? Number(v.assignedToId) : null,
    paymentTermDays: Number(v.paymentTermDays),
    notes: blank(v.notes),
    isActive: v.isActive,
    version,
  }
}

/** A new customer: details, first contact and (when ticked) first showroom. A blank showroom address means the billing address. */
export function toNewCustomerInput(v: CustomerValues, canAssign: boolean): NewCustomerInput {
  const customer = toCustomerInput(v, canAssign, null)
  const showroom: ShowroomInput | null = v.addShowroom
    ? {
        name: v.showroomName.trim(),
        addressLine1: v.showroomAddressLine1.trim() || customer.addressLine1,
        addressLine2: v.showroomAddressLine1.trim() ? blank(v.showroomAddressLine2) : customer.addressLine2,
        city: v.showroomCity.trim() || customer.city,
        pinCode: v.showroomAddressLine1.trim() ? blank(v.showroomPinCode) : customer.pinCode,
        stateCode: v.showroomStateCode || customer.stateCode,
        contactName: blank(v.showroomContactName),
        contactMobile: blank(v.showroomContactMobile),
        version: null,
      }
    : null
  const contact: ContactInput = { name: v.contactName.trim(), role: blank(v.contactRole), mobile: v.contactMobile.trim(), email: blank(v.contactEmail), isPrimary: true, version: null }
  return { customer, contact, showroom }
}

/** Maps the server's field names ("customer.gstin", "contact.mobile", "showroom.name") onto the form's. */
export function formField(serverKey: string): string {
  const key = serverKey.replace(/^newCustomer\./, '')
  const [group, ...rest] = key.split('.')
  if (rest.length === 0) return group
  const name = rest.join('.')
  return group === 'customer' ? name : group + name.charAt(0).toUpperCase() + name.slice(1)
}

// Dialogs on the customer page: one contact, one showroom.

export const contactSchema = z.object({
  name: z.string().trim().min(1, "Enter the contact person's name.").max(100, 'Use at most 100 characters.'),
  role: z.string().trim().max(100, 'Use at most 100 characters.'),
  mobile: z.string().trim().regex(MOBILE_PATTERN, 'Enter a 10-digit mobile number, like 98470 12345.'),
  email,
  isPrimary: z.boolean(),
})

export type ContactValues = z.infer<typeof contactSchema>

export const showroomSchema = z.object({
  name: z.string().trim().min(1, 'Enter the showroom name.').max(150, 'Use at most 150 characters.'),
  addressLine1: z.string().trim().min(1, 'Enter the address.').max(200, 'Use at most 200 characters.'),
  addressLine2: z.string().trim().max(200, 'Use at most 200 characters.'),
  city: z.string().trim().min(1, 'Enter the city.').max(100, 'Use at most 100 characters.'),
  pinCode: pin,
  stateCode: z.string().min(1, 'Choose the state.'),
  contactName: z.string().trim().max(100, 'Use at most 100 characters.'),
  contactMobile: z.string().trim().refine((v) => v === '' || MOBILE_PATTERN.test(v), 'Enter a 10-digit mobile number, or leave it empty.'),
})

export type ShowroomValues = z.infer<typeof showroomSchema>
