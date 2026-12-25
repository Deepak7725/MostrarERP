import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react'
import { Badge, Button, Checkbox, DataTable, Dialog, Field, Input, Notice, Select, State, useToast, type Column } from '../../shared/ui'
import { INDIAN_STATES, stateName } from '../../shared/lib/india'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import {
  addContact, addShowroom, customerKey, CUSTOMERS_KEY, deleteContact, deleteShowroom, updateContact, updateShowroom,
  type Contact, type Customer, type Showroom,
} from './customersApi'
import { contactSchema, showroomSchema, type ContactValues, type ShowroomValues } from './customerSchema'
import styles from './Leads.module.css'

/** Saves the customer the API sends back, so the page shows the change at once. */
function useSaved() {
  const queryClient = useQueryClient()
  return async (customer: Customer) => {
    queryClient.setQueryData(customerKey(customer.id), customer)
    await queryClient.invalidateQueries({ queryKey: CUSTOMERS_KEY, refetchType: 'none' })
  }
}

/** Contacts tab (task 1.4): one person is primary; the last contact cannot be removed. */
export function ContactsPanel({ customer }: { customer: Customer }) {
  const [editing, setEditing] = useState<Contact | 'new' | null>(null)
  const [removing, setRemoving] = useState<Contact | null>(null)
  const toast = useToast()
  const saved = useSaved()
  const columns: Column<Contact>[] = [
    {
      id: 'name',
      header: 'Name',
      primary: true,
      cell: (c) => (
        <span className={styles.person}>
          <span>
            {c.name} {c.isPrimary && <Badge variant="accent">Primary</Badge>}
          </span>
          {c.role && <span className={styles.meta}>{c.role}</span>}
        </span>
      ),
    },
    {
      id: 'mobile',
      header: 'Phone',
      phone: 'plain',
      cell: (c) => (
        <span className={styles.person}>
          <span className={styles.contactLinks}>
            <a className={styles.link} href={`tel:+91${c.mobile}`}>{c.mobile}</a>
            <a className={styles.iconLink} href={`https://wa.me/91${c.mobile}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${c.name}`}>
              <MessageCircle size={16} />
            </a>
          </span>
          {c.email && <a className={`${styles.link} ${styles.breakable}`} href={`mailto:${c.email}`}>{c.email}</a>}
        </span>
      ),
    },
    ...(customer.canEdit
      ? [{
          id: 'actions',
          header: 'Actions',
          cell: (c: Contact) => (
            <span className={styles.rowActions}>
              <Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>Edit</Button>
              {customer.contacts.length > 1 && (
                <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => setRemoving(c)} aria-label={`Remove ${c.name}`}>Remove</Button>
              )}
            </span>
          ),
        } satisfies Column<Contact>]
      : []),
  ]
  return (
    <div className={styles.stack}>
      {customer.canEdit && (
        <div className={styles.panelActions}>
          <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => setEditing('new')}>Add contact</Button>
        </div>
      )}
      <DataTable caption="Contacts" columns={columns} data={customer.contacts} getRowId={(c) => String(c.id)} empty={<State title="No contacts yet" description={customer.canEdit ? 'Use Add contact for the person we call.' : undefined} />} />
      {editing && (
        <ContactDialog
          customer={customer}
          contact={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async (c) => {
            await saved(c)
            toast({ tone: 'success', title: editing === 'new' ? 'Contact added' : 'Contact saved' })
          }}
        />
      )}
      {removing && (
        <ConfirmDelete
          title={`Remove ${removing.name}?`}
          description={removing.isPrimary ? 'This is the primary contact. The next contact becomes primary.' : 'The contact disappears from this customer; the audit log keeps it.'}
          action="Remove contact"
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await saved(await deleteContact(customer.id, removing.id))
            toast({ tone: 'success', title: 'Contact removed' })
          }}
        />
      )}
    </div>
  )
}

