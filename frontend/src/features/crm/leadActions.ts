import type { NextStepState } from '../../shared/ui'
import type { LeadStatus } from './leadsApi'

export type LeadAction = 'newDesign' | 'openDesign' | 'newQuotation' | 'convert' | 'followUp'

/** The next step at each status, then what to offer when the person may not do it. A closed lead has no next step. */
const NEXT_STEPS: Record<LeadStatus, LeadAction[]> = {
  New: ['newDesign', 'followUp', 'newQuotation', 'convert'],
  Contacted: ['newDesign', 'followUp', 'newQuotation', 'convert'],
  RequirementTaken: ['openDesign', 'newQuotation', 'followUp', 'convert'],
  // The wait is for the customer's answer; Customer said yes on the quotation asks for the customer details when it is yes (task F.47).
  Quoted: ['followUp', 'convert'],
  OnHold: ['followUp', 'convert'],
  Won: [],
  Lost: [],
}

/** The one main button of a lead: the first next step this person can take. */
export const leadMainAction = (status: LeadStatus, can: Record<LeadAction, boolean>): LeadAction | null =>
  NEXT_STEPS[status].find((action) => can[action]) ?? null

const TEXT: Record<LeadAction, string> = {
  newDesign: 'measure the shop and make the design',
  openDesign: 'finish the design, then make the quotation',
  newQuotation: 'make the quotation',
  convert: 'add the customer’s details',
  followUp: 'call the customer and note what they say',
}

/**
 * The lead's next-step line and its main button (task G.6, the same idea as quotationNext).
 * `who`: who may do it; no entry means that module is off, or it cannot be done now.
 */
export function leadNext(
  status: LeadStatus, can: Record<LeadAction, boolean>, who: Partial<Record<LeadAction, string>>,
): { state: NextStepState; main: LeadAction | null } {
  if (status === 'Won') return { state: { kind: 'done', text: 'This lead is now a customer.' }, main: null }
  if (status === 'Lost') return { state: { kind: 'stopped', text: 'This lead was lost. Use Change status if they ask again.' }, main: null }
  const text = (action: LeadAction) => status === 'Quoted' && action === 'followUp' ? 'ask the customer about the quotation' : TEXT[action]
  const main = leadMainAction(status, can)
  if (main) return { state: { kind: 'next', text: text(main) }, main }
  const first = NEXT_STEPS[status].find((action) => who[action]) ?? 'followUp'
  return { state: { kind: 'waiting', who: who[first] ?? 'the Owner', text: text(first) }, main: null }
}
