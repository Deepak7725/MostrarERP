import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, DataTable, Dialog, Field, Notice, NumberInput, State, useToast, type Column } from '../../shared/ui'
import { SCREENS, usePermission } from '../auth/permissions'
import { saveProblem } from './saveProblem'
import { alertSchema, type AlertValues } from './schemas'
import {
  channelNames, describeWhen, getNotifications, NOTIFICATIONS_KEY, recipientNames, saveAlert, type AlertRule, type NotificationSettings,
} from './workflowApi'
import styles from './Settings.module.css'

/**
 * Settings → Notifications (task 0.11, spec §2.10): for each alert, on/off, who receives it, email/WhatsApp copies and
 * the days. Only stored here; sending starts with task 1.11.
 */
export function NotificationsSection() {
  const canEdit = usePermission(SCREENS.settingsWorkflow, 'edit')
  const [editing, setEditing] = useState<AlertRule | null>(null)
  const settings = useQuery({ queryKey: NOTIFICATIONS_KEY, queryFn: ({ signal }) => getNotifications(signal) })
  const roles = settings.data?.roles ?? []
  const users = settings.data?.users ?? []

  const columns: Column<AlertRule>[] = [
    {
      id: 'name',
      header: 'Alert',
      primary: true,
      cell: (a) => (canEdit ? <button type="button" className={styles.linkButton} onClick={() => setEditing(a)}>{a.name}</button> : a.name),
    },
    { id: 'when', header: 'When', value: (a) => describeWhen(a) },
    { id: 'who', header: 'Goes to', cell: (a) => <span className={styles.recipients}>{recipientNames(a, roles, users)}</span> },
    { id: 'how', header: 'Sent by', value: (a) => channelNames(a) },
    { id: 'status', header: 'Status', cell: (a) => <Badge variant={a.isOn ? 'ok' : 'neutral'}>{a.isOn ? 'On' : 'Off'}</Badge> },
  ]

  return (
    <Card>
      <CardHeader
        title="Notifications"
        description="Who is told when something needs attention. Alerts always show in the app (bell and dashboard); email and WhatsApp copies are optional. Sending starts with the alerts module."
      />
      <CardBody>
        {settings.isLoadingError ? (
          <State kind="error" title="Could not load the alerts" action={<Button onClick={() => void settings.refetch()}>Try again</Button>} />
        ) : (
          <DataTable
            caption="Alerts"
            columns={columns}
            data={settings.data?.alerts ?? []}
            getRowId={(a) => a.kind}
            loading={settings.isPending}
            empty={<State title="No alerts" />}
          />
        )}
      </CardBody>
      {editing && settings.data && <AlertDialog alert={editing} settings={settings.data} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function AlertDialog({ alert, settings, onClose }: { alert: AlertRule; settings: NotificationSettings; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const timed = alert.timing !== 'None'
  const schema = useMemo(() => alertSchema(timed), [timed])
  const form = useForm<AlertValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      isOn: alert.isOn,
      notifyResponsible: alert.notifyResponsible,
      emailCopy: alert.emailCopy,
      whatsAppCopy: alert.whatsAppCopy,
      days: alert.days === null ? '' : String(alert.days),
      roleIds: alert.roleIds,
      userIds: alert.userIds,
    },
  })
  const e = form.formState.errors
  const roleIds = useWatch({ control: form.control, name: 'roleIds' })
  const userIds = useWatch({ control: form.control, name: 'userIds' })

  const toggle = (field: 'roleIds' | 'userIds', id: number, on: boolean) => {
    const current = form.getValues(field)
    form.setValue(field, on ? [...current, id] : current.filter((x) => x !== id), { shouldDirty: true })
    form.clearErrors('roleIds')
  }

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      const saved = await saveAlert(alert.kind, {
        isOn: v.isOn,
        notifyResponsible: alert.canNotifyResponsible && v.notifyResponsible,
        emailCopy: v.emailCopy,
        whatsAppCopy: v.whatsAppCopy,
        days: timed ? Number(v.days) : null,
        roleIds: v.roleIds,
        userIds: v.userIds,
        version: alert.version,
      })
      queryClient.setQueryData<NotificationSettings>(NOTIFICATIONS_KEY, (old) =>
        old && { ...old, alerts: old.alerts.map((a) => (a.kind === saved.kind ? saved : a)) },
      )
      toast({ tone: 'success', title: `${alert.name} saved` })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'alert')
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof AlertValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={alert.name}
      description={alert.when.replace('{days}', 'X')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={form.formState.isSubmitting} onClick={() => void submit()}>Save</Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className={styles.stack}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Checkbox label="On" hint="Switched-off alerts are not sent to anyone." {...form.register('isOn')} />
        {timed && (
          <Field
            label={alert.timing === 'DaysBefore' ? 'Days before' : 'Days after'}
            required
            hint="0 = on the day itself."
            error={e.days?.message}
          >
            <NumberInput inputMode="numeric" maxLength={2} {...form.register('days')} />
          </Field>
        )}
        <div>
          <span className={styles.label}>Goes to</span>
          {alert.canNotifyResponsible && (
            <div className={styles.checkGrid}>
              <Checkbox label="Person responsible" hint="The person the record is assigned to." {...form.register('notifyResponsible', { onChange: () => form.clearErrors('roleIds') })} />
            </div>
          )}
          <div className={styles.checkGrid} role="group" aria-label="Roles">
            {settings.roles.map((r) => (
              <Checkbox key={r.id} label={r.name} checked={roleIds.includes(r.id)} onChange={(ev) => toggle('roleIds', r.id, ev.target.checked)} />
            ))}
          </div>
          {settings.users.length > 0 && (
            <>
              <span className={styles.subLabel}>Named people</span>
              <div className={styles.checkGrid} role="group" aria-label="Named people">
                {settings.users.map((u) => (
                  <Checkbox key={u.id} label={u.name} checked={userIds.includes(u.id)} onChange={(ev) => toggle('userIds', u.id, ev.target.checked)} />
                ))}
              </div>
            </>
          )}
          {(e.roleIds?.message ?? e.userIds?.message) && <p className={styles.error} role="alert">{e.roleIds?.message ?? e.userIds?.message}</p>}
        </div>
        <div>
          <span className={styles.label}>Also send a copy by</span>
          <div className={styles.checkGrid}>
            <Checkbox label="Email" {...form.register('emailCopy')} />
            <Checkbox label="WhatsApp" hint="A ready-to-send WhatsApp link." {...form.register('whatsAppCopy')} />
          </div>
        </div>
      </form>
    </Dialog>
  )
}
