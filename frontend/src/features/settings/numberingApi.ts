import { apiFetch } from '../../shared/api/http'

// Settings → Numbering (task 0.9, spec §2.5). Same shapes as Application/Numbering/NumberingContracts.cs.

export interface NumberCounter {
  /** Null for the counter shared by all branches. */
  branchId: number | null
  branchName: string | null
  branchCode: string | null
  nextNumber: number
  /** The last number given to a document, or null when none yet. */
  lastUsed: number | null
  /** The number the next document will get, for example QT/0001. */
  nextExample: string
  version: number
}

export interface NumberSeries {
  /** Document type key, for example "Quotation" (used in the URL). */
  type: string
  name: string
  format: string
  perBranch: boolean
  counters: NumberCounter[]
  version: number
}

export interface SaveNumberSeriesInput {
  format: string
  perBranch: boolean
  nextNumbers: Array<{ branchId: number | null; nextNumber: number; version: number }>
  version: number
}

export const NUMBERING_KEY = ['settings', 'numbering'] as const

export const getNumbering = (signal?: AbortSignal) => apiFetch<NumberSeries[]>('/api/settings/numbering', { signal })

export const saveNumbering = (type: string, input: SaveNumberSeriesInput) =>
  apiFetch<NumberSeries>(`/api/settings/numbering/${encodeURIComponent(type)}`, { method: 'PUT', body: input })

// The same format rules as Domain/Numbering/NumberFormat.cs, for the live example and the error beside the box.

const TOKENS = /\{([A-Za-z]+)(?::([1-9]))?\}/g
export const FORMAT_MAX_LENGTH = 30
export const MAX_NUMBER = 999_999_999

/** Why the format can't be used, or null when it is fine. */
export function checkFormat(raw: string, perBranch: boolean): string | null {
  const format = raw.trim()
  if (!format) return 'Enter a format, for example QT/{SEQ:4}.'
  if (format.length > FORMAT_MAX_LENGTH) return `Keep the format to ${FORMAT_MAX_LENGTH} characters or fewer.`
  let seq = 0
  for (const [token, name, digits] of format.matchAll(TOKENS)) {
    if (name === 'SEQ') seq++
    else if (name !== 'BR' || digits) return `${token} is not a known token. Use {BR} and {SEQ:4}.`
  }
  const plain = format.replace(TOKENS, '')
  if (/[{}]/.test(plain)) return 'Use { } only for the tokens {BR} and {SEQ:4}.'
  if (!/^[A-Za-z0-9/\-_.]*$/.test(plain)) return 'Use only letters, digits and / - _ . in the format.'
  if (seq !== 1) return 'The format needs the number token {SEQ:4} exactly once.'
  if (perBranch && !format.includes('{BR}'))
    return "With a separate number for each branch, add {BR} (the branch code) so numbers don't repeat."
  return null
}

/** The document number a format gives, for example applyFormat('QT/{SEQ:4}', 1) = 'QT/0001'. */
export function applyFormat(format: string, sequence: number, branchCode = 'BR'): string {
  return format.trim().replace(TOKENS, (_token, name: string, digits?: string) =>
    name === 'BR' ? branchCode.toUpperCase() : String(sequence).padStart(digits ? Number(digits) : 1, '0'),
  )
}
