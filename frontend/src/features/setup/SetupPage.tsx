import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Check, CircleCheck } from 'lucide-react'
import { AuthLayout, Button, Notice } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { stateName } from '../../shared/lib/india'
import { cx } from '../../shared/lib/cx'
import type { CompanyValues, DatabaseValues, KeyValues, OwnerValues, SuperAdminValues } from './schemas'
import { CompanyStep, DatabaseStep, KeyStep, OwnerStep, SuperAdminStep } from './steps'
import { completeSetup, SETUP_STATE_KEY, toConnectionInput } from './setupApi'
import styles from './Setup.module.css'

const STEPS = [
  { title: 'Setup key', description: 'Prove you have access to the server.' },
  { title: 'Database', description: 'Choose SQL Server or PostgreSQL and test the connection.' },
  { title: 'Super Admin', description: 'Your own login, for the development team.' },
  { title: 'Company', description: 'The company that will use the app.' },
  { title: 'Owner', description: "The client's administrator login." },
  { title: 'Review', description: 'Check everything, then create the database.' },
] as const

/** Which step a server field error belongs to ("owner.email" → Owner). */
const STEP_FOR_PREFIX: Record<string, number> = { setupKey: 0, database: 1, superAdmin: 2, company: 3, owner: 4 }

interface Answers {
  key: KeyValues
  database: DatabaseValues
  superAdmin: SuperAdminValues
  company: CompanyValues
  owner: OwnerValues
}

const EMPTY: Answers = {
  key: { setupKey: '' },
  database: {
    provider: 'SqlServer',
    server: 'localhost',
    port: '',
    database: 'mostrar_erp',
    windowsAuthentication: true,
    username: '',
    password: '',
    trustServerCertificate: true,
    requireSsl: false,
  },
  superAdmin: { fullName: '', email: '', password: '', confirm: '' },
  company: { name: 'Mostrar Pack', stateCode: '33', gstin: '' },
  owner: { fullName: '', email: '', mobile: '', password: '', confirm: '' },
}

/**
 * First-time setup wizard (task 0.4, design §5.7): split screen like the Mostrar Inventory sign-in.
 * Only reachable while the server says setup is required; the setup gate sends everyone else away.
 */
