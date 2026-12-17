import { useState } from 'react'
import { Controller, type FieldPath, type FieldValues, type UseFormReturn } from 'react-hook-form'
import { Field, Input, NumberInput, Select } from '../ui'
import { LENGTH_UNITS, mmToUnit, setLengthUnit, unitToMm, useLengthUnit, type LengthUnit } from './lengthUnit'

/**
 * A size box in the chosen unit. The value in and out is whole mm (null = blank); what the person types is kept as typed
 * until they leave the box, so "12." or "0.5" is not rewritten under their fingers.
 */
export function LengthInput({ valueMm, onChangeMm, unit, ...rest }: {
  valueMm: number | null
  onChangeMm: (mm: number | null) => void
  unit: LengthUnit
} & Omit<React.ComponentProps<typeof NumberInput>, 'value' | 'onChange'>) {
  const [typed, setDraft] = useState<{ text: string; unit: LengthUnit } | null>(null)
  const draft = typed && typed.unit === unit ? typed.text : null // a draft typed in another unit is stale
  const shown = typeof valueMm === 'number' && Number.isFinite(valueMm) ? mmToUnit(valueMm, unit) : ''
  return (
    <NumberInput
      {...rest}
      value={draft ?? shown}
      onChange={(e) => {
        setDraft({ text: e.target.value, unit })
        onChangeMm(unitToMm(e.target.value, unit))
      }}
      onBlur={(e) => {
        setDraft(null)
        rest.onBlur?.(e)
      }}
    />
  )
}

/** A labelled size field of the shop design form: the label gets the chosen unit, e.g. "Length (cm)". */
export function LengthField<T extends FieldValues>({ form, name, label, hint, error, asText = false, readOnly }: {
  form: UseFormReturn<T>
  name: FieldPath<T>
  label: string
  hint?: string
  error?: string
  /** The form keeps this size as text (whole mm, "" = blank) instead of a number. */
  asText?: boolean
  readOnly?: boolean
}) {
  const unit = useLengthUnit()
  return (
    <Field label={`${label} (${unit})`} hint={hint} error={error}>
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => {
          const v = field.value as unknown
          const mm = v === '' || v === null || v === undefined ? null : Number(v)
          return <LengthInput unit={unit} valueMm={mm} onChangeMm={(mm) => field.onChange(asText ? (mm === null ? '' : String(mm)) : mm)} onBlur={field.onBlur} name={field.name} ref={field.ref} readOnly={readOnly} />
        }}
      />
    </Field>
  )
}

/** "Show sizes in" drop-down. One choice for the whole Site designer, kept in this browser. */
export function LengthUnitSelect() {
  const unit = useLengthUnit()
  return (
    <Field label="Show sizes in">
      <Select value={unit} onChange={(e) => setLengthUnit(e.target.value as LengthUnit)}>
        {LENGTH_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
      </Select>
    </Field>
  )
}

/** Shelf heights: a comma list in the form (mm, as saved), typed and shown in the chosen unit. */
export function ShelfField<T extends FieldValues>({ form, name, error, label = 'Shelf heights' }: { form: UseFormReturn<T>; name: FieldPath<T>; error?: string; label?: string }) {
  const unit = useLengthUnit()
  const [typed, setDraft] = useState<{ text: string; unit: LengthUnit } | null>(null)
  const draft = typed && typed.unit === unit ? typed.text : null
  return (
    <Field label={label} hint={`For example ${mmToUnit(400, unit)}, ${mmToUnit(800, unit)}`} error={error}>
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => {
          const stored = String(field.value ?? '')
          const shown = stored.split(/[,\s]+/).filter(Boolean).map((t) => (Number.isFinite(Number(t)) ? mmToUnit(Number(t), unit) : t)).join(', ')
          return (
            <Input
              inputMode="decimal"
              name={field.name}
              ref={field.ref}
              value={draft ?? shown}
              onChange={(e) => {
                setDraft({ text: e.target.value, unit })
                // a part that is not a number is kept as "x" so the form's own check refuses it
                field.onChange(e.target.value.split(/[,\s]+/).filter(Boolean).map((t) => unitToMm(t, unit)).map((n) => (n === null || Number.isNaN(n) ? 'x' : n)).join(', '))
              }}
              onBlur={() => {
                setDraft(null)
                field.onBlur()
              }}
            />
          )
        }}
      />
    </Field>
  )
}
