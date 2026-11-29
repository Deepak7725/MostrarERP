import { apiFetch, downloadFile, queryString } from '../../shared/api/http'

// API types for reports (task 5.2). Same shapes as Application/Reports/ReportContracts.cs.

export interface ReportInfo {
  key: string
  area: string
  name: string
  description: string
  usesDates: boolean
  usesMaterial: boolean
}

export type ReportFormat = 'text' | 'number' | 'money' | 'date' | 'month' | 'percent'

export interface ReportColumn {
  key: string
  header: string
  format: ReportFormat
  total: boolean
}

export type ReportValue = string | number | null

export interface ReportResult {
  info: ReportInfo
  from: string | null
  to: string | null
  columns: ReportColumn[]
  rows: ReportValue[][]
  totals: ReportValue[] | null
}

export interface ReportQuery {
  from: string
  to: string
  materialId: string
}

export const REPORTS_KEY = ['reports'] as const

const params = (q: ReportQuery, info: ReportInfo) =>
  queryString({ from: info.usesDates ? q.from : '', to: info.usesDates ? q.to : '', materialId: info.usesMaterial ? q.materialId : '' })

export const getReports = (signal?: AbortSignal) => apiFetch<ReportInfo[]>('/api/reports', { signal })
export const getReport = (info: ReportInfo, q: ReportQuery, signal?: AbortSignal) => apiFetch<ReportResult>(`/api/reports/${info.key}?${params(q, info)}`, { signal })
export const exportReport = (info: ReportInfo, q: ReportQuery) => downloadFile(`/api/reports/${info.key}/export?${params(q, info)}`)
