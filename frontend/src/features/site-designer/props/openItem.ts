import type { GroupHit } from '../scene/drag'

/** Task F.28: the one base, tray group or prop row open on the Props tab; `jump` (a new number each time) brings it into view. */
export interface OpenItem {
  kind: 'base' | 'tray' | 'placement'
  index: number
  jump?: number
  /** The unit's rows of that kind as last seen; filled in at the next drawing. */
  rows?: Row[]
}

interface Row { id: number | null; text: string }
/** A save gives a new row its id, so an id counts only when both have one. */
const same = (a: Row | undefined, b: Row | undefined) => !!a && !!b && (a.id && b.id ? a.id === b.id : a.text === b.text)

/**
 * The open line after a change of the unit's rows (the same object when nothing changed): it goes along when rows before it come
 * or go, by Undo or on the elevation too. Null = its row is gone, or cannot be told from another one: never the next line.
 */
export function followItem(item: OpenItem, list: { id?: number | null }[]): OpenItem | null {
  const rows = list.map((r) => ({ id: r.id ?? null, text: JSON.stringify(r) }))
  const { index, rows: was } = item
  if (!was) return { ...item, rows }
  const equalLength = rows.length === was.length
  if (equalLength && rows.every((r, k) => r.text === was[k]!.text)) return item
  const inPlace = equalLength
    ? same(rows[index], was[index]) || !was.some((r) => same(r, rows[index])) // typed in, or saved: no other row took its place
    : was.slice(0, index + 1).every((r, k) => same(r, rows[k]))
  if (inPlace) return { ...item, rows }
  const found = rows.flatMap((r, k) => (same(r, was[index]) ? [k] : []))
  return found.length === 1 ? { ...item, index: found[0]!, rows } : null
}

/** What was tapped in 3D, as the line to open. */
export const itemOf = (hit: GroupHit): Omit<OpenItem, 'jump'> | null =>
  hit.base !== undefined ? { kind: 'base', index: hit.base } : hit.tray !== undefined ? { kind: 'tray', index: hit.tray } : hit.placement !== undefined ? { kind: 'placement', index: hit.placement } : null

/** What the three panels of the Props tab share: which line is open, and taking a thing away (with Undo, as in 3D). */
export interface ItemLines {
  open: OpenItem | null
  onOpen: (item: OpenItem | null) => void
  onRemove: (item: Pick<OpenItem, 'kind' | 'index'>) => void
}

/** The open / jump / toggle props of one line. A line with a problem to fix is always open, and stays open once used (tasks F.34, F.35). */
export const lineProps = ({ open, onOpen }: ItemLines, kind: OpenItem['kind'], index: number, hasError: boolean) => {
  const isOpen = open?.kind === kind && open.index === index
  return {
    open: isOpen || hasError, jump: isOpen ? open.jump : undefined,
    onToggle: () => onOpen(isOpen ? null : { kind, index }),
    onEdit: isOpen ? undefined : () => onOpen({ kind, index }),
  }
}
