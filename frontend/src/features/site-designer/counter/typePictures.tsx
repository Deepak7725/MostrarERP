import type { ReactNode } from 'react'
import type { TopShape } from '../siteDesignsApi'
import type { CounterKind } from './types'
import styles from './Counter.module.css'

// What a person can start from (task K.2a), drawn as in the sketch agreed with Mostrar: with jewellery in it, so it is known at a glance.

const Bust = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path className={styles.bust} d="M-3 -21 C-3 -15 -10 -15 -10.5 -10 C-10.5 -5 -5 -4 -4 0 H4 C5 -4 10.5 -5 10.5 -10 C10 -15 3 -15 3 -21 Z" />
    <path className={styles.chain} d="M-4 -15 Q0 -5 4 -15" />
    <circle className={styles.stone} cx="0" cy="-8.6" r="1.6" />
  </g>
)
const RingTray = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <rect className={styles.bust} x="-9" y="-3.5" width="18" height="3.5" rx="0.6" />
    {[-6, -2, 2, 6].map((cx) => <circle key={cx} className={styles.chain} cx={cx} cy="-4.6" r="1.7" />)}
  </g>
)

/** Shelves behind glass, on doors. */
function WallCounterPicture() {
  return (
    <svg viewBox="0 0 160 130" aria-hidden="true">
      <path className={styles.woodSide} d="M112 12 L124 6 V118 L112 126 Z" />
      <path className={styles.wood} d="M46 12 L58 6 H124 L112 12 Z" />
      <rect className={styles.wood} x="46" y="12" width="66" height="114" />
      {[17, 41, 65].map((y, i) => (
        <g key={y}>
          <rect className={styles.inside} x="50" y={y} width="58" height="22" />
          <rect className={styles.glow} x="50" y={y} width="58" height="2.5" />
          {i < 2 ? [61, 79, 97].map((x) => <Bust key={x} x={x} y={y + 22} s={0.72} />) : <><Bust x={79} y={y + 22} s={0.82} /><RingTray x={61} y={y + 22} /><RingTray x={97} y={y + 22} /></>}
        </g>
      ))}
      <path className={styles.chain} d="M68 92 V124 M90 92 V124 M64 104 V110 M72 104 V110 M94 104 V110" />
    </svg>
  )
}

/** A low glass top on a cabinet, with ring trays under it. */
function FrontCounterPicture() {
  return (
    <svg viewBox="0 0 160 130" aria-hidden="true">
      <path className={styles.woodSide} d="M128 50 L144 38 V112 L128 126 Z" />
      <path className={styles.inside} d="M16 50 L32 38 H144 L128 50 Z" />
      <rect className={styles.wood} x="16" y="50" width="112" height="76" />
      <path className={styles.chain} d="M53 56 V122 M91 56 V122 M49 85 V92 M57 85 V92 M95 85 V92" />
      {[38, 62, 86, 110].map((x) => <RingTray key={x} x={x} y={48} />)}
      <path className={styles.pane} d="M16 50 V37 L32 27 H144 V38 L128 50 Z" />
      <path className={styles.paneEdge} d="M16 37 H128 V50 M128 37 L144 27" />
    </svg>
  )
}

/** Rows of busts on a board with rails, over its flat part. */
function DikkoPicture() {
  return (
    <svg viewBox="0 0 160 130" aria-hidden="true">
      <rect className={styles.wood} x="40" y="6" width="80" height="120" />
      <rect className={styles.inside} x="45" y="11" width="70" height="76" />
      {[16, 22, 28, 34, 40, 46, 52, 58, 64, 70, 76, 82].map((y) => <path key={y} className={styles.chain} d={`M45 ${y} H115`} opacity="0.45" />)}
      {[34, 58, 82].flatMap((y) => [58, 80, 102].map((x) => <Bust key={`${x}-${y}`} x={x} y={y} s={0.8} />))}
      <path className={styles.chain} d="M80 90 V124 M76 104 V110 M84 104 V110" />
    </svg>
  )
}

/** Four boxes with a frame round each. */
function NicheCounterPicture() {
  return (
    <svg viewBox="0 0 160 130" aria-hidden="true">
      <rect className={styles.wood} x="28" y="13" width="104" height="104" />
      {[[36, 21], [83, 21], [36, 68], [83, 68]].map(([x, y], i) => (
        <g key={i}>
          <rect className={styles.inside} x={x} y={y} width="41" height="41" />
          <rect className={styles.glow} x={x} y={y} width="41" height="3" />
          {i % 3 ? <RingTray x={x! + 20.5} y={y! + 41} /> : <Bust x={x! + 20.5} y={y! + 41} s={1.4} />}
        </g>
      ))}
    </svg>
  )
}

/** The seven openings, 100 wide and high, their middle at 0,0. */
const OPENINGS: Partial<Record<TopShape, string>> = {
  Flat: 'M-45 45 V-45 H45 V45 Z',
  RoundArch: 'M-45 45 V0 A45 45 0 0 1 45 0 V45 Z',
  ShallowArch: 'M-45 45 V-25 Q0 -65 45 -25 V45 Z',
  RoundedRectangle: 'M-45 31 V-31 Q-45 -45 -31 -45 H31 Q45 -45 45 -31 V31 Q45 45 31 45 H-31 Q-45 45 -45 31 Z',
  Pill: 'M-25 20 V-20 A25 25 0 0 1 25 -20 V20 A25 25 0 0 1 -25 20 Z',
  Circle: 'M-45 0 A45 45 0 0 1 45 0 A45 45 0 0 1 -45 0 Z',
  Hexagon: 'M-50 0 L-25 45 H25 L50 0 L25 -45 H-25 Z',
}
/** One opening in the wall with one piece in it, in its shape. */
export function NichePicture({ shape }: { shape: TopShape }) {
  return (
    <svg viewBox="-60 -56 120 112" aria-hidden="true">
      <path className={styles.wood} d={OPENINGS[shape]} transform="scale(1.12)" />
      <path className={styles.inside} d={OPENINGS[shape]} />
      <Bust x={0} y={shape === 'Circle' || shape === 'Pill' ? 36 : 45} s={2.2} />
    </svg>
  )
}

const PICTURES: Record<CounterKind, () => ReactNode> = {
  'Wall counter': WallCounterPicture, 'Front counter': FrontCounterPicture, 'Dikko board': DikkoPicture, Niche: () => <NichePicture shape="RoundArch" />, 'Niche counter': NicheCounterPicture,
}
/** The picture of a kind of counter, to start from. */
export function KindPicture({ kind }: { kind: CounterKind }) {
  const Picture = PICTURES[kind]
  return <Picture />
}
