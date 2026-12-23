import { useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../../lib/cx'
import styles from './Workspace.module.css'

/** Shortest workspace on a very low screen; below this the page scrolls a little instead. */
const MIN_HEIGHT = 420

/**
 * Design system §5.9 editor + preview workspace (UX task, 9 Dec 2026).
 * 900 px and wider: the page does not scroll. The workspace fills the screen between what is above it and what is below it
 * (for example the Save bar); the editor card scrolls inside itself under its `head` (tabs), and the preview stays put.
 * Narrower: one page scroll. The preview sticks under the top bar at 40% of the screen (35% on phones) and the editor's head sticks under it.
 */
export function Workspace({ head, editor, preview, label = 'Editor', previewOnly = false }: {
  /** Stays at the top of the editor card (for example the tabs). */
  head?: ReactNode
  editor: ReactNode
  preview: ReactNode
  label?: string
  /** Task F.29: the editor is put away (its fields keep their values) and the preview takes all the room. */
  previewOnly?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const wide = window.matchMedia('(min-width: 900px)')
    const fit = () => {
      if (!wide.matches) {
        el.style.height = ''
        return
      }
      const box = el.getBoundingClientRect()
      const top = box.top + window.scrollY
      // Everything below the workspace in the page (Save bar, padding) keeps its room, so the page ends at the screen's bottom.
      const page = el.closest('main') ?? document.body
      const below = page.getBoundingClientRect().bottom - box.bottom
      el.style.height = `${Math.max(MIN_HEIGHT, window.innerHeight - top - below)}px`
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(document.body)
    window.addEventListener('resize', fit)
    wide.addEventListener('change', fit)
    return () => {
      watch.disconnect()
      window.removeEventListener('resize', fit)
      wide.removeEventListener('change', fit)
    }
  }, [])

  return (
    <div ref={ref} className={cx(styles.workspace, previewOnly && styles.previewOnly)}>
      <section className={styles.editor} aria-label={label}>
        {head && <div className={styles.head}>{head}</div>}
        <div className={styles.body}>{editor}</div>
      </section>
      <div className={styles.preview}>{preview}</div>
    </div>
  )
}

/** A group's header inside the Workspace editor (for example a wall's name): stays at the top while its rows scroll (900 px and wider). */
export function WorkspaceGroupHead({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(styles.groupHead, className)} {...rest} />
}