function ContactDialog({ customer, contact, onClose, onSaved }: {
  customer: Customer
  contact: Contact | null
  onClose: () => void
  onSaved: (customer: Customer) => Promise<void>
}) {
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<ContactValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      name: contact?.name ?? '',
      role: contact?.role ?? '',
      mobile: contact?.mobile ?? '',
      email: contact?.email ?? '',
      isPrimary: contact?.isPrimary ?? false,
    },
  })
  const e = form.formState.errors
  const onlyPrimary = contact?.isPrimary === true // the primary changes by choosing another contact as primary
  const isPrimary = useWatch({ control: form.control, name: 'isPrimary' })

  const save = form.handleSubmit(async (v) => {
    setProblem(null)
    const input = { name: v.name.trim(), role: v.role.trim() || null, mobile: v.mobile.trim(), email: v.email.trim() || null, isPrimary: v.isPrimary || onlyPrimary, version: contact?.version ?? null }
    try {
      await onSaved(await (contact ? updateContact(customer.id, contact.id, input) : addContact(customer.id, input)))
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'contact')
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof ContactValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={contact ? 'Edit contact' : 'Add contact'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={form.formState.isSubmitting} onClick={() => void save()}>Save</Button>
        </>
      }
    >
      <form className={styles.stack} onSubmit={(ev) => void save(ev)} noValidate>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field label="Name" required error={e.name?.message}>
          <Input autoFocus autoComplete="off" {...form.register('name')} />
        </Field>
        <Field label="Role" hint="For example Owner or Store manager." error={e.role?.message}>
          <Input autoComplete="off" {...form.register('role')} />
        </Field>
        <Field label="Mobile" required hint="Also used for WhatsApp." error={e.mobile?.message}>
          <Input type="tel" inputMode="tel" placeholder="98470 12345" {...form.register('mobile')} />
        </Field>
        <Field label="Email" error={e.email?.message}>
          <Input type="email" autoComplete="off" spellCheck={false} {...form.register('email')} />
        </Field>
        <Checkbox
          label="Primary contact"
          hint={onlyPrimary ? 'To change the primary contact, mark another contact as primary.' : 'Quotations and messages go to the primary contact.'}
          disabled={onlyPrimary}
          checked={onlyPrimary || isPrimary}
          onChange={(ev) => form.setValue('isPrimary', ev.target.checked)}
        />
      </form>
    </Dialog>
  )
}

/** Showrooms tab (task 1.4): delivery and installation sites. */
export function ShowroomsPanel({ customer }: { customer: Customer }) {
  const [editing, setEditing] = useState<Showroom | 'new' | null>(null)
  const [removing, setRemoving] = useState<Showroom | null>(null)
  const toast = useToast()
  const saved = useSaved()
  const columns: Column<Showroom>[] = [
    {
      id: 'name',
      header: 'Showroom',
      primary: true,
      cell: (s) => (
        <span className={styles.person}>
          {s.name}
          <span className={styles.meta}>{[s.addressLine1, s.addressLine2, s.city, s.pinCode, stateName(s.stateCode)].filter(Boolean).join(', ')}</span>
        </span>
      ),
    },
    {
      id: 'contact',
      header: 'Person to meet',
      phone: 'plain',
      cell: (s) =>
        s.contactName || s.contactMobile ? (
          <span className={styles.person}>
            {s.contactName}
            {s.contactMobile && <a className={styles.link} href={`tel:+91${s.contactMobile}`}>{s.contactMobile}</a>}
          </span>
        ) : (
          ''
        ),
    },
    ...(customer.canEdit
      ? [{
          id: 'actions',
          header: 'Actions',
          cell: (s: Showroom) => (
            <span className={styles.rowActions}>
              <Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEditing(s)} aria-label={`Edit ${s.name}`}>Edit</Button>
              <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => setRemoving(s)} aria-label={`Remove ${s.name}`}>Remove</Button>
            </span>
          ),
        } satisfies Column<Showroom>]
      : []),
  ]
  return (
    <div className={styles.stack}>
      {customer.canEdit && (
        <div className={styles.panelActions}>
          <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => setEditing('new')}>Add showroom</Button>
        </div>
      )}
      <DataTable
        caption="Showrooms"
        columns={columns}
        data={customer.showrooms}
        getRowId={(s) => String(s.id)}
        empty={<State title="No showrooms yet" description={customer.canEdit ? 'Use Add showroom for each shop where we deliver and install.' : undefined} />}
      />
      {editing && (
        <ShowroomDialog
          customer={customer}
          showroom={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async (c) => {
            await saved(c)
            toast({ tone: 'success', title: editing === 'new' ? 'Showroom added' : 'Showroom saved' })
          }}
        />
      )}
      {removing && (
        <ConfirmDelete
          title={`Remove ${removing.name}?`}
          description="The showroom disappears from this customer; the audit log keeps it."
          action="Remove showroom"
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await saved(await deleteShowroom(customer.id, removing.id))
            toast({ tone: 'success', title: 'Showroom removed' })
          }}
        />
      )}
    </div>
  )
}

