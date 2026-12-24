import { useState } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ArrowRight, ClipboardCheck, Play, Undo2 } from 'lucide-react'
import { ApiError } from '../../shared/api/http'
import { Button, ChoiceChips, Dialog, Field, Input, Notice, Select, Textarea, useToast } from '../../shared/ui'
import { recordKey, uploadAttachment } from '../../shared/records/recordsApi'
import { ORDERS_KEY } from '../orders/ordersApi'
import { saveProblem } from '../settings/saveProblem'
import { JOB_CARDS_KEY, moveJob, type JobCardStatus, type JobMove } from './jobCardsApi'
import styles from './JobMoves.module.css'

/** What the buttons need to know about a job: the board card, or the job card page (see `pageTarget`). */
export interface MoveTarget {
  id: number
  number: string
  version: number
  status: JobCardStatus
  stages: string[]
  /** −1 while Open, stages.length once Packed. */
  currentStage: number
  atQc: boolean
  nextStage: string | null
  onHold: boolean
}

export type Mode = 'qc' | 'back'

/** The button stays busy this long, so a quick second tap never lands on the next step or on the card that slides under the finger. */
const TAP_MS = 600

const refresh = (queryClient: QueryClient, id: number) => Promise.all([
  queryClient.invalidateQueries({ queryKey: JOB_CARDS_KEY }),
  queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
  queryClient.invalidateQueries({ queryKey: recordKey('job-card', id) }),
])

/**
 * One button per job (task 2.4). Start (Open) and Done → next stage happen at once and can be undone (task F.46). QC (Pass, or
 * Rework to an earlier stage with a note and optional photos) and Move back for the Owner (with a note) ask in a box.
 * Nothing while the order is on hold, except a box that is already open: what was typed in it stays (task F.48).
 * `onAsk`: the board opens the box itself, because this card moves to another column (and starts afresh) under an open box.
 */
export function JobMoves({ job, canMove, canMoveBack, size = 'sm', onAsk }: { job: MoveTarget; canMove: boolean; canMoveBack: boolean; size?: 'sm' | 'md'; onAsk?: (mode: Mode) => void }) {
  const [mode, setMode] = useState<Mode | null>(null)
  const ask = onAsk ?? setMode
  const [busy, setBusy] = useState(false)
  const queryClient = useQueryClient()
  const toast = useToast()
  const box = mode && <MoveDialog job={job} mode={mode} onClose={() => setMode(null)} />
  if (job.onHold) return box
  const started = job.currentStage >= 0
  const packed = job.status === 'Packed'

  // Also runs from the Undo message, when this card may already sit in another column: use nothing that ends with it.
  const move = async (step: JobMove, version: number, done: string, canUndo: boolean) => {
    try {
      const [saved] = await Promise.all([moveJob(job.id, step, { version }), new Promise((r) => setTimeout(r, TAP_MS))])
      toast({
        tone: 'success',
        title: `${job.number}: ${done}`,
        action: canUndo ? { label: 'Undo', onClick: () => void move('undo-move', saved.version, 'undone', false) } : undefined,
      })
    } catch (err) {
      const status = err instanceof ApiError ? err.status : null
      if (status === 0) {
        // It may have been saved. Try again sends the same step with the same version, so it can never move the job twice.
        toast({
          tone: 'error',
          title: `No answer for ${job.number}`,
          description: 'It may have moved. Check your internet, then tap Try again.',
          action: { label: 'Try again', onClick: () => void move(step, version, done, canUndo) },
        })
      } else if (status === 409) {
        toast({ tone: 'error', title: `${job.number} has already moved`, description: 'Check where it is now.' }) // by someone else, or by the tap whose answer was lost
      } else {
        toast({ tone: 'error', title: `${job.number} not moved`, description: saveProblem(err, 'job card').message })
      }
    }
    await refresh(queryClient, job.id)
  }
  const tap = async (step: JobMove, done: string) => {
    setBusy(true)
    await move(step, job.version, done, true)
    setBusy(false)
  }

  const main: { label: string; icon: React.ReactNode; onClick: () => void } | null = !canMove || packed
    ? null
    : !started
      ? { label: 'Start', icon: <Play />, onClick: () => void tap('start', `${job.stages[0]} started`) }
      : job.atQc
        ? { label: 'QC check', icon: <ClipboardCheck />, onClick: () => ask('qc') }
        : { label: `Done → ${job.nextStage ?? 'Packed'}`, icon: <ArrowRight />, onClick: () => void tap('finish-stage', `${job.stages[job.currentStage]} done`) }
  const back = canMoveBack && started
  if (!main && !back) return box

  return (
    <>
      <div className={styles.actions}>
        {back && <Button size={size} variant="ghost" icon={<Undo2 />} disabled={busy} onClick={() => ask('back')}>Move back</Button>}
        {main && <Button size={size} variant="primary" icon={main.icon} loading={busy} onClick={main.onClick}>{main.label}</Button>}
      </div>
      {box}
    </>
  )
}

