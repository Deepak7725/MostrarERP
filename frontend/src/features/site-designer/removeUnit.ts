import type { UseFormReturn } from 'react-hook-form'
import type { useToast } from '../../shared/ui'
import type { SiteDesignValues, UnitValues } from './siteDesignSchema'

/** Removes a unit at once (wall -1 = free-standing); the toast's Undo puts it back in its place (nothing is saved until the design is saved). */
export function removeUnit(form: UseFormReturn<SiteDesignValues>, toast: ReturnType<typeof useToast>, { wall, index }: { wall: number; index: number }) {
  const wallName = wall < 0 ? null : form.getValues(`walls.${wall}.name`)
  const p = (wall < 0 ? 'freeUnits' : `walls.${wall}.units`) as 'freeUnits'
  const before = form.getValues(p) ?? []
  const removed = before[index]
  if (!removed) return
  form.setValue(p, before.filter((_, k) => k !== index), { shouldDirty: true })
  toast({
    tone: 'info',
    title: `${removed.code || removed.name || `Unit ${index + 1}`} removed`,
    action: {
      label: 'Undo',
      onClick: () => {
        // Task F.32: walls may have been removed or moved since; it goes back on its own wall or not at all.
        const walls = form.getValues('walls')
        const at = wall < 0 || walls[wall]?.name === wallName ? wall : wallName ? walls.findIndex((w) => w.name === wallName) : -1
        if (wall >= 0 && at < 0) return toast({ tone: 'error', title: `${removed.code || 'Unit'} not put back`, description: 'Its wall is gone.' })
        const list = (at < 0 ? 'freeUnits' : `walls.${at}.units`) as 'freeUnits'
        const now: UnitValues[] = [...(form.getValues(list) ?? [])]
        now.splice(index, 0, removed)
        form.setValue(list, now, { shouldDirty: true })
      },
    },
  })
}
