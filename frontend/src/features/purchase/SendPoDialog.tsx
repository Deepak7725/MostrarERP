import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Mail, MessageCircle } from 'lucide-react'
import { Button, Dialog, Field, Input, Notice, Skeleton, Textarea } from '../../shared/ui'
import { emailLink, looksLikeEmail, whatsAppLink } from '../quotations/quotationsApi'
import { saveProblem } from '../settings/saveProblem'
import { actOnPurchaseOrder, getPurchaseOrderShare, type PurchaseOrder, type PurchaseOrderShare } from './purchaseApi'
import styles from '../quotations/Quotations.module.css'

const FORM_ID = 'purchase-order-send'

export type SendChannel = 'whatsapp' | 'email'

/**
 * The Send box (task 3.2): the supplier's number or address and a ready message, both can be changed, then WhatsApp or the
 * person's own mail app opens. The PDF is downloaded and attached by hand (the supplier has no link). An Approved order is
 * marked Sent first.
 */
export function SendPoDialog({ po, channel, onClose, onSent }: {
  po: PurchaseOrder
  channel: SendChannel
  onClose: () => void
  onSent: (saved: PurchaseOrder) => Promise<void>
}) {
  const { data: share, isError } = useQuery({ queryKey: ['purchase-orders', 'share', po.id], queryFn: ({ signal }) => getPurchaseOrderShare(po.id, signal) })
  const whatsApp = channel === 'whatsapp'
  if (share) return <SendForm po={po} share={share} whatsApp={whatsApp} onClose={onClose} onSent={onSent} />
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={whatsApp ? 'Send on WhatsApp' : 'Send by email'}
      footer={<Button variant="ghost" onClick={onClose}>Cancel</Button>}>
      {isError ? <Notice tone="bad">Could not load the message. Close this box and try again.</Notice> : <Skeleton height="160px" />}
    </Dialog>
  )
}

function SendForm({ po, share, whatsApp, onClose, onSent }: {
  po: PurchaseOrder
  share: PurchaseOrderShare
  whatsApp: boolean
  onClose: () => void
  onSent: (saved: PurchaseOrder) => Promise<void>
}) {
  const [to, setTo] = useState((whatsApp ? share.mobile : share.email) ?? '')
  const [subject, setSubject] = useState(share.emailSubject)
  const [text, setText] = useState(whatsApp ? share.whatsAppText : share.emailBody)
  const [error, setError] = useState<{ to?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)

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
      if (po.status === 'Approved') await onSent(await actOnPurchaseOrder(po.id, 'sent', po.version))
      if (tab) tab.location.href = url
      else window.location.href = url
      onClose()
    } catch (err) {
      tab?.close()
      setError({ form: saveProblem(err, 'purchase order').message ?? 'Could not send. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => !isOpen && onClose()}
      title={whatsApp ? 'Send on WhatsApp' : 'Send by email'}
      description="Check the details and the message. Download the PDF and attach it to the chat or the mail yourself."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form={FORM_ID} variant="primary" icon={whatsApp ? <MessageCircle /> : <Mail />} loading={busy}>
            {whatsApp ? 'Open WhatsApp' : 'Open email'}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} className={styles.stack} noValidate onSubmit={(e) => { e.preventDefault(); void open() }}>
        {error.form && <Notice tone="bad">{error.form}</Notice>}
        <Field label={whatsApp ? 'WhatsApp number' : 'Email address'} error={error.to} hint={whatsApp ? '10 digits; add the country code for a number outside India.' : undefined}>
          <Input
            type={whatsApp ? 'tel' : 'email'}
            inputMode={whatsApp ? 'tel' : 'email'}
            autoComplete="off"
            value={to}
            onChange={(e) => { setTo(e.target.value); setError({}) }}
          />
        </Field>
        {!whatsApp && (
          <Field label="Subject">
            <Input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
          </Field>
        )}
        <Field label="Message" required>
          <Textarea rows={whatsApp ? 7 : 10} maxLength={whatsApp ? 1000 : 4000} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        {po.status === 'Approved' && <Notice tone="info">This also marks the purchase order as sent.</Notice>}
      </form>
    </Dialog>
  )
}
