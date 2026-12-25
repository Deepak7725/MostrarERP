import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, FileText, Image, Paperclip, Pencil, Plus, RotateCcw, Send, Trash2, X } from 'lucide-react'
import { Badge, Button, Card, CardBody, CardHeader, Dialog, Field, Input, Notice, Select, Skeleton, State, Textarea, useToast } from '../../shared/ui'
import { formatDate } from '../../shared/lib/format'
import { RecordAttachments } from '../../shared/records/RecordPanels'
import { attachmentUrl, recordKey } from '../../shared/records/recordsApi'
import { todayIst } from '../crm/leadsApi'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import {
  actOnDesign, addDesign, deleteDesign, DESIGN_BADGE, designsKey, getDesigns, saveDesign, type DesignAction, type QuotationDesign,
} from './designsApi'
import styles from './Quotations.module.css'
import page from '../../shared/ui/page.module.css'
import { readableKey } from '../../shared/lib/statusName'

type Asking = { kind: 'changes' | 'approve' | 'edit'; design: QuotationDesign }

const OTHER = '__other__'

/**
 * The Design panel of a quotation (task 1.10, spec §5): revisions A, B, C… with renders, status, customer feedback and the
 * approval. They belong to the quotation number, so every version shows the same panel. Needs the quotation's Edit right to change.
 */
