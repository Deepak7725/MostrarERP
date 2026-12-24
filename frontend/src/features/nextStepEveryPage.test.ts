import { expect, it } from 'vitest'

const files = import.meta.glob<string>('./*/*Page.tsx', { query: '?raw', import: 'default', eager: true })
/** Lists, not work: nothing is ever "next" on them (owner, task G.6). */
const MASTERS = ['./catalogue/ProductPage.tsx', './purchase/SupplierPage.tsx']

it('every record page has the next-step line (task G.6)', () => {
  const records = Object.entries(files).filter(([path, code]) => code.includes('Number(useParams().id)') && !path.endsWith('FormPage.tsx') && !MASTERS.includes(path))
  expect(records.length).toBeGreaterThanOrEqual(16)
  expect(records.filter(([, code]) => !/<(Order)?NextStep\b/.test(code)).map(([path]) => path)).toEqual([])
})
