import { useMemo, useState, type ReactNode } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import {
  AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignHorizontalJustifyStart, AlignHorizontalSpaceAround, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart,
  Check, ChevronsLeftRight, ChevronsRightLeft, FlipVertical2, FoldVertical, Trash2, TriangleAlert, UnfoldVertical,
} from 'lucide-react'
import { Button, ChoiceChips, Dialog, useToast } from '../../../shared/ui'
import { cx } from '../../../shared/lib/cx'
import { count } from '../../../shared/lib/count'
import { formatSize, useLengthUnit } from '../../../shared/length/lengthUnit'
import { WithUnitPreview } from '../scene/UnitPreviewBox'
import { unitFromValues, type Library } from '../scene/look'
import type { SiteDesignValues } from '../siteDesignSchema'
import type { UnitTypeOption } from '../siteDesignsApi'
import { unitByCode } from '../unitByCode'
import { unitAt } from './copyProps'
import { ALIGNS, alignRow, arrangeLevels, arrangeRow, canAlign, layOut, PATTERN_NAMES, PATTERNS, rowRoom, sameSizeRows, START, suggested, type Align, type Pattern, type PatternOptions } from './patterns'
import { levelKey, levelLabel, levelsOf, onArm2, piecesOf, propName, unitChoices, type Level, type PiecePosition, type Placement, type UnitPath } from './props'
import styles from './ArrangeDialog.module.css'

const ALIGN_BUTTONS: Record<Align, { name: string; icon: ReactNode }> = {
  Left: { name: 'Left', icon: <AlignHorizontalJustifyStart /> },
  Centre: { name: 'Centre', icon: <AlignHorizontalJustifyCenter /> },
  Right: { name: 'Right', icon: <AlignHorizontalJustifyEnd /> },
  Front: { name: 'Front', icon: <AlignVerticalJustifyEnd /> },
  Middle: { name: 'Middle', icon: <AlignVerticalJustifyCenter /> },
  Back: { name: 'Back', icon: <AlignVerticalJustifyStart /> },
  Equal: { name: 'Equal gaps', icon: <AlignHorizontalSpaceAround /> },
}
const SAMPLE = { lengthMm: 90, widthMm: 80, heightMm: 80 }

/**
 * Task F.52: "Arrange". Picture buttons put the tapped prop's row in a pattern, or tidy it as it stands; the 3D picture shows the
 * level before anything changes. The count never changes by itself: when fewer fit, the button says how many it removes.
 */
