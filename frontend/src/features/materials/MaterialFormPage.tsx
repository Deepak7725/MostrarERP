import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import {
  Breadcrumbs, Card, CardBody, CardHeader, Checkbox, Field, Input, LeaveGuard, Notice, PageHeader, SaveBar, Select, useToast,
} from '../../shared/ui'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import type { ListOption } from '../catalogue/productsApi'
import { todayIst } from '../crm/leadsApi'
import { saveProblem } from '../settings/saveProblem'
import {
  createMaterial, getMaterial, getMaterialOptions, MATERIAL_OPTIONS_KEY, materialKey, MATERIALS_KEY, updateMaterial, type Material, type MaterialOptions,
} from './materialsApi'
import { materialSchema, toInput, toValues, type MaterialValues } from './materialSchema'
import styles from '../../shared/ui/page.module.css'
import { RecordError } from '../../shared/records/RecordError'

/** Add a material (/materials/new) or edit one (/materials/:id/edit), with its opening stock. */
export function MaterialFormPage() {
  const { id } = useParams()
  const materialId = id ? Number(id) : null
  const { data: options, isLoadingError: optionsFailed, error: optionsError } = useQuery({ queryKey: MATERIAL_OPTIONS_KEY, queryFn: ({ signal }) => getMaterialOptions(signal) })
  const { data: latest, isLoadingError: failed, error } = useQuery({
    queryKey: materialKey(materialId ?? 0),
    queryFn: ({ signal }) => getMaterial(materialId!, signal),
    enabled: materialId !== null,
  })
  const material = useFormBase(latest, materialId)
  if (optionsFailed || failed) return <RecordError title="Could not load this material" error={optionsError ?? error} />
  if (!options || (materialId !== null && !material)) return <PageSkeleton />
  return <MaterialForm key={material?.version ?? 'new'} material={material ?? null} options={options} />
}

/** The active items, plus the one the material already has even if it was switched off since. */
const choices = <T extends ListOption>(items: T[], current: string): T[] => items.filter((i) => i.isActive || String(i.id) === current)

