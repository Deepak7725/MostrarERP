/** The round numbers on a chart's axis, from 0 to at or just above `max`: 410000 → 0, 200000, 400000, 600000. At most 5 of them. */
export function axisSteps(max: number): number[] {
  if (!(max > 0)) return [0]
  const power = 10 ** Math.floor(Math.log10(max / 4))
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((s) => s * 4 >= max) ?? 10 * power
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}
