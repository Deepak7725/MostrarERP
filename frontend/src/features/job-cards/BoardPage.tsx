import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { Badge, Button, Card, CardBody, ChoiceChips, PageHeader, State } from '../../shared/ui'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { cx } from '../../shared/lib/cx'
import { formatDate } from '../../shared/lib/format'
import { BOARD_KEY, getBoard, type BoardCard, type LateReason } from './jobCardsApi'
import { JobMoves, MoveDialog, type Mode } from './JobMoves'
import styles from './JobMoves.module.css'

/**
 * Production board (task 2.4, spec §7, decided 28 Nov 2026): Not started → one column per stage → Packed. On a phone the stage
 * chips (with counts) pick one column; from 1024 px all columns sit side by side. Each card has one move button.
 * ?late=1 (task J.4): only the late cards and the stages that have one; a phone lists them under their stage names.
 */
export function BoardPage() {
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({ queryKey: BOARD_KEY, queryFn: ({ signal }) => getBoard(signal), refetchInterval: 60_000 })
  const [search, setSearch] = useSearchParams()
  const lateOnly = search.get('late') === '1'
  const [picked, setPicked] = useState<string | null>(null)
  const [asking, setAsking] = useState<{ job: BoardCard; mode: Mode } | null>(null)
  const who = useWho()
  const canCreate = usePermission(SCREENS.jobCards, 'create')
  const canSeeOrders = usePermission(SCREENS.orders)

  const header = <PageHeader title="Production board" description="Every job by stage. Tap the button on a card to move it on." />
  if (isError) return <>{header}<State kind="error" title="Could not load the board" action={<Button variant="secondary" onClick={() => void refetch()}>Try again</Button>} /></>
  if (isPending) return <PageSkeleton />
  if (data.cards.length === 0 && !asking) {
    return <>{header}<Card><CardBody><State title="No jobs in production" description={canCreate ? 'Open a Confirmed order and choose Start making; its job shows here.' : `Jobs are started from an order by ${who(SCREENS.jobCards, 'create')}.`} action={canCreate && canSeeOrders && <Button asChild variant="primary"><Link to="/orders">Open orders</Link></Button>} /></CardBody></Card></>
  }

  const late = data.cards.filter((c) => c.late)
  const shown = lateOnly ? late : data.cards
  const byColumn = (key: string) => shown.filter((c) => c.column === key)
  const current = picked ?? data.columns.find((c) => byColumn(c.key).length > 0)?.key ?? data.columns[0].key

  return (
    <>
      {header}
      <ChoiceChips
        className={styles.show}
        aria-label="Show"
        value={lateOnly ? 'late' : 'all'}
        onChange={(v) => setSearch(v === 'late' ? { late: '1' } : {}, { replace: true })}
        options={[{ value: 'all', label: 'All jobs' }, { value: 'late', label: `Late (${late.length})` }]}
      />
      {!lateOnly && (
        <ChoiceChips
          className={styles.chips}
          aria-label="Stage"
          value={current}
          onChange={setPicked}
          options={data.columns.map((c) => ({ value: c.key, label: `${c.name} ${byColumn(c.key).length}` }))}
        />
      )}
      {shown.length === 0 ? <Card><CardBody><State title="No late jobs" description="Every job on the board is on time." /></CardBody></Card> : <div className={cx(styles.board, lateOnly && styles.lateOnly)}>
        {data.columns.filter((c) => !lateOnly || byColumn(c.key).length > 0).map((column) => {
          const cards = byColumn(column.key)
          return (
            <section key={column.key} className={styles.column} data-picked={lateOnly || column.key === current} aria-label={column.name}>
              <h2 className={styles.columnTitle}>{column.name} <span className={styles.count}>{cards.length}</span></h2>
              {cards.length === 0 ? <p className={styles.empty}>No jobs here.</p> : (
                <ul className={styles.cards}>
                  {cards.map((card) => <li key={card.id}><JobCard card={card} canMove={data.canMove} canMoveBack={data.canMoveBack} onAsk={(mode) => setAsking({ job: card, mode })} /></li>)}
                </ul>
              )}
            </section>
          )
        })}
      </div>}
      {asking && <MoveDialog job={asking.job} mode={asking.mode} onClose={() => setAsking(null)} />}
    </>
  )
}

function JobCard({ card, canMove, canMoveBack, onAsk }: { card: BoardCard; canMove: boolean; canMoveBack: boolean; onAsk: (mode: Mode) => void }) {
  return (
    <article className={styles.card}>
      <div className={styles.cardHead}>
        <Link className={styles.title} to={`/job-cards/${card.id}`}>{card.title}</Link>
        <span className={styles.number}>{card.number}</span>
      </div>
      <p className={styles.line}>{card.customerName} · <Link className={styles.number} to={`/orders/${card.orderId}`}>{card.orderNumber}</Link></p>
      <p className={styles.line}>Target {formatDate(card.targetDate)}</p>
      <JobBadges lateReason={card.lateReason} rework={card.status === 'Rework'} onHold={card.onHold} />
      <JobMoves job={card} canMove={canMove} canMoveBack={canMoveBack} onAsk={onAsk} />
    </article>
  )
}

const LATE_REASON: Record<LateReason, string> = { TargetPassed: 'Target date passed', StageOver: 'Stage over its days', TimeShort: 'Too few days left' }

/** Late and why / Rework / On hold, shown on the board and the job card page. */
export function JobBadges({ lateReason, rework, onHold }: { lateReason: LateReason | null; rework: boolean; onHold: boolean }) {
  if (!lateReason && !rework && !onHold) return null
  return (
    <div className={styles.badges}>
      {lateReason && <Badge variant="bad">Late: {LATE_REASON[lateReason]}</Badge>}
      {rework && <Badge variant="warn">Rework</Badge>}
      {onHold && <Badge variant="warn">Order on hold</Badge>}
    </div>
  )
}
