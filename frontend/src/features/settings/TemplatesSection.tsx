import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, CardBody, CardHeader, Checkbox, Field, Input, Notice, Select, Skeleton, State, Textarea, useToast } from '../../shared/ui'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { SCREENS, usePermission } from '../auth/permissions'
import { saveProblem } from './saveProblem'
import { messageSchema, printLayoutSchema, type MessageValues, type PrintLayoutValues } from './schemas'
import {
  fillExample, getMessages, getPrintLayouts, MESSAGES_KEY, PRINT_KEY, saveMessage, savePrintLayout, type MessageTemplate, type PrintLayout,
} from './workflowApi'
import styles from './Settings.module.css'

/** Settings → Templates (task 0.11, spec §2.9): print options per document, and customer message texts. */
export function TemplatesSection() {
  return (
    <div className={styles.stack}>
      <PrintCard />
      <MessagesCard />
    </div>
  )
}

const LOGO_LABELS = { Left: 'Left', Centre: 'Centre', Right: 'Right' } as const

const toPrintValues = (l: PrintLayout): PrintLayoutValues => ({
  logo: l.logo,
  showSignature: l.showSignature,
  showBankDetails: l.showBankDetails,
  terms: l.terms ?? '',
  footer: l.footer ?? '',
})

function PrintCard() {
  const canEdit = usePermission(SCREENS.settingsWorkflow, 'edit')
  const queryClient = useQueryClient()
  const toast = useToast()
  const [documentKey, setDocumentKey] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const layouts = useQuery({ queryKey: PRINT_KEY, queryFn: ({ signal }) => getPrintLayouts(signal) })
  const layout = layouts.data?.find((l) => l.document === documentKey) ?? layouts.data?.[0]
  const form = useForm<PrintLayoutValues>({ resolver: zodResolver(printLayoutSchema) })
  const uses = (option: PrintLayout['uses'][number]) => layout?.uses.includes(option) ?? false
  const e = form.formState.errors
  const base = useFormBase(layout, layout?.document, form.formState.isDirty)
  useEffect(() => {
    if (base) form.reset(toPrintValues(base))
  }, [base, form])

  const submit = form.handleSubmit(async (v) => {
    if (!layout || !base) return
    setProblem(null)
    try {
      const saved = await savePrintLayout(layout.document, {
        logo: v.logo,
        showSignature: v.showSignature,
        showBankDetails: v.showBankDetails,
        terms: v.terms.trim() || null,
        footer: v.footer.trim() || null,
        version: base.version,
      })
      form.reset(v) // nothing unsaved now, so the saved copy is taken
      queryClient.setQueryData<PrintLayout[]>(PRINT_KEY, (old) => old?.map((l) => (l.document === saved.document ? saved : l)))
      toast({ tone: 'success', title: `${layout.name} print options saved` })
    } catch (err) {
      const { fields, message } = saveProblem(err, 'setting')
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof PrintLayoutValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <Card>
      <CardHeader title="Print layout" description="What each printed document shows. Only the options that document uses are listed." />
      <CardBody>
        {layouts.isLoadingError ? (
          <State kind="error" title="Could not load the print options" action={<Button onClick={() => void layouts.refetch()}>Try again</Button>} />
        ) : !layout ? (
          <Skeleton height="8rem" />
        ) : (
          <form onSubmit={submit} noValidate className={styles.stack}>
            <Field label="Document">
              <Select
                value={layout.document}
                onChange={(ev) => {
                  setDocumentKey(ev.target.value)
                  setProblem(null)
                }}
              >
                {layouts.data?.map((l) => (
                  <option key={l.document} value={l.document}>{l.name}</option>
                ))}
              </Select>
            </Field>
            {problem && <Notice tone="bad">{problem}</Notice>}
            <fieldset disabled={!canEdit} className={styles.fieldset}>
              <div className={styles.grid}>
                {uses('logo') && (
                  <Field label="Logo position" error={e.logo?.message}>
                    <Select {...form.register('logo')}>
                      {(Object.keys(LOGO_LABELS) as Array<keyof typeof LOGO_LABELS>).map((k) => (
                        <option key={k} value={k}>{LOGO_LABELS[k]}</option>
                      ))}
                    </Select>
                  </Field>
                )}
                {(uses('signature') || uses('bankDetails')) && (
                  <div className={styles.stack}>
                    {uses('signature') && <Checkbox label="Show signature" hint="The signature from Settings → Company, above the signatory line." {...form.register('showSignature')} />}
                    {uses('bankDetails') && <Checkbox label="Show bank details" hint="The bank account marked for printing." {...form.register('showBankDetails')} />}
                  </div>
                )}
                {uses('terms') && (
                  <div className={styles.wide}>
                    <Field label="Terms and conditions" hint="One term per line. Leave empty to print none." error={e.terms?.message}>
                      <Textarea rows={6} maxLength={4000} {...form.register('terms')} />
                    </Field>
                  </div>
                )}
                <div className={styles.wide}>
                  <Field label="Footer" hint="A short line at the bottom of every page, for example a thank-you note." error={e.footer?.message}>
                    <Textarea rows={2} maxLength={500} {...form.register('footer')} />
                  </Field>
                </div>
              </div>
            </fieldset>
            {canEdit && (
              <div className={styles.formActions}>
                <Button type="submit" variant="primary" disabled={!form.formState.isDirty} loading={form.formState.isSubmitting}>Save print layout</Button>
              </div>
            )}
          </form>
        )}
      </CardBody>
    </Card>
  )
}

type MessageField = keyof MessageValues

function MessagesCard() {
  const [kind, setKind] = useState<string | null>(null)
  const messages = useQuery({ queryKey: MESSAGES_KEY, queryFn: ({ signal }) => getMessages(signal) })
  const message = messages.data?.find((m) => m.kind === kind) ?? messages.data?.[0]

  return (
    <Card>
      <CardHeader title="Message texts" description="Ready-made WhatsApp and email texts for customers. Blanks in { } are filled in when the message is sent." />
      <CardBody>
        {messages.isLoadingError ? (
          <State kind="error" title="Could not load the message texts" action={<Button onClick={() => void messages.refetch()}>Try again</Button>} />
        ) : !message ? (
          <Skeleton height="8rem" />
        ) : (
          <div className={styles.stack}>
            <Field label="Message">
              <Select value={message.kind} onChange={(ev) => setKind(ev.target.value)}>
                {messages.data?.map((m) => (
                  <option key={m.kind} value={m.kind}>{m.name}</option>
                ))}
              </Select>
            </Field>
            {/* A fresh form per message, so switching messages starts from that message's saved texts. */}
            <MessageForm key={message.kind} message={message} />
          </div>
        )}
      </CardBody>
    </Card>
  )
}

function MessageForm({ message }: { message: MessageTemplate }) {
  const canEdit = usePermission(SCREENS.settingsWorkflow, 'edit')
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const schema = useMemo(() => messageSchema(message.placeholders), [message.placeholders])
  const form = useForm<MessageValues>({
    resolver: zodResolver(schema),
    mode: 'onChange',
    defaultValues: { whatsAppText: message.whatsAppText, emailSubject: message.emailSubject, emailBody: message.emailBody },
  })
  const e = form.formState.errors
  const base = useFormBase(message, message.kind, form.formState.isDirty)
  useEffect(() => form.reset({ whatsAppText: base.whatsAppText, emailSubject: base.emailSubject, emailBody: base.emailBody }), [base, form])
  const elements = useRef<Partial<Record<MessageField, HTMLInputElement | HTMLTextAreaElement | null>>>({})
  const [lastField, setLastField] = useState<MessageField>('whatsAppText')
  const values = useWatch({ control: form.control })

  const bind = (field: MessageField) => {
    const registered = form.register(field)
    return {
      ...registered,
      ref: (el: HTMLInputElement | HTMLTextAreaElement | null) => {
        registered.ref(el)
        elements.current[field] = el
      },
      onFocus: () => setLastField(field),
    }
  }

  /** Puts a blank where the cursor was in the last box used. */
  const insert = (placeholder: string) => {
    const el = elements.current[lastField]
    const text = form.getValues(lastField)
    const start = el?.selectionStart ?? text.length
    const end = el?.selectionEnd ?? text.length
    form.setValue(lastField, text.slice(0, start) + placeholder + text.slice(end), { shouldDirty: true, shouldValidate: true })
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + placeholder.length, start + placeholder.length)
    })
  }

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      const saved = await saveMessage(message.kind, {
        whatsAppText: v.whatsAppText.trim(),
        emailSubject: v.emailSubject.trim(),
        emailBody: v.emailBody.trim(),
        version: base.version,
      })
      form.reset(v) // nothing unsaved now, so the saved copy is taken
      queryClient.setQueryData<MessageTemplate[]>(MESSAGES_KEY, (old) => old?.map((m) => (m.kind === saved.kind ? saved : m)))
      toast({ tone: 'success', title: `${message.name} texts saved` })
    } catch (err) {
      const { fields, message: text } = saveProblem(err, 'message')
      for (const [key, value] of Object.entries(fields)) form.setError(key as MessageField, { message: value })
      setProblem(text)
    }
  })

  return (
    <form onSubmit={submit} noValidate className={styles.stack}>
      {problem && <Notice tone="bad">{problem}</Notice>}
      {canEdit && (
        <div>
          <span className={styles.label}>Insert a blank</span>
          <div className={styles.chips} role="group" aria-label="Insert a blank">
            {message.placeholders.map((p) => (
              <button key={p} type="button" className={styles.chip} onClick={() => insert(p)}>{p}</button>
            ))}
          </div>
        </div>
      )}
      <fieldset disabled={!canEdit} className={styles.fieldset}>
        <div className={styles.grid}>
          <div className={styles.stack}>
            <Field label="WhatsApp text" required hint={`${values.whatsAppText?.length ?? 0} / 1000 characters`} error={e.whatsAppText?.message}>
              <Textarea rows={5} maxLength={1000} {...bind('whatsAppText')} />
            </Field>
            {message.usesEmail && (
              <>
                <Field label="Email subject" required error={e.emailSubject?.message}>
                  <Input maxLength={200} {...bind('emailSubject')} />
                </Field>
                <Field label="Email text" required error={e.emailBody?.message}>
                  <Textarea rows={9} maxLength={4000} {...bind('emailBody')} />
                </Field>
              </>
            )}
          </div>
          <div className={styles.stack}>
            <div>
              <span className={styles.label}>WhatsApp preview</span>
              <p className={styles.messagePreview}>{fillExample(values.whatsAppText ?? '')}</p>
            </div>
            {message.usesEmail && (
              <div>
                <span className={styles.label}>Email preview</span>
                <p className={styles.messagePreview}>
                  <span className={styles.previewSubject}>{fillExample(values.emailSubject ?? '')}</span>
                  {fillExample(values.emailBody ?? '')}
                </p>
              </div>
            )}
          </div>
        </div>
      </fieldset>
      {canEdit && (
        <div className={styles.formActions}>
          <Button type="submit" variant="primary" disabled={!form.formState.isDirty} loading={form.formState.isSubmitting}>Save message</Button>
        </div>
      )}
    </form>
  )
}
