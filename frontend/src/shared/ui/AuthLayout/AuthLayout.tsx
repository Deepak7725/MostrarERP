import { useEffect, type ReactNode } from 'react'
import markCream from '../../../assets/brand/mark-cream.png'
import { setPageTitle } from '../../lib/pageTitle'
import styles from './AuthLayout.module.css'

export interface AuthLayoutProps {
  /** Extra content on the navy panel, under the brand (for example the setup wizard's step list). Hidden on phones. */
  aside?: ReactNode
  /** Small gold line above the title, such as "Step 2 of 6". */
  eyebrow?: ReactNode
  /** Page title in the display font. Leave out when the content brings its own heading. */
  title?: ReactNode
  description?: ReactNode
  /** Width of the form column: "narrow" (sign-in, 400px) or "wide" (setup wizard, 560px). */
  width?: 'narrow' | 'wide'
  children: ReactNode
}

/**
 * Design system §5.7: the split screen from the Mostrar Inventory sign-in. A navy panel on the left (brand, gold
 * line-art diamond, display-font tagline), the form on the ivory right. On phones the panel shrinks to a brand bar.
 * Used by the sign-in, password change and first-time setup screens.
 */
export function AuthLayout({ aside, eyebrow, title, description, width = 'narrow', children }: AuthLayoutProps) {
  const name = typeof title === 'string' ? title : 'Setup'
  useEffect(() => setPageTitle(name), [name])
  return (
    <div className={styles.page}>
      <aside className={styles.aside}>
        <div className={styles.brand}>
          <span className={styles.ring}>
            <img src={markCream} alt="" />
          </span>
          <span className={styles.brandName}>Mostrar</span>
          <span className={styles.brandTag}>ERP</span>
        </div>

        {aside && <div className={styles.asideContent}>{aside}</div>}

        <svg className={styles.diamond} viewBox="0 0 200 150" aria-hidden="true">
          <path d="M40 40 L70 12 H130 L160 40 L100 132 Z M40 40 H160 M70 12 L85 40 L100 12 L115 40 L130 12 M85 40 L100 132 L115 40" />
          <path d="M10 146 H190" />
        </svg>
        <p className={styles.tagline}>Jewellery displays and packaging, from enquiry to installation.</p>
      </aside>

      <main className={styles.main}>
        <div className={width === 'wide' ? styles.panelWide : styles.panel}>
          {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
          {title && <h1 className={styles.title}>{title}</h1>}
          {description && <p className={styles.description}>{description}</p>}
          {children}
        </div>
      </main>
    </div>
  )
}
