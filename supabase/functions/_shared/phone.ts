/** One normalizer for every phone that identifies an owner account: login, account creation, PIN reset.
 *  Returns E.164 ("+<country code><national>") or null. Egyptian numbers keep every legacy shape
 *  (01XXXXXXXXX, 1XXXXXXXXX, 20XXXXXXXXXX, +20...); any other number is accepted with its country code
 *  typed with "+", with "00", or bare (966562913998) — owners abroad type it all three ways. */

/** Fewest digits accepted for a bare international number (country code + national, no "+"). */
const BARE_INTERNATIONAL_MIN_DIGITS = 11

export function normalizePhone(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const raw = input.trim()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776))
  const digits = raw.replace(/[^0-9]/g, '')
  let normalized: string

  if (raw.startsWith('00') && digits.length > 2) normalized = `+${digits.slice(2)}`
  else if (digits.length === 11 && digits.startsWith('01')) normalized = `+20${digits.slice(1)}`
  else if (digits.length === 10 && digits.startsWith('1')) normalized = `+20${digits}`
  else if (digits.length === 12 && digits.startsWith('20')) normalized = `+${digits}`
  else if (raw.startsWith('+')) normalized = `+${digits}`
  // Country code typed without "+" (966562913998). The 11-digit floor keeps a national number
  // that lost its country code from being read as another country's number, and a bare "20…"
  // that is not the 12-digit Egyptian form is still rejected.
  else if (!digits.startsWith('0') && !digits.startsWith('20')
    && digits.length >= BARE_INTERNATIONAL_MIN_DIGITS && digits.length <= 15) normalized = `+${digits}`
  else return null

  const normalizedDigits = normalized.slice(1)
  if (normalizedDigits.length < 8 || normalizedDigits.length > 15 || normalizedDigits.startsWith('0')) return null
  return normalized
}

/** A stored account phone: already E.164, one "+" and 8–15 digits. */
export function isE164Phone(phone: unknown): phone is string {
  return typeof phone === 'string' && /^\+[1-9]\d{7,14}$/.test(phone)
}
