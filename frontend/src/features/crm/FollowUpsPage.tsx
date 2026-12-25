import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { CalendarCheck, MessageCircle, Phone } from 'lucide-react'
import { activityKind, Badge, Button, Notice, PageHeader, Select, Skeleton, State } from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { cx } from '../../shared/lib/cx'
import { statusName } from '../../shared/lib/statusName'
import { SCREENS, usePermission } from '../auth/permissions'
import { FollowUpDoneDialog } from './FollowUpDoneDialog'
import {
  callLink, daysBetween, FOLLOW_UP_OPTIONS_KEY, FOLLOW_UPS_KEY, getFollowUpOptions, getFollowUps, groupFollowUps, whatsAppLink,
  type FollowUpGroup, type FollowUpItem, type FollowUpOptions,
} from './followUpsApi'
import { STATUS_BADGE } from './leadsApi'
import styles from './FollowUps.module.css'

const GROUPS: { key: FollowUpGroup; title: string }[] = [
  { key: 'overdue', title: 'Overdue' },
  { key: 'today', title: 'Today' },
  { key: 'upcoming', title: 'Next 7 days' },
]

/**
 * My follow-ups (/follow-ups, task 1.3, phone first). Open leads by their next follow-up date: Overdue (red), Today and
 * the next 7 days. A Salesperson sees their own; people who see more get a Person filter (everyone by default).
 */
export function FollowUpsPage() {
  const [person, setPerson] = useState('')
  const [doing, setDoing] = useState<FollowUpItem | null>(null)
  const canDone = usePermission(SCREENS.followUps, 'edit')
  const canOpenLead = usePermission(SCREENS.leads)
  const { data: options } = useQuery({ queryKey: FOLLOW_UP_OPTIONS_KEY, queryFn: ({ signal }) => getFollowUpOptions(signal) })
  const { data, isLoadingError: isError, isPending, refetch } = useQuery({
    queryKey: [...FOLLOW_UPS_KEY, 'list', person],
    queryFn: ({ signal }) => getFollowUps(person, signal),
  })

  const groups = data ? groupFollowUps(data.items, data.today) : null

  return (
    <>
      <PageHeader title="My follow-ups" description="Calls and visits that are overdue, due today or due in the next 7 days." />
      {options?.canPickPerson && (
        <div className={styles.filterBar}>
          <Select aria-label="Person" value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Everyone</option>
            {options.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </div>
      )}
      {isError ? (
        <State kind="error" title="Could not load the follow-ups" action={<Button onClick={() => void refetch()}>Try again</Button>} />
      ) : isPending || !groups ? (
        <div className={styles.cards}>
          <Skeleton height="9rem" />
          <Skeleton height="9rem" />
          <Skeleton height="9rem" />
        </div>
      ) : data.items.length === 0 ? (
        <State
          icon={<CalendarCheck />}
          title="Nothing due"
          description="No open lead has a follow-up in the next 7 days. Give a lead its next date and it shows here."
          action={canOpenLead && <Button asChild variant="primary"><Link to="/leads">Open leads</Link></Button>}
        />
      ) : (
        <div className={styles.groups}>
          {data.hasMore && <Notice tone="warn">Only the first 500 follow-ups are shown, oldest dates first.</Notice>}
          {GROUPS.filter((g) => groups[g.key].length > 0).map((g) => (
            <section key={g.key} aria-labelledby={`fu-${g.key}`}>
              <h2 id={`fu-${g.key}`} className={cx(styles.groupTitle, g.key === 'overdue' && styles.overdue)}>
                {g.title} <span className={styles.count}>({groups[g.key].length})</span>
              </h2>
              <ul className={styles.cards}>
                {groups[g.key].map((item) => (
                  <FollowUpCard
                    key={item.id}
                    item={item}
                    today={data.today}
                    options={options}
                    showPerson={options?.canPickPerson === true && person === ''}
                    canOpenLead={canOpenLead}
                    onDone={canDone ? () => setDoing(item) : undefined}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {doing && <FollowUpDoneDialog lead={doing} onClose={() => setDoing(null)} />}
    </>
  )
}

function FollowUpCard({ item, today, options, showPerson, canOpenLead, onDone }: {
  item: FollowUpItem
  today: string
  options: FollowUpOptions | undefined
  showPerson: boolean
  canOpenLead: boolean
  onDone?: () => void
}) {
  const late = daysBetween(item.nextFollowUpDate, today)
  const when = late > 0 ? `${formatDate(item.nextFollowUpDate)} · ${late} ${late === 1 ? 'day' : 'days'} late` : late === 0 ? 'Today' : formatDate(item.nextFollowUpDate)
  const status = statusName(options?.statuses, item.status)
  const last = item.lastActivity

  return (
    <li className={styles.card}>
      <div className={styles.cardHead}>
        {canOpenLead ? (
          <Link className={styles.name} to={`/leads/${item.id}`}>{item.businessName}</Link>
        ) : (
          <span className={styles.name}>{item.businessName}</span>
        )}
        <span className={styles.number}>{item.number}</span>
      </div>
      <p className={styles.contact}>
        {item.contactName} · <span className={styles.mono}>{item.mobile}</span>
        {item.city && <> · {item.city}</>}
      </p>
      <p className={styles.line}>
        <Badge variant={STATUS_BADGE[item.status]}>{status}</Badge>
        <span className={cx(styles.when, late > 0 && styles.overdue)}>{when}</span>
        {showPerson && item.assignedTo && <span className={styles.person}>{item.assignedTo}</span>}
      </p>
      {last && (
        <p className={styles.last}>
          <span className={styles.lastIcon} aria-hidden="true">{activityKind(last.kind).icon}</span>
          <span className={styles.lastText}>
            {activityKind(last.kind).label}, {formatDate(last.atUtc)}: {last.text}
          </span>
        </p>
      )}
      <div className={styles.actions}>
        <Button asChild size="sm" variant="secondary">
          <a href={callLink(item.mobile)} aria-label={`Call ${item.contactName}`}>
            <Phone size={16} aria-hidden="true" /> Call
          </a>
        </Button>
        <Button asChild size="sm" variant="secondary">
          <a href={whatsAppLink(item.mobile)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${item.contactName}`}>
            <MessageCircle size={16} aria-hidden="true" /> WhatsApp
          </a>
        </Button>
        {onDone && (
          <Button size="sm" variant="primary" icon={<CalendarCheck />} onClick={onDone} className={styles.done}>
            Done
          </Button>
        )}
      </div>
    </li>
  )
}
