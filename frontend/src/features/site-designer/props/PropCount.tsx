import { Card, CardBody, CardHeader, DataTable, State, type Column } from '../../../shared/ui'
import { makeLook, type Library } from '../scene/look'
import { countProps, propName, type CountRow, type Placement } from './props'
import styles from '../SiteDesigns.module.css'

/**
 * The live count of every prop in the design (task D.5, docs/06 §3 step 6): one row per prop and colours, the way the
 * quotation will count them (D.7). Shown on the Props tab and on the design page.
 */
export function PropCount({ placements, library, themeId }: { placements: Placement[]; library: Library; themeId: number | null }) {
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
      </CardBody>
    </Card>
  )
}
