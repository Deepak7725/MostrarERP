import styles from './BarChart.module.css'
import { axisSteps } from './axisSteps'

export interface BarPoint {
  label: string
  value: number
}

/**
 * Design system §5.5 chart card body: a bar chart in the theme (`--accent` bars, the last bar `--gold`, `--line` gridlines, mono axis
 * labels), drawn with plain elements. Pointing at a bar shows its value. Screen readers get the values as a list. A value below zero has no bar.
 */
export function BarChart({ data, format, label, height = 240 }: { data: BarPoint[]; format: (value: number) => string; label: string; height?: number }) {
  const steps = axisSteps(Math.max(0, ...data.map((d) => d.value)))
  const top = steps.at(-1) || 1
  const share = (value: number) => `${(Math.max(0, value) / top) * 100}%`
  return (
    <figure className={styles.chart} aria-label={label}>
      <div aria-hidden="true" className={styles.plot} style={{ height }}>
        {steps.map((s) => (
          <span key={s} className={styles.line} style={{ bottom: share(s) }}>
            <span className={styles.step}>{format(s)}</span>
          </span>
        ))}
        <div className={styles.slots}>
          {data.map((d) => (
            <div key={d.label} className={styles.slot}>
              <span className={styles.bar} style={{ height: share(d.value) }} />
              <span className={styles.name}>{d.label}</span>
              <span className={styles.tip}>{d.label}<br />{format(d.value)}</span>
            </div>
          ))}
        </div>
      </div>
      <ul className="sr-only">
        {data.map((d) => (
          <li key={d.label}>{`${d.label}: ${format(d.value)}`}</li>
        ))}
      </ul>
    </figure>
  )
}