export function ArrangeDialog({ form, path, index, unitTypes, library, check, onClose }: {
  form: UseFormReturn<SiteDesignValues>
  path: UnitPath
  /** The row (placement) of the unit. */
  index: number
  unitTypes: UnitTypeOption[]
  library: Library
  /** The stick-out guard, run before the message with Undo. */
  check: () => boolean
  onClose: () => void
}) {
  const toast = useToast()
  const lengthUnit = useLengthUnit()
  const [values] = useState(() => structuredClone(form.getValues()))
  const { props } = library // the library itself is a new object at each render of the page
  const glassOf = (typeId: number) => unitTypes.find((t) => t.id === typeId)?.glass ?? 'Front'
  const unit = useMemo(() => unitFromValues(unitAt(values, path)!), [values, path])
  const glass = glassOf(unit.unitTypeId)
  const levels = useMemo(() => levelsOf(unit, glass), [unit, glass])
  const level = levels.find((l) => levelKey(l) === levelKey(unit.placements[index]!))
  const rows = sameSizeRows(unit, props, index)
  const [choice, setChoice] = useState<Pattern | null>(() => (rows.some((i) => unit.placements[i]!.positions) ? null : suggested(unit, glass, props, index)))
  const [options, setOptions] = useState(START)
  const [tidy, setTidy] = useState<Placement[] | null>(null) // As now, after the align buttons
  const [scope, setScope] = useState<'level' | 'unit' | 'type'>('level')

  const room = useMemo(() => rowRoom(unit, glass, props, index), [unit, glass, props, index])
  const tiles = useMemo(() => PATTERNS.map((pattern) => ({ pattern, ...arrangeRow(unit, glass, props, index, { ...START, pattern }, room) })), [unit, glass, props, index, room])
  const arranged = choice && arrangeRow(unit, glass, props, index, { ...options, pattern: choice }, room)
  const placements = arranged ? arranged.placements : (tidy ?? unit.placements)
  const total = tiles[0]!.total

  const sameType = unitChoices(values).map((c) => c.path).filter((p) => unitAt(values, p)?.unitTypeId === unitAt(values, path)?.unitTypeId && unitAt(values, p)?.placements?.length)
  const paths = scope === 'unit' ? [path] : sameType
  const wide = choice && scope !== 'level'
    ? arrangeLevels(paths.map((p) => ({ path: p, unit: unitFromValues(unitAt(values, p)!) })), glassOf, props, { ...options, pattern: choice }, unit.placements[index]!.propId) : null
  // This level alone, so nothing above hides the pattern; the whole unit when more levels change.
  const shown = useMemo(() => ({ ...unit, placements: wide ? (wide.units.find((u) => u.path === path)?.placements ?? unit.placements) : placements.filter((p) => level && levelKey(p) === levelKey(level)) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new picture only when a prop moved
    [unit, JSON.stringify(wide?.units), JSON.stringify(placements)])

  /** The next setting of a control, or null when it would change nothing or lose a prop: its button is then grey. */
  const moved = (change: Partial<PatternOptions>) => {
    if (!choice || !arranged?.fit) return null
    const next = arrangeRow(unit, glass, props, index, { ...options, ...change, pattern: choice }, room)
    return next.fit < arranged.fit || JSON.stringify(next.placements) === JSON.stringify(arranged.placements) ? null : () => setOptions({ ...options, ...change })
  }
  const rowsNow = arranged?.rows ?? 1
  const [gap, depth] = [arranged?.gap ?? 0, arranged?.depth ?? 0]
  const controls = [
    { name: 'Closer', icon: <ChevronsRightLeft />, go: moved({ gap: Math.max(0, gap * 0.8 - 0.03) }) },
    { name: 'Wider', icon: <ChevronsLeftRight />, go: moved({ gap: gap * 1.25 + 0.05 }) },
    { name: choice === 'Rows' ? 'Fewer rows' : 'Flatter', icon: <FoldVertical />, go: moved(choice === 'Rows' ? { rows: Math.max(1, rowsNow - 1) } : { depth: Math.max(0, depth - 0.2) }) },
    { name: choice === 'Rows' ? 'More rows' : 'Deeper', icon: <UnfoldVertical />, go: moved(choice === 'Rows' ? { rows: rowsNow + 1 } : { depth: Math.min(1, depth + 0.2) }) },
    { name: 'Flip', icon: <FlipVertical2 />, go: moved({ flip: !options.flip }) },
  ]
  const fewer = arranged && !wide ? total - arranged.fit : 0
  const names = [...new Set(rows.map((i) => propName(props.find((x) => x.id === unit.placements[i]!.propId))))]
  const title = `Arrange ${names.length === 1 ? `${total} × ${names[0]}` : `${total} props`} · ${level?.label ?? ''}`
  const typeName = unitTypes.find((t) => t.id === unit.unitTypeId)?.name ?? 'of this type'
  const filled = new Set(unit.placements.map(levelKey)).size
  const scopes = [
    { value: 'level' as const, label: 'This level' },
    ...(filled > 1 ? [{ value: 'unit' as const, label: 'This unit' }] : []),
    ...(sameType.length > 1 ? [{ value: 'type' as const, label: `All ${sameType.length} × ${typeName}` }] : []),
  ]
  const named = (list: string[]) => (list.length > 4 ? `${list.slice(0, 4).join(', ')} and ${list.length - 4} more` : list.join(', '))
  const ready = wide ? wide.done > 0 : arranged ? arranged.fit > 0 : !!tidy
  const label = PATTERN_NAMES[choice ?? 'Rows']

  const place = () => {
    const change = wide ? wide.units : [{ path, placements }]
    const before = change.map((u) => {
      const { code, placements: old } = structuredClone(unitAt(form.getValues(), u.path)!) as { code: string; placements: Placement[] }
      return { path: u.path, code, old, placed: structuredClone(u.placements) }
    })
    // Undo puts back only the levels this box changed: work done on other levels since then stays.
    const undo = () => {
      const kept: string[] = []
      for (const { path: at, code, old, placed } of before) {
        const now = unitByCode(form, at, code)
        const rowsNow = now ? (unitAt(form.getValues(), now)!.placements as Placement[]) : []
        const changed = [...new Set(old.map(levelKey))].filter((key) => standing(old, key) !== standing(placed, key))
        const mine = changed.filter((key) => now && standing(rowsNow, key) === standing(placed, key))
        kept.push(...changed.filter((key) => !mine.includes(key)).map((key) => `${code || 'Unit'} ${levelLabel(old.find((p) => levelKey(p) === key)!)}`))
        // In the old order when nothing else was changed.
        const next = mine.length === changed.length && standing(rowsNow) === standing(placed) ? old : [...rowsNow.filter((p) => !mine.includes(levelKey(p))), ...old.filter((p) => mine.includes(levelKey(p)))]
        if (now && mine.length) form.setValue(`${now}.placements` as `freeUnits.0.placements`, structuredClone(next) as never, { shouldDirty: true })
      }
      if (kept.length) toast({ tone: 'error', title: `Not put back on ${named(kept)}`, description: 'Changed or removed since.' })
    }
    change.forEach((u) => form.setValue(`${u.path}.placements` as `freeUnits.0.placements`, structuredClone(u.placements), { shouldDirty: true }))
    onClose()
    if (!check()) return
    toast({
      tone: fewer || wide?.left.length ? 'info' : 'success',
      title: wide ? `${label} on ${count(wide.done, 'level')}` : fewer ? `${label}: ${total - fewer} placed, ${fewer} removed` : choice ? `${label}: ${count(total, 'prop')} arranged` : 'Row tidied',
      description: wide?.left.length ? `Left as they were: ${named(wide.left)}.` : undefined,
      action: { label: 'Undo', onClick: undo },
    })
  }

  const status = wide ? `Fits on ${wide.left.length ? `${wide.done} of` : 'all'} ${count(wide.levels, 'level')}.${wide.left.length ? ` Stay as they are: ${named(wide.left)}.` : ''}`
    : !arranged ? (tidy ? 'Tidied as they stand.' : 'As they stand now.')
      : arranged.why ? `${arranged.why}.`
        : fewer ? `Only ${arranged.fit} of ${total} fit${arranged.room ? `: free space ${formatSize([arranged.room.x1 - arranged.room.x0, arranged.room.z1 - arranged.room.z0], lengthUnit)}` : ''}.`
          : total === 1 ? 'It fits.' : `All ${total} fit.`
  const pick = (to: Pattern | null) => {
    setChoice(to)
    setOptions(START)
    setTidy(null)
    if (!to) setScope('level')
  }

  return (
    <Dialog open wide stickyFooter onOpenChange={(open) => !open && onClose()} title={title} onSubmit={() => ready && place()}
      footer={
        <>
          <p className={styles.status} role="status" data-warn={!!fewer || !!wide?.left.length || undefined}>
            {fewer || wide?.left.length ? <TriangleAlert aria-hidden /> : ready ? <Check aria-hidden /> : null}<span>{status}</span>
          </p>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" data-first variant={fewer ? 'danger' : 'primary'} icon={fewer ? <Trash2 /> : undefined} disabled={!ready}>{fewer && arranged?.fit ? `Place ${arranged.fit}, remove ${fewer}` : wide ? `Place on ${count(wide.done, 'level')}` : 'Place'}</Button>
        </>
      }>
      <div className={styles.layout}>
        <div className={styles.picture}>
          <WithUnitPreview unit={shown} glass={glass} library={library} themeId={Number(values.themeId) || null} level={level} />
        </div>
        <div className={styles.choices}>
          {choice && scopes.length > 1 && <ChoiceChips aria-label="Use on" value={scope} onChange={setScope} options={scopes} />}
          <div className={styles.tiles} role="group" aria-label="Pattern">
            <Tile name="As now" on={!choice} onPick={() => pick(null)} level={level} boxes={dots(unit.placements, rows)} />
            {tiles.map((t) => {
              const none = t.fit === 0
              return (
                <Tile key={t.pattern} name={PATTERN_NAMES[t.pattern]} on={choice === t.pattern} why={none ? (t.why ?? 'No room') : undefined} badge={!none && t.fit < total ? `${t.fit}/${total}` : undefined}
                  onPick={() => pick(t.pattern)} level={none ? undefined : level} boxes={none ? sample(t.pattern) : dots(t.placements, rowOf(t.placements))} />
              )
            })}
          </div>
          <div className={styles.controls} role="group" aria-label={choice ? 'Adjust the pattern' : 'Tidy the row'}>
            {choice
              ? controls.map(({ name, icon, go }) => <Tool key={name} name={name} icon={icon} disabled={!go} onClick={() => go?.()} />)
              : canAlign(level) && ALIGNS.map((how) => {
                const next = alignRow({ ...unit, placements }, glass, props, index, how)
                return <Tool key={how} {...ALIGN_BUTTONS[how]} disabled={!next} onClick={() => setTidy(next)} />
              })}
          </div>
        </div>
      </div>
    </Dialog>
  )

  /** The rows a pattern moved: only they are new objects (one may have gone when fewer fit). */
  function rowOf(list: Placement[]) {
    return list.flatMap((p, i) => (unit.placements.includes(p) ? [] : [i]))
  }

  /** The rows' props as boxes seen from above. */
  function dots(list: Placement[], which: number[]): Dot[] {
    return which.flatMap((i) => {
      const prop = props.find((x) => x.id === list[i]?.propId)
      return list[i] && prop ? piecesOf(list[i], levels, prop).map((q) => (level && onArm2(level, q) ? { ...q, l: prop.widthMm!, w: prop.lengthMm! } : { ...q, l: prop.lengthMm!, w: prop.widthMm! })) : []
    })
  }
}

/** What stands on a level (or the whole unit), to see whether it was changed since. */
const standing = (list: Placement[], key?: string) =>
  JSON.stringify(list.filter((p) => !key || levelKey(p) === key).map((p) => [levelKey(p), p.propId, Number(p.quantity) || 0, p.positions, p.bodyColourId || null, p.metalColourId || null]))

type Dot = PiecePosition & { l: number; w: number }
const SAMPLE_AREA = { x0: -500, x1: 500, z0: -250, z1: 250 }
/** What a grey pattern looks like, with seven props on an empty shelf. */
const sample = (pattern: Pattern): Dot[] => layOut({ ...START, pattern }, SAMPLE, 7, [SAMPLE_AREA]).pieces.map((q) => ({ ...q, l: SAMPLE.lengthMm, w: SAMPLE.widthMm }))

/** One picture button: the level from above, the front at the bottom. */
function Tile({ name, on, onPick, level, boxes, badge, why }: { name: string; on: boolean; onPick: () => void; level?: Level; boxes: Dot[]; badge?: string; why?: string }) {
  const a = level ? { x0: Math.min(level.x0, level.arm2?.x0 ?? Infinity), x1: Math.max(level.x1, level.arm2?.x1 ?? -Infinity), z0: Math.min(level.z0, level.arm2?.z0 ?? Infinity), z1: level.z1 } : SAMPLE_AREA
  return (
    <button type="button" className={cx(styles.tile, on && styles.on)} aria-pressed={on} disabled={!!why} onClick={onPick}>
      <svg viewBox={`${a.x0} ${a.z0} ${a.x1 - a.x0} ${a.z1 - a.z0}`} aria-hidden="true">
        <line x1={a.x0} x2={a.x1} y1={a.z1} y2={a.z1} vectorEffect="non-scaling-stroke" />
        {boxes.map((b, i) => <rect key={i} x={b.x - b.l / 2} y={b.z - b.w / 2} width={b.l} height={b.w} rx={Math.min(b.l, b.w) / 4} />)}
      </svg>
      <span className={styles.name}>{on && <Check aria-hidden />}{name}</span>
      {(why ?? badge) && <span className={why ? styles.why : styles.badge}>{why ?? badge}</span>}
    </button>
  )
}

function Tool({ name, icon, disabled, onClick }: { name: string; icon: ReactNode; disabled: boolean; onClick: () => void }) {
  return <button type="button" className={styles.tool} disabled={disabled} onClick={onClick}><span aria-hidden="true">{icon}</span>{name}</button>
}
