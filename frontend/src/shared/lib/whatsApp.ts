/**
 * wa.me link for a mobile number (10 digits = India, so 91 is added; a number with its country code is kept), or null
 * when the number is not usable.
 */
export function whatsAppLink(mobile: string, text: string): string | null {
  const digits = mobile.replace(/\D/g, '').replace(/^0+/, '')
  const number = digits.length === 10 ? `91${digits}` : digits
  if (number.length < 11 || number.length > 15) return null
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}
