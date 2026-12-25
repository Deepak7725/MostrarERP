import { useLayoutEffect, useRef, type ComponentProps } from 'react'
import { Tabs as RadixTabs } from 'radix-ui'
import { useSelectedInSight } from '../../hooks/useSelectedInSight'
import { cx } from '../../lib/cx'
import styles from './Tabs.module.css'
import { useRememberedTab } from './useRememberedTab'

/**
 * Design system §4 Tabs: text tabs; the selected one gets ink text and a 2px gold underline, and is scrolled into sight. Arrow keys move between tabs.
 * `remember="order"` reopens the screen on the last tab used (with `defaultValue` as the first-time tab).
 */
export function Tabs({ className, remember, ...rest }: ComponentProps<typeof RadixTabs.Root> & { remember?: string }) {
  if (remember) return <RememberedTabs className={className} remember={remember} {...rest} />
  return <RadixTabs.Root className={cx(styles.root, className)} {...rest} />
}

function RememberedTabs({ className, remember, defaultValue = '', ...rest }: ComponentProps<typeof RadixTabs.Root> & { remember: string }) {
  const [tab, setTab] = useRememberedTab(remember, defaultValue)
  const ref = useRef<HTMLDivElement>(null)
  // A remembered tab this person cannot see here (hidden by permission or state) falls back to the first-time tab.
  useLayoutEffect(() => {
    if (tab !== defaultValue && !ref.current?.querySelector('[role="tab"][data-state="active"]')) setTab(defaultValue)
  })
  return <RadixTabs.Root ref={ref} className={cx(styles.root, className)} value={tab} onValueChange={setTab} {...rest} />
}

export function TabsList({ className, ...rest }: ComponentProps<typeof RadixTabs.List>) {
  const ref = useSelectedInSight<HTMLDivElement>()
  return <RadixTabs.List ref={ref} className={cx(styles.list, className)} {...rest} />
}

export function TabsTrigger({ className, ...rest }: ComponentProps<typeof RadixTabs.Trigger>) {
  return <RadixTabs.Trigger className={cx(styles.trigger, className)} {...rest} />
}

export function TabsContent({ className, ...rest }: ComponentProps<typeof RadixTabs.Content>) {
  return <RadixTabs.Content className={cx(styles.content, className)} {...rest} />
}
