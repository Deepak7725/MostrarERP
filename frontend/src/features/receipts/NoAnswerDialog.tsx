import { Button, Dialog, Notice } from '../../shared/ui'

/** Task F.45: a money save got no answer. Try again sends the same request, which the server records only once. */
export function NoAnswerDialog({ about, list, safe, onClose }: {
  /** What was sent, e.g. "₹5,000.00 on 23-Dec-2026". */
  about: string
  /** Where to look, e.g. "receipts list". */
  list: string
  safe: { busy: boolean; note: string | null; retry: () => Promise<unknown>; change: () => void }
  onClose: () => void
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="No answer from the server"
      footer={
        <>
          <Button variant="ghost" disabled={safe.busy} onClick={safe.change}>Change details</Button>
          <Button variant="primary" loading={safe.busy} onClick={() => void safe.retry()} data-first>Try again</Button>
        </>
      }
    >
      <Notice tone="bad">
        {safe.note && <strong>{safe.note} </strong>}
        {about} may already be saved. Press Try again: it will not be recorded twice. You can also check the {list} first.
      </Notice>
    </Dialog>
  )
}
