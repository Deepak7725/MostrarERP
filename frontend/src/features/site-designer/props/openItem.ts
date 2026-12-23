import type { GroupHit } from '../scene/drag'

/** Task F.28: the one base, tray group or prop row open on the Props tab; `jump` (a new number each time) brings it into view. */
export interface OpenItem {
  kind: 'base' | 'tray' | 'placement'
  index: number
  jump?: number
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
