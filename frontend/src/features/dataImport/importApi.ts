import { apiFetch, downloadFile } from '../../shared/api/http'

// API types for the data import (task 5.3). Same shapes as Application/Import/ImportContracts.cs.

export type ImportKind = 'Customers' | 'Products' | 'Materials' | 'OpeningStock'

export const IMPORT_KINDS: { kind: ImportKind; label: string; help: string }[] = [
  { kind: 'Customers', label: 'Customers', help: 'One row per customer, with the main contact.' },
  { kind: 'Products', label: 'Products and prices', help: 'One row per size. Rows with the same product code make one product.' },
  { kind: 'Materials', label: 'Materials', help: 'Raw materials with unit and minimum stock.' },
  { kind: 'OpeningStock', label: 'Opening stock', help: 'Stock in hand today, for materials already imported.' },
]

export interface ImportError {
  row: number
  column: string
  message: string
}

export interface ImportReport {
  kind: ImportKind
  rowsRead: number
  created: number
  saved: boolean
  notes: string[]
  errors: ImportError[]
}

export const downloadTemplate = (kind: ImportKind) => downloadFile(`/api/import/${kind}/template`)

/** Checks the file (nothing is kept) or, with save, imports it when it has no errors. */
export function runImport(kind: ImportKind, file: File, save: boolean) {
  const body = new FormData()
  body.append('file', file)
  return apiFetch<ImportReport>(`/api/import/${kind}?save=${save}`, { method: 'POST', body })
}
