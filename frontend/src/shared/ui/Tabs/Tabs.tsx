import type { ComponentProps } from 'react'
import { Tabs as RadixTabs } from 'radix-ui'
import { cx } from '../../lib/cx'
import styles from './Tabs.module.css'

/** Design system §4 Tabs: text tabs; the selected one gets ink text and a 2px gold underline. Arrow keys move between tabs. */
export function Tabs({ className, ...rest }: ComponentProps<typeof RadixTabs.Root>) {
  return <RadixTabs.Root className={cx(styles.root, className)} {...rest} />
}

export function TabsList({ className, ...rest }: ComponentProps<typeof RadixTabs.List>) {
  return <RadixTabs.List className={cx(styles.list, className)} {...rest} />
}

export function TabsTrigger({ className, ...rest }: ComponentProps<typeof RadixTabs.Trigger>) {
  return <RadixTabs.Trigger className={cx(styles.trigger, className)} {...rest} />
}

export function TabsContent({ className, ...rest }: ComponentProps<typeof RadixTabs.Content>) {
  return <RadixTabs.Content className={cx(styles.content, className)} {...rest} />
}
