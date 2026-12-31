import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { useToast } from '../../shared/ui'
import { recordKey } from '../../shared/records/recordsApi'
import { makeQuotationFromDesign, quotationKey, QUOTATIONS_KEY } from '../quotations/quotationsApi'
import { saveProblem } from '../settings/saveProblem'
import { designNo, SITE_DESIGNS_KEY, type ShopDesign } from './siteDesignsApi'

/** Make quotation (task D.7): a Draft counted from this revision, opened in the editor to add charges and discounts. */
export function useDesignQuotation() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  const [making, setMaking] = useState(false)
  const make = async (d: Pick<ShopDesign, 'id' | 'number' | 'revision'>) => {
    setMaking(true)
    try {
      const quote = await makeQuotationFromDesign(d.id)
      queryClient.setQueryData(quotationKey(quote.id), quote)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUOTATIONS_KEY }),
        queryClient.invalidateQueries({ queryKey: SITE_DESIGNS_KEY }),
        queryClient.invalidateQueries({ queryKey: recordKey('shop-design', d.id) }),
      ])
      toast({ tone: 'success', title: `Quotation ${quote.number} made from ${designNo(d)}` })
      // Lines that lost typed values are named on the quotation's page, so go there first (task F.47).
      if (quote.notCarried) return void navigate(`/quotations/${quote.id}`, { state: { notCarried: quote.notCarried } })
      void navigate(quote.canEdit ? `/quotations/${quote.id}/edit` : `/quotations/${quote.id}`)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'quotation').message })
    } finally {
      setMaking(false)
    }
  }
  return { make, making }
}
