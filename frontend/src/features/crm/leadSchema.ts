import { z } from 'zod'
import { MOBILE_PATTERN } from '../../shared/lib/india'
import { todayIst } from './leadsApi'

// Same rules as the API's SaveLeadRequestValidator (Application/Crm/LeadContracts.cs). The server checks again.

export interface LeadFormRules {
  /** Settings → Workflow: an open lead must have a next follow-up date. */
  followUpRequired: boolean
  /** The date already saved: it may stay even when it has passed (an overdue follow-up). */
  savedFollowUp: string | null
}

export function leadSchema(rules: LeadFormRules) {
  return z
    .object({
      sourceId: z.string().min(1, 'Choose where the enquiry came from.'),
      businessName: z.string().trim().min(1, 'Enter the showroom name.').max(150, 'Use at most 150 characters.'),
      contactName: z.string().trim().min(1, "Enter the contact person's name.").max(100, 'Use at most 100 characters.'),
      mobile: z.string().trim().regex(MOBILE_PATTERN, 'Enter a 10-digit mobile number, like 98470 12345.'),
      email: z.string().trim().max(200).refine((v) => v === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Enter a valid email, or leave it empty.'),
      city: z.string().trim().max(100, 'Use at most 100 characters.'),
      stateCode: z.string().min(1, 'Choose the state.'),
      assignedToId: z.string(),
      nextFollowUpDate: z.string(),
      notes: z.string().trim().max(2000, 'Use at most 2000 characters.'),
    })
    .superRefine((v, ctx) => {
      if (rules.followUpRequired && v.nextFollowUpDate === '')
        ctx.addIssue({ code: 'custom', path: ['nextFollowUpDate'], message: 'Pick the next follow-up date.' })
      if (v.nextFollowUpDate !== '' && v.nextFollowUpDate !== rules.savedFollowUp && v.nextFollowUpDate < todayIst())
        ctx.addIssue({ code: 'custom', path: ['nextFollowUpDate'], message: 'Pick today or a later date.' })
    })
}

export type LeadValues = z.infer<ReturnType<typeof leadSchema>>
