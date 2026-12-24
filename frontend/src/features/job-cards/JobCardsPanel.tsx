import { useQuery } from '@tanstack/react-query'
import { DataTable, State } from '../../shared/ui'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { getJobCardOptions, getJobCards, JOB_CARD_OPTIONS_KEY, jobCardStatusName, JOB_CARDS_KEY } from './jobCardsApi'
import { jobCardColumns } from './jobCardColumns'

/** The job cards of one order (its Job cards tab). */
export function JobCardsPanel({ orderId }: { orderId: number }) {
  const canCreate = usePermission(SCREENS.jobCards, 'create')
  const who = useWho()
  const params = { sort: 'number', search: '', status: 'all', orderId: String(orderId), page: 1, pageSize: 100 }
  const { data, isPending, isLoadingError: isError } = useQuery({ queryKey: [...JOB_CARDS_KEY, 'list', params], queryFn: ({ signal }) => getJobCards(params, signal) })
  const { data: options } = useQuery({ queryKey: JOB_CARD_OPTIONS_KEY, queryFn: ({ signal }) => getJobCardOptions(signal) })
  if (isError) return <State kind="error" title="Could not load the job cards" />
  return (
    <DataTable
      caption="Job cards"
      columns={jobCardColumns((key) => jobCardStatusName(options, key), false)}
      data={data?.items ?? []}
      getRowId={(j) => String(j.id)}
      loading={isPending}
      empty={<State title="No job cards yet" description={canCreate ? 'Start making, at the top of this order, makes the first one.' : `Job cards are made by ${who(SCREENS.jobCards, 'create')}.`} />}
    />
  )
}
