import { useState } from 'react'
import { ChevronDown, Image } from 'lucide-react'
import { Dialog, SearchInput } from '../../../shared/ui'
import { useMediaQuery } from '../../../shared/hooks/useMediaQuery'
import { attachmentUrl } from '../../../shared/records/recordsApi'
import type { DesignProp } from '../../design-library/designLibraryApi'
import { formatLength, formatSize, useLengthUnit } from '../../../shared/length/lengthUnit'
import { propChoices, propName, type Level } from './props'
import styles from '../SiteDesigns.module.css'

/**
 * Task F.20: Choose a prop for an empty level. A list window with a small photo per prop: the props that fit come first,
 * grouped by prop type (a search box on top finds one by name, task F.41); the ones too tall for the level come last, greyed, with their height (they cannot be picked).
 */
export function PropChoice({ level, props, propTypes, value, onChange, label = `Prop for ${level.label}`, title = `Choose a prop for ${level.label}` }: {
  level: Level
  props: DesignProp[]
  propTypes: { id: number; name: string }[]
  value: DesignProp | undefined
  onChange: (prop: DesignProp) => void
  /** The button's name, and the window's, when this swaps a prop (task F.53). */
  label?: string
  title?: string
}) {
  const lengthUnit = useLengthUnit()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const touch = useMediaQuery('(pointer: coarse)')
  const wanted = search.trim().toLowerCase()
  const { groups, tooTall } = propChoices(level, wanted ? props.filter((x) => `${propName(x)} ${x.variantLabel}`.toLowerCase().includes(wanted)) : props, propTypes)
  const show = (next: boolean) => { setOpen(next); setSearch('') }
  const size = (x: DesignProp) => (x.lengthMm && x.widthMm && x.heightMm ? formatSize([x.lengthMm, x.widthMm, x.heightMm], lengthUnit) : '')
  const item = (x: DesignProp, tall: boolean) => (
    <li key={x.id}>
      <button type="button" className={styles.propChoice} disabled={tall} aria-current={x.id === value?.id || undefined}
        onClick={() => { onChange(x); show(false) }}>
        <span className={styles.propThumb}>{x.photoId ? <img src={attachmentUrl(x.photoId)} alt="" loading="lazy" /> : <Image size={18} aria-hidden="true" />}</span>
        <span>
          <span className={styles.propChoiceName}>{propName(x)}</span>
          <span className={styles.meta}>{tall ? `${formatLength(x.heightMm ?? 0, lengthUnit)} high · room for ${formatLength(Math.floor(level.clear), lengthUnit)}` : size(x)}</span>
        </span>
      </button>
    </li>
  )
  return (
    <Dialog open={open} onOpenChange={show} title={title}
      description={Number.isFinite(level.clear) ? `Props up to ${formatLength(Math.floor(level.clear), lengthUnit)} high fit here.` : undefined}
      trigger={
        <button type="button" className={styles.propPick} aria-label={label}>
          {value ? propName(value) : 'Choose a prop…'}<ChevronDown size={16} aria-hidden="true" />
        </button>
      }>
      <SearchInput label="Search props" placeholder="Prop name" value={search} onChange={setSearch} />
      {/* A finger starts on the list: the search box would open the keyboard over it. */}
      <div tabIndex={-1} data-first={touch || undefined}>
        <p className={styles.meta} role="status">
          {groups.length > 0 ? '' : !wanted ? 'No prop in the library fits this level.' : tooTall.length > 0 ? 'No prop with this name fits this level.' : `No prop has “${search.trim()}” in its name.`}
        </p>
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
      </div>
    </Dialog>
  )
}
