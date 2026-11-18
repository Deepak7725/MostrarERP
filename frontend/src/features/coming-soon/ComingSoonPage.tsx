import { Card, PageHeader, State } from '../../shared/ui'
import type { NavItem } from '../../app/nav'

/** Placeholder for a menu item whose module is not built yet (shows which build task delivers it). */
export function ComingSoonPage({ item }: { item: NavItem }) {
  const Icon = item.icon
  return (
    <>
      <PageHeader title={item.label} description={item.description} />
      <Card>
        <State icon={<Icon />} title={`${item.label} is coming`} description={`This module is built in task ${item.task} of the build plan.`} />
      </Card>
    </>
  )
}
