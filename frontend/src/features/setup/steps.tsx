import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight, PlugZap } from 'lucide-react'
import { Button, Field, Input, Notice, Select } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { INDIAN_STATES } from '../../shared/lib/india'
import {
  companySchema,
  databaseSchema,
  keySchema,
  ownerSchema,
  superAdminSchema,
  type CompanyValues,
  type DatabaseValues,
  type KeyValues,
  type OwnerValues,
  type SuperAdminValues,
} from './schemas'
import { testConnection, toConnectionInput, verifyKey, type TestConnectionResult } from './setupApi'
import styles from './Setup.module.css'

function StepActions({ onBack, nextLabel = 'Continue', loading = false, disabled = false }: { onBack?: () => void; nextLabel?: string; loading?: boolean; disabled?: boolean }) {
  return (
    <div className={styles.actions}>
      {onBack ? (
        <Button variant="ghost" icon={<ArrowLeft />} onClick={onBack}>
          Back
        </Button>
      ) : (
        <span />
      )}
      <Button type="submit" variant="primary" loading={loading} disabled={disabled}>
        <span className={styles.nextLabel}>
          {nextLabel}
          <ArrowRight size={16} aria-hidden="true" />
        </span>
      </Button>
    </div>
  )
}

/* ---------- 1. Setup key ---------- */

export function KeyStep({ defaults, onNext }: { defaults: KeyValues; onNext: (v: KeyValues) => void }) {
  const form = useForm<KeyValues>({ resolver: zodResolver(keySchema), defaultValues: defaults })
  const submit = form.handleSubmit(async (v) => {
    try {
      await verifyKey(v.setupKey)
      onNext({ setupKey: v.setupKey.trim() })
    } catch (e) {
      form.setError('setupKey', { message: e instanceof ApiError ? e.message : 'Could not check the key.' })
    }
  })

  return (
    <form onSubmit={submit} noValidate className={styles.form}>
      <Field label="Setup key" required error={form.formState.errors.setupKey?.message} hint="It looks like K7Q2-XM9P-4RTW-H8EN-3BCD-6FGJ. Capital letters, spaces and dashes don't matter.">
        <Input autoFocus autoComplete="off" spellCheck={false} className={styles.keyInput} {...form.register('setupKey')} />
      </Field>
      <Notice tone="info" title="Where to find it">
        The API prints it in its console and log when it starts: look for “First-time setup is required”. It is also in the file App_Data/setup-key.txt on the server.
      </Notice>
      <StepActions loading={form.formState.isSubmitting} />
    </form>
  )
}

/* ---------- 2. Database ---------- */


export function DatabaseStep({
  setupKey,
  defaults,
  onBack,
  onNext,
}: {
  setupKey: string
  defaults: DatabaseValues
  onBack: () => void
  onNext: (v: DatabaseValues) => void
}) {
  const form = useForm<DatabaseValues>({ resolver: zodResolver(databaseSchema), defaultValues: defaults })
  const [result, setResult] = useState<{ forValues: string; value: TestConnectionResult } | null>(null)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const values = useWatch({ control: form.control }) as DatabaseValues
  const isSqlServer = values.provider === 'SqlServer'
  const windows = isSqlServer && values.windowsAuthentication
  const current = JSON.stringify(toConnectionInput(values))
  const tested = result?.forValues === current ? result.value : null
  const canContinue = tested !== null && tested.connected && !tested.databaseHasUsers

  const runTest = form.handleSubmit(async (v) => {
    setTesting(true)
    setError(null)
    try {
      const input = toConnectionInput(v)
      setResult({ forValues: JSON.stringify(input), value: await testConnection(setupKey, input) })
    } catch (e) {
      if (e instanceof ApiError) {
        for (const [key, message] of Object.entries(e.fieldErrors)) {
          if (key.startsWith('database.')) form.setError(key.slice(9) as keyof DatabaseValues, { message })
        }
        setError(e.message)
      } else setError('Could not test the connection.')
    } finally {
      setTesting(false)
    }
  })

  return (
    <form onSubmit={form.handleSubmit((v) => canContinue && onNext(v))} noValidate className={styles.form}>
      <fieldset className={styles.choice}>
        <legend className={styles.choiceLegend}>Database type</legend>
        {(
          [
            ['SqlServer', 'SQL Server', 'Microsoft SQL Server 2019 or later'],
            ['PostgreSql', 'PostgreSQL', 'PostgreSQL 14 or later'],
          ] as const
        ).map(([value, label, hint]) => (
          <label key={value} className={styles.choiceOption}>
            <input
              type="radio"
              value={value}
              {...form.register('provider', {
                onChange: () => form.setValue('port', ''),
              })}
            />
            <span>
              <strong>{label}</strong>
              <small>{hint}</small>
            </span>
          </label>
        ))}
      </fieldset>

      <div className={styles.grid}>
        <Field label="Server" required error={form.formState.errors.server?.message} hint="Name or address, for example localhost.">
          <Input autoComplete="off" {...form.register('server')} />
        </Field>
        <Field label="Port" error={form.formState.errors.port?.message} hint={isSqlServer ? 'Blank = default (1433).' : 'Blank = default (5432).'}>
          <Input inputMode="numeric" placeholder={isSqlServer ? '1433' : '5432'} {...form.register('port')} />
        </Field>
      </div>

      <Field label="Database name" required error={form.formState.errors.database?.message} hint="Created if it does not exist. It must be new or empty.">
        <Input autoComplete="off" spellCheck={false} {...form.register('database')} />
      </Field>

      {isSqlServer && (
        <label className={styles.check}>
          <input type="checkbox" {...form.register('windowsAuthentication')} />
          Use the server's Windows login (no user name or password)
        </label>
      )}

      {!windows && (
        <div className={styles.grid}>
          <Field label="User name" required error={form.formState.errors.username?.message}>
            <Input autoComplete="off" {...form.register('username')} />
          </Field>
          <Field label="Password" required error={form.formState.errors.password?.message}>
            <Input type="password" autoComplete="new-password" {...form.register('password')} />
          </Field>
        </div>
      )}

      {isSqlServer && (
        <label className={styles.check}>
          <input type="checkbox" {...form.register('trustServerCertificate')} />
          Trust the server's certificate (needed for most local and office servers)
        </label>
      )}

      {!isSqlServer && (
        <label className={styles.check}>
          <input type="checkbox" {...form.register('requireSsl')} />
          Encrypted connection (needed for cloud databases such as Neon)
        </label>
      )}

      <div>
        <Button icon={<PlugZap />} loading={testing} onClick={runTest}>
          Test connection
        </Button>
      </div>

      {error && <Notice tone="bad">{error}</Notice>}
      {tested && (
        <Notice tone={tested.connected && !tested.databaseHasUsers ? 'ok' : 'bad'} title={tested.connected && !tested.databaseHasUsers ? 'Ready' : 'Cannot use this database'}>
          {tested.message}
        </Notice>
      )}
      {!tested && result && <Notice tone="warn">The details changed after the test. Test the connection again.</Notice>}

      <StepActions onBack={onBack} disabled={!canContinue} />
    </form>
  )
}

