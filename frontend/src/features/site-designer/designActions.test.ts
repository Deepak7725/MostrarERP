import { describe, expect, it } from 'vitest'
import { designButtons } from './designActions'

const none = { canEdit: false, canMakeQuotation: false, quotation: null, canRevise: false, canMarkShown: false, canDelete: false }
const quotation = { id: 7, number: 'QT/26-27/0007', versionNumber: 1 } as Parameters<typeof designButtons>[0]['quotation']

describe('the header buttons of a shop design', () => {
  it('a draft: edit, then make quotation', () => {
    const draft = { ...none, canEdit: true, canMakeQuotation: true, canRevise: true, canMarkShown: true, canDelete: true }
    expect(designButtons(draft, false)).toEqual({ header: ['edit', 'makeQuotation'], more: ['revise', 'markShown', 'print', 'delete'] })
    expect(designButtons(draft, true)).toEqual({ header: ['edit'], more: ['makeQuotation', 'revise', 'markShown', 'print', 'delete'] })
  })

  it('shown to the customer: make quotation, then new revision', () => {
    expect(designButtons({ ...none, canMakeQuotation: true, canRevise: true }, false)).toEqual({ header: ['makeQuotation', 'revise'], more: ['print'] })
  })

  it('quoted: open quotation, then new revision', () => {
    expect(designButtons({ ...none, quotation, canRevise: true }, false)).toEqual({ header: ['openQuotation', 'revise'], more: ['print'] })
  })

  it('an older revision, view only: print', () => {
    expect(designButtons(none, false)).toEqual({ header: ['print'], more: [] })
    expect(designButtons(none, true)).toEqual({ header: ['print'], more: [] })
  })

  it('delete is never a header button, also when only print is left', () => {
    expect(designButtons({ ...none, canDelete: true }, false)).toEqual({ header: ['print'], more: ['delete'] })
  })
})
