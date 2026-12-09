import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, ClipboardCheck, Play, Undo2 } from 'lucide-react'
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

type Mode = 'start' | 'finish' | 'qc' | 'back'

/**
 * Task 2.4 (decided 28 Nov 2026): one button per job with a confirm. Start (Open), Done → next stage, QC (Pass, or Rework to an
 * earlier stage with a note and optional photos), and Move back for the Owner (with a note). Nothing while the order is on hold.
 */
export function JobMoves({ job, canMove, canMoveBack, size = 'sm' }: { job: MoveTarget; canMove: boolean; canMoveBack: boolean; size?: 'sm' | 'md' }) {
  const [mode, setMode] = useState<Mode | null>(null)
  if (job.onHold) return null
  const started = job.currentStage >= 0
  const packed = job.status === 'Packed'
  const main: { mode: Mode; label: string; icon: React.ReactNode } | null = !canMove || packed
    ? null
    : !started
      ? { mode: 'start', label: 'Start', icon: <Play /> }
      : job.atQc
        ? { mode: 'qc', label: 'QC check', icon: <ClipboardCheck /> }
        : { mode: 'finish', label: `Done → ${job.nextStage ?? 'Packed'}`, icon: <ArrowRight /> }
  const back = canMoveBack && started
  if (!main && !back) return null

  return (
    <>
      <div className={styles.actions}>
        {back && <Button size={size} variant="ghost" icon={<Undo2 />} onClick={() => setMode('back')}>Move back</Button>}
        {main && <Button size={size} variant="primary" icon={main.icon} onClick={() => setMode(main.mode)}>{main.label}</Button>}
      </div>
      {mode && <MoveDialog job={job} mode={mode} onClose={() => setMode(null)} />}
    </>
  )
}

function MoveDialog({ job, mode, onClose }: { job: MoveTarget; mode: Mode; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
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
  const current = job.stages[job.currentStage]
  const title = {
    start: `Start ${job.number}?`,
    finish: `${current} done?`,
    qc: `QC check: ${job.number}`,
    back: `Move ${job.number} back?`,
  }[mode]

  const save = async () => {
    const found: Record<string, string> = {}
    if (needsStage && !note.trim()) found.note = rework ? 'Say what must be reworked.' : 'Say why the job is moved back.'
    setErrors(found)
    if (Object.keys(found).length > 0) return
    const move: JobMove = mode === 'start' ? 'start' : mode === 'finish' ? 'finish-stage' : mode === 'back' ? 'move-back' : rework ? 'rework' : 'qc-pass'
    setBusy(true)
    setProblem(null)
    try {
      await moveJob(job.id, move, { version: job.version, note: note.trim() || null, toStage: needsStage ? Number(toStage) : null })
      for (const file of photos) await uploadAttachment('job-card', job.id, file)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: JOB_CARDS_KEY }),
        queryClient.invalidateQueries({ queryKey: ORDERS_KEY }),
        queryClient.invalidateQueries({ queryKey: recordKey('job-card', job.id) }),
      ])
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
      onOpenChange={(open) => !open && onClose()}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>
            {mode === 'start' ? 'Start' : mode === 'finish' ? 'Done' : mode === 'back' ? 'Move back' : rework ? 'Send to rework' : 'QC passed'}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        {mode === 'start' && <p>{job.stages[0]} starts now.</p>}
        {mode === 'finish' && <p>{job.nextStage ? `${job.nextStage} starts now.` : 'The job is packed and waits for dispatch.'}</p>}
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
        {(mode === 'qc' || mode === 'back') && (
          <Field label={needsStage ? (rework ? 'What must be reworked' : 'Why') : 'Note'} required={needsStage} error={errors.note}>
            <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        )}
        {rework && (
          <Field label="Photos" hint="Optional. JPG, PNG or WebP; added to the job card's Attachments.">
            <Input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setPhotos([...(e.target.files ?? [])])} />
          </Field>
        )}
      </div>
    </Dialog>
  )
}