export function SetupPage() {
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Answers>(EMPTY)
  const [finishing, setFinishing] = useState(false)
  const [problem, setProblem] = useState<ApiError | null>(null)
  const [done, setDone] = useState(false)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const save = <K extends keyof Answers>(key: K) => (values: Answers[K]) => {
    setAnswers((a) => ({ ...a, [key]: values }))
    setStep((s) => s + 1)
  }
  const back = () => setStep((s) => Math.max(0, s - 1))

  const finish = async () => {
    setFinishing(true)
    setProblem(null)
    try {
      await completeSetup({
        setupKey: answers.key.setupKey,
        database: toConnectionInput(answers.database),
        superAdmin: { fullName: answers.superAdmin.fullName, email: answers.superAdmin.email, password: answers.superAdmin.password },
        company: { name: answers.company.name, stateCode: answers.company.stateCode, gstin: answers.company.gstin || null },
        owner: { fullName: answers.owner.fullName, email: answers.owner.email, mobile: answers.owner.mobile, password: answers.owner.password },
      })
      setDone(true)
    } catch (e) {
      setProblem(e instanceof ApiError ? e : new ApiError(0, { detail: 'Something went wrong. Try again.' }))
    } finally {
      setFinishing(false)
    }
  }

  const goToSignIn = () => {
    queryClient.setQueryData(SETUP_STATE_KEY, 'done')
    navigate('/login', { replace: true })
  }

  const db = answers.database
  const fieldProblems = problem ? Object.entries(problem.fieldErrors) : []

  return (
    <AuthLayout
      width="wide"
      eyebrow={done ? undefined : `Step ${step + 1} of ${STEPS.length}`}
      title={done ? undefined : STEPS[step].title}
      description={done ? undefined : STEPS[step].description}
      aside={
        <ol className={styles.stepList} aria-label="Setup steps">
          {STEPS.map((s, i) => {
            const state = done || i < step ? 'done' : i === step ? 'current' : 'todo'
            return (
              <li key={s.title} className={cx(styles.stepItem, styles[state])} aria-current={state === 'current' ? 'step' : undefined}>
                <span className={styles.stepDot}>{state === 'done' ? <Check size={14} aria-hidden="true" /> : i + 1}</span>
                {s.title}
              </li>
            )
          })}
        </ol>
      }
    >
      {done ? (
        <div className={styles.complete}>
          <CircleCheck className={styles.doneIcon} aria-hidden="true" />
          <h1 className={styles.title}>Setup is complete</h1>
          <ul className={styles.doneList}>
            <li>The database is ready on {db.provider === 'SqlServer' ? 'SQL Server' : 'PostgreSQL'}, with roles, GST rates, units and production stages.</li>
            <li>Logins were created for {answers.superAdmin.fullName} (Super Admin) and {answers.owner.fullName} (Owner).</li>
            <li>Setup is now locked. The connection details are saved encrypted on the server.</li>
          </ul>
          <Notice tone="info">
            Sign in as the Owner ({answers.owner.email} or {answers.owner.mobile}). The app then asks the Owner to choose
            a new password.
          </Notice>
          <Button variant="primary" onClick={goToSignIn}>
            Go to sign in
          </Button>
        </div>
      ) : (
        <>
          {step === 0 && <KeyStep defaults={answers.key} onNext={save('key')} />}
          {step === 1 && <DatabaseStep setupKey={answers.key.setupKey} defaults={answers.database} onBack={back} onNext={save('database')} />}
          {step === 2 && <SuperAdminStep defaults={answers.superAdmin} onBack={back} onNext={save('superAdmin')} />}
          {step === 3 && <CompanyStep defaults={answers.company} onBack={back} onNext={save('company')} />}
          {step === 4 && <OwnerStep defaults={answers.owner} superAdminEmail={answers.superAdmin.email} onBack={back} onNext={save('owner')} />}

          {step === 5 && (
            <div className={styles.form}>
              <dl className={styles.review}>
                <dt>Database</dt>
                <dd>
                  {db.provider === 'SqlServer' ? 'SQL Server' : 'PostgreSQL'} · {db.server}
                  {db.port ? `:${db.port}` : ''} · <span className="mono">{db.database}</span>
                </dd>
                <dt>Super Admin</dt>
                <dd>
                  {answers.superAdmin.fullName} · {answers.superAdmin.email}
                </dd>
                <dt>Company</dt>
                <dd>
                  {answers.company.name} · {stateName(answers.company.stateCode)} ({answers.company.stateCode})
                  {answers.company.gstin && (
                    <>
                      {' '}
                      · GSTIN <span className="mono">{answers.company.gstin}</span>
                    </>
                  )}
                </dd>
                <dt>Owner</dt>
                <dd>
                  {answers.owner.fullName} · {answers.owner.email} · {answers.owner.mobile}
                </dd>
                <dt>Defaults</dt>
                <dd>Roles Owner, Salesperson and Accounts · GST 0, 5, 18, 40% · 6 units · 7 production stages · branch “Head office”</dd>
              </dl>

              {problem && (
                <Notice tone="bad" title={problem.problem.title ?? 'Setup did not finish'}>
                  {fieldProblems.length === 0 ? (
                    problem.message
                  ) : (
                    <ul className={styles.problemList}>
                      {fieldProblems.map(([field, message]) => {
                        const target = STEP_FOR_PREFIX[field.split('.')[0]]
                        return (
                          <li key={field}>
                            {message}{' '}
                            {target !== undefined && (
                              <button type="button" className={styles.linkButton} onClick={() => setStep(target)}>
                                Fix in {STEPS[target].title}
                              </button>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </Notice>
              )}

              <p className={styles.description}>This creates the tables and logins. It can take up to a minute.</p>
              <div className={styles.actions}>
                <Button variant="ghost" onClick={back} disabled={finishing}>
                  Back
                </Button>
                <Button variant="primary" loading={finishing} onClick={finish}>
                  Finish setup
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </AuthLayout>
  )
}
