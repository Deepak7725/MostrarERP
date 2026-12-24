import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { CalendarPlus, Truck } from 'lucide-react'
import { Button, DataTable, Dialog, Field, Input, Notice, State, Textarea, useToast } from '../../shared/ui'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { ORDERS_KEY } from '../orders/ordersApi'
import { saveProblem } from '../settings/saveProblem'
import { todayIst } from '../crm/leadsApi'
import styles from '../quotations/Quotations.module.css'
import { challanColumns, installationColumns } from './dispatchColumns'
import {
  CHALLANS_KEY, dispatchOptionsKey, getChallans, getChallanStatuses, getDispatchOptions, getInstallations, getInstallationStatuses, INSTALLATIONS_KEY,
  installationKey, saveInstallation, type Installation,
} from './dispatchApi'

/** The order's Dispatch tab (task 5.1): its challans and installation, with New challan and Plan installation. */
export function DispatchPanel({ orderId }: { orderId: number }) {
  const navigate = useNavigate()
  const [planning, setPlanning] = useState(false)
  const canCreate = usePermission(SCREENS.dispatch, 'create')
  const who = useWho()
  const params = { sort: 'number', search: '', status: '', orderId: String(orderId), page: 1, pageSize: 100 }
  const { data: options, isLoadingError: isError } = useQuery({ queryKey: dispatchOptionsKey(orderId), queryFn: ({ signal }) => getDispatchOptions(orderId, undefined, signal) })
  const challans = useQuery({ queryKey: [...CHALLANS_KEY, 'list', params], queryFn: ({ signal }) => getChallans(params, signal) })
  const visits = useQuery({ queryKey: [...INSTALLATIONS_KEY, 'list', { ...params, sort: 'plannedDate', status: 'all' }], queryFn: ({ signal }) => getInstallations({ ...params, sort: 'plannedDate', status: 'all' }, signal) })
  const { data: challanStatuses } = useQuery({ queryKey: [...CHALLANS_KEY, 'statuses'], queryFn: ({ signal }) => getChallanStatuses(signal) })
  const { data: visitStatuses } = useQuery({ queryKey: [...INSTALLATIONS_KEY, 'statuses'], queryFn: ({ signal }) => getInstallationStatuses(signal) })
  if (isError || challans.isLoadingError) return <State kind="error" title="Could not load the dispatch details" />

  const left = options?.jobsLeft ?? 0
  return (
    <div className={styles.stack}>
      {options && (
        <div className={styles.addRow}>
          {options.canNewChallan && (
            <Button variant="primary" icon={<Truck />} onClick={() => void navigate(`/dispatch/challans/new?orderId=${orderId}`)}>New challan</Button>
          )}
          {options.canPlanInstallation && <Button variant="secondary" icon={<CalendarPlus />} onClick={() => setPlanning(true)}>Plan installation</Button>}
          {!options.canNewChallan && left > 0 && options.packedJobs.length === 0 && (
            <span className={styles.meta}>{left} job card{left === 1 ? '' : 's'} still to pack before a challan can be made.</span>
          )}
        </div>
      )}
      <DataTable
        caption="Delivery challans"
        columns={challanColumns(challanStatuses).filter((c) => c.id !== 'order')}
        data={challans.data?.items ?? []}
        getRowId={(c) => String(c.id)}
        loading={challans.isPending}
        empty={<State title="No challans yet" description={canCreate ? 'When job cards are packed, use New challan.' : `Challans are made by ${who(SCREENS.dispatch, 'create')}.`} />}
      />
      {options?.installationRequired && (
        <DataTable
          caption="Installation"
          columns={installationColumns(visitStatuses).filter((c) => c.id !== 'order')}
          data={visits.data?.items ?? []}
          getRowId={(i) => String(i.id)}
          loading={visits.isPending}
          empty={<State title="No installation planned" description={canCreate ? 'Use Plan installation once something has been dispatched.' : `Installations are planned by ${who(SCREENS.dispatch, 'create')}.`} />}
        />
      )}
      {planning && <InstallationDialog orderId={orderId} installation={null} onClose={() => setPlanning(false)} />}
    </div>
  )
}

/** Plan an installation (new) or change a planned one: date, who will fit it and notes. */
export function InstallationDialog({ orderId, installation: live, onClose }: { orderId: number; installation: Installation | null; onClose: () => void }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [installation] = useState(live) // as it was when the box opened: a newer copy must not lend its version to these values (task F.48)
  const [plannedDate, setPlannedDate] = useState(installation?.plannedDate ?? todayIst())
  const [doneBy, setDoneBy] = useState(installation?.doneBy ?? '')
  const [notes, setNotes] = useState(installation?.notes ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    setErrors({})
    setProblem(null)
    try {
      const saved = await saveInstallation(installation?.id ?? null, {
        orderId, plannedDate, doneBy: doneBy.trim() || null, notes: notes.trim() || null, version: installation?.version ?? null,
      })
      queryClient.setQueryData(installationKey(saved.id), saved)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: INSTALLATIONS_KEY }),
        queryClient.invalidateQueries({ queryKey: CHALLANS_KEY }),
        queryClient.invalidateQueries({ queryKey: ORDERS_KEY }), // the order's next step
      ])
      toast({ tone: 'success', title: installation ? 'Installation saved' : 'Installation planned' })
      onClose()
      if (!installation) void navigate(`/dispatch/installations/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'installation')
      setErrors(fields)
      setProblem(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      onSubmit={() => void save()}
      open
      onOpenChange={(open) => !open && onClose()}
      title={installation ? 'Change the installation' : 'Plan installation'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={saving}>{installation ? 'Save' : 'Plan installation'}</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field label="Planned date" required error={errors.plannedDate}>
          <Input type="date" value={plannedDate} onChange={(e) => setPlannedDate(e.target.value)} />
        </Field>
        <Field label="Fitter" hint="Who will fit it. Can be filled in later." error={errors.doneBy}>
          <Input maxLength={100} value={doneBy} onChange={(e) => setDoneBy(e.target.value)} />
        </Field>
        <Field label="Notes" error={errors.notes}>
          <Textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  )
}
