import { useMemo } from 'react'
import { useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Card, Skeleton, State, ThemeToggle } from '../../../shared/ui'
import { formatDate } from '../../../shared/lib/format'
import { DesignViews } from '../scene/DesignViews'
import { fromDesign, type Library } from '../scene/look'
import { getSharedDesign, sharedDesignKey, sharedFiles } from './sharedDesignApi'
import styles from './SharedDesignPage.module.css'

// Task F.49: the 3D part loads while the design is still on its way. A failed download is shown by DesignViews, which asks again.
void import('../scene/ShopScene').catch(() => {})

/**
 * The customer's 3D view (task D.9, decided 27 Nov 2026): opened from the WhatsApp or email link without signing in.
 * 3D and Walk only, view only, no prices. The link follows its quotation:
 * after Valid till, or once the quotation is revised, the page shows the server's message instead.
 */
export function SharedDesignPage() {
  const { token = '' } = useParams()
  const { data: d, error, isPending } = useQuery({
    queryKey: sharedDesignKey(token),
    queryFn: ({ signal }) => getSharedDesign(token, signal),
    retry: false,
    refetchOnWindowFocus: false,
  })

  const library = useMemo<Library | null>(
    () => (d ? { colours: d.colours, themes: d.themes, backdrops: d.backdrops, props: d.props, files: sharedFiles(token) } : null),
    [d, token],
  )
  const shop = useMemo(() => (d ? fromDesign(d) : null), [d])

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <div className={styles.brand}>
          {d?.logo && <img className={styles.logo} src={d.logo} alt="" />}
          <span className={styles.company}>{d?.companyName ?? ''}</span>
        </div>
        <ThemeToggle />
      </header>

      <main className={styles.main}>
        {isPending && (
          <Card className={styles.card}>
            <Skeleton width="60%" height="1.6em" />
            <Skeleton height="min(60vh, 480px)" />
          </Card>
        )}

        {error && !d && (
          <Card className={styles.card}>
            <State kind="error" title="This link does not open" description={error.message} />
          </Card>
        )}

        {d && shop && library && (
          <>
            <div className={styles.title}>
              <h1>{d.partyName}</h1>
              <p>{[d.showroom, d.floorName, `Rev ${d.revision}`].filter(Boolean).join(' · ')}</p>
            </div>
            <DesignViews views={['3d', 'walk']} shop={shop} library={library} unitTypes={d.unitTypes} eyeHeightMm={d.eyeHeightMm} presentTitle={`${d.partyName} · ${d.floorName}`} />
            <p className={styles.note}>View only · works till {formatDate(d.validTill)} · Ceiling lights are for the picture only, they are not in the quotation.</p>
          </>
        )}
      </main>
    </div>
  )
}
