import { useState } from 'react'
import { ChevronDown, Image } from 'lucide-react'
import { Dialog } from '../../../shared/ui'
import { attachmentUrl } from '../../../shared/records/recordsApi'
import type { DesignProp } from '../../design-library/designLibraryApi'
import { formatLength, formatSize, useLengthUnit } from '../../../shared/length/lengthUnit'
import { propChoices, propName, type Level } from './props'
import styles from '../SiteDesigns.module.css'

/**
 * Task F.20: Choose a prop for an empty level. A list window with a small photo per prop: the props that fit come first,
 * grouped by prop type; the ones too tall for the level come last, greyed, with their height (they cannot be picked).
 */
export function PropChoice({ level, props, propTypes, value, onChange }: {
  level: Level
  props: DesignProp[]
  propTypes: { id: number; name: string }[]
  value: DesignProp | undefined
  onChange: (prop: DesignProp) => void
}) {
  const lengthUnit = useLengthUnit()
  const [open, setOpen] = useState(false)
  const { groups, tooTall } = propChoices(level, props, propTypes)
  const size = (x: DesignProp) => (x.lengthMm && x.widthMm && x.heightMm ? formatSize([x.lengthMm, x.widthMm, x.heightMm], lengthUnit) : '')
  const item = (x: DesignProp, tall: boolean) => (
    <li key={x.id}>
      <button type="button" className={styles.propChoice} disabled={tall} aria-current={x.id === value?.id || undefined}
        onClick={() => { onChange(x); setOpen(false) }}>
        <span className={styles.propThumb}>{x.photoId ? <img src={attachmentUrl(x.photoId)} alt="" loading="lazy" /> : <Image size={18} aria-hidden="true" />}</span>
        <span>
          <span className={styles.propChoiceName}>{propName(x)}</span>
          <span className={styles.meta}>{tall ? `${formatLength(x.heightMm ?? 0, lengthUnit)} high · room for ${formatLength(Math.floor(level.clear), lengthUnit)}` : size(x)}</span>
        </span>
      </button>
    </li>
  )
  return (
    <Dialog open={open} onOpenChange={setOpen} title={`Choose a prop for ${level.label}`}
      description={Number.isFinite(level.clear) ? `Props up to ${formatLength(Math.floor(level.clear), lengthUnit)} high fit here.` : undefined}
      trigger={
        <button type="button" className={styles.propPick} aria-label={`Prop for ${level.label}`}>
          {value ? propName(value) : 'Choose a prop…'}<ChevronDown size={16} aria-hidden="true" />
        </button>
      }>
      {groups.length === 0 && <p className={styles.meta}>No prop in the library fits this level.</p>}
      {groups.map((g) => (
        <section key={g.name} aria-label={g.name}>
          <h3 className={styles.propGroup}>{g.name}</h3>
          <ul className={styles.propChoices}>{g.props.map((x) => item(x, false))}</ul>
        </section>
      ))}
      {tooTall.length > 0 && (
        <section aria-label="Too tall for this level">
          <h3 className={styles.propGroup}>Too tall for this level</h3>
          <ul className={styles.propChoices}>{tooTall.map((x) => item(x, true))}</ul>
        </section>
      )}
    </Dialog>
  )
}
