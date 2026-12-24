import { useQuery } from '@tanstack/react-query'
import { Badge, Button, Card, CardBody, CardHeader, Skeleton, State } from '../../shared/ui'
import { formatDateTime, formatDuration, formatNumber } from '../../shared/lib/format'
import { getSystemInfo, SYSTEM_KEY } from './systemApi'
import styles from './System.module.css'

/** "2026-11-19 10:42:27 UTC": the server clock in UTC, for matching log lines. */
function utc(iso: string): string {
  return `${iso.slice(0, 19).replace('T', ' ')} UTC`
}

/** System → Info (task 0.12, spec §1): versions, database, last database update and server time. */
export function InfoSection() {
  const { data, isPending, isLoadingError: isError, error, refetch, isFetching } = useQuery({ queryKey: [...SYSTEM_KEY, 'info'], queryFn: ({ signal }) => getSystemInfo(signal) })

  return (
    <Card>
      <CardHeader
        title="System info"
        description="What is installed and running on this server."
        actions={<Button size="sm" variant="secondary" loading={isFetching && !isPending} onClick={() => void refetch()}>Refresh</Button>}
      />
      <CardBody>
        {isPending ? (
          <Skeleton height="16rem" />
        ) : isError ? (
          <State kind="error" title="Could not load the system info" description={error.message} action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : (
          <dl className={styles.facts}>
            <dt>App version</dt>
            <dd className="mono">{data.appVersion}</dd>
            <dt>Environment</dt>
            <dd>{data.environment}</dd>
            <dt>Runtime</dt>
            <dd>{data.runtime}</dd>
            <dt>Operating system</dt>
            <dd>{data.operatingSystem}</dd>
            <dt>Database</dt>
            <dd>
              {data.databaseType}
              {data.databaseVersion ? ` ${data.databaseVersion}` : ''}
              {data.databaseName ? <span className={styles.muted}> · {data.databaseName}</span> : null}
            </dd>
            <dt>Last database update</dt>
            <dd>
              <span className="mono">{data.lastMigration ?? 'None'}</span>
              <span className={styles.muted}> · {formatNumber(data.appliedMigrations)} applied</span>
            </dd>
            <dt>Waiting updates</dt>
            <dd>
              {data.pendingMigrations.length === 0 ? (
                <Badge variant="ok">Up to date</Badge>
              ) : (
                <>
                  <Badge variant="warn">{`${data.pendingMigrations.length} not applied`}</Badge>{' '}
                  <span className="mono">{data.pendingMigrations.join(', ')}</span>
                </>
              )}
            </dd>
            <dt>Server time</dt>
            <dd>
              {formatDateTime(data.serverTimeUtc)} IST <span className={styles.muted}>· {utc(data.serverTimeUtc)}</span>
            </dd>
            <dt>Running since</dt>
            <dd>
              {formatDateTime(data.startedAtUtc)} <span className={styles.muted}>· {formatDuration(data.startedAtUtc, new Date(data.serverTimeUtc))}</span>
            </dd>
            <dt>Companies</dt>
            <dd>{formatNumber(data.companies)}</dd>
            <dt>Active users</dt>
            <dd>{formatNumber(data.activeUsers)}</dd>
          </dl>
        )}
      </CardBody>
    </Card>
  )
}
