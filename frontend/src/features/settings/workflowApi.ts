import { apiFetch } from '../../shared/api/http'

// Settings → Workflow, Templates and Notifications (task 0.11, spec §2.8–2.10).
// Same shapes as Application/Settings/WorkflowContracts.cs.

export interface WorkflowRules {
  quoteValidityDays: number
  /** 0 = no advance rule. */
  advancePercent: number
  allowNegativeStock: boolean
  followUpRequired: boolean
  /** Largest attachment in MB (1–50, default 10; task 1.1). */
  maxAttachmentMb: number
  version: number
}

export interface ProductionStage {
  id: number
  name: string
  sortOrder: number
  standardDays: number
  isActive: boolean
  inUse: boolean
  version: number
  /** QC check stage: Pass / Rework on the Production board (task 2.4). */
  isQc: boolean
}

export interface StatusName {
  key: string
  defaultName: string
  /** null = the standard name is shown. */
  customName: string | null
}

export interface StatusRecord {
  /** Used in the URL, for example "SalesOrder". */
  key: string
  name: string
  statuses: StatusName[]
}

export type LogoPosition = 'Left' | 'Centre' | 'Right'

export interface PrintLayout {
  document: string
  name: string
  logo: LogoPosition
  showSignature: boolean
  showBankDetails: boolean
  terms: string | null
  footer: string | null
  version: number
}

export interface MessageTemplate {
  kind: string
  name: string
  /** The blanks this message may use, for example "{CustomerName}". */
  placeholders: string[]
  whatsAppText: string
  emailSubject: string
  emailBody: string
  version: number
}

export type AlertTiming = 'None' | 'DaysBefore' | 'DaysAfter'

export interface AlertRule {
  kind: string
  name: string
  /** Plain words; "{days}" stands for the days. */
  when: string
  timing: AlertTiming
  canNotifyResponsible: boolean
  isOn: boolean
  notifyResponsible: boolean
  emailCopy: boolean
  whatsAppCopy: boolean
  days: number | null
  roleIds: number[]
  userIds: number[]
  version: number
}

export interface RecipientOption {
  id: number
  name: string
}

export interface NotificationSettings {
  alerts: AlertRule[]
  roles: RecipientOption[]
  users: RecipientOption[]
}

export const RULES_KEY = ['settings', 'workflow', 'rules'] as const
export const STAGES_KEY = ['settings', 'workflow', 'stages'] as const
export const STATUSES_KEY = ['settings', 'workflow', 'statuses'] as const
export const PRINT_KEY = ['settings', 'templates', 'print'] as const
export const MESSAGES_KEY = ['settings', 'templates', 'messages'] as const
export const NOTIFICATIONS_KEY = ['settings', 'notifications'] as const

export const getRules = (signal?: AbortSignal) => apiFetch<WorkflowRules>('/api/settings/workflow/rules', { signal })
export const saveRules = (input: WorkflowRules) => apiFetch<WorkflowRules>('/api/settings/workflow/rules', { method: 'PUT', body: input })

export const getStages = (signal?: AbortSignal) => apiFetch<ProductionStage[]>('/api/settings/workflow/stages', { signal })

export interface StageInput {
  name: string
  standardDays: number
  isActive: boolean
  version: number | null
  isQc: boolean
}

export const saveStage = (id: number | null, input: StageInput) =>
  id === null
    ? apiFetch<ProductionStage>('/api/settings/workflow/stages', { body: input })
    : apiFetch<ProductionStage>(`/api/settings/workflow/stages/${id}`, { method: 'PUT', body: input })

export const deleteStage = (id: number) => apiFetch<void>(`/api/settings/workflow/stages/${id}`, { method: 'DELETE' })

export const moveStage = (id: number, direction: 'up' | 'down') =>
  apiFetch<ProductionStage[]>(`/api/settings/workflow/stages/${id}/move`, { body: { direction } })

export const getStatuses = (signal?: AbortSignal) => apiFetch<StatusRecord[]>('/api/settings/workflow/statuses', { signal })

export const saveStatuses = (record: string, names: Array<{ key: string; customName: string | null }>) =>
  apiFetch<StatusRecord>(`/api/settings/workflow/statuses/${encodeURIComponent(record)}`, { method: 'PUT', body: { names } })

export const getPrintLayouts = (signal?: AbortSignal) => apiFetch<PrintLayout[]>('/api/settings/templates/print', { signal })

