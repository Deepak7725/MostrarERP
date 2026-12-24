import { useSyncExternalStore } from 'react'

/** Units the Site designer can show and accept sizes in. Storage is always whole mm; this is display and typing only. */
export type LengthUnit = 'mm' | 'cm' | 'inch'

export const LENGTH_UNITS: { value: LengthUnit; label: string }[] = [
  { value: 'mm', label: 'mm' },
  { value: 'cm', label: 'cm' },
  { value: 'inch', label: 'inch' },
]

const MM_PER: Record<LengthUnit, number> = { mm: 1, cm: 10, inch: 25.4 }
/** Decimals shown: cm to 0.1 (= whole mm), inch to 0.01 (0.25 mm). */
const DECIMALS: Record<LengthUnit, number> = { mm: 0, cm: 1, inch: 2 }

/** A stored size (whole mm) as the plain number text to show in a box, e.g. 1000 → "100" (cm), "39.37" (inch). */
export function mmToUnit(mm: number, unit: LengthUnit): string {
  return String(Number((mm / MM_PER[unit]).toFixed(DECIMALS[unit])))
}

/** What the person typed, in `unit`, as whole mm. Blank → null; anything that is not a number → NaN. */
export function unitToMm(text: string, unit: LengthUnit): number | null {
  const t = text.trim().replace(',', '.')
  if (t === '') return null
  if (!/^-?\d*\.?\d*$/.test(t) || t === '.' || t === '-') return Number.NaN
  return Math.round(Number(t) * MM_PER[unit])
}

/** A size for reading, with the unit: 1000 → "1,000 mm" · "100 cm" · "39.37 inch". */
/**
 * Task E.10: a size as Indian drawings write it, feet and inches: 15'-1", 15' 1", 15'1, 11', 15ft 1in → whole mm.
 * Null when the text is not written in feet (plain numbers go through unitToMm).
 */
export function feetInchesToMm(text: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(?:'|ft|feet)\s*-?\s*(?:(\d+(?:\.\d+)?)\s*(?:"|''|in|inch(?:es)?)?)?\s*$/i.exec(text)
  if (!m) return null
  const mm = (Number(m[1]) * 12 + Number(m[2] ?? 0)) * 25.4
  return mm > 0 ? Math.round(mm) : null
}

/** Task F.53: whole feet, for people who know their shop as "20 by 13"; only beside the real size. */
export const mmToFeet = (mm: number) => Math.round(mm / 304.8)

export function formatLength(mm: number, unit: LengthUnit): string {
  const text = Number(mmToUnit(mm, unit)).toLocaleString('en-IN', { maximumFractionDigits: DECIMALS[unit] })
  return `${text} ${unit}`
}

/** Several sizes with one unit at the end: [600, 300] → "600 × 300 mm" · "60 × 30 cm". */
export function formatSize(values: number[], unit: LengthUnit): string {
  return `${values.map((v) => Number(mmToUnit(v, unit)).toLocaleString('en-IN', { maximumFractionDigits: DECIMALS[unit] })).join(' × ')} ${unit}`
}

// ---- the person's choice: kept in this browser (like the list filters), shared by every Site designer screen ----

const KEY = 'mostrar.lengthUnit'
const listeners = new Set<() => void>()
let current: LengthUnit = read()

function read(): LengthUnit {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'cm' || saved === 'inch' ? saved : 'mm'
  } catch {
    return 'mm'
  }
}

export const getLengthUnit = () => current

export function setLengthUnit(unit: LengthUnit) {
  current = unit
  try {
    localStorage.setItem(KEY, unit)
  } catch {
    // private window: the choice lasts until the page is closed
  }
  listeners.forEach((l) => l())
}

/** The chosen unit; the component re-renders when it changes. */
export function useLengthUnit(): LengthUnit {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), getLengthUnit)
}
