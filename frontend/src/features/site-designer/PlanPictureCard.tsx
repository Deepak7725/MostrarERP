import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useWatch, type UseFormReturn } from 'react-hook-form'
import { Download, FileImage, RotateCw, Ruler, Spline, Trash2, Upload, Waypoints } from 'lucide-react'
import { Button, Checkbox, Dialog, Field, Input, Notice, Select, useToast } from '../../shared/ui'
import { feetInchesToMm, formatLength, unitToMm, useLengthUnit } from '../../shared/length/lengthUnit'
import { isPdf, pdfPageCount, planPictureFrom } from './plan/planFile'
import { fitToRoom, lineUp, NEW_PICTURE, turned, wallsFromCorners, withScale, type PlanPicture } from './plan/trace'
import type { Point } from './plan/plan'
import { planPictureUrl, type ShopDesign } from './siteDesignsApi'
import type { SiteDesignValues } from './siteDesignSchema'
import styles from './SiteDesigns.module.css'
import { count } from '../../shared/lib/count'

type Mode = 'scale' | 'trace' | 'lineup'

/**
 * Task E.10 (decided 18 Dec 2026): a plan PDF or photo under the editor's 2D plan. The person uploads it, taps both ends
 * of one length they know and types it (the scale), then taps the room's corners in order (Trace walls) or, when the
 * walls are typed already, taps where wall 1 starts and ends (Line up). A new picture is uploaded after the design's
 * Save; its place and scale are saved with the design. Gives the Walls tab card and what the plan needs.
 */
