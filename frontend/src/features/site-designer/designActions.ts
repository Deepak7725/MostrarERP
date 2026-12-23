import type { ShopDesign } from './siteDesignsApi'

export type DesignAction = 'edit' | 'makeQuotation' | 'openQuotation' | 'revise' | 'markShown' | 'print' | 'delete'

/** The design's header buttons (the first is the main one) and the rest for More, in one fixed order. Delete is only ever in More. */
export function designButtons(
  d: Pick<ShopDesign, 'canEdit' | 'canMakeQuotation' | 'quotation' | 'canRevise' | 'canMarkShown' | 'canDelete'>, phone: boolean,
): { header: DesignAction[]; more: DesignAction[] } {
  const wanted: (DesignAction | false)[] = [
    d.canEdit && 'edit',
    d.canMakeQuotation && 'makeQuotation',
    d.quotation !== null && 'openQuotation',
    d.canRevise && 'revise',
    d.canMarkShown && 'markShown',
    'print',
  ]
  const actions = wanted.filter((a) => a !== false)
  const shown = phone ? 1 : 2
  return { header: actions.slice(0, shown), more: [...actions.slice(shown), ...(d.canDelete ? ['delete' as const] : [])] }
}
