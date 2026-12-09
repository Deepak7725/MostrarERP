import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { cx } from '../../lib/cx'
import { Field } from '../Field/Field'
import { Input } from '../Field/inputs'
import styles from './Toolbar.module.css'

/** Design system §4 Toolbar: search and filters on the left, Export and "New …" on the right. */
export function Toolbar({ children, actions, className }: { children?: ReactNode; actions?: ReactNode; className?: string }) {
  // Lists: the toolbar sticks under the top bar (CSS); its height goes on the parent as --toolbar-h, so the table's header row sticks just under it.
  const ref = useRef<HTMLDivElement>(null)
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
    <div ref={ref} className={cx(styles.toolbar, className)}>
      <div className={styles.filters}>{children}</div>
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