export const savePrintLayout = (document: string, input: Omit<PrintLayout, 'document' | 'name'>) =>
  apiFetch<PrintLayout>(`/api/settings/templates/print/${encodeURIComponent(document)}`, { method: 'PUT', body: input })

export const getMessages = (signal?: AbortSignal) => apiFetch<MessageTemplate[]>('/api/settings/templates/messages', { signal })

export const saveMessage = (kind: string, input: { whatsAppText: string; emailSubject: string; emailBody: string; version: number }) =>
  apiFetch<MessageTemplate>(`/api/settings/templates/messages/${encodeURIComponent(kind)}`, { method: 'PUT', body: input })

export const getNotifications = (signal?: AbortSignal) => apiFetch<NotificationSettings>('/api/settings/notifications', { signal })

export type AlertInput = Pick<AlertRule, 'isOn' | 'notifyResponsible' | 'emailCopy' | 'whatsAppCopy' | 'days' | 'roleIds' | 'userIds' | 'version'>

export const saveAlert = (kind: string, input: AlertInput) =>
  apiFetch<AlertRule>(`/api/settings/notifications/${encodeURIComponent(kind)}`, { method: 'PUT', body: input })

/** "1.5" → 1.5; null unless half-day steps from 0.5 to 365 (same rule as Domain ProductionStage.IsValidDays). */
export function parseHalfDays(raw: string): number | null {
  const text = raw.trim()
  if (!/^\d{1,3}(\.[05])?$/.test(text)) return null
  const value = Number(text)
  return value >= 0.5 && value <= 365 ? value : null
}

/** "2" → "2 days", "0.5" → "½ day", "1.5" → "1½ days". */
export function formatDays(days: number): string {
  const whole = Math.floor(days)
  const half = days - whole === 0.5 ? '½' : ''
  const text = whole === 0 ? half : `${whole}${half}`
  return `${text} ${days <= 1 ? 'day' : 'days'}`
}

/** The {Words} in a text that are not in `allowed` (case matters, same rule as the server). */
export function unknownPlaceholders(text: string, allowed: string[]): string[] {
  const found = text.match(/\{[^{}\s]*\}/g) ?? []
  return [...new Set(found.filter((p) => !allowed.includes(p)))]
}

/** Example values for the message preview. */
export const EXAMPLE_VALUES: Record<string, string> = {
  '{CustomerName}': 'Lakshmi Jewellers',
  '{DocNo}': 'QT/0042',
  '{Amount}': '₹1,02,900.00',
  '{Link}': 'https://mostrar.example/q/8F3K',
  '{CompanyName}': 'Mostrar Pack',
  '{ValidUntil}': '04-Dec-2026',
  '{DeliveryDate}': '15-Dec-2026',
  '{DueDate}': '30-Nov-2026',
}

/** The text with each known blank replaced by its example value. */
export function fillExample(text: string): string {
  return text.replace(/\{[^{}\s]*\}/g, (p) => EXAMPLE_VALUES[p] ?? p)
}

/** "{days} days before…" with the number filled in ("1 day after…" for one). */
export function describeWhen(alert: Pick<AlertRule, 'when' | 'days'>): string {
  if (alert.days === null) return alert.when
  return alert.when.replace('{days} days', alert.days === 1 ? '1 day' : `${alert.days} days`).replace('{days}', String(alert.days))
}

/** "Person responsible, Owner, Ravi Kumar" (or "Nobody"). */
export function recipientNames(alert: AlertRule, roles: RecipientOption[], users: RecipientOption[]): string {
  const names = [
    ...(alert.notifyResponsible ? ['Person responsible'] : []),
    ...alert.roleIds.map((id) => roles.find((r) => r.id === id)?.name).filter((n): n is string => !!n),
    ...alert.userIds.map((id) => users.find((u) => u.id === id)?.name).filter((n): n is string => !!n),
  ]
  return names.length > 0 ? names.join(', ') : 'Nobody'
}

/** "In app, email" — the app copy is always sent. */
export function channelNames(alert: Pick<AlertRule, 'emailCopy' | 'whatsAppCopy'>): string {
  return ['In app', ...(alert.emailCopy ? ['email'] : []), ...(alert.whatsAppCopy ? ['WhatsApp'] : [])].join(', ')
}
