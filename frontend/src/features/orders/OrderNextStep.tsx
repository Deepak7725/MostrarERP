import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Button, NextStep } from '../../shared/ui'
import { SCREENS, usePermission } from '../auth/permissions'
import { orderNext } from './orderActions'
import { getOrder, getOrderOptions, ORDER_OPTIONS_KEY, orderKey } from './ordersApi'
import { useOrderRights } from './useOrderRights'

/**
 * The line of a finished record that belongs to an order (challan, installation, invoice…; task G.6): this one is done, and what the
 * order needs next. `done`: one sentence about this record, with its full stop. Someone who may not see the order reads only that.
 */
export function OrderNextStep({ orderId, done }: { orderId: number; done: string }) {
  const canSee = usePermission(SCREENS.orders, 'view')
  const rights = useOrderRights()
  const { data: o } = useQuery({ queryKey: orderKey(orderId), queryFn: ({ signal }) => getOrder(orderId, signal), enabled: canSee })
  const { data: options } = useQuery({ queryKey: ORDER_OPTIONS_KEY, queryFn: ({ signal }) => getOrderOptions(signal), enabled: canSee })
  if (!o || !options) return <NextStep state={{ kind: 'done', text: done }} />
  const { state } = orderNext(o, rights(o), options.doers)
  const rest = state.kind === 'next' ? `Next on the order: ${state.text}.` : state.kind === 'waiting' ? `The order waits for ${state.who}: ${state.text}.` : state.text
  return (
    <NextStep
      state={{ kind: 'done', text: `${done} ${rest}` }}
      action={<Button asChild variant={state.kind === 'next' ? 'primary' : 'secondary'}><Link to={`/orders/${o.id}`}>{state.kind === 'done' ? 'Back to the order' : 'Open the order'}</Link></Button>}
    />
  )
}
