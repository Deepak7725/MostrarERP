import { useQuery } from '@tanstack/react-query'
import { Badge, Button, Card, CardBody, CardHeader, Notice, Skeleton, State } from '../../shared/ui'
import { formatDateTime, formatDuration, formatNumber } from '../../shared/lib/format'
import { checkScreenFiles, screensVersion, type FileCheck } from './releaseFiles'
import { getSystemInfo, SYSTEM_KEY } from './systemApi'
import styles from './System.module.css'

/** "2026-11-19 10:42:27 UTC": the server clock in UTC, for matching log lines. */
function utc(iso: string): string {
  return `${iso.slice(0, 19).replace('T', ' ')} UTC`
}

/** Task F.50: whether every uploaded file is there and is the right one, with the names of those that are not. */
function Files({ check, failed }: { check: FileCheck | null | undefined; failed?: boolean }) {
  if (failed) return <Badge variant="warn">Could not check</Badge>
  if (check === undefined) return <span className={styles.muted}>Checking…</span>
  if (check === null) return <span className={styles.muted}>No list of files with this version, so nothing to compare.</span>
  const wrong = [...check.missing.map((f) => `Missing: ${f}`), ...check.different.map((f) => `Different: ${f}`)]
  if (wrong.length === 0)
    return (
      <>
        <Badge variant="ok">All files right</Badge> <span className={styles.muted}>· {formatNumber(check.total)} checked</span>
      </>
    )
  return (
    <Notice tone="bad">
      {`${formatNumber(wrong.length)} of ${formatNumber(check.total)} files are missing or different. Upload them again from the release folder.`}
      <ul className={styles.wrongFiles}>
        {wrong.map((f) => <li key={f}>{f}</li>)}
      </ul>
    </Notice>
  )
}

/** System → Info (task 0.12, spec §1): versions, uploaded files, database, last database update and server time. */
export function InfoSection() {
  const { data, isPending, isLoadingError: isError, error, refetch, isFetching } = useQuery({ queryKey: [...SYSTEM_KEY, 'info'], queryFn: ({ signal }) => getSystemInfo(signal) })
  const screens = useQuery({ queryKey: [...SYSTEM_KEY, 'screen-files'], queryFn: ({ signal }) => checkScreenFiles(signal) })
  const version = screensVersion()

  return (
    <Card>
      <CardHeader
        title="System info"
        description="What is installed and running on this server."
        actions={<Button size="sm" variant="secondary" loading={(isFetching && !isPending) || (screens.isFetching && !screens.isPending)} onClick={() => { void refetch(); void screens.refetch() }}>Refresh</Button>}
      />
      <CardBody>
        {isPending ? (
          <Skeleton height="16rem" />
        ) : isError ? (
          <State kind="error" title="Could not load the system info" description={error.message} action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : (
          <dl className={styles.facts}>
            <dt>Screens version</dt>
            <dd>
              <span className="mono">{version ?? 'Not recorded'}</span>
              {version && !data.appVersion.endsWith(`+${version}`) && (
                <>
                  {' '}
                  <Badge variant="warn">Not the same release as the API</Badge>
                  <span className={styles.muted}> · just uploaded? Press Ctrl+F5 first.</span>
                </>
              )}
            </dd>
            <dt>Screens files</dt>
            <dd><Files check={screens.data} failed={!!screens.error} /></dd>
            <dt>API version</dt>
            <dd className="mono">{data.appVersion}</dd>
            <dt>API files</dt>
            <dd><Files check={data.files} /></dd>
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
