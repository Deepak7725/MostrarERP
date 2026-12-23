import { useState } from 'react'
import { Button, Checkbox, Dialog, Field, Notice, PasswordInput } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { signIn, type SessionUser } from './authApi'

/**
 * Task F.27: the session ended while a form has unsaved changes. The page stays as it is behind this box; after the password
 * the person saves as usual. Only the same person can carry on here; anyone else leaves and signs in on the sign-in page.
 */
export function SignInAgain({ user, onDone, onLeave }: { user: SessionUser; onDone: (user: SessionUser) => void; onLeave: () => void }) {
  const [password, setPassword] = useState('')
  const [keep, setKeep] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function submit() {
    if (!password) return setProblem('Enter your password.')
    setBusy(true)
    setProblem(null)
    try {
      onDone(await signIn({ login: user.email, password, keepSignedIn: keep }))
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : 'Something went wrong. Try again.')
      setPassword('')
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={() => setProblem('Enter your password, or leave without saving.')}
      onSubmit={() => void submit()}
      title="Sign in again to keep your work"
      description="Your session has ended. Your changes are still on this page. After signing in, save as usual."
      footer={
        <>
          <Button variant="ghost" onClick={onLeave} disabled={busy}>Leave without saving</Button>
          <Button type="submit" variant="primary" loading={busy}>Sign in</Button>
        </>
      }
    >
      {problem && <Notice tone="bad">{problem}</Notice>}
      <Field label={`Password for ${user.fullName}`} required>
        <PasswordInput autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Checkbox label="Keep me signed in" hint="For 30 days on this device. Leave it off on shared computers." checked={keep} onChange={(e) => setKeep(e.target.checked)} />
    </Dialog>
  )
}
