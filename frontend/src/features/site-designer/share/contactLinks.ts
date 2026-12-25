import { MOBILE_PATTERN } from '../../../shared/lib/india'
import { whatsAppLink } from '../../../shared/lib/whatsApp'

/** The customer's ways to reach the company (task H.10). WhatsApp only for an Indian mobile number; null = no button. */
export function contactLinks(phone: string | null | undefined, design: string): { call: string | null; whatsApp: string | null } {
  const number = (phone ?? '').replace(/[^\d+]/g, '')
  return {
    call: number ? `tel:${number}` : null,
    // A number that starts with 0 may be a landline (080 1234 5678): no WhatsApp button then.
    whatsApp: MOBILE_PATTERN.test(number) ? whatsAppLink(number, `Hello, I am looking at the 3D design of ${design}.`) : null,
  }
}
