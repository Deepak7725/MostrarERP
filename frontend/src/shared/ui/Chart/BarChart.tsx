import { Bar, BarChart as RechartsBarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import styles from './BarChart.module.css'

export interface BarPoint {
  label: string
  value: number
}

/**
 * Design system §5.5 chart card body: a Recharts bar chart in the theme (`--accent` bars, the last bar `--gold`, `--line`
 * gridlines, mono axis labels). Screen readers get the values as a list.
 */
export function BarChart({ data, format, label, height = 240 }: { data: BarPoint[]; format: (value: number) => string; label: string; height?: number }) {
  return (
    <figure className={styles.chart} aria-label={label}>
      <div aria-hidden="true" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <RechartsBarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--line)' }} tick={{ className: styles.tick }} />
            <YAxis width={56} tickLine={false} axisLine={false} tick={{ className: styles.tick }} tickFormatter={(v: number) => format(v)} />
            <Tooltip cursor={{ fill: 'var(--sunken)' }} formatter={(v) => format(Number(v))} wrapperClassName={styles.tooltip} contentStyle={{ background: 'var(--surface-raised)', border: '1px solid var(--line)', borderRadius: 'var(--radius-md)' }} />
            <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={48} shape={(props: { index?: number; x?: number; y?: number; width?: number; height?: number }) => (
              <rect x={props.x} y={props.y} width={props.width} height={Math.max(0, props.height ?? 0)} rx={4} fill={props.index === data.length - 1 ? 'var(--gold)' : 'var(--accent)'} />
            )} />
          </RechartsBarChart>
        </ResponsiveContainer>
      </div>
      <ul className="sr-only">
        {data.map((d) => (
          <li key={d.label}>{`${d.label}: ${format(d.value)}`}</li>
        ))}
      </ul>
    </figure>
  )
}
