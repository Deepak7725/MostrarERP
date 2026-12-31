import { count } from '../../../shared/lib/count'
import type { BaseType } from '../../design-library/designLibraryApi'
import { addBase, COUNTER } from './arrange'
import type { Edit } from './ShelfPanel'

/** Puts a base on a shelf or on base `on` (0…), chooses it, so the next prop goes on it, and says which props stepped on it or found no room: the one way in for the pictures and the card. */
export function placeBase({ unit, env, apply, refuse, tell }: Edit, shelf: number, type: BaseType, colourId: number | null, on?: number, { name = type.name, copy = false }: { name?: string; copy?: boolean } = {}): boolean {
  const next = addBase(unit, env, shelf, type, colourId, on)
  if (!next.unit) {
    refuse(next.why, `${name} ${copy ? 'not copied' : 'does not fit'}`)
    return false
  }
  apply(next.unit, { unit: COUNTER, base: next.index!, rotationY: 0 })
  if (next.up || next.off) tell(`${name} ${copy ? 'copied' : 'added'}`, [next.up ? `${count(next.up, 'prop')} now ${next.up === 1 ? 'stands' : 'stand'} on it.` : '', next.off ? `${count(next.off, 'prop')} came off.` : ''].filter(Boolean).join(' '))
  return true
}
