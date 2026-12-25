import { useState } from 'react'
import { useFieldArray, useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { Plus, Trash2 } from 'lucide-react'
import {
  Breadcrumbs, Button, Card, CardBody, CardHeader, Checkbox, Field, Input, LeaveGuard, Notice, PageHeader, SaveBar, Select, Textarea, useToast,
} from '../../shared/ui'
import { LengthField, LengthUnitSelect } from '../../shared/length/LengthField'
import { useFormBase } from '../../shared/hooks/useFormBase'
import { RecordError } from '../../shared/records/RecordError'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { saveProblem } from '../settings/saveProblem'
import {
  createProduct, getProduct, getProductOptions, PRODUCT_OPTIONS_KEY, productKey, PRODUCTS_KEY, updateProduct, type ListOption, type Product, type ProductOptions,
} from './productsApi'
import { formField, newVariant, productSchema, toInput, toValues, type ProductValues } from './productSchema'
import styles from './Catalogue.module.css'

/** Add a product (/products/new) or edit one (/products/:id/edit). Loads the product and the drop-downs first. */
export function ProductFormPage() {
  const { id } = useParams()
  const productId = id ? Number(id) : null
  const { data: options, isLoadingError: optionsFailed, error: optionsError } = useQuery({ queryKey: PRODUCT_OPTIONS_KEY, queryFn: ({ signal }) => getProductOptions(signal) })
  const { data: latest, isLoadingError: productFailed, error: productError } = useQuery({
    queryKey: productKey(productId ?? 0),
    queryFn: ({ signal }) => getProduct(productId!, signal),
    enabled: productId !== null,
  })
  const product = useFormBase(latest, productId)
  if (optionsFailed || productFailed) return <RecordError title="Could not load this product" error={optionsError ?? productError} />
  if (!options || (productId !== null && !product)) return <PageSkeleton />
  return <ProductForm key={product?.version ?? 'new'} product={product ?? null} options={options} />
}

/** The active items, plus the one the product already has even if it was switched off since. */
const choices = <T extends ListOption>(items: T[], current: string | number | null | undefined): T[] =>
  items.filter((i) => i.isActive || String(i.id) === String(current))

function ProductForm({ product, options }: { product: Product | null; options: ProductOptions }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<ProductValues>({ resolver: zodResolver(productSchema), defaultValues: toValues(product) })
  const variants = useFieldArray({ control: form.control, name: 'variants' })
  const e = form.formState.errors
  const dirty = form.formState.isDirty
  const values = useWatch({ control: form.control })
  const hsnList = options.hsnCodes.filter((h) => h.isActive || String(h.id) === values.hsnCodeId)
  const noHsn = options.hsnCodes.filter((h) => h.isActive).length === 0

  async function save(v: ProductValues) {
    setProblem(null)
    try {
      const saved = product ? await updateProduct(product.id, toInput(v, product.version)) : await createProduct(toInput(v, null))
      form.reset(v) // clean, so leaving the page does not warn
      await queryClient.invalidateQueries({ queryKey: PRODUCTS_KEY })
      toast({ tone: 'success', title: product ? 'Product saved' : `Product ${saved.code} added` })
      void navigate(`/products/${saved.id}`)
    } catch (err) {
      const { fields, message } = saveProblem(err, 'product')
      form.setError('root.save', { message }) // not saved: leaving still asks (LeaveGuard)
      for (const [key, text] of Object.entries(fields)) form.setError(formField(key) as keyof ProductValues, { message: text })
      setProblem(message)
    }
  }

  return (
    <>
      <Breadcrumbs
        items={[{ label: 'Products', to: '/products' }, ...(product ? [{ label: product.code, to: `/products/${product.id}` }] : []), { label: product ? 'Edit' : 'Add product' }]}
      />
      <PageHeader title={product ? `Edit ${product.code}` : 'Add product'} description={product ? product.name : 'The product, then its sizes and prices. Photos are added on the next page.'} />
      <form onSubmit={form.handleSubmit(save)} noValidate>
        <LeaveGuard when={dirty && !form.formState.isSubmitSuccessful} />
        <div className={styles.formCards}>
          {problem && <Notice tone="bad">{problem}</Notice>}
          {noHsn && (
            <Notice tone="warn">
              There is no HSN code yet. Add one in <Link className={styles.link} to="/settings/tax">Settings → Tax</Link> first.
            </Notice>
          )}
          <Card>
            <CardHeader title="Product" />
            <CardBody>
              <div className={styles.formGrid}>
                <Field label="Code" required hint="Short and unique, like UVI-N30. Shown in capitals." error={e.code?.message}>
                  <Input autoFocus autoComplete="off" spellCheck={false} {...form.register('code')} />
                </Field>
                <Field label="Name" required error={e.name?.message}>
                  <Input autoComplete="off" placeholder="UVI neck bust" {...form.register('name')} />
                </Field>
                <Field label="Category" required error={e.categoryId?.message}>
                  <Select {...form.register('categoryId')}>
                    <option value="">Choose…</option>
                    {choices(options.categories, values.categoryId).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </Select>
                </Field>
                <Field label="Model" hint="For example UVI Neck. Add models in Settings → Lists." error={e.modelId?.message}>
                  <Select {...form.register('modelId')}>
                    <option value="">None</option>
                    {choices(options.models, values.modelId).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </Select>
                </Field>
                <Field label="Unit" required error={e.unitId?.message}>
                  <Select {...form.register('unitId')}>
                    <option value="">Choose…</option>
                    {choices(options.units, values.unitId).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </Select>
                </Field>
                <Field label="HSN code" required error={e.hsnCodeId?.message}>
                  <Select
                    {...form.register('hsnCodeId', {
                      // The code's usual GST rate is filled in; it can still be changed.
                      onChange: (ev) => {
                        const usual = options.hsnCodes.find((h) => String(h.id) === ev.target.value)?.defaultTaxRateId
                        if (usual) form.setValue('taxRateId', String(usual), { shouldDirty: true, shouldValidate: true })
                      },
                    })}
                  >
                    <option value="">Choose…</option>
                    {hsnList.map((h) => <option key={h.id} value={h.id}>{h.code} · {h.description}</option>)}
                  </Select>
                </Field>
                <Field label="GST rate" required error={e.taxRateId?.message}>
                  <Select {...form.register('taxRateId')}>
                    <option value="">Choose…</option>
                    {choices(options.taxRates, values.taxRateId).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </Select>
                </Field>
                {product && (
                  <div className={styles.full}>
                    <Checkbox label="Active" hint="Switch off a product you no longer sell. It is hidden from lists, never deleted." {...form.register('isActive')} />
                  </div>
                )}
                <Field label="Description" hint="Printed on quotations." className={styles.full} error={e.description?.message}>
                  <Textarea rows={3} {...form.register('description')} />
                </Field>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Finishes and colours" />
            <CardBody>
              <div className={styles.stack}>
                <Choices form={form} name="finishIds" label="Finishes offered" items={options.finishes} empty="No finishes yet. Add them in Settings → Lists." />
                <Choices form={form} name="colourIds" label="Colours offered" items={options.colours} empty="No colours yet. Add them in Settings → Lists." />
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Sizes and prices" />
            <CardBody>
              <div className={styles.sizes}>
                {typeof e.variants?.message === 'string' && <Notice tone="bad">{e.variants.message}</Notice>}
                <LengthUnitSelect />
                {variants.fields.map((row, i) => {
                  const v = e.variants?.[i]
                  return (
                    <fieldset key={row.id} className={styles.size} aria-label={`Size ${i + 1}`}>
                      <Field label="Size name" required className={styles.sizeWide} error={v?.label?.message}>
                        <Input autoComplete="off" placeholder="Standard or H 30 cm" {...form.register(`variants.${i}.label`)} />
                      </Field>
                      <Field label="Sale price (₹)" required error={v?.salePrice?.message}>
                        <Input inputMode="decimal" {...form.register(`variants.${i}.salePrice`)} />
                      </Field>
                      {options.canSeeCost && (
                        <Field label="Cost price (₹)" error={v?.costPrice?.message}>
                          <Input inputMode="decimal" {...form.register(`variants.${i}.costPrice`)} />
                        </Field>
                      )}
                      <LengthField form={form} name={`variants.${i}.length`} label="Length" asText error={v?.length?.message} />
                      <LengthField form={form} name={`variants.${i}.width`} label="Width" asText error={v?.width?.message} />
                      <LengthField form={form} name={`variants.${i}.height`} label="Height" asText error={v?.height?.message} />
                      <div className={styles.sizeFoot}>
                        <Checkbox label="On" hint="Off sizes are not offered on new quotations." {...form.register(`variants.${i}.isActive`)} />
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Trash2 />}
                          disabled={variants.fields.length === 1}
                          onClick={() => variants.remove(i)}
                          aria-label={`Remove size ${i + 1}`}
                        >
                          Remove
                        </Button>
                      </div>
                    </fieldset>
                  )
                })}
                <div>
                  <Button variant="secondary" icon={<Plus />} onClick={() => variants.append(newVariant())}>Add a size</Button>
                </div>
              </div>
            </CardBody>
          </Card>
        </div>
        <SaveBar
          dirty={dirty}
          saving={form.formState.isSubmitting}
          saveLabel={product ? 'Save' : 'Add product'}
          onCancel={() => void navigate(product ? `/products/${product.id}` : '/products')}
        />
      </form>
    </>
  )
}

/** A row of tick boxes for a many-of-many choice (finishes, colours). */
function Choices({
  form, name, label, items, empty,
}: {
  form: UseFormReturn<ProductValues>
  name: 'finishIds' | 'colourIds'
  label: string
  items: ListOption[]
  empty: string
}) {
  const picked = useWatch({ control: form.control, name })
  const shown = choices(items, null).concat(items.filter((i) => !i.isActive && picked.includes(String(i.id))))
  const toggle = (id: string, on: boolean) =>
    form.setValue(name, on ? [...picked, id] : picked.filter((x) => x !== id), { shouldDirty: true })
  return (
    <div className={styles.group} role="group" aria-label={label}>
      <span className={styles.groupLabel}>{label}</span>
      {shown.length === 0 ? (
        <span className={styles.meta}>{empty}</span>
      ) : (
        <div className={styles.checkGrid}>
          {shown.map((i) => (
            <Checkbox key={i.id} label={i.name} checked={picked.includes(String(i.id))} onChange={(ev) => toggle(String(i.id), ev.target.checked)} />
          ))}
        </div>
      )}
    </div>
  )
}
