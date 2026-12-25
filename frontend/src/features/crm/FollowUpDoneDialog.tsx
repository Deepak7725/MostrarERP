import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  activityKind, Button, ChoiceChips, Dialog, Field, Input, Notice, Select, Skeleton, Textarea, TYPED_KINDS, useToast,
  type TypedActivityKind,
} from '../../shared/ui'
import { recordKey } from '../../shared/records/recordsApi'
import { statusName } from '../../shared/lib/statusName'
import { saveProblem } from '../settings/saveProblem'
import { FollowUpChips } from './FollowUpChips'
import { followUpDone, FOLLOW_UP_OPTIONS_KEY, FOLLOW_UPS_KEY, getFollowUpOptions } from './followUpsApi'
import { LEADS_KEY, todayIst, type LeadStatus } from './leadsApi'
import styles from './FollowUps.module.css'

const KIND_CHOICES = TYPED_KINDS.map((k) => ({ value: k, label: activityKind(k).label, icon: activityKind(k).icon }))

/**
 * "Follow-up done" (task 1.3, decided 20 Nov 2026): how it was done, what happened, an optional new status and the
 * next date, saved in one go. Used on My follow-ups and on the lead page. Lost asks for a reason instead of a date.
 */
export function FollowUpDoneDialog({ lead: live, onClose }: {
  lead: { id: number; businessName: string; status: LeadStatus; version: number }
  onClose: () => void
}) {
  const [lead] = useState(live) // as it was when the box opened (task F.48)
  const queryClient = useQueryClient()
  const toast = useToast()
  const { data: options } = useQuery({ queryKey: FOLLOW_UP_OPTIONS_KEY, queryFn: ({ signal }) => getFollowUpOptions(signal) })
  const [kind, setKind] = useState<TypedActivityKind>('Call')
  const [text, setText] = useState('')
  const [status, setStatus] = useState<LeadStatus | ''>('')
  const [lostReasonId, setLostReasonId] = useState('')
  const [nextDate, setNextDate] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const name = (key: string) => statusName(options?.statuses, key)
  const choices = options?.statuses.filter((s) => s.canSetByHand && s.key !== lead.status) ?? []
  const lost = status === 'Lost'
  const pickDate = (date: string) => {
    setNextDate(date)
    setErrors((e) => ({ ...e, nextFollowUpDate: '' }))
  }

  const save = async () => {
    const found: Record<string, string> = {}
    if (!text.trim()) found.text = 'Write what happened.'
    if (lost && !lostReasonId) found.lostReasonId = 'Choose why the lead was lost.'
    if (!lost && options?.followUpRequired && !nextDate) found.nextFollowUpDate = 'Pick the next follow-up date.'
    if (!lost && nextDate && nextDate < todayIst()) found.nextFollowUpDate = 'Pick today or a later date.'
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    setProblem(null)
    try {
      await followUpDone(lead.id, {
        kind,
        text: text.trim(),
        status: status || null,
        lostReasonId: lost ? Number(lostReasonId) : null,
        nextFollowUpDate: lost || !nextDate ? null : nextDate,
        version: lead.version,
      })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: FOLLOW_UPS_KEY }),
        queryClient.invalidateQueries({ queryKey: LEADS_KEY }),
        queryClient.invalidateQueries({ queryKey: recordKey('lead', lead.id) }),
      ])
      toast({ tone: 'success', title: lost ? `${lead.businessName} marked ${name('Lost')}` : `Follow-up saved for ${lead.businessName}` })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'lead')
      setErrors(fields)
      setProblem(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title="Follow-up done"
      description={lead.businessName}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!options}>Save</Button>
        </>
      }
    >
      {!options ? (
        <div className={styles.dialogStack}>
          <Skeleton height="2.5rem" />
          <Skeleton height="5rem" />
        </div>
      ) : (
        <div className={styles.dialogStack}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <Field label="How" required>
            <ChoiceChips aria-label="How" options={KIND_CHOICES} value={kind} onChange={setKind} />
          </Field>
          <Field label="What happened" required error={errors.text}>
            <Textarea
              autoFocus
              rows={3}
              maxLength={2000}
              placeholder="For example: Measured the shop, design to show on Monday"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          <Field label="Status" error={errors.status}>
            <Select value={status} onChange={(e) => setStatus(e.target.value as LeadStatus | '')}>
              <option value="">Keep: {name(lead.status)}</option>
              {choices.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </Select>
          </Field>
          {lost ? (
            <Field label="Why was it lost?" required error={errors.lostReasonId} hint="Reasons are kept in Settings → Lists.">
              <Select value={lostReasonId} onChange={(e) => setLostReasonId(e.target.value)}>
                <option value="">Choose…</option>
                {options.lostReasons.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </Field>
          ) : (
            <Field label="Next follow-up" required={options.followUpRequired} error={errors.nextFollowUpDate}>
              <Input type="date" min={todayIst()} value={nextDate} onChange={(e) => pickDate(e.target.value)} />
              <FollowUpChips onPick={pickDate} />
            </Field>
          )}
        </div>
      )}
    </Dialog>
  )
}
