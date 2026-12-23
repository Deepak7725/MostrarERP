import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Mail, MessageCircle } from 'lucide-react'
import { Button, Dialog, Field, Input, Notice, Skeleton, Textarea } from '../../shared/ui'
import { saveProblem } from '../settings/saveProblem'
import {
  actOnQuotation, emailLink, getQuotationShare, looksLikeEmail, noPriceWarning, whatsAppLink, type Quotation, type QuotationShare,
} from './quotationsApi'
import styles from './Quotations.module.css'

const FORM_ID = 'quotation-send'

export type SendChannel = 'whatsapp' | 'email'

/**
 * The Send box (task 1.9, decided 25 Nov 2026): the number or address and the Settings → Templates text, both can be
 * changed, then WhatsApp or the person's own mail app opens. A Draft is marked Sent first (or goes for approval).
 */
export function SendDialog({ q, channel, onClose, onSent }: {
  q: Quotation
  channel: SendChannel
  onClose: () => void
  /** Called with the saved quotation when sending changed its status. */
  onSent: (saved: Quotation) => Promise<void>
}) {
  const { data: share, isError } = useQuery({ queryKey: ['quotations', 'share', q.id], queryFn: ({ signal }) => getQuotationShare(q.id, signal) })
  const whatsApp = channel === 'whatsapp'
  if (share) return <SendForm q={q} share={share} whatsApp={whatsApp} onClose={onClose} onSent={onSent} />
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={whatsApp ? 'Send on WhatsApp' : 'Send by email'}
      footer={<Button variant="ghost" onClick={onClose}>Cancel</Button>}>
      {isError ? <Notice tone="bad">Could not load the message. Close this box and try again.</Notice> : <Skeleton height="160px" />}
    </Dialog>
  )
}

function SendForm({ q, share, whatsApp, onClose, onSent }: {
  q: Quotation
  share: QuotationShare
  whatsApp: boolean
  onClose: () => void
  onSent: (saved: Quotation) => Promise<void>
}) {
  const [to, setTo] = useState((whatsApp ? share.mobile : share.email) ?? '')
  const [subject, setSubject] = useState(share.emailSubject)
  const [text, setText] = useState(whatsApp ? share.whatsAppText : share.emailBody)
  const [error, setError] = useState<{ to?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const noPrice = noPriceWarning(q)

  const open = async () => {
    const url = whatsApp ? whatsAppLink(to, text) : emailLink(to, subject, text)
    if (!url) return setError({ to: 'Enter a 10-digit mobile number.' })
    if (!whatsApp && to.trim() && !looksLikeEmail(to)) return setError({ to: 'Enter an email address, or leave it blank.' })
    if (!text.trim()) return setError({ form: 'Write the message.' })

    // Open the WhatsApp tab now, while the click still counts, so the browser does not block it as a pop-up.
    const tab = whatsApp ? window.open('', '_blank') : null
    if (tab) tab.opener = null
    setBusy(true)
    try {
      if (q.status === 'Draft') {
        const saved = await actOnQuotation(q.id, 'send', q.version)
        await onSent(saved)
        if (saved.status !== 'Sent') {
          tab?.close()
          return
        }
      }
      if (tab) tab.location.href = url
      else window.location.href = url
      onClose()
    } catch (err) {
      tab?.close()
      setError({ form: saveProblem(err, 'quotation').message ?? 'Could not send. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title={whatsApp ? 'Send on WhatsApp' : 'Send by email'}
      description={whatsApp
        ? 'Check the number and the message. WhatsApp opens with the message and the PDF link.'
        : 'Check the address and the message. Your own mail app opens with the message and the PDF link.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form={FORM_ID} variant="primary" icon={whatsApp ? <MessageCircle /> : <Mail />} loading={busy}>
            {whatsApp ? 'Open WhatsApp' : 'Open email'}
          </Button>
        </>
      }
    >
    <form
      id={FORM_ID}
      className={styles.stack}
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void open()
      }}
    >
      {error.form && <Notice tone="bad">{error.form}</Notice>}
      {noPrice && <Notice tone="warn" {...noPrice} />}
      <Field label={whatsApp ? 'WhatsApp number' : 'Email address'} error={error.to} hint={whatsApp ? '10 digits; add the country code for a number outside India.' : undefined}>
        <Input
          type={whatsApp ? 'tel' : 'email'}
          inputMode={whatsApp ? 'tel' : 'email'}
          autoComplete="off"
          value={to}
          onChange={(e) => {
            setTo(e.target.value)
            setError({})
          }}
        />
      </Field>
      {!whatsApp && (
        <Field label="Subject">
          <Input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
        </Field>
      )}
      <Field label="Message" required>
        <Textarea rows={whatsApp ? 6 : 10} maxLength={whatsApp ? 1000 : 4000} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      {q.status === 'Draft' && <Notice tone="info">This also marks the quotation as sent.</Notice>}
    </form>
    </Dialog>
  )
}