export function DesignPanel({ quotationId }: { quotationId: number }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [asking, setAsking] = useState<Asking | null>(null)
  const [deleting, setDeleting] = useState<QuotationDesign | null>(null)
  const [filesOf, setFilesOf] = useState<number | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const { data, isPending, isLoadingError: isError } = useQuery({ queryKey: designsKey(quotationId), queryFn: ({ signal }) => getDesigns(quotationId, signal) })

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: designsKey(quotationId) }),
      queryClient.invalidateQueries({ queryKey: recordKey('quotation', quotationId) }),
    ])
  }

  const run = async (key: string, work: () => Promise<unknown>, message: string) => {
    setBusy(key)
    try {
      await work()
      await refresh()
      toast({ tone: 'success', title: message })
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'design').message })
    } finally {
      setBusy(null)
    }
  }

  const act = (d: QuotationDesign, action: DesignAction, message: string) =>
    run(`${action}-${d.id}`, () => actOnDesign(quotationId, d, action), message)

  const name = (key: QuotationDesign['status']) => data?.statusNames[key] ?? readableKey(key)

  return (
    <Card>
      <CardHeader
        title="Design revisions"
        actions={data?.canEdit ? (
          <Button size="sm" variant="secondary" icon={<Plus />} loading={busy === 'add'}
            onClick={() => void run('add', () => addDesign(quotationId), 'Revision added')}>
            Add revision
          </Button>
        ) : undefined}
      />
      <CardBody>
        {isPending && <Skeleton height="4rem" />}
        {isError && <State kind="error" title="Could not load the designs" description="Reload the page and try again." />}
        {data && data.items.length === 0 && (
          <State kind="empty" title="No design yet" description={data.canEdit ? 'Add Rev A when the design is ready to show the customer.' : undefined} />
        )}
        {data && data.items.length > 0 && (
          <ul className={styles.designList}>
            {data.items.map((d) => (
              <li key={d.id} className={styles.design} data-approved={d.status === 'Approved' || undefined}>
                <div className={styles.designHead}>
                  <span className={styles.thumb}>
                    {d.photoId ? <img src={attachmentUrl(d.photoId)} alt={`Design Rev ${d.revision}`} loading="lazy" /> : d.fileCount ? <FileText size={18} aria-hidden="true" /> : <Image size={18} aria-hidden="true" />}
                  </span>
                  <span className={styles.designText}>
                    <span className={styles.designTitle}>
                      <strong>Rev {d.revision}</strong>
                      <Badge variant={DESIGN_BADGE[d.status]}>{name(d.status)}</Badge>
                    </span>
                    <span className={page.meta}>
                      {[
                        d.sentOn && `Sent ${formatDate(d.sentOn)}`,
                        d.status === 'Approved' && d.approvedBy && `Approved by ${d.approvedBy}${d.approvedOn ? `, ${formatDate(d.approvedOn)}` : ''}`,
                        `${d.fileCount} ${d.fileCount === 1 ? 'file' : 'files'}`,
                      ].filter(Boolean).join(' · ')}
                    </span>
                    {d.feedback && <span className={styles.feedback}>“{d.feedback}”</span>}
                  </span>
                </div>
                <div className={styles.designActions}>
                  <Button size="sm" variant="ghost" icon={<Paperclip />} aria-expanded={filesOf === d.id}
                    onClick={() => setFilesOf(filesOf === d.id ? null : d.id)}>
                    Files
                  </Button>
                  {data.canEdit && (
                    <>
                      {(d.status === 'InDesign' || d.status === 'ChangesAsked') && (
                        <Button size="sm" variant="primary" icon={<Send />} loading={busy === `send-${d.id}`}
                          onClick={() => void act(d, 'send', `Rev ${d.revision} marked as sent for approval`)}>
                          Sent for approval
                        </Button>
                      )}
                      {d.status === 'SentForApproval' && (
                        <>
                          <Button size="sm" variant="primary" icon={<Check />} onClick={() => setAsking({ kind: 'approve', design: d })}>Approved</Button>
                          <Button size="sm" variant="secondary" icon={<X />} onClick={() => setAsking({ kind: 'changes', design: d })}>Changes asked</Button>
                        </>
                      )}
                      {d.status === 'Approved' && (
                        <Button size="sm" variant="secondary" icon={<RotateCcw />} loading={busy === `unapprove-${d.id}`}
                          onClick={() => void act(d, 'unapprove', `Rev ${d.revision} is waiting for approval again`)}>
                          Not approved after all
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setAsking({ kind: 'edit', design: d })}>Edit</Button>
                      {d.canDelete && <Button size="sm" variant="ghost" icon={<Trash2 />} aria-label={`Delete Rev ${d.revision}`} onClick={() => setDeleting(d)} />}
                    </>
                  )}
                </div>
                {filesOf === d.id && (
                  <div className={styles.designFiles}>
                    <RecordAttachments type="quotation-design" id={d.id} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
      {asking && data && (
        <DesignDialog
          asking={asking}
          contacts={data.contactNames}
          onClose={() => setAsking(null)}
          onSave={async (input) => {
            const d = asking.design
            if (asking.kind === 'edit') await saveDesign(quotationId, d, { sentOn: input.sentOn, feedback: input.feedback })
            else if (asking.kind === 'changes') await actOnDesign(quotationId, d, 'ask-changes', { feedback: input.feedback })
            else await actOnDesign(quotationId, d, 'approve', { approvedBy: input.approvedBy, approvedOn: input.approvedOn })
            await refresh()
            toast({ tone: 'success', title: asking.kind === 'approve' ? `Rev ${d.revision} approved` : asking.kind === 'changes' ? 'Changes noted' : 'Saved' })
          }}
        />
      )}
      {deleting && (
        <ConfirmDelete
          title={`Delete Rev ${deleting.revision}?`}
          description="Only for a revision made by mistake and never sent. Its letter is not used again."
          action="Delete revision"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteDesign(quotationId, deleting.id)
            await refresh()
            toast({ tone: 'success', title: `Rev ${deleting.revision} deleted` })
          }}
        />
      )}
    </Card>
  )
}

interface DesignInput {
  sentOn: string | null
  feedback: string | null
  approvedBy: string | null
  approvedOn: string | null
}

/** One box for the three small forms: approve (who and when), changes asked (what), edit details (sent on and notes). */
function DesignDialog({ asking, contacts, onClose, onSave }: {
  asking: Asking
  contacts: string[]
  onClose: () => void
  onSave: (input: DesignInput) => Promise<void>
}) {
  const { kind, design } = asking
  const [who, setWho] = useState(design.approvedBy && contacts.includes(design.approvedBy) ? design.approvedBy : contacts[0] ?? OTHER)
  const [typed, setTyped] = useState(design.approvedBy && !contacts.includes(design.approvedBy) ? design.approvedBy : '')
  const [approvedOn, setApprovedOn] = useState(todayIst())
  const [sentOn, setSentOn] = useState(design.sentOn ?? '')
  const [feedback, setFeedback] = useState(design.feedback ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [form, setForm] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const found: Record<string, string> = {}
    const approvedBy = (who === OTHER ? typed : who).trim()
    if (kind === 'approve') {
      if (!approvedBy) found.approvedBy = 'Say who approved the design.'
      if (!approvedOn || approvedOn > todayIst()) found.approvedOn = 'Pick today or an earlier date.'
    }
    if (kind === 'changes' && !feedback.trim()) found.feedback = 'Write what the customer wants changed.'
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      await onSave({ sentOn: sentOn || null, feedback: feedback.trim() || null, approvedBy: approvedBy || null, approvedOn: approvedOn || null })
      onClose()
    } catch (err) {
      const problem = saveProblem(err, 'design')
      setErrors(problem.fields)
      setForm(problem.message)
    } finally {
      setBusy(false)
    }
  }

  const title = kind === 'approve' ? `Rev ${design.revision} approved` : kind === 'changes' ? `Changes asked on Rev ${design.revision}` : `Rev ${design.revision} details`
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="design-form" variant="primary" loading={busy}>{kind === 'approve' ? 'Approve' : 'Save'}</Button>
        </>
      }
    >
      <form id="design-form" className={page.stack} noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
        {form && <Notice tone="bad">{form}</Notice>}
        {kind === 'approve' && (
          <>
            <Field label="Approved by" required error={errors.approvedBy}>
              <Select value={who} onChange={(e) => setWho(e.target.value)}>
                {contacts.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value={OTHER}>Someone else…</option>
              </Select>
            </Field>
            {who === OTHER && (
              <Field label="Name" required error={errors.approvedBy}>
                <Input value={typed} maxLength={150} onChange={(e) => setTyped(e.target.value)} />
              </Field>
            )}
            <Field label="Approved on" required error={errors.approvedOn}>
              <Input type="date" max={todayIst()} value={approvedOn} onChange={(e) => setApprovedOn(e.target.value)} />
            </Field>
          </>
        )}
        {kind === 'edit' && (
          <Field label="Sent on" error={errors.sentOn}>
            <Input type="date" max={todayIst()} value={sentOn} onChange={(e) => setSentOn(e.target.value)} />
          </Field>
        )}
        {kind !== 'approve' && (
          <Field label={kind === 'changes' ? 'What does the customer want changed?' : 'Customer feedback'} required={kind === 'changes'} error={errors.feedback}>
            <Textarea rows={4} maxLength={1000} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
          </Field>
        )}
      </form>
    </Dialog>
  )
}
