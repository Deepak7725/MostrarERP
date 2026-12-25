import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { useToast } from '../../shared/ui'
import { saveProblem } from '../settings/saveProblem'
import { createInvoice, INVOICES_KEY } from './invoicesApi'

/** Make invoice, on the order and on a "bill again" credit note: opens the new draft, or the draft the order has already. */
export function useMakeInvoice() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const [making, setMaking] = useState(false)
  const make = async (orderId: number) => {
    setMaking(true)
    try {
      const draft = await createInvoice(orderId)
      await queryClient.invalidateQueries({ queryKey: INVOICES_KEY })
      void navigate(`/invoices/${draft.id}`)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'order').message })
    } finally {
      setMaking(false)
    }
  }
  return { make, making }
}
