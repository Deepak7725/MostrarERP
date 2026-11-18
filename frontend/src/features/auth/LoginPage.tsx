import { useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { LogIn } from 'lucide-react'
import { AuthLayout, Button, Checkbox, Field, Input, Notice, PasswordInput } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { safeNext, SESSION_KEY, signIn } from './authApi'
import { signInSchema, type SignInValues } from './schemas'
import { useSessionQuery } from './useSession'
import styles from './Auth.module.css'

/**
 * Sign-in page (task 0.5, design §5.7): email or mobile number, password, "Keep me signed in".
 * A wrong login and a wrong password get the same message; after 5 wrong passwords the account locks for 15 minutes.
 */
export function LoginPage() {
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: session } = useSessionQuery()
  const [problem, setProblem] = useState<ApiError | null>(null)
  const [showForgot, setShowForgot] = useState(false)

  const form = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { login: '', password: '', keepSignedIn: false },
  })
  const errors = form.formState.errors

  const submit = form.handleSubmit(async (values) => {
    setProblem(null)
    try {
      const user = await signIn({ login: values.login.trim(), password: values.password, keepSignedIn: values.keepSignedIn })
      queryClient.setQueryData(SESSION_KEY, user)
      navigate(user.mustChangePassword ? '/change-password' : next, { replace: true })
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, { detail: 'Something went wrong. Try again.' })
      for (const [field, message] of Object.entries(error.fieldErrors)) {
        if (field === 'login' || field === 'password') form.setError(field, { message })
      }
      if (Object.keys(error.fieldErrors).length === 0) setProblem(error)
      form.setValue('password', '')
      form.setFocus('password')
    }
  })

  // Already signed in (for example the back button): carry on.
  if (session) return <Navigate to={session.mustChangePassword ? '/change-password' : next} replace />

  const locked = problem?.problem.code === 'locked'

  return (
    <AuthLayout title="Sign in" description="Use your email or mobile number and your password.">
      <form onSubmit={submit} noValidate className={styles.form}>
        {problem && (
          <Notice tone={locked ? 'warn' : 'bad'} title={locked ? 'Account locked' : undefined}>
            {problem.message}
          </Notice>
        )}

        <Field label="Email or mobile number" required error={errors.login?.message}>
          <Input
            autoFocus
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="name@mostrarpack.com or 98470 12345"
            {...form.register('login')}
          />
        </Field>

        <Field label="Password" required error={errors.password?.message}>
          <PasswordInput autoComplete="current-password" {...form.register('password')} />
        </Field>

        <div className={styles.row}>
          <Checkbox label="Keep me signed in" hint="For 30 days on this device. Leave it off on shared computers." {...form.register('keepSignedIn')} />
          <button type="button" className={styles.linkButton} aria-expanded={showForgot} onClick={() => setShowForgot((s) => !s)}>
            Forgot password?
          </button>
        </div>

        {showForgot && (
          <Notice tone="info" title="Ask your Owner">
            Your Owner can set a new password for you in Settings → Users. You then choose your own when you next sign in.
            If you are the Owner, contact the Mostrar ERP support team.
          </Notice>
        )}

        <div className={styles.actions}>
          <Button type="submit" variant="primary" icon={<LogIn />} loading={form.formState.isSubmitting} className={styles.submit}>
            Sign in
          </Button>
        </div>
      </form>
    </AuthLayout>
  )
}