/* ---------- 3. Super Admin ---------- */

export function SuperAdminStep({ defaults, onBack, onNext }: { defaults: SuperAdminValues; onBack: () => void; onNext: (v: SuperAdminValues) => void }) {
  const form = useForm<SuperAdminValues>({ resolver: zodResolver(superAdminSchema), defaultValues: defaults })
  const e = form.formState.errors
  return (
    <form onSubmit={form.handleSubmit(onNext)} noValidate className={styles.form}>
      <Field label="Full name" required error={e.fullName?.message}>
        <Input autoFocus autoComplete="name" {...form.register('fullName')} />
      </Field>
      <Field label="Email" required error={e.email?.message} hint="You sign in with this.">
        <Input type="email" autoComplete="email" {...form.register('email')} />
      </Field>
      <div className={styles.grid}>
        <Field label="Password" required error={e.password?.message} hint="At least 8 characters, with a letter and a number.">
          <Input type="password" autoComplete="new-password" {...form.register('password')} />
        </Field>
        <Field label="Repeat password" required error={e.confirm?.message}>
          <Input type="password" autoComplete="new-password" {...form.register('confirm')} />
        </Field>
      </div>
      <StepActions onBack={onBack} />
    </form>
  )
}

/* ---------- 4. Company ---------- */

export function CompanyStep({ defaults, onBack, onNext }: { defaults: CompanyValues; onBack: () => void; onNext: (v: CompanyValues) => void }) {
  const form = useForm<CompanyValues>({ resolver: zodResolver(companySchema), defaultValues: defaults })
  const e = form.formState.errors
  return (
    <form onSubmit={form.handleSubmit((v) => onNext({ ...v, gstin: v.gstin.trim().toUpperCase() }))} noValidate className={styles.form}>
      <Field label="Company name" required error={e.name?.message} hint="As printed on quotations and invoices.">
        <Input autoFocus autoComplete="organization" {...form.register('name')} />
      </Field>
      <div className={styles.grid}>
        <Field label="State" required error={e.stateCode?.message} hint="Decides CGST + SGST or IGST on invoices.">
          <Select {...form.register('stateCode')}>
            <option value="" disabled>
              Choose a state
            </option>
            {INDIAN_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="GSTIN" error={e.gstin?.message} hint="Optional now; you can add it in Settings.">
          <Input autoComplete="off" spellCheck={false} className={styles.upper} maxLength={15} {...form.register('gstin')} />
        </Field>
      </div>
      <StepActions onBack={onBack} />
    </form>
  )
}

/* ---------- 5. Owner ---------- */

export function OwnerStep({
  defaults,
  superAdminEmail,
  onBack,
  onNext,
}: {
  defaults: OwnerValues
  superAdminEmail: string
  onBack: () => void
  onNext: (v: OwnerValues) => void
}) {
  const form = useForm<OwnerValues>({ resolver: zodResolver(ownerSchema(superAdminEmail)), defaultValues: defaults })
  const e = form.formState.errors
  return (
    <form onSubmit={form.handleSubmit(onNext)} noValidate className={styles.form}>
      <Field label="Full name" required error={e.fullName?.message}>
        <Input autoFocus autoComplete="off" {...form.register('fullName')} />
      </Field>
      <div className={styles.grid}>
        <Field label="Email" required error={e.email?.message} hint="They sign in with this.">
          <Input type="email" autoComplete="off" {...form.register('email')} />
        </Field>
        <Field label="Mobile" required error={e.mobile?.message}>
          <Input type="tel" inputMode="tel" autoComplete="off" placeholder="98470 12345" {...form.register('mobile')} />
        </Field>
      </div>
      <div className={styles.grid}>
        <Field label="Temporary password" required error={e.password?.message} hint="They must change it at first sign-in.">
          <Input type="password" autoComplete="new-password" {...form.register('password')} />
        </Field>
        <Field label="Repeat password" required error={e.confirm?.message}>
          <Input type="password" autoComplete="new-password" {...form.register('confirm')} />
        </Field>
      </div>
      <StepActions onBack={onBack} />
    </form>
  )
}
