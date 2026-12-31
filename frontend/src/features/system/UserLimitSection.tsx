import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Button, Card, CardBody, CardHeader, Field, Notice, NumberInput, Skeleton, State, useToast } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { saveProblem } from '../settings/saveProblem'
import { getUserLimits, setUserLimit, SYSTEM_KEY, type UserLimit } from './systemApi'
import styles from './System.module.css'

const schema = z.object({
  maxActiveUsers: z.string().trim().refine((v) => v === '' || (/^\d{1,4}$/.test(v) && Number(v) >= 1 && Number(v) <= 1000), 'Enter 1 to 1000, or leave empty for no limit.'),
})

/** System → User limit (task K.7): the most active users of each company. Only our team sees and changes it. */
export function UserLimitSection() {
  const { data, isLoadingError, refetch } = useQuery({ queryKey: [...SYSTEM_KEY, 'user-limits'], queryFn: ({ signal }) => getUserLimits(signal), gcTime: 0 })
  return (
    <Card>
      <CardHeader title="User limit" description="The most users a company can have active at once. Switched-off users and our team do not count." />
      <CardBody>
        {isLoadingError ? (
          <State kind="error" title="Could not load the user limit" action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : !data ? (
          <Skeleton height="8rem" />
        ) : (
          <div className={styles.limits}>
            {data.map((c) => <LimitForm key={c.companyId} company={c} />)}
          </div>
        )}
      </CardBody>
    </Card>
  )
}

function LimitForm({ company }: { company: UserLimit }) {
  const [opened, setOpened] = useState(company) // a background refresh never changes what is being typed over (task F.48)
  const [problem, setProblem] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const toast = useToast()
  const form = useForm<{ maxActiveUsers: string }>({ resolver: zodResolver(schema), defaultValues: { maxActiveUsers: String(company.maxActiveUsers ?? '') } })

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      const saved = await setUserLimit(opened.companyId, { maxActiveUsers: v.maxActiveUsers === '' ? null : Number(v.maxActiveUsers), version: opened.version })
      setOpened(saved)
      form.reset({ maxActiveUsers: String(saved.maxActiveUsers ?? '') })
      toast({ tone: 'success', title: 'User limit saved', description: `${saved.company}: ${saved.maxActiveUsers === null ? 'no limit' : `up to ${saved.maxActiveUsers} active users`}.` })
      await queryClient.invalidateQueries({ queryKey: SYSTEM_KEY })
    } catch (err) {
      // Changed by someone else meanwhile: the next Save goes on top of theirs, with what was typed.
      const now = err instanceof ApiError && err.status === 409 ? (await getUserLimits().catch(() => null))?.find((c) => c.companyId === opened.companyId) : undefined
      if (now) {
        setOpened(now)
        return setProblem(`Not saved. Someone else changed it to ${now.maxActiveUsers ?? 'no limit'} meanwhile. Press Save again to use yours.`)
      }
      const { fields, message } = saveProblem(err, 'user limit')
      if (fields.maxActiveUsers) form.setError('maxActiveUsers', { message: fields.maxActiveUsers })
      else setProblem(message)
    }
  })

  return (
    <form onSubmit={submit} noValidate className={styles.limit}>
      {problem && <Notice tone="bad">{problem}</Notice>}
      <Field
        label={`Most active users: ${company.company}`}
        hint={`${company.activeUsers} active now. Empty = no limit. A lower number signs nobody out, but none can be added.`}
        error={form.formState.errors.maxActiveUsers?.message}
      >
        <NumberInput inputMode="numeric" maxLength={4} {...form.register('maxActiveUsers')} />
      </Field>
      <Button type="submit" variant="primary" loading={form.formState.isSubmitting}>Save</Button>
    </form>
  )
}
