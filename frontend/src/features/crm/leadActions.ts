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
