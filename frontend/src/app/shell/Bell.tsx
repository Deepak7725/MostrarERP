import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Popover } from 'radix-ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell as BellIcon } from 'lucide-react'
import { Button } from '../../shared/ui'
import { formatDateTime } from '../../shared/lib/format'
import { cx } from '../../shared/lib/cx'
import { ALERTS_KEY, badgeText, getAlerts, markAlertRead, markAllAlertsRead, type AlertItem } from './alertsApi'
import styles from './Bell.module.css'

/** The bell in the top bar (task 1.11): the person's open alerts, newest first. The hourly check on the server makes them. */
export function Bell() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const alerts = useQuery({ queryKey: ALERTS_KEY, queryFn: ({ signal }) => getAlerts(signal), refetchInterval: 60_000 })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ALERTS_KEY })
  const readOne = useMutation({ mutationFn: (id: number) => markAlertRead(id), onSettled: refresh })
  const readAll = useMutation({ mutationFn: () => markAllAlertsRead(), onSettled: refresh })

  const unread = alerts.data?.unread ?? 0
  const go = (alert: AlertItem) => {
    if (!alert.isRead) {
      readOne.mutate(alert.id)
    }
    setOpen(false)
    navigate(alert.path)
  }

  return (
    <span className={styles.wrap}>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <Button variant="ghost" iconOnly icon={<BellIcon />} aria-label={unread > 0 ? `Alerts, ${unread} unread` : 'Alerts'} />
        </Popover.Trigger>
        {unread > 0 && (
          <span className={styles.count} aria-hidden="true">
            {badgeText(unread)}
          </span>
        )}
        <Popover.Portal>
          <Popover.Content className={styles.panel} align="end" sideOffset={8} collisionPadding={8}>
            <div className={styles.head}>
              <h2 className={styles.title}>Alerts</h2>
              {unread > 0 && (
                <Button variant="ghost" size="sm" onClick={() => readAll.mutate()}>
                  Mark all read
                </Button>
              )}
            </div>
            {alerts.isLoadingError ? (
              <p className={styles.empty}>Could not load alerts.</p>
            ) : alerts.data && alerts.data.items.length === 0 ? (
              <p className={styles.empty}>Nothing needs you right now.</p>
            ) : (
              <ul className={styles.list}>
                {(alerts.data?.items ?? []).map((a) => (
                  <li key={a.id}>
                    <button type="button" className={cx(styles.item, !a.isRead && styles.unread)} onClick={() => go(a)}>
                      <span className={styles.text}>{a.text}</span>
                      <span className={styles.when}>{formatDateTime(a.createdAtUtc)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </span>
  )
}
