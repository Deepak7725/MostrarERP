import { describe, expect, it } from 'vitest'
import { approvedDesign, type QuotationDesign, type QuotationDesignList } from './designsApi'

const design = (revision: string, status: QuotationDesign['status']): QuotationDesign => ({
  id: revision.charCodeAt(0), revision, status, sentOn: null, feedback: null, approvedOn: null, approvedBy: null, photoId: null, fileCount: 0,
  canDelete: false, version: 1,
})
const list = (items: QuotationDesign[]): QuotationDesignList => ({
  items, contactNames: [], canEdit: true,
  statusNames: { InDesign: 'In design', SentForApproval: 'Sent for approval', ChangesAsked: 'Changes asked', Approved: 'Approved' },
})

describe('design revisions', () => {
  it('shows the approved revision, and nothing before one is approved', () => {
    expect(approvedDesign(undefined)).toBeUndefined()
    expect(approvedDesign(list([design('B', 'SentForApproval'), design('A', 'ChangesAsked')]))).toBeUndefined()
    expect(approvedDesign(list([design('B', 'Approved'), design('A', 'ChangesAsked')]))?.revision).toBe('B')
  })
})
