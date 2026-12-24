import { useRef, useState } from 'react'
import { ApiError } from '../../shared/api/http'
import { useSession } from '../auth/useSession'
import { saveProblem } from '../settings/saveProblem'
import { newKey } from '../site-designer/designDraft'

const WAIT_MS = 30_000

/** The small line of the "saved" message: after a repeat, that there is only one. */
export const onceText = (again: boolean, more?: string | false) => [again && 'Recorded once.', more].filter(Boolean).join(' ') || undefined

/** The server returns the first record when the same key comes again. */
type Keyed = { clientKey: string }

function readKept<I extends Keyed>(place: string): I | null {
  try {
    const kept = JSON.parse(localStorage.getItem(place) ?? 'null') as I | null
    return typeof kept?.clientKey === 'string' ? kept : null
  } catch {
    return null // storage is off, or the copy is broken
  }
}

function keep(place: string, input: object | null) {
  try {
    if (input) localStorage.setItem(place, JSON.stringify(input))
    else localStorage.removeItem(place)
  } catch {
    // storage is off: safe only while the form stays open
  }
}

interface Options<I, R> {
  /** What the money belongs to, e.g. "order-5": an unanswered save is found again when this form is opened again. */
  slot: string
  post: (input: I, signal: AbortSignal) => Promise<R>
  /** Fetches the page and lists again after an answer. Never waited for: offline it would hang. */
  refresh: () => Promise<unknown>
  /** `again`: an earlier try got no answer. */
  onSaved: (saved: R, again: boolean) => void
  /** `sent`: the refused request, to know which row a row error is about. */
  onProblem: (err: unknown, sent: I) => void
}

/**
 * Task F.45: saves money exactly once. The request is kept on this device until the server gives a real answer; while there is none,
 * `asking` is true and the form shows NoAnswerDialog, which sends the very same request again.
 */
export function useSafeSave<I extends Keyed, R>({ slot, post, refresh, onSaved, onProblem }: Options<I, R>) {
  const { id: userId } = useSession()
  const place = `mostrar.unanswered.${userId}.${slot}`
  const [input, setInput] = useState(() => readKept<I>(place))
  const [asking, setAsking] = useState(input !== null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const key = useRef(input?.clientKey ?? '')

  /** True when it was saved. */
  const send = async (next: I): Promise<boolean> => {
    const other = readKept<I>(place)
    if (other && other.clientKey !== next.clientKey) {
      // Another tab got no answer meanwhile: settle that one first, never write over it.
      key.current = other.clientKey
      setInput(other)
      setAsking(true)
      return false
    }
    setBusy(true)
    setNote(null)
    keep(place, next) // before sending: also safe when the form is closed or the page reloaded meanwhile
    let saved: R
    try {
      saved = await post(next, AbortSignal.timeout(WAIT_MS))
    } catch (err) {
      setBusy(false)
      const status = err instanceof ApiError ? err.status : 0
      // 404 too: it also comes when the money was saved but this person may not see the record.
      if (status === 0 || status === 404 || status >= 500) {
        // The page is not fetched again here: that would fail as well and put its error in place of the box.
        setInput(next)
        setAsking(true)
        if (asking) setNote('Still no answer.')
      } else if (input && ([401, 403, 429].includes(status) || (status === 400 && next !== input))) {
        // Refused before the server looked at the key: this says nothing about the earlier try, so that one stays kept.
        keep(place, input)
        if (asking) {
          setNote(saveProblem(err, 'record').message)
        } else {
          onProblem(err, next)
        }
      } else {
        settle()
        onProblem(err, next)
        void refresh() // the first try may have been saved, so the amounts on the page may be old
      }
      return false
    }
    settle()
    setBusy(false)
    onSaved(saved, input !== null)
    void refresh()
    return true
  }

  /** A real answer came: the next save is another one, with its own key. */
  const settle = () => {
    keep(place, null)
    setInput(null)
    setAsking(false)
    key.current = ''
  }

  return {
    /** The last request without an answer, also from an earlier visit; the form starts with its values. */
    kept: input,
    asking,
    busy,
    note,
    save: (values: Omit<I, 'clientKey'>) => send({ ...values, clientKey: (key.current ||= newKey()) } as I),
    retry: () => (input ? send(input) : Promise.resolve(false)),
    change: () => setAsking(false),
  }
}