function MaterialForm({ material, options }: { material: Material | null; options: MaterialOptions }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const today = todayIst()
  const form = useForm<MaterialValues>({ resolver: zodResolver(materialSchema), defaultValues: toValues(material, today) })
  const e = form.formState.errors
  const dirty = form.formState.isDirty
  const values = useWatch({ control: form.control })
  const hasLines = material !== null && !material.canChangeOpening
  const unitLocked = material !== null && (material.openingDate !== null || hasLines)
  const unitName = options.units.find((u) => String(u.id) === values.unitId)?.name ?? 'unit'
  // The opening boxes need See cost (the rate is a cost) and only while the opening is the whole ledger.
  const showOpening = options.canSeeCost && !hasLines

  async function save(v: MaterialValues) {
    setProblem(null)
    try {
      const input = toInput(v, material?.version ?? null)
      const saved = material ? await updateMaterial(material.id, input) : await createMaterial(input)
      form.reset(v)
      await queryClient.invalidateQueries({ queryKey: MATERIALS_KEY })
      toast({ tone: 'success', title: material ? 'Material saved' : `Material ${saved.code} added` })
      void navigate(`/materials/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'material')
      form.setError('root.save', { message }) // not saved: leaving still asks (LeaveGuard)
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof MaterialValues, { message: text })
      setProblem(message)
    }
  }

  return (
    <>
      <Breadcrumbs
        items={[{ label: 'Materials', to: '/materials' }, ...(material ? [{ label: material.code, to: `/materials/${material.id}` }] : []), { label: material ? 'Edit' : 'Add material' }]}
      />
      <PageHeader title={material ? `Edit ${material.code}` : 'Add material'} description={material ? material.name : 'The material and the stock you have today.'} />
      <form onSubmit={form.handleSubmit(save)} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <Card>
            <CardHeader title="Material" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Code" required hint="Short and unique, like MDF-18. Shown in capitals." error={e.code?.message}>
                  <Input autoFocus autoComplete="off" spellCheck={false} {...form.register('code')} />
                </Field>
                <Field label="Name" required error={e.name?.message}>
                  <Input autoComplete="off" placeholder="MDF board 18 mm" {...form.register('name')} />
                </Field>
                <Field label="Category" required hint="Add categories in Settings → Lists." error={e.categoryId?.message}>
                  <Select {...form.register('categoryId')}>
                    <option value="">Choose…</option>
                    {choices(options.categories, values.categoryId ?? '').map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </Select>
                </Field>
                <Field label="Unit" required hint={unitLocked ? 'Fixed once stock is recorded.' : 'Bought, stocked and issued in this unit.'} error={e.unitId?.message}>
                  {unitLocked ? (
                    // Not registered, so the saved unit stays in the form values (a disabled field would be left out).
                    <Input readOnly value={material.unit} />
                  ) : (
                    <Select {...form.register('unitId')}>
                      <option value="">Choose…</option>
                      {choices(options.units, values.unitId ?? '').map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label="Minimum stock" hint="Shown as Low at or below this. Empty = never low." error={e.minimumStock?.message}>
                  <Input inputMode="decimal" {...form.register('minimumStock')} />
                </Field>
                <Field label="Reorder qty" hint="How much to buy when it runs low." error={e.reorderQuantity?.message}>
                  <Input inputMode="decimal" {...form.register('reorderQuantity')} />
                </Field>
                <Field label="HSN code" error={e.hsnCodeId?.message}>
                  <Select
                    {...form.register('hsnCodeId', {
                      onChange: (ev) => {
                        const usual = options.hsnCodes.find((h) => String(h.id) === ev.target.value)?.defaultTaxRateId
                        if (usual) form.setValue('taxRateId', String(usual), { shouldDirty: true })
                      },
                    })}
                  >
                    <option value="">None</option>
                    {options.hsnCodes.filter((h) => h.isActive || String(h.id) === values.hsnCodeId).map((h) => <option key={h.id} value={h.id}>{h.code} · {h.description}</option>)}
                  </Select>
                </Field>
                <Field label="GST rate" error={e.taxRateId?.message}>
                  <Select {...form.register('taxRateId')}>
                    <option value="">None</option>
                    {choices(options.taxRates, values.taxRateId ?? '').map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </Select>
                </Field>
                {material && (
                  <div className={styles.full}>
                    <Checkbox label="Active" hint="Switch off a material you no longer use. It is hidden from lists, never deleted." {...form.register('isActive')} />
                  </div>
                )}
              </div>
            </CardBody>
          </Card>

          {showOpening ? (
            <Card>
              <CardHeader title="Opening stock" />
              <CardBody>
                <div className={styles.formGrid}>
                  <Field label={`Quantity (${unitName})`} hint="What is in the store today. Leave empty if none." error={e.openingQuantity?.message}>
                    <Input inputMode="decimal" {...form.register('openingQuantity')} />
                  </Field>
                  <Field label={`Rate (₹ per ${unitName})`} required={values.openingQuantity !== ''} hint="Starts the average cost." error={e.openingRate?.message}>
                    <Input inputMode="decimal" {...form.register('openingRate')} />
                  </Field>
                  <Field label="As on" required={values.openingQuantity !== ''} error={e.openingDate?.message}>
                    <Input type="date" max={today} {...form.register('openingDate')} />
                  </Field>
                </div>
              </CardBody>
            </Card>
          ) : (
            hasLines && <Notice tone="info">The opening stock is fixed now that the ledger has other lines. Correct stock with an adjustment.</Notice>
          )}
        </div>
        <SaveBar
          dirty={dirty}
          saving={form.formState.isSubmitting}
          saveLabel={material ? 'Save' : 'Add material'}
          onCancel={() => void navigate(material ? `/materials/${material.id}` : '/materials')}
        />
      </form>
    </>
  )
}
