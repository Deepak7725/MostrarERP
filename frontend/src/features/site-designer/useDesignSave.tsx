import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { Button, Dialog, LeaveGuard, Notice, useToast } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { formatDateTime } from '../../shared/lib/format'
import { useSession } from '../auth/useSession'
import { LEADS_KEY } from '../crm/leadsApi'
import { saveProblem } from '../settings/saveProblem'
import { draftKey, dropDraft, keepDraft, newKey, ownKey, readDraft, takeIds, withKnownIds } from './designDraft'
import { firstError, formPath, toInput, toValues, type SiteDesignValues } from './siteDesignSchema'
import { createSiteDesign, getSiteDesign, siteDesignKey, SITE_DESIGNS_KEY, updateSiteDesign, type ShopDesign } from './siteDesignsApi'
import styles from './SiteDesigns.module.css'
import type { useDesignHistory } from './useDesignHistory'
import type { useNoStickOut } from './stickOut'

type Party = { customerId: number | null; leadId: number | null }

/**
 * Saving a design and never losing work (tasks F.27, F.32, F.33), shared by the shop editor and the counter editor (task K.2): the copy of
 * unsaved changes on this device, the two boxes ("Unsaved changes found", "saved meanwhile"), one key per new design, and what Save says.
 * Put `notices` at the top of the form.
 */