export function MoveDialog({ job: live, mode, onClose }: { job: MoveTarget; mode: Mode; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [job] = useState(live) // as it was when the box opened: the board refreshes behind it every minute (task F.48)
  const [result, setResult] = useState<'pass' | 'rework'>('pass')
  const earlier = job.stages.slice(0, Math.min(job.currentStage, job.stages.length))
  const [toStage, setToStage] = useState(String(Math.max(earlier.length - 1, 0)))
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<File[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const rework = mode === 'qc' && result === 'rework'
  const needsStage = rework || mode === 'back'
  const title = mode === 'qc' ? `QC check: ${job.number}` : `Move ${job.number} back?`
  // After a failed save the page behind may be out of date: read it again when the box closes.
  const close = () => {
    if (problem) void refresh(queryClient, job.id)
    onClose()
  }

  const save = async () => {
    const found: Record<string, string> = {}
    if (needsStage && !note.trim()) found.note = rework ? 'Say what must be reworked.' : 'Say why the job is moved back.'
    setErrors(found)
    if (Object.keys(found).length > 0) return
    const move: JobMove = mode === 'back' ? 'move-back' : rework ? 'rework' : 'qc-pass'
    setBusy(true)
    setProblem(null)
    try {
      await moveJob(job.id, move, { version: job.version, note: note.trim() || null, toStage: needsStage ? Number(toStage) : null })
      for (const file of photos) await uploadAttachment('job-card', job.id, file)
      await refresh(queryClient, job.id)
      toast({ tone: 'success', title: `${job.number} moved` })
      onClose()
    } catch (err) {
      const p = saveProblem(err, 'job card')
      setErrors(p.fields)
      setProblem(p.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && close()}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>
            {mode === 'back' ? 'Move back' : rework ? 'Send to rework' : 'QC passed'}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        {mode === 'qc' && (
          <ChoiceChips
            aria-label="QC result"
            value={result}
            onChange={setResult}
            options={[{ value: 'pass', label: 'Pass' }, { value: 'rework', label: 'Rework' }]}
          />
        )}
        {mode === 'qc' && !rework && <p>{job.nextStage ? `${job.nextStage} starts next.` : 'The job is packed and waits for dispatch.'}</p>}
        {needsStage && (
          <Field label={rework ? 'Send back to' : 'Move back to'} required error={errors.toStage}>
            <Select value={toStage} onChange={(e) => setToStage(e.target.value)}>
              {earlier.map((name, i) => <option key={i} value={i}>{name}</option>)}
            </Select>
          </Field>
        )}
        <Field label={needsStage ? (rework ? 'What must be reworked' : 'Why') : 'Note'} required={needsStage} error={errors.note}>
          <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {rework && (
          <Field label="Photos" hint="Optional. JPG, PNG or WebP; added to the job card's Attachments.">
            <Input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setPhotos([...(e.target.files ?? [])])} />
          </Field>
        )}
      </div>
    </Dialog>
  )
}
