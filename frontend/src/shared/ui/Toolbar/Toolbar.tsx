import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ListFilter, Search } from 'lucide-react'
import { cx } from '../../lib/cx'
import { Button } from '../Button/Button'
import { Field } from '../Field/Field'
import { Input } from '../Field/inputs'
import styles from './Toolbar.module.css'

/**
 * Design system §4 Toolbar: search and filters on the left; on the right the list's `tools` (Clear filters, Columns, Export) and
 * `actions` (New …). On phones filters and tools fold behind one Filters button, which says how many filters are on; actions stay.
 */
export function Toolbar({ children, tools, actions, filtersOn = 0, className }: {
  children?: ReactNode
  tools?: ReactNode
  actions?: ReactNode
  /** Filters in use, for the phone's button: `filtersOn(list.filters, FILTERS)`. */
  filtersOn?: number
  className?: string
}) {
  // Lists: the toolbar sticks under the top bar (CSS); its height goes on the parent as --toolbar-h, so the table's header row sticks just under it.
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  useLayoutEffect(() => {
    const bar = ref.current
    const parent = bar?.parentElement
    if (!bar || !parent) return
    const share = () => parent.style.setProperty('--toolbar-h', `${bar.offsetHeight}px`)
    const watch = new ResizeObserver(share)
    watch.observe(bar)
    return () => {
      watch.disconnect()
      parent.style.removeProperty('--toolbar-h')
    }
  }, [])
  return (
    <div ref={ref} className={cx(styles.toolbar, className)} data-open={open || undefined}>
      <div className={styles.filters}>{children}</div>
      {/* CSS shows it on phones only, beside a search box, and only when there is something to open. */}
      <Button size="sm" className={styles.toggle} icon={<ListFilter />} aria-expanded={open} onClick={() => setOpen(!open)}>
        Filters{filtersOn > 0 && ` (${filtersOn})`}
      </Button>
      {tools && <div className={styles.tools}>{tools}</div>}
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  )
}

/** Search box with an icon (label hidden visually). */
export function SearchInput({
  label = 'Search',
  placeholder = 'Search',
  value,
  onChange,
}: {
  label?: string
  placeholder?: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <Field label={label} hideLabel className={styles.search}>
      <Input
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        startAdornment={<Search size={16} />}
      />
    </Field>
  )
}
