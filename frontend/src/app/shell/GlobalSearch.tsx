import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Dialog as RadixDialog } from 'radix-ui'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CornerDownLeft, Search, X } from 'lucide-react'
import { apiFetch } from '../../shared/api/http'
import { Spinner } from '../../shared/ui'
import { useReturnFocus } from '../../shared/hooks/useReturnFocus'
import { cx } from '../../shared/lib/cx'
import styles from './GlobalSearch.module.css'

interface SearchHit {
  title: string
  subtitle: string | null
  url: string
}

interface SearchGroup {
  group: string
  hits: SearchHit[]
}

const MIN = 2

/**
 * Spec §0 "Global" top-bar search (task 1.1): customers, leads, mobile numbers and document numbers. Decided
 * 19 Nov 2026: results drop down as you type, grouped by type, up to 5 per group; arrows + Enter open one;
 * Ctrl+K (or /) jumps to it; full width on phones. Each module adds its own kind of result on the server.
 */
export function GlobalSearch({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const giveFocusBack = useReturnFocus(open)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <RadixDialog.Root open={open} onOpenChange={setOpen}>
      <RadixDialog.Trigger className={cx(styles.trigger, className)} aria-label="Search (Ctrl+K)">
        <Search size={16} aria-hidden="true" />
        <span className={styles.triggerText}>Search leads, customers, documents</span>
        <kbd className={styles.kbd}>Ctrl K</kbd>
      </RadixDialog.Trigger>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={styles.overlay} />
        <RadixDialog.Content className={styles.panel} aria-describedby={undefined} onCloseAutoFocus={giveFocusBack}>
          <RadixDialog.Title className="sr-only">Search</RadixDialog.Title>
          {open && <SearchBody onDone={() => setOpen(false)} />}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

function SearchBody({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const [term, setTerm] = useState('')
  const [active, setActive] = useState(0)

  // Wait for a short pause in typing before asking the server.
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 250)
    return () => clearTimeout(t)
  }, [text])

  const { data, isFetching, isLoadingError: isError } = useQuery({
    queryKey: ['global-search', term],
    queryFn: ({ signal }) => apiFetch<SearchGroup[]>(`/api/search?q=${encodeURIComponent(term)}`, { signal }),
    enabled: term.length >= MIN,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const groups = useMemo(() => (term.length >= MIN ? (data ?? []) : []), [data, term])
  const hits = useMemo(() => groups.flatMap((g) => g.hits), [groups])

  const go = (hit: SearchHit) => {
    onDone()
    navigate(hit.url)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' && hits.length) {
      e.preventDefault()
      setActive((a) => (a + 1) % hits.length)
    } else if (e.key === 'ArrowUp' && hits.length) {
      e.preventDefault()
      setActive((a) => (a - 1 + hits.length) % hits.length)
    } else if (e.key === 'Enter' && hits[active]) {
      e.preventDefault()
      go(hits[active])
    }
  }

  // Position of each group's first hit in the flat list the arrow keys move through.
  const starts = groups.map((_, g) => groups.slice(0, g).reduce((n, x) => n + x.hits.length, 0))
  return (
    <div className={styles.body}>
      <div className={styles.inputRow}>
        <Search size={18} aria-hidden="true" className={styles.inputIcon} />
        <input
          className={styles.input}
          type="text"
          enterKeyHint="search"
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls="global-search-results"
          aria-activedescendant={hits.length ? `global-search-${active}` : undefined}
          aria-label="Search leads, customers, mobile numbers and document numbers"
          placeholder="Name, mobile or document number"
          autoComplete="off"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the box is opened to type into
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
        {isFetching && <Spinner size={16} label="Searching" />}
        <RadixDialog.Close className={styles.close} aria-label="Close search">
          <X size={18} />
        </RadixDialog.Close>
      </div>
      <div id="global-search-results" role="listbox" aria-label="Results" className={styles.results}>
        {term.length < MIN ? (
          <p className={styles.message}>Type at least 2 letters. Finds customers, leads, mobile numbers and document numbers.</p>
        ) : isError ? (
          <p className={styles.message}>Search is not available right now. Try again.</p>
        ) : groups.length === 0 ? (
          !isFetching && <p className={styles.message}>Nothing found for “{term}”.</p>
        ) : (
          groups.map((g, gi) => (
            <div key={g.group} role="group" aria-label={g.group}>
              <p className={styles.groupLabel}>{g.group}</p>
              {g.hits.map((hit, hi) => {
                const i = starts[gi] + hi
                return (
                  <div
                    key={`${hit.url}-${i}`}
                    id={`global-search-${i}`}
                    role="option"
                    aria-selected={i === active}
                    className={cx(styles.hit, i === active && styles.hitActive)}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(hit)}
                  >
                    <span className={styles.hitTitle}>{hit.title}</span>
                    {hit.subtitle && <span className={styles.hitSub}>{hit.subtitle}</span>}
                    {i === active && <CornerDownLeft size={14} aria-hidden="true" className={styles.enter} />}
                  </div>
                )
              })}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