export function useDesignSave({ form, latest, party, draftParty = party, counter = false, watchedAll, history, guard, onFilled, showProblem, onMade, onHolding, onSaved, words = (text) => text, valuesOf = (d) => toValues(d, null) }: {
  form: UseFormReturn<SiteDesignValues>
  latest: ShopDesign | null
  /** Whose design it is. A counter asks for this at Save: null = not known yet (do not call `save` then). */
  party: Party | null
  /** Whose unsaved copy this is, when `party` is only known later. */
  draftParty?: Party | null
  counter?: boolean
  watchedAll: unknown
  history: Pick<ReturnType<typeof useDesignHistory>, 'refill'>
  guard: Pick<ReturnType<typeof useNoStickOut>, 'stillSticksOut' | 'restart'>
  /** The form was filled again from the server. */
  onFilled?: () => void
  /** Says what is wrong and where, and opens the place with the box. */
  showProblem: (path: string, message: string, setProblem: (text: string | null) => void) => void
  onMade: (id: number) => void
  onHolding: (holding: boolean) => void
  onSaved?: (saved: ShopDesign) => void
  /** Puts the checks' words the way this screen names things. */
  words?: (text: string) => string
  /** A saved design as this editor's form holds it. */
  valuesOf?: (saved: ShopDesign) => SiteDesignValues
}) {
  const what = counter ? 'counter' : 'design'
  const { stillSticksOut, restart } = guard
  // The saved design this form was filled from. A newer version on the server never replaces unsaved changes (Save then says so).
  const [design, setDesign] = useState(latest)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  // Task F.33: a new object each time, so every refused Save brings the wrong box (already focused), else the notice, into view: on a phone both can be far away.
  const [problem, setShown] = useState<{ text: string } | null>(null)
  const setProblem = (text: string | null) => setShown(text ? { text } : null)
  const notice = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!problem) return
    const timer = window.setTimeout(() => {
      const box = document.activeElement?.closest('[aria-invalid="true"]')
      ;(box ?? notice.current)?.scrollIntoView?.({ block: 'center' })
    }, 100)
    return () => window.clearTimeout(timer)
  }, [problem])
  const dirty = form.formState.isDirty

  const me = useSession()
  // Task K.2: a new counter's copy is kept apart from a new shop design's; a saved one is found by its number in both.
  const copyKey = draftKey(me.id, design?.id ?? null, draftParty ?? { customerId: null, leadId: null }, counter && !design ? 'counter' : undefined)
  const [kept, setKept] = useState(() => readDraft(copyKey))
  const [noRoom, setNoRoom] = useState(false)
  // Task F.33: this editor's own copy (another tab keeps its own), and the key a new design is saved under.
  const [editor] = useState(newKey)
  const myKey = ownKey(copyKey, editor)
  const clientKey = useRef(editor)
  // Task F.32: the version someone else saved, when Save found one.
  const [newer, setNewer] = useState<ShopDesign | null>(null)
  const keepNow = () => keepDraft(myKey, { at: new Date().toISOString(), version: design?.version ?? null, values: form.getValues(), clientKey: clientKey.current })
  const dropMine = () => dropDraft(myKey)
  const savedSince = !!kept && kept.version !== (design?.version ?? null)
  useEffect(() => onHolding(noRoom && dirty), [noRoom, dirty, onHolding])
  const refill = (saved: ShopDesign) => {
    setDesign(saved)
    history.refill(() => form.reset(valuesOf(saved)))
    restart()
    onFilled?.() // the newer version may not have what was open
  }
  const refresh = useEffectEvent(() => {
    if (latest && latest.id === design?.id && latest.version > design.version && !dirty && !form.formState.isSubmitting) refill(latest)
  })
  useEffect(() => {
    const timer = window.setTimeout(() => refresh(), 0)
    return () => window.clearTimeout(timer)
  }, [latest])
  // Task F.27: half a second after each change the unsaved work is copied to this device; back to no changes, the copy goes.
  const keepLater = useEffectEvent(() => { if (dirty && !kept) setNoRoom(!keepNow()) })
  useEffect(() => {
    if (kept) return // the person has not chosen yet
    if (!dirty) return dropDraft(myKey)
    const timer = window.setTimeout(() => keepLater(), 500)
    return () => window.clearTimeout(timer)
  }, [watchedAll, dirty, kept, myKey])
  // At once when the tab is hidden: a tablet may close it without another word.
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') keepLater() }
    document.addEventListener('visibilitychange', hidden)
    return () => document.removeEventListener('visibilitychange', hidden)
  }, [])
  const bringBack = () => {
    form.reset({ ...form.getValues(), ...kept!.values }, { keepDefaultValues: true })
    restart()
    clientKey.current = kept!.clientKey ?? clientKey.current
    if (keepNow()) dropDraft(kept!.key) // it is this editor's copy now
    setKept(null)
  }

  /** `base` = the saved design these changes go on: the one opened, or (task F.32, Save mine) the one someone else saved since. `to`: whose a new design is, picked just now. */
  async function save(v: SiteDesignValues, base = design, to = party): Promise<void> {
    const sticking = stillSticksOut(v)
    setProblem(sticking && words(sticking))
    if (sticking) return
    const sent = JSON.stringify(form.getValues())
    try {
      // A saved design stays with the customer it has on the server: someone may have changed it (task K.4), and its showroom goes along.
      const owner = base ?? to
      const moved = base && design && (base.customerId !== design.customerId || base.leadId !== design.leadId)
      // The plan picture is the server's own: an old unsaved copy may hold another one, or none, which would clear it.
      const mine = { ...v, planPicture: base?.planPicture ?? null, ...(moved && { showroomId: base.showroomId ? String(base.showroomId) : '' }) }
      const input = withKnownIds(toInput(mine, { customerId: owner?.customerId ?? null, leadId: owner?.leadId ?? null }, base?.version ?? null, counter), base)
      const saved = base ? await updateSiteDesign(base.id, input) : await createSiteDesign({ ...input, clientKey: clientKey.current })
      // Task F.7, F.27: Save keeps the editor open as it is; the form takes the server's rows (ids, so the next save does not
      // add them again) and the 3D view stays where it was.
      dropMine()
      // Task F.33: a message's Undo can still be tapped while the save is on its way; what it changed stays, unsaved.
      const now = structuredClone(form.getValues())
      refill(saved)
      if (JSON.stringify(now) !== sent) {
        form.reset(takeIds(now, JSON.parse(sent) as object, form.getValues()), { keepDefaultValues: true })
        restart()
      }
      queryClient.setQueryData(siteDesignKey(saved.id), saved)
      await Promise.all([queryClient.invalidateQueries({ queryKey: SITE_DESIGNS_KEY }), queryClient.invalidateQueries({ queryKey: LEADS_KEY })])
      toast({ tone: 'success', title: counter ? `${saved.floorName} saved` : design ? 'Shop design saved' : `Shop design ${saved.number} made` })
      onSaved?.(saved)
      if (!design) {
        onMade(saved.id)
        void navigate(`/site-designs/${saved.id}/edit`, { replace: true, state: { samePage: true } })
      }
    } catch (err) {
      // Task F.32: someone else saved or locked it meanwhile. Closing the page would throw the changes away, so offer a way on.
      const refused = err instanceof ApiError && (err.status === 409 || err.status === 422)
      const now = design && refused ? await getSiteDesign(design.id).catch(() => null) : null
      if (now && !now.canEdit && keepNow()) return void queryClient.setQueryData(siteDesignKey(now.id), now) // LockedRevision offers them
      if (now?.canEdit && err instanceof ApiError && err.status === 409) return setNewer(now)
      const { fields, message } = saveProblem(err, counter ? 'counter' : 'shop design')
      const other: string[] = []
      const first = Object.entries(fields)[0]
      for (const [key, text] of Object.entries(fields)) {
        const path = formPath(key)
        if (/^(floorName|showroomId|assignedToId|notes|themeId|floorColourId|ceilingColourId|wallColourId|wallThicknessMm|floorTileMm|floorBorderMm|floorInlayMm|floorAccentColourId|freeUnits\.\d+\.\w+|walls(\.\d+(\.\w+(\.\d+(\.\w+)?)?)?)?)$/.test(path)) {
          form.setError(path as keyof SiteDesignValues, { message: text })
        } else {
          // A prop, base or tray line: marked, so it opens too, and named above, as it may be on another unit.
          if (/^(freeUnits|walls\.\d+\.units)\.\d+\.(placement|base|tray)s\.\d+(\.\w+)?$/.test(path)) form.setError(path as keyof SiteDesignValues, { message: text })
          other.push(text)
        }
      }
      const why = refused && design && err.status === 409 ? `Someone else saved this ${what} meanwhile. Press Save again to choose what to keep.` : message
      if (first) showProblem(formPath(first[0]), [first[1], ...other.filter((text) => text !== first[1])].join(' '), setProblem)
      else setProblem(`Not saved. Your changes are still here. ${why}`)
    }
  }

  const submit = (ev?: FormEvent, to = party) => form.handleSubmit((v) => save(v, design, to), (errors) => {
    const first = firstError(errors)
    if (first) showProblem(first.path, first.message, setProblem)
  })(ev)

  const notices = (
    <>
      <LeaveGuard when={dirty} onLeave={dropMine} />
      {problem && <div ref={notice}><Notice tone="bad">{problem.text}</Notice></div>}
      {noRoom && dirty && <Notice tone="warn">This device has no room to keep a copy of your unsaved changes. Save often.</Notice>}
      {kept && (
        // Closing leaves the copy under its own key, which this editor never writes or drops: it is offered at the next opening.
        // Its key: with two copies the second one comes in a new box, so Enter pressed twice never throws both away.
        <Dialog key={kept.key} open onOpenChange={(open) => !open && setKept(null)} title="Unsaved changes found" description={`You changed this ${what} on ${formatDateTime(kept.at)} and did not save.`}
          footer={
            <>
              <Button variant={savedSince ? 'secondary' : 'ghost'} onClick={() => { dropDraft(kept.key); setKept(readDraft(copyKey)) }}>Throw away</Button>
              <Button data-first variant={savedSince ? 'secondary' : 'primary'} onClick={bringBack}>Bring back</Button>
            </>
          }>
          <div className={styles.stack}>
            {savedSince && <Notice tone="warn">The {what} was saved again after that. Bringing these changes back replaces what was saved since.</Notice>}
            <p>Closing this box keeps these changes for later.</p>
          </div>
        </Dialog>
      )}
      {newer && (
        <Dialog open onOpenChange={(open) => !open && setNewer(null)} title={`This ${what} was saved meanwhile`} description={`A newer version was saved on ${formatDateTime(newer.updatedAtUtc)}. Your changes are still here.`}
          footer={
            <>
              <Button variant="ghost" onClick={() => {
                dropMine()
                setNewer(null)
                refill(newer)
                queryClient.setQueryData(siteDesignKey(newer.id), newer)
              }}>Use the newer one</Button>
              <Button variant="primary" onClick={() => { setNewer(null); void form.handleSubmit((v) => save(v, newer))() }}>Save mine</Button>
            </>
          }>
          <p>Someone else saved it, or your last Save reached the server but its answer did not reach you.</p>
          <p><strong>Save mine</strong> replaces what was saved. <strong>Use the newer one</strong> throws your changes away.</p>
        </Dialog>
      )}
    </>
  )
  return { design, dirty, submit, notices, setProblem }
}