function ShowroomDialog({ customer, showroom, onClose, onSaved }: {
  customer: Customer
  showroom: Showroom | null
  onClose: () => void
  onSaved: (customer: Customer) => Promise<void>
}) {
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<ShowroomValues>({
    resolver: zodResolver(showroomSchema),
    defaultValues: {
      name: showroom?.name ?? '',
      addressLine1: showroom?.addressLine1 ?? '',
      addressLine2: showroom?.addressLine2 ?? '',
      city: showroom?.city ?? '',
      pinCode: showroom?.pinCode ?? '',
      stateCode: showroom?.stateCode ?? customer.stateCode,
      contactName: showroom?.contactName ?? '',
      contactMobile: showroom?.contactMobile ?? '',
    },
  })
  const e = form.formState.errors

  const save = form.handleSubmit(async (v) => {
    setProblem(null)
    const input = {
      name: v.name.trim(),
      addressLine1: v.addressLine1.trim(),
      addressLine2: v.addressLine2.trim() || null,
      city: v.city.trim(),
      pinCode: v.pinCode.trim() || null,
      stateCode: v.stateCode,
      contactName: v.contactName.trim() || null,
      contactMobile: v.contactMobile.trim() || null,
      version: showroom?.version ?? null,
    }
    try {
      await onSaved(await (showroom ? updateShowroom(customer.id, showroom.id, input) : addShowroom(customer.id, input)))
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, 'showroom')
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof ShowroomValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={showroom ? 'Edit showroom' : 'Add showroom'}
      description="A shop where we deliver and install."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={form.formState.isSubmitting} onClick={() => void save()}>Save</Button>
        </>
      }
    >
      <form className={styles.stack} onSubmit={(ev) => void save(ev)} noValidate>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field label="Showroom name" required error={e.name?.message}>
          <Input autoFocus autoComplete="off" {...form.register('name')} />
        </Field>
        <Field label="Address line 1" required error={e.addressLine1?.message}>
          <Input autoComplete="off" {...form.register('addressLine1')} />
        </Field>
        <Field label="Address line 2" error={e.addressLine2?.message}>
          <Input autoComplete="off" {...form.register('addressLine2')} />
        </Field>
        <Field label="City" required error={e.city?.message}>
          <Input autoComplete="off" {...form.register('city')} />
        </Field>
        <Field label="PIN code" error={e.pinCode?.message}>
          <Input inputMode="numeric" maxLength={6} {...form.register('pinCode')} />
        </Field>
        <Field label="State" required error={e.stateCode?.message}>
          <Select {...form.register('stateCode')}>
            <option value="">Choose…</option>
            {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Person to meet" error={e.contactName?.message}>
          <Input autoComplete="off" {...form.register('contactName')} />
        </Field>
        <Field label="Their mobile" error={e.contactMobile?.message}>
          <Input type="tel" inputMode="tel" {...form.register('contactMobile')} />
        </Field>
      </form>
    </Dialog>
  )
}
