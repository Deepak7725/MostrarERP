import { useState } from 'react'
import { Button, Dialog, Notice } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'

/** "Delete X?" confirm with a danger button (design §4 Dialog). Shows the server's refusal, for example "in use". */
export function ConfirmDelete({
  title,
  description,
  action,
  onConfirm,
  onClose,
}: {
  title: string
  description: string
  /** Specific verb for the danger button, for example "Delete rate". */
  action: string
  onConfirm: () => Promise<void>
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const confirm = async () => {
    setBusy(true)
    setProblem(null)
    try {
      await onConfirm()
      onClose()
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={() => void confirm()}>{action}</Button>
        </>
      }
    >
      {problem && <Notice tone="bad">{problem}</Notice>}
    </Dialog>
  )
}
