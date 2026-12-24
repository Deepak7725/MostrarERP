import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useToast } from '../../shared/ui'
import { recordKey } from '../../shared/records/recordsApi'
import { ORDERS_KEY, type Order } from '../orders/ordersApi'
import { saveProblem } from '../settings/saveProblem'
import { cardFromOrder } from './jobCardSchema'
import { createJobCard, getJobCardDefaults, JOB_CARDS_KEY, moveJob, TAP_MS } from './jobCardsApi'

/**
 * "Start making" on the order (task G.2): one job card with every line, made and started in one save. The server never makes a
 * second one, so tapping again after a lost answer is safe. A refusal (the advance is missing) says why, and the order is read
 * again, so its main button becomes Receive payment.
 */
export function useStartMaking() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [starting, setStarting] = useState(false)

  const refresh = (orderId: number) => Promise.all([
    queryClient.invalidateQueries({ queryKey: JOB_CARDS_KEY }),
    queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
    queryClient.invalidateQueries({ queryKey: recordKey('sales-order', orderId) }),
  ])

  const undo = async (orderId: number, card: { id: number; number: string; version: number }) => {
    try {
      await moveJob(card.id, 'undo-move', { version: card.version })
      toast({ tone: 'success', title: `${card.number}: undone, not started` })
    } catch (err) {
      toast({ tone: 'error', title: `${card.number} not undone`, description: saveProblem(err, 'job card').message })
    }
    await refresh(orderId)
  }

  const start = async (order: Order) => {
    setStarting(true)
    try {
      const { targetDate } = await getJobCardDefaults(order.id)
      const [card] = await Promise.all([
        createJobCard(order.id, cardFromOrder(order, targetDate), true),
        new Promise((r) => setTimeout(r, TAP_MS)),
      ])
      const stage = card.stages.find((s) => s.status === 'InProgress')
      toast({
        tone: 'success',
        title: `${card.number}: ${stage ? `${stage.name} started` : 'already made'}`,
        action: stage && { label: 'Undo', onClick: () => void undo(order.id, card) },
      })
    } catch (err) {
      toast({ tone: 'error', title: 'Work not started', description: saveProblem(err, 'order').message })
    }
    await refresh(order.id)
    setStarting(false)
  }

  return { start, starting }
}
