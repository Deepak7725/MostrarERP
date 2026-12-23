import { Card, CardBody, CardHeader, DataTable, State, type Column } from '../../../shared/ui'
import { makeLook, type Library } from '../scene/look'
import { count } from '../../../shared/lib/count'
import { formatINR } from '../../../shared/lib/format'
import { BASE_SHAPE_NAMES, countBases, type SceneBase } from '../scene/bases'
import { countTrays, padText, type SceneTray } from '../scene/trays'
import { countProps, propName, type CountRow, type Placement } from './props'
import styles from '../SiteDesigns.module.css'

/**
 * The live count of every prop in the design (task D.5, docs/06 §3 step 6): one row per prop and colours, the way the
 * quotation will count them (D.7). Shown on the Props tab and on the design page.
 */
export function PropCount({ placements, library, themeId, bases = [], trays = [] }: { placements: Placement[]; library: Library; themeId: number | null; bases?: SceneBase[]; trays?: SceneTray[] }) {
  const rows = countProps(placements)
  const total = rows.reduce((s, r) => s + r.count, 0)
  const look = makeLook(library, themeId)
  const colourName = (id: number | null, part: 'propBody' | 'propMetal') =>
    (id ? library.colours.find((c) => c.id === id) : look.themeColour(part))?.name ?? 'Plain'
  const columns: Column<CountRow>[] = [
    {
      id: 'prop', header: 'Prop', primary: true,
      cell: (r) => {
        const p = library.props.find((x) => x.id === r.propId)
        return <span><strong>{propName(p)}</strong>{p && <span className={styles.meta}> {p.productCode}</span>}</span>
      },
    },
    { id: 'colours', header: 'Body / metal', value: (r) => `${colourName(r.bodyColourId, 'propBody')} / ${colourName(r.metalColourId, 'propMetal')}` },
    { id: 'count', header: 'Count', align: 'end', mono: true, value: (r) => r.count },
  ]
  return (
    <Card>
      <CardHeader title={`Prop count (${total.toLocaleString('en-IN')})`} />
      <CardBody>
        <DataTable caption="Prop count" columns={columns} data={rows} getRowId={(r) => `${r.propId}-${r.bodyColourId}-${r.metalColourId}`}
          empty={<State title="No props yet" description="Fill units with props on the Props tab." />} />
        {bases.length > 0 && <BaseCount bases={bases} library={library} colourName={(id) => (id ? library.colours.find((c) => c.id === id) : look.themeColour('board'))?.name ?? 'Plain'} />}
        {trays.length > 0 && <TrayCount trays={trays} library={library} colourName={(id, part) => (id ? library.colours.find((c) => c.id === id) : look.themeColour(part))?.name ?? 'Plain'} />}
      </CardBody>
    </Card>
  )
}

type BaseRow = ReturnType<typeof countBases<SceneBase>>[number]

/** Task E.8b: bases counted the way the quotation counts them (same type, size, colour, print and price = one row). */
function BaseCount({ bases, library, colourName }: { bases: SceneBase[]; library: Library; colourName: (id: number | null) => string }) {
  const rows = countBases(bases)
  const columns: Column<BaseRow>[] = [
    {
      id: 'base', header: 'Base', primary: true,
      cell: ({ base: b }) => (
        <span>
          <strong>{library.baseTypes?.find((t) => t.id === b.baseTypeId)?.name ?? 'Base'}</strong>
          <span className={styles.meta}> {BASE_SHAPE_NAMES[b.shape]} {b.widthMm} × {b.shape === 'Round' ? b.widthMm : b.depthMm} × {b.heightMm} mm{b.tiers > 1 ? `, ${count(b.tiers, 'tier')}` : ''}</span>
        </span>
      ),
    },
    { id: 'colour', header: 'Colour', value: ({ base: b }) => colourName(b.colourId) },
    { id: 'price', header: 'Price', align: 'end', mono: true, value: ({ base: b }) => b.rate ? formatINR(b.rate) : null },
    { id: 'count', header: 'Count', align: 'end', mono: true, value: (r) => r.count },
  ]
  return (
    <DataTable caption={`Base count (${bases.length.toLocaleString('en-IN')})`} columns={columns} data={rows} getRowId={(r) => rows.indexOf(r).toString()} />
  )
}

type TrayRow = ReturnType<typeof countTrays<SceneTray>>[number]

/** Task E.9: trays counted the way the quotation counts them (same type, size, pads, colours and price = one row). */
function TrayCount({ trays, library, colourName }: { trays: SceneTray[]; library: Library; colourName: (id: number | null, part: 'board' | 'propBody') => string }) {
  const rows = countTrays(trays)
  const columns: Column<TrayRow>[] = [
    {
      id: 'tray', header: 'Tray', primary: true,
      cell: ({ tray: t }) => (
        <span>
          <strong>{library.trayTypes?.find((x) => x.id === t.trayTypeId)?.name ?? 'Tray'}</strong>
          <span className={styles.meta}> {padText(t)}, {t.widthMm} × {t.depthMm} × {t.heightMm} mm</span>
        </span>
      ),
    },
    { id: 'colours', header: 'Tray / pads', value: ({ tray: t }) => `${colourName(t.colourId, 'board')} / ${colourName(t.padColourId, 'propBody')}` },
    { id: 'price', header: 'Price', align: 'end', mono: true, value: ({ tray: t }) => t.rate ? formatINR(t.rate) : null },
    { id: 'count', header: 'Count', align: 'end', mono: true, value: (r) => r.count },
  ]
  const total = rows.reduce((n, r) => n + r.count, 0)
  const pads = rows.reduce((n, r) => n + r.count * r.tray.rows * r.tray.columns, 0)
  return (
    <DataTable caption={`Tray count (${count(total, 'tray')}, ${count(pads, 'pad')})`} columns={columns} data={rows} getRowId={(r) => rows.indexOf(r).toString()} />
  )
}
