import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { AuthLayout, Button, Field, Notice, PasswordInput, useToast } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { PASSWORD_HINT } from '../../shared/lib/rules'
import { changePassword, SESSION_KEY, signOut } from './authApi'
import { changePasswordSchema, type ChangePasswordValues } from './schemas'
import { useSessionQuery } from './useSession'
import styles from './Auth.module.css'

/**
 * Choose a new password (task 0.5, spec §2.3). Required at first sign-in, before anything else opens;
 * also reachable from the account menu. Changing it signs the user out on their other devices.
 */
export function ChangePasswordPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { data: session } = useSessionQuery()
  const [problem, setProblem] = useState<ApiError | null>(null)

  const form = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  })
  const errors = form.formState.errors

  const submit = form.handleSubmit(async (values) => {
    setProblem(null)
    try {
      const user = await changePassword({ currentPassword: values.currentPassword, newPassword: values.newPassword })
      queryClient.setQueryData(SESSION_KEY, user)
      toast({ tone: 'success', title: 'Password changed', description: 'You were signed out on your other devices.' })
      navigate('/', { replace: true })
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, { detail: 'Something went wrong. Try again.' })
      for (const [field, message] of Object.entries(error.fieldErrors)) {
        if (field === 'currentPassword' || field === 'newPassword') form.setError(field, { message })
      }
      if (Object.keys(error.fieldErrors).length === 0) setProblem(error)
    }
  })

  const leave = async () => {
    try {
      await signOut()
    } finally {
      queryClient.clear()
      queryClient.setQueryData(SESSION_KEY, null)
      navigate('/login', { replace: true })
    }
  }

  if (session === undefined) return null
  if (session === null) return <Navigate to="/login" replace />

  const required = session.mustChangePassword
  const firstName = session.fullName.split(' ')[0]

  return (
    <AuthLayout
      title={required ? `Welcome, ${firstName}` : 'Change password'}
      description={required ? 'Before you start, choose your own password. Only you will know it.' : 'Choose a new password for your account.'}
    >
      <form onSubmit={submit} noValidate className={styles.form}>
        {problem && <Notice tone="bad">{problem.message}</Notice>}

        {/* Lets password managers save the new password under the right account. */}
        <input type="text" name="username" autoComplete="username" value={session.email} readOnly hidden />

        <Field label={required ? 'Password you signed in with' : 'Current password'} required error={errors.currentPassword?.message}>
          <PasswordInput autoFocus autoComplete="current-password" {...form.register('currentPassword')} />
        </Field>

        <Field label="New password" required hint={PASSWORD_HINT} error={errors.newPassword?.message}>
          <PasswordInput autoComplete="new-password" {...form.register('newPassword')} />
        </Field>

        <Field label="New password again" required error={errors.confirm?.message}>
          <PasswordInput autoComplete="new-password" {...form.register('confirm')} />
        </Field>

        <div className={styles.actions}>
          <Button type="submit" variant="primary" loading={form.formState.isSubmitting} className={styles.submit}>
            Save new password
          </Button>
          {required ? (
            <Button variant="ghost" onClick={() => void leave()} disabled={form.formState.isSubmitting} className={styles.submit}>
              Sign out
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => navigate(-1)} disabled={form.formState.isSubmitting} className={styles.submit}>
              Cancel
            </Button>
          )}
        </div>

        <p className={styles.footer}>Saving signs you out on your other devices. This one stays signed in.</p>
      </form>
    </AuthLayout>
  )
}
