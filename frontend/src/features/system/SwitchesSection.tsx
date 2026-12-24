import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, Card, CardBody, CardHeader, Dialog, Field, Notice, Select, Skeleton, State, useToast } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { formatDateTime } from '../../shared/lib/format'
import { AUDIT_KEY, getCompanies, getModules, MODULES_KEY, setModule, SYSTEM_KEY, type ModuleSwitch } from './systemApi'
import styles from './System.module.css'

/**
 * System → Feature switches (task 0.12, spec §1). Only the four optional modules; everything starts on
 * (decided 19 Nov 2026; Dispatch left in task G.7). Each switch saves at once; switching off asks first. A module that is off leaves every
 * user's menu, the Owner's too, and its pages and API calls are refused.
 */
export function SwitchesSection() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [companyId, setCompanyId] = useState<number | null>(null)
  const [confirming, setConfirming] = useState<ModuleSwitch | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const companies = useQuery({ queryKey: [...SYSTEM_KEY, 'companies'], queryFn: ({ signal }) => getCompanies(signal), staleTime: 60_000 })
  const chosen = companyId ?? companies.data?.[0]?.id ?? null
  const modules = useQuery({
    queryKey: [...MODULES_KEY, chosen],
    queryFn: ({ signal }) => getModules(chosen, signal),
    enabled: companies.isSuccess,
  })
  const companyName = companies.data?.find((c) => c.id === chosen)?.name ?? 'the company'

  const change = async (module: ModuleSwitch, isOn: boolean) => {
    setBusyKey(module.key)
    try {
      await setModule(chosen, module.key, isOn)
      await queryClient.invalidateQueries({ queryKey: MODULES_KEY })
      await queryClient.invalidateQueries({ queryKey: AUDIT_KEY })
      toast({ tone: 'success', title: `${module.name} is ${isOn ? 'on' : 'off'}`, description: `For ${companyName}, from their next click.` })
    } catch (err) {
      toast({ tone: 'error', title: 'Not saved', description: err instanceof ApiError ? err.message : 'Something went wrong. Try again.' })
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <Card>
      <CardHeader title="Feature switches" description="Switch optional modules on or off. The main flow (leads to invoices and receipts) is always on." />
      <CardBody>
        {(companies.data?.length ?? 0) > 1 && (
          <Field label="Company" className={styles.pickCompany}>
            <Select value={chosen ?? ''} onChange={(e) => setCompanyId(Number(e.target.value))}>
              {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.isActive ? '' : ' (switched off)'}</option>)}
            </Select>
          </Field>
        )}
        {companies.isLoadingError || modules.isLoadingError ? (
          <State
            kind="error"
            title="Could not load the switches"
            action={<Button onClick={() => void (companies.isLoadingError ? companies.refetch() : modules.refetch())}>Try again</Button>}
          />
        ) : !modules.data ? (
          <Skeleton height="16rem" />
        ) : (
          <ul className={styles.modules}>
            {modules.data.map((m) => (
              <li key={m.key} className={styles.module}>
                <div className={styles.moduleText}>
                  <span className={styles.moduleName}>
                    {m.name}
                    <Badge variant={m.isOn ? 'ok' : 'neutral'}>{m.isOn ? 'On' : 'Off'}</Badge>
                  </span>
                  <span className={styles.muted}>{m.description}</span>
                  {m.changedAtUtc && <span className={styles.muted}>Last changed {formatDateTime(m.changedAtUtc)}{m.changedBy ? ` by ${m.changedBy}` : ''}</span>}
                </div>
                <div className={styles.moduleActions}>
                  <Button
                    size="sm"
                    variant={m.isOn ? 'secondary' : 'primary'}
                    loading={busyKey === m.key}
                    aria-label={`${m.isOn ? 'Switch off' : 'Switch on'} ${m.name}`}
                    onClick={() => (m.isOn ? setConfirming(m) : void change(m, true))}
                  >
                    {m.isOn ? 'Switch off' : 'Switch on'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
      {confirming && (
        <Dialog
          open
          onOpenChange={(open) => !open && setConfirming(null)}
          title={`Switch off ${confirming.name}?`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirming(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  const m = confirming
                  setConfirming(null)
                  void change(m, false)
                }}
              >
                Switch off
              </Button>
            </>
          }
        >
          <Notice tone="warn">
            Everyone at {companyName}, the Owner too, loses {confirming.name} from the menu at their next click. Nothing is
            deleted: switching it on again brings everything back.
          </Notice>
        </Dialog>
      )}
    </Card>
  )
}
