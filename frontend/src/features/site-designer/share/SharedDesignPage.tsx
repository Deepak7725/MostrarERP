import { useEffect, useMemo } from 'react'
import { useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { FileText, Link2Off, MessageCircle, Phone } from 'lucide-react'
import { ApiError } from '../../../shared/api/http'
import { Button, State } from '../../../shared/ui'
import { formatDate } from '../../../shared/lib/format'
import { fromDesign, type Library } from '../scene/look'
import { contactLinks } from './contactLinks'
import { CounterView } from '../counter/CounterView'
import { ShopStage, StageLoader } from './ShopStage'
import { getSharedDesign, sharedDesignKey, sharedFiles, sharedSheetUrl } from './sharedDesignApi'
import styles from './SharedDesignPage.module.css'

// Task F.49: the 3D part loads while the design is still on its way. A failed download is shown by ShopStage, which asks again.
void import('../scene/ShopScene').catch(() => {})

/**
 * The customer's 3D view (tasks D.9 and H.10): opened from the WhatsApp or email link without signing in, the one page customers
 * see. The company's logo, the shop, a large 3D view with Walk and Present, and Call / WhatsApp; no prices, no document numbers.
 * The link follows its quotation: after Valid till, or once the quotation is revised, the page shows the server's message instead.
 */
export function SharedDesignPage() {
  const { token = '' } = useParams()
  const { data: d, error, isPending, refetch } = useQuery({
    queryKey: sharedDesignKey(token),
    queryFn: ({ signal }) => getSharedDesign(token, signal),
    retry: false,
    refetchOnWindowFocus: false,
  })
  const closed = error instanceof ApiError && (error.status === 404 || error.status === 410) ? error : null

  // A closed link still says whose it is: the server sends the company's name as the title (410 only).
  const company = d?.companyName ?? (closed?.status === 410 ? closed.problem.title : undefined)
  // The customer's tab carries the company's name, never the app's.
  useEffect(() => {
    const what = d?.isCounter ? 'Your counter' : 'Your shop design'
    document.title = company ? `${what} · ${company}` : what
  }, [company, d?.isCounter])

  const library = useMemo<Library | null>(
    () => (d ? { colours: d.colours, themes: d.themes, backdrops: d.backdrops, props: d.props, files: sharedFiles(token), counterLook: d.counterLook } : null),
    [d, token],
  )
  const shop = useMemo(() => (d ? fromDesign(d) : null), [d])
  const counter = d?.isCounter ? shop?.freeUnits[0] : undefined
  const heading = d && (
    <div className={styles.title}>
      <h1>{d.partyName}</h1>
      <p>{[d.showroom, d.floorName].filter(Boolean).join(' · ')}</p>
    </div>
  )
  const contact = contactLinks(d?.companyPhone, d ? [d.partyName, d.floorName].join(', ') : '')

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        {d?.logo ? <img className={styles.logo} src={d.logo} alt={d.companyName} /> : <span className={styles.company}>{company ?? 'Your shop design'}</span>}
        <div className={styles.contact}>
          {contact.call && (
            <Button asChild className={styles.reach}><a href={contact.call} aria-label={`Call ${company}`}><Phone aria-hidden="true" /><span className={styles.word}>Call us</span></a></Button>
          )}
          {contact.whatsApp && (
            <Button asChild className={styles.reach}><a href={contact.whatsApp} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${company}`}><MessageCircle aria-hidden="true" /><span className={styles.word}>WhatsApp</span></a></Button>
          )}
        </div>
      </header>

      <main className={styles.main}>
        {isPending && <div className={styles.stage}><StageLoader words="Opening your design…" /></div>}

        {error && !d && (
          <div className={styles.closed}>
            {closed
              ? <State icon={<Link2Off />} title={closed.status === 410 ? 'This link has closed' : 'This link does not open'} description={closed.message} />
              : <State title="We could not open your design" description="Please check your internet connection and try again." action={<Button className={styles.gold} onClick={() => void refetch()}>Try again</Button>} />}
          </div>
        )}

        {d && shop && library && (
          <>
            {counter ? (
              <>
                <div className={styles.bar}>{heading}</div>
                <div className={styles.stage}><CounterView fill unit={counter} glass={d.unitTypes.find((t) => t.id === counter.unitTypeId)?.glass ?? 'Front'} library={library} /></div>
              </>
            ) : (
              <ShopStage heading={heading} presentTitle={`${d.partyName} · ${d.floorName}`} shop={shop} library={library} unitTypes={d.unitTypes} eyeHeightMm={d.eyeHeightMm} />
            )}
            <footer className={styles.foot}>
              <p>This link works till {formatDate(d.validTill)}.{!counter && ' Ceiling lights are for the picture only, they are not in the quotation.'}</p>
              <a className={styles.sheet} href={sharedSheetUrl(token)} target="_blank" rel="noopener noreferrer"><FileText aria-hidden="true" /> Design sheet (PDF)</a>
            </footer>
          </>
        )}
      </main>
    </div>
  )
}
