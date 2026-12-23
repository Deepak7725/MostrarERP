import type { UseFormReturn } from 'react-hook-form'
import type { useToast } from '../../shared/ui'
import type { SiteDesignValues } from './siteDesignSchema'

/** Removes a unit at once (wall -1 = free-standing); the toast's Undo puts it back in its place (nothing is saved until the design is saved). */
export function removeUnit(form: UseFormReturn<SiteDesignValues>, toast: ReturnType<typeof useToast>, { wall, index }: { wall: number; index: number }) {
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
        const now = [...(form.getValues(p) ?? [])]
        now.splice(index, 0, removed)
        form.setValue(p, now, { shouldDirty: true })
      },
    },
  })
}