export function usePlanPicture({ form, design, wall1Mm, wallCount, room, replaceWalls }: {
  form: UseFormReturn<SiteDesignValues>
  design: ShopDesign | null
  wall1Mm: number
  wallCount: number
  /** The walls' extent (plan mm), to fit a new picture to the room. */
  room: { minX: number; minY: number; maxX: number; maxY: number }
  /** Puts the traced walls in place of the ones there; returns the undo. */
  replaceWalls: (walls: { lengthMm: number; cornerDegrees: number }[]) => () => void
}) {
  const toast = useToast()
  const unit = useLengthUnit()
  const fileInput = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ blob: Blob; url: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [pdf, setPdf] = useState<{ file: File; pages: number; page: number } | null>(null)
  const [mode, setMode] = useState<Mode | null>(null)
  const [picks, setPicks] = useState<Point[]>([])
  // Typed in the chosen unit, or feet and inches as Indian drawings write them (15'-1"): owner's sample plans, 18 Dec 2026.
  const [knownText, setKnownText] = useState('')
  const knownMm = feetInchesToMm(knownText) ?? unitToMm(knownText, unit)
  // A new picture fitted to the walls only looks right; its real scale comes from Line up or Set scale (not saved).
  const [guessed, setGuessed] = useState(false)
  const place = useWatch({ control: form.control, name: 'planPicture' })
  const url = place ? (pending?.url ?? (design?.planPicture ? planPictureUrl(design) : null)) : null
  const size = useImageSize(url)
  useEffect(() => () => { if (pending) URL.revokeObjectURL(pending.url) }, [pending])

  const setPlace = (next: PlanPicture | null) => form.setValue('planPicture', next, { shouldDirty: true })
  const start = (m: Mode | null) => { setMode(m); setPicks([]); setProblem(null) }
  const setTrue = (next: PlanPicture) => { setGuessed(false); setPlace(next) }

  async function use(file: File, page?: number) {
    setProblem(null)
    setBusy(true)
    try {
      if (isPdf(file) && page === undefined) {
        const pages = await pdfPageCount(file)
        if (pages > 1) { setPdf({ file, pages, page: 1 }); return }
      }
      const { blob, width, height } = await planPictureFrom(file, page ?? 1)
      setPending({ blob, url: URL.createObjectURL(blob) })
      // With walls drawn, the picture is laid over the room and Line up comes next; an empty design sets the scale first.
      setPlace(wallCount > 0 ? fitToRoom(room, width, height) : NEW_PICTURE)
      setGuessed(wallCount > 0)
      start(wallCount > 0 && wall1Mm > 0 ? 'lineup' : 'scale')
    } catch {
      setProblem('This file could not be read. Use a PDF, or a JPG, PNG or WebP photo.')
    } finally {
      setBusy(false)
    }
  }

  function finishTrace(closed: boolean, points = picks) {
    const traced = place && wallsFromCorners(points, closed, place)
    if (!traced) { setProblem(closed ? 'Tap at least three corners.' : 'Tap at least two corners.'); return }
    const before = place
    const undoWalls = replaceWalls(traced.walls)
    setTrue(traced.picture)
    start(null)
    toast({
      tone: 'success',
      title: `${count(traced.walls.length, 'wall')} traced`,
      description: closed ? 'Check the lengths, then add the units.' : 'The room is not closed: add the last walls or tap Trace walls again.',
      action: { label: 'Undo', onClick: () => { undoWalls(); setPlace(before) } },
    })
  }

  const onPick = (p: Point, magnetMm: number) => {
    if (!place || !mode) return
    const next = [...picks, p]
    if (mode === 'trace') {
      const first = picks[0]
      if (first && picks.length >= 3 && Math.hypot(p.x - first.x, p.y - first.y) <= magnetMm) finishTrace(true)
      else setPicks(next)
      return
    }
    setPicks(next)
    if (next.length < 2) return
    if (mode === 'lineup') {
      setTrue(lineUp(place, next[0]!, next[1]!, wall1Mm))
      start(null)
      toast({ tone: 'success', title: 'Picture lined up with wall 1', action: { label: 'Undo', onClick: () => setPlace(place) } })
    } else setKnownText('') // the length box opens (scale mode with two picks)
  }

  const setScale = () => {
    if (!place || picks.length < 2 || !knownMm) return
    setTrue(withScale(place, picks[0]!, picks[1]!, knownMm))
    start(wallCount === 0 ? 'trace' : null) // a new room goes straight on to tracing
  }

  const hint: Record<Mode, string> = {
    scale: picks.length === 0 ? 'Set the scale: tap one end of a length you know (a wall with its size on the plan).'
      : picks.length === 1 ? 'Now tap the other end.' : 'How long is that line really?',
    lineup: picks.length === 0 ? 'Line up with wall 1: tap where wall 1 starts on the picture.' : 'Now tap where wall 1 ends.',
    trace: picks.length === 0
      ? 'Trace walls: tap the room’s corners in order, round the room, starting with the first wall’s left end.'
      : `${picks.length} corner${picks.length > 1 ? 's' : ''}. Tap the first corner again to close the room.`,
  }

  const toolbar: ReactNode = mode && (
    <div className={styles.markBar} role="status">
      <span>{hint[mode]}</span>
      {mode === 'scale' && picks.length >= 2 && (
        // In the bar, not a dialog: the bar shows in Full screen too (owner's iPad).
        <span className={styles.markButtons}>
          <Input value={knownText} onChange={(e) => setKnownText(e.target.value)} aria-label={`Length in ${unit}, or feet and inches like 15'-1"`}
            placeholder={`${unit} or 15'-1"`} className={styles.markLength} autoFocus inputMode="text"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setScale() } }} />
          <Button size="sm" variant="primary" onClick={setScale} disabled={!knownMm || knownMm < 100}>Set scale</Button>
          <Button size="sm" variant="ghost" onClick={() => start('scale')}>Tap again</Button>
        </span>
      )}
      <span className={styles.markButtons}>
        {mode === 'trace' && picks.length > 0 && <Button size="sm" variant="ghost" onClick={() => setPicks(picks.slice(0, -1))}>Undo corner</Button>}
        {mode === 'trace' && picks.length >= 2 && <Button size="sm" variant="secondary" onClick={() => finishTrace(false)}>Finish here</Button>}
        <Button size="sm" variant="ghost" onClick={() => start(null)}>Cancel</Button>
      </span>
    </div>
  )

  const scaled = !!place && place.mmPerPx > 0 && !guessed
  const card = (
    <section className={styles.pictureCard} aria-label="Plan picture">
      <input ref={fileInput} type="file" accept=".pdf,application/pdf,image/jpeg,image/png,image/webp" className={styles.hiddenInput} tabIndex={-1} aria-hidden="true"
        onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void use(f); ev.target.value = '' }} />
      <div className={styles.pictureHead}>
        <FileImage aria-hidden size={18} />
        <strong>Plan picture</strong>
        {place && <span className={styles.meta}>{scaled ? `Scale set: 100 px = ${formatLength(place.mmPerPx * 100, unit)}` : 'Scale not set'}</span>}
      </div>
      {!place ? (
        <p className={styles.meta}>Have the shop’s plan as a PDF or photo? Put it under the plan, set the scale from one length, then tap the corners to draw the walls.</p>
      ) : (
        <Checkbox label="Show plan picture" checked={place.shown} onChange={(e) => setPlace({ ...place, shown: e.target.checked })}
          hint="Only for drawing here: never in 3D, on the PDF sheets or on the customer’s link." />
      )}
      <p className={styles.meta}>
        Need a plan from the customer?{' '}
        {/* Static file from public/ (built by docs/guides/tools/plan_template.py); BASE_URL keeps it right under any app path. */}
        <a className={styles.link} href={`${import.meta.env.BASE_URL}downloads/mostrar-shop-plan-template.pdf`} download>
          <Download aria-hidden size={14} className={styles.linkIcon} /> Download the sample plan (PDF)
        </a>{' '}to send them or their architect. Page 2 is the measuring sheet for the shop visit.
      </p>
      {busy && <p className={styles.meta} role="status">Reading the plan… a big PDF can take half a minute.</p>}
      {problem && <Notice tone="bad">{problem}</Notice>}
      <div className={styles.addRow}>
        {place && <>
          <Button size="sm" variant={scaled ? 'secondary' : 'primary'} icon={<Ruler />} onClick={() => start('scale')} disabled={!place.shown}>Set scale</Button>
          <Button size="sm" variant={scaled && wallCount === 0 ? 'primary' : 'secondary'} icon={<Waypoints />} onClick={() => start('trace')} disabled={!scaled || !place.shown}>Trace walls</Button>
          <Button size="sm" variant="secondary" icon={<RotateCw />} disabled={!size || !place.shown}
            onClick={() => size && setPlace(turned(place, size.width, size.height))}>Turn 90°</Button>
          <Button size="sm" variant="secondary" icon={<Spline />} onClick={() => start('lineup')} disabled={wallCount === 0 || wall1Mm <= 0 || !place.shown}>Line up with wall 1</Button>
        </>}
        <Button size="sm" variant={place ? 'ghost' : 'secondary'} icon={<Upload />} loading={busy} onClick={() => fileInput.current?.click()}>
          {place ? 'Replace' : 'Upload plan PDF or photo'}
        </Button>
        {place && (
          <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => {
            const before = { place, pending }
            setPlace(null)
            start(null)
            toast({ tone: 'info', title: 'Plan picture removed', action: { label: 'Undo', onClick: () => { setPending(before.pending); setPlace(before.place) } } })
          }}>Remove</Button>
        )}
      </div>
      {mode === 'trace' && wallCount > 0 && <p className={styles.meta}>Tracing replaces the {count(wallCount, 'wall')} you have (Undo on the message after).</p>}
      {pdf && (
        <Dialog open onOpenChange={(open) => !open && setPdf(null)} title="Which page is the plan?" description={`This PDF has ${pdf.pages} pages.`}
          onSubmit={() => { const p = pdf; setPdf(null); void use(p.file, p.page) }}
          footer={<><Button variant="ghost" onClick={() => setPdf(null)}>Cancel</Button><Button type="submit" variant="primary">Use this page</Button></>}>
          <Field label="Page">
            <Select value={pdf.page} onChange={(e) => setPdf({ ...pdf, page: Number(e.target.value) })}>
              {Array.from({ length: pdf.pages }, (_, k) => <option key={k} value={k + 1}>Page {k + 1}</option>)}
            </Select>
          </Field>
        </Dialog>
      )}
    </section>
  )

  return {
    card,
    /** For the FloorPlan: the picture (once its size is known), the marks, the taps and the step bar. */
    plan: {
      picture: url && size && place ? { url, widthPx: size.width, heightPx: size.height, place } : null,
      picks: mode ? picks : undefined,
      onPick: mode && !(mode === 'scale' && picks.length >= 2) ? onPick : undefined,
      toolbar,
    },
    marking: mode !== null,
    /** A new picture to upload after the design is saved. */
    pendingBlob: place ? (pending?.blob ?? null) : null,
    /** Task F.27: the editor stays open after Save, so the uploaded picture is no longer waiting. */
    uploaded: () => setPending(null),
  }
}

/** The picture's size in pixels once it has loaded (null until then or without a picture). */
function useImageSize(url: string | null) {
  const [size, setSize] = useState<{ url: string; width: number; height: number } | null>(null)
  useEffect(() => {
    if (!url) return
    const image = new Image()
    image.onload = () => setSize({ url, width: image.naturalWidth, height: image.naturalHeight })
    image.src = url
    return () => { image.onload = null }
  }, [url])
  return size && size.url === url ? size : null
}
