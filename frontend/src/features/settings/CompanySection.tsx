import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImageUp, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { Badge, Button, Card, CardBody, CardHeader, Dialog, Field, Input, Notice, Select, Skeleton, State, useToast } from '../../shared/ui'
import { ApiError } from '../../shared/api/http'
import { INDIAN_STATES } from '../../shared/lib/india'
import { usePermission, SCREENS } from '../auth/permissions'
import {
  addBankAccount, BANKS_KEY, blankToNull, COMPANY_KEY, getBankAccounts, getCompany, imageUrl, removeBankAccount, removeImage,
  saveCompany, setPrintDefault, updateBankAccount, uploadImage,
  type BankAccount, type CompanyProfile, type ImageKind,
} from './settingsApi'
import { bankSchema, companySchema, type BankValues, type CompanyValues } from './schemas'
import styles from './Settings.module.css'

const toValues = (c: CompanyProfile): CompanyValues => ({
  name: c.name,
  legalName: c.legalName ?? '',
  stateCode: c.stateCode,
  gstin: c.gstin ?? '',
  pan: c.pan ?? '',
  line1: c.address.line1 ?? '',
  line2: c.address.line2 ?? '',
  city: c.address.city ?? '',
  pinCode: c.address.pinCode ?? '',
  phone: c.phone ?? '',
  email: c.email ?? '',
  website: c.website ?? '',
})

/** Server field names ("address.pinCode") → form field names ("pinCode"). */
const formField = (key: string) => key.replace(/^address\./, '')

/** Settings → Company (task 0.7, spec §2.1): profile, logo and signature, bank accounts. */
export function CompanySection() {
  const { data: company, isError, refetch } = useQuery({ queryKey: COMPANY_KEY, queryFn: ({ signal }) => getCompany(signal) })
  const canEdit = usePermission(SCREENS.settingsCompany, 'edit')

  if (isError)
    return (
      <Card>
        <State kind="error" title="Could not load the company" description="Check that the server is running." action={<Button onClick={() => void refetch()}>Try again</Button>} />
      </Card>
    )
  if (!company)
    return (
      <Card>
        <CardBody>
          <Skeleton height="16rem" />
        </CardBody>
      </Card>
    )

  return (
    <>
      <ProfileForm company={company} canEdit={canEdit} />
      <ImagesCard company={company} canEdit={canEdit} />
      <BankAccountsCard canEdit={canEdit} />
    </>
  )
}

function ProfileForm({ company, canEdit }: { company: CompanyProfile; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<CompanyValues>({ resolver: zodResolver(companySchema), defaultValues: toValues(company) })
  const e = form.formState.errors

  // A newer copy from the server (for example after saving) becomes the new starting point.
  useEffect(() => form.reset(toValues(company)), [company, form])

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      const saved = await saveCompany({
        name: v.name.trim(),
        legalName: blankToNull(v.legalName),
        stateCode: v.stateCode,
        gstin: blankToNull(v.gstin)?.toUpperCase() ?? null,
        pan: blankToNull(v.pan)?.toUpperCase() ?? null,
        address: { line1: blankToNull(v.line1), line2: blankToNull(v.line2), city: blankToNull(v.city), pinCode: blankToNull(v.pinCode) },
        phone: blankToNull(v.phone),
        email: blankToNull(v.email),
        website: blankToNull(v.website),
        version: company.version,
      })
      queryClient.setQueryData(COMPANY_KEY, saved)
      toast({ tone: 'success', title: 'Company saved' })
    } catch (err) {
      const error = err instanceof ApiError ? err : new ApiError(0, { detail: 'Something went wrong. Try again.' })
      for (const [key, message] of Object.entries(error.fieldErrors)) form.setError(formField(key) as keyof CompanyValues, { message })
      if (Object.keys(error.fieldErrors).length === 0) setProblem(error.status === 409 ? 'Someone else changed the company while you were editing. Reload the page and try again.' : error.message)
    }
  })

  return (
    <form onSubmit={submit} noValidate>
      <fieldset disabled={!canEdit} className={styles.fieldset}>
        <Card>
          <CardHeader title="Company" description="Printed on quotations, invoices and job cards." />
          <CardBody>
            <div className={styles.grid}>
              <Field label="Company name" required error={e.name?.message}>
                <Input {...form.register('name')} />
              </Field>
              <Field label="Legal name" hint="Only if it differs, like Mostrar Pack Private Limited." error={e.legalName?.message}>
                <Input {...form.register('legalName')} />
              </Field>
              <Field label="State" required hint="Decides CGST + SGST or IGST on invoices." error={e.stateCode?.message}>
                <Select {...form.register('stateCode')}>
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="GSTIN" error={e.gstin?.message}>
                <Input className="mono" autoCapitalize="characters" spellCheck={false} {...form.register('gstin')} />
              </Field>
              <Field label="PAN" error={e.pan?.message}>
                <Input className="mono" autoCapitalize="characters" spellCheck={false} {...form.register('pan')} />
              </Field>
              <Field label="Phone" error={e.phone?.message}>
                <Input type="tel" {...form.register('phone')} />
              </Field>
              <Field label="Email" error={e.email?.message}>
                <Input type="email" {...form.register('email')} />
              </Field>
              <Field label="Website" error={e.website?.message}>
                <Input type="url" placeholder="https://www.mostrarpack.com" {...form.register('website')} />
              </Field>
              <Field label="Address line 1" className={styles.wide} error={e.line1?.message}>
                <Input {...form.register('line1')} />
              </Field>
              <Field label="Address line 2" className={styles.wide} error={e.line2?.message}>
                <Input {...form.register('line2')} />
              </Field>
              <Field label="City" error={e.city?.message}>
                <Input {...form.register('city')} />
              </Field>
              <Field label="PIN code" error={e.pinCode?.message}>
                <Input inputMode="numeric" maxLength={6} {...form.register('pinCode')} />
              </Field>
            </div>
          </CardBody>
        </Card>
      </fieldset>
      {problem && <Notice tone="bad">{problem}</Notice>}
      {canEdit && (
        <div className={styles.formActions}>
          <Button type="submit" variant="primary" disabled={!form.formState.isDirty} loading={form.formState.isSubmitting}>
            Save company
          </Button>
        </div>
      )}
    </form>
  )
}

