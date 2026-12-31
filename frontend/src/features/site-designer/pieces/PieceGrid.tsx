import { useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Button, Pagination, SearchInput, Skeleton, State } from '../../../shared/ui'
import { useSearchPause } from '../../../shared/hooks/useSearchPause'
import { getSiteDesigns, SITE_DESIGNS_KEY, type ShopDesignListItem } from '../siteDesignsApi'
import { DesignPicture } from './PiecePicture'
import styles from './Pieces.module.css'

const PAGE_SIZE = 12

/** Saved designs as cards with a picture, newest first (tasks K.4, K.6). `children` draws what stands under a card's picture. */
export function PieceGrid({ kind, label, status = 'current', empty, picture, children }: {
  kind: 'shared' | 'counters' | 'shops'
  label: string
  status?: 'current' | 'Draft'
  empty: ReactNode
  /** Wraps the picture: a link or a button. */
  picture: (d: ShopDesignListItem, drawing: ReactNode) => ReactNode
  children: (d: ShopDesignListItem) => ReactNode
}) {
  const [search, setSearch] = useState('')
  const term = useSearchPause(search)
  const [page, setPage] = useState(1)
  const [asked, setAsked] = useState(term)
  if (asked !== term) {
    setAsked(term)
    setPage(1)
  }
  const params = { kind, status, search: term, assignedToId: '', sort: '-updatedAtUtc', page, pageSize: PAGE_SIZE }
  const { data, isPending, isPlaceholderData, isLoadingError, refetch } = useQuery({
    queryKey: [...SITE_DESIGNS_KEY, 'list', params], queryFn: ({ signal }) => getSiteDesigns(params, signal), placeholderData: keepPreviousData,
  })
  if (page > 1 && data?.items.length === 0 && !isPlaceholderData) setPage(page - 1) // its last card was removed
  if (isLoadingError) return <State kind="error" title={`Could not load the ${label.toLowerCase()}`} action={<Button onClick={() => void refetch()}>Try again</Button>} />
  return (
    <div className={styles.stack}>
      {/* Enter only searches: the form round the cards would save. */}
      {(search || data?.total !== 0) && <div className={styles.search} onKeyDown={(ev) => { if (ev.key === 'Enter' && ev.target instanceof HTMLInputElement) ev.preventDefault() }}><SearchInput label={`Search ${label.toLowerCase()}`} placeholder={kind === 'shared' ? 'Name' : 'Customer or name'} value={search} onChange={setSearch} /></div>}
      {isPending ? (
        <div className={styles.grid} role="status" aria-label={`Loading ${label.toLowerCase()}`}>{[1, 2, 3, 4].map((n) => <Skeleton key={n} height="16rem" />)}</div>
      ) : data.items.length === 0 ? (
        term ? <State title="Nothing found" description="Try another word." /> : empty
      ) : (
        <ul className={styles.grid} aria-label={label}>
          {data.items.map((d) => (
            <li key={d.id} className={styles.card}>
              {picture(d, <span className={styles.picture} aria-hidden="true"><DesignPicture id={d.id} /></span>)}
              {children(d)}
            </li>
          ))}
        </ul>
      )}
      {data && data.total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPageChange={setPage} />}
    </div>
  )
}
