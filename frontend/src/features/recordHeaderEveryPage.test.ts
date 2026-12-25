import { expect, it } from 'vitest'

const files = import.meta.glob<string>('./*/*Page.tsx', { query: '?raw', import: 'default', eager: true })

it('every record page has the shared heading, once (task H.8)', () => {
  const records = Object.entries(files).filter(([path, code]) => code.includes('Number(useParams().id)') && !path.endsWith('FormPage.tsx'))
  expect(records.length).toBeGreaterThanOrEqual(18)
  expect(records.filter(([, code]) => code.match(/<RecordHeader\b/g)?.length !== 1 || /<(PageHeader|h1)\b/.test(code)).map(([path]) => path)).toEqual([])
})