const IMAGE_TYPES = ['image/png', 'image/jpeg']
const MAX_BYTES = 1024 * 1024

function ImagesCard({ company, canEdit }: { company: CompanyProfile; canEdit: boolean }) {
  return (
    <Card>
      <CardHeader title="Logo and signature" description="PNG or JPG, up to 1 MB. PNG keeps a see-through background." />
      <CardBody>
        <div className={styles.images}>
          <ImageBox kind="logo" label="Logo" info={company.logo} canEdit={canEdit} />
          <ImageBox kind="signature" label="Signature for prints" info={company.signature} canEdit={canEdit} />
        </div>
      </CardBody>
    </Card>
  )
}

function ImageBox({ kind, label, info, canEdit }: { kind: ImageKind; label: string; info: CompanyProfile['logo']; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (file: File | null) => (file ? uploadImage(kind, file) : removeImage(kind)),
    onSuccess: (profile) => {
      queryClient.setQueryData(COMPANY_KEY, profile)
      setError(null)
    },
    onError: (err) => setError(err instanceof ApiError ? (Object.values(err.fieldErrors)[0] ?? err.message) : 'Could not save the image.'),
  })

  const choose = (file: File | undefined) => {
    if (!file) return
    if (!IMAGE_TYPES.includes(file.type)) return setError('Choose a PNG or JPG image.')
    if (file.size > MAX_BYTES) return setError('The image is larger than 1 MB. Choose a smaller one.')
    save.mutate(file)
  }

  return (
    <div className={styles.imageBox}>
      <p className={styles.label}>{label}</p>
      <div className={styles.preview}>{info ? <img src={imageUrl(kind, info)} alt={label} /> : 'None yet'}</div>
      {info && (
        <p className={styles.meta}>
          {info.fileName} · {Math.max(1, Math.round(info.sizeBytes / 1024))} KB
        </p>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {canEdit && (
        <div className={styles.row}>
          <input ref={input} type="file" accept="image/png,image/jpeg" className={styles.hiddenInput} onChange={(ev) => { choose(ev.target.files?.[0]); ev.target.value = '' }} />
          <Button size="sm" icon={<ImageUp />} loading={save.isPending} onClick={() => input.current?.click()}>
            {info ? 'Replace' : 'Upload'}
          </Button>
          {info && (
            <Button size="sm" variant="ghost" icon={<Trash2 />} disabled={save.isPending} onClick={() => save.mutate(null)}>
              Remove
            </Button>
          )}
        </div>
      )}
      {!canEdit && !info && <span className={styles.meta}>Only people who may edit company settings can upload.</span>}
    </div>
  )
}

function BankAccountsCard({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { data: accounts } = useQuery({ queryKey: BANKS_KEY, queryFn: ({ signal }) => getBankAccounts(signal) })
  const [editing, setEditing] = useState<BankAccount | 'new' | null>(null)
  const refresh = () => void queryClient.invalidateQueries({ queryKey: BANKS_KEY })
  const mark = useMutation({ mutationFn: setPrintDefault, onSuccess: (list) => queryClient.setQueryData(BANKS_KEY, list) })
  const remove = useMutation({
    mutationFn: removeBankAccount,
    onSuccess: () => {
      refresh()
      toast({ tone: 'success', title: 'Bank account removed' })
    },
  })

  return (
    <Card>
      <CardHeader
        title="Bank accounts"
        description="The account marked 'Printed' appears on invoices and quotations."
        actions={canEdit && <Button size="sm" icon={<Plus />} onClick={() => setEditing('new')}>Add account</Button>}
      />
      <CardBody>
        {!accounts ? (
          <Skeleton height="4rem" />
        ) : accounts.length === 0 ? (
          <State title="No bank accounts yet" description="Add the account customers should pay into." />
        ) : (
          <ul className={styles.list}>
            {accounts.map((a) => (
              <li key={a.id} className={styles.listItem}>
                <div className={styles.spread}>
                  <strong>{a.bankName}</strong>
                  {a.isPrintDefault && <Badge variant="gold">Printed on documents</Badge>}
                </div>
                <span className={styles.meta}>
                  <span className="mono">A/c {a.accountNumber}</span> · IFSC <span className="mono">{a.ifsc}</span>
                  {a.branchName ? ` · ${a.branchName}` : ''}
                  {a.upiId ? ` · UPI ${a.upiId}` : ''}
                </span>
                {canEdit && (
                  <div className={styles.row}>
                    <Button size="sm" variant="ghost" icon={<Pencil />} onClick={() => setEditing(a)}>Edit</Button>
                    {!a.isPrintDefault && (
                      <Button size="sm" variant="ghost" icon={<Star />} loading={mark.isPending && mark.variables === a.id} onClick={() => mark.mutate(a.id)}>
                        Print this one
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" icon={<Trash2 />} loading={remove.isPending && remove.variables === a.id} onClick={() => remove.mutate(a.id)}>
                      Remove
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
      {editing && <BankDialog account={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </Card>
  )
}

function BankDialog({ account, onClose, onSaved }: { account: BankAccount | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<BankValues>({
    resolver: zodResolver(bankSchema),
    defaultValues: {
      bankName: account?.bankName ?? '',
      accountNumber: account?.accountNumber ?? '',
      ifsc: account?.ifsc ?? '',
      branchName: account?.branchName ?? '',
      upiId: account?.upiId ?? '',
    },
  })
  const e = form.formState.errors

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    const input = {
      bankName: v.bankName.trim(),
      accountNumber: v.accountNumber.trim(),
      ifsc: v.ifsc.trim().toUpperCase(),
      branchName: blankToNull(v.branchName),
      upiId: blankToNull(v.upiId),
      version: account?.version ?? null,
    }
    try {
      await (account ? updateBankAccount(account.id, input) : addBankAccount(input))
      toast({ tone: 'success', title: account ? 'Bank account saved' : 'Bank account added' })
      onSaved()
      onClose()
    } catch (err) {
      const error = err instanceof ApiError ? err : new ApiError(0, { detail: 'Something went wrong. Try again.' })
      for (const [key, message] of Object.entries(error.fieldErrors)) form.setError(key as keyof BankValues, { message })
      if (Object.keys(error.fieldErrors).length === 0) setProblem(error.message)
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={account ? 'Edit bank account' : 'Add bank account'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={form.formState.isSubmitting} onClick={() => void submit()}>
            Save
          </Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className={styles.dialogForm}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field label="Bank" required error={e.bankName?.message}>
          <Input autoFocus placeholder="HDFC Bank" {...form.register('bankName')} />
        </Field>
        <Field label="Branch" error={e.branchName?.message}>
          <Input placeholder="Coimbatore" {...form.register('branchName')} />
        </Field>
        <Field label="Account number" required error={e.accountNumber?.message}>
          <Input className="mono" inputMode="numeric" {...form.register('accountNumber')} />
        </Field>
        <Field label="IFSC" required error={e.ifsc?.message}>
          <Input className="mono" autoCapitalize="characters" {...form.register('ifsc')} />
        </Field>
        <Field label="UPI ID" hint="Printed as a QR code on invoices later." className={styles.wide} error={e.upiId?.message}>
          <Input placeholder="mostrarpack@hdfcbank" {...form.register('upiId')} />
        </Field>
      </form>
    </Dialog>
  )
}
