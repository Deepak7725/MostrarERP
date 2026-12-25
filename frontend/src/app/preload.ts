import { useEffect, type SyntheticEvent } from 'react'
import { usePermissions } from '../features/auth/permissions'
import { pagesOf } from './lazyPages'
import { canOpen, NAV } from './nav'

/** "Data saver" is on in the browser (Chrome): nothing is fetched ahead. */
const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true

/** On the shell: a menu link, tab or list row under the mouse, finger or keyboard focus fetches the code of its page (task H.6). */
export function preloadLink(e: SyntheticEvent) {
  const link = (e.target as Element).closest?.('a[href]')
  if (!(link instanceof HTMLAnchorElement) || link.origin !== window.location.origin || savesData()) return
  for (const p of pagesOf(link.pathname)) void p.preload()
}

/** After sign-in, while the browser is idle: the pages this person's menu opens, one after the other. */
export function usePreloadLists() {
  const { data: permissions } = usePermissions()
  const paths = NAV.flatMap((g) => g.items).flatMap((i) => i.pages.find((p) => canOpen(p, permissions))?.path ?? []).join(' ')
  useEffect(() => {
    if (!paths || savesData()) return
    let stop = false
    const idle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 2000)) // Safari
    const left = paths.split(' ').flatMap(pagesOf)
    const next = () => {
      const p = left.shift()
      if (p && !stop) idle(() => !stop && void p.preload().then(next))
    }
    next()
    return () => { stop = true }
  }, [paths])
}
