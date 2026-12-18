import { useId } from 'react'
import { type Lesson } from './course'
import { SpringCover } from './SpringArt'

export const items = (n: number) => Array.from({ length: n }, (_, i) => i)
export function Wheel({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <circle r="15" fill="#213b51" />
      <circle r="9" fill="#bcd6df" />
      <circle r="4" fill="#56778a" />
    </g>
  )
}
export function Car() {
  return (
    <g>
      <path d="M-52-16q0-17 15-18l10-20q6-9 18-9h18q10 0 17 12l12 17q17 2 17 14v14H-52" fill="#f85939" />
      <path d="M-31-35l10-18q2-4 9-4h7v22Zm32 0v-22h9q6 0 19 22Z" fill="#bdf3ff" />
      <path d="M-51-16H53" stroke="#ff9456" strokeWidth="9" />
      <path d="M-53-6H56" stroke="#a73232" strokeWidth="8" strokeLinecap="round" />
      <rect x="40" y="-27" width="14" height="9" fill="#ffe469" rx="3" />
      <Wheel x={-30} />
      <Wheel x={32} />
    </g>
  )
}

export function Bulb({ on }: { on: boolean }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {on &&
        items(9).map((i) => (
          <path
            key={i}
            transform={`rotate(${i * 32 - 128})`}
            d="M0-55v-12"
            stroke="#ffaa21"
            strokeWidth="6"
          />
        ))}
      <rect x="-11" y="62" width="22" height="14" rx="6" fill="#344b6a" />
      <path
        d="M-19 43C-19 28-42 22-42-5A42 42 0 0 1 42-5C42 21 19 29 19 43Z"
        stroke={on ? '#f6a91c' : '#86a2bd'}
        fill={on ? '#ffce38' : '#d6e5f6'}
        strokeWidth="4"
      />
      <path d="M-29-9q1-16 19-23" fill="none" stroke="#fff" opacity=".9" strokeWidth="8" />
      <path
        d="m-9 45-5-46q11 16 14 1 5 15 15 0l-7 45"
        fill="none"
        stroke={on ? '#fffbe0' : '#7788a0'}
        strokeWidth="4"
      />
      <rect x="-20" y="42" width="40" height="24" rx="5" fill="#526a8b" />
      {[45, 54, 63].map((y) => (
        <path key={y} d={`M-19 ${y}h38`} stroke="#97adc7" strokeWidth="5" />
      ))}
    </g>
  )
}

export function Pizza({
  n,
  selected,
  set,
  spread = false,
}: {
  n: number
  selected: number[]
  set?: (i: number) => void
  spread?: boolean
}) {
  const half = Math.PI / n
  const slice = (r: number) =>
    `M0 0L${-r * Math.sin(half)} ${-r * Math.cos(half)}A${r} ${r} 0 0 1 ${r * Math.sin(half)} ${-r * Math.cos(half)}Z`
  return (
    <>
      {items(n).map((i) => (
        <g
          key={i}
          transform={`rotate(${((i + 0.5) * 360) / n}) translate(0 ${spread && i === 1 ? -22 : -1})`}
          onClick={() => set?.(i)}
          style={{ cursor: set ? 'pointer' : 'default' }}
          opacity={selected.includes(i) ? 1 : 0.22}
        >
          <path d={slice(100)} fill="#ffac40" stroke="#d67320" strokeLinejoin="round" strokeWidth="3" />
          <path d={slice(88)} fill="#ffdf67" stroke="#eb7b2d" strokeWidth="3" />
          <circle cy="-66" r="13" fill="#e84934" />
          <circle cy="-67" r="10" fill="#ff6650" />
          <path d="M-9-41q15-5 16 10-15 4-16-10M13-58q1-15 13-14 2 14-13 14" fill="#45a669" />
          <path d="M-14-80l5-1M-9-93h12" stroke="#fff1ae" strokeLinecap="round" strokeWidth="4" />
        </g>
      ))}
    </>
  )
}

export function Block({ x, y, alt = 0 }: { x: number; y: number; alt?: number }) {
  const [top, left, right] = [
    ['#ffd260', '#ffac36', '#ee7c2a'],
    ['#7dd8fe', '#4dacec', '#3778d7'],
    ['#90e6bc', '#51caa1', '#269f83'],
    ['#ffac94', '#ff735e', '#d8514c'],
  ][alt % 4]
  return (
    <g transform={`translate(${x} ${y})`} stroke="white" strokeWidth="1.2" strokeLinejoin="round">
      <path fill={top} d="M0-28 28-14 0 0-28-14Z" />
      <path fill={left} d="M-28-14 0 0v31l-28-14Z" />
      <path fill={right} d="M28-14 0 0v31l28-14Z" />
    </g>
  )
}
export function Sprout() {
  return (
    <g>
      <path d="M0 0Q-2-21 11-26" fill="none" stroke="#298652" strokeWidth="4" />
      <path d="M1-14Q-26-10-26-35 0-36 1-14" fill="#79c93c" />
      <path d="M5-18q0-28 26-28 0 25-26 28" fill="#32a861" />
    </g>
  )
}

function ObjectArt({ id }: { id: string }) {
  switch (id) {
    case 'magnet':
      return (
        <g transform="translate(0 6) scale(.83) rotate(36)">
          {[7, 0].map((d) => (
            <g key={d} transform={`translate(0 ${d})`}>
              <path
                d="M-57-53V9a57 57 0 0 0 57 57V31a22 22 0 0 1-22-22v-62Z"
                fill={d ? '#ba3240' : '#ff5551'}
              />
              <path d="M57-53V9A57 57 0 0 1 0 66V31A22 22 0 0 0 22 9v-62Z" fill={d ? '#2a589d' : '#367de8'} />
              {[-57, 22].map((x) => (
                <g key={x}>
                  <rect x={x} y="-57" width="35" height="23" fill={d ? '#658aa8' : '#f9feff'} rx="2" />
                  <path d={`M${x} -35h35`} stroke="#96b3c5" strokeWidth="5" />
                </g>
              ))}
            </g>
          ))}
          <path
            d="M-49 0v9q0 30 27 43M30-21V2"
            stroke="white"
            strokeWidth="6"
            opacity=".45"
            fill="none"
            strokeLinecap="round"
          />
          {[-1, 1].map((n) => (
            <path
              key={n}
              transform={`translate(${n * 68} -51) scale(${n} 1)`}
              d="m0 2 21-19-1 12 14-2L8 14l4-12Z"
              fill="#ffb807"
              stroke="#ec9415"
              strokeWidth="1.5"
            />
          ))}
        </g>
      )
    case 'pizza':
      return (
        <g transform="rotate(-13) scale(.71 .59)">
          <circle cy="12" r="111" fill="#efc68c" />
          <circle r="111" fill="#fff" />
          <Pizza n={6} selected={items(6)} spread />
        </g>
      )
    case 'lamp':
      return (
        <g transform="rotate(14)">
          <circle r="67" fill="#fff7c6" opacity=".77" />
          <Bulb on />
        </g>
      )
    case 'blocks':
      return (
        <>
          <Block x={0} y={7} alt={2} />
          <Block x={-28} y={21} />
          <Block x={28} y={21} alt={3} />
          <Block x={0} y={35} alt={1} />
          <Block x={-28} y={-10} alt={2} />
          <Block x={0} y={-24} />
          <Block x={0} y={-55} alt={1} />
        </>
      )
    case 'car':
      return (
        <g transform="translate(0 34) scale(1.52)">
          <Car />
        </g>
      )
    case 'measure':
      return (
        <g transform="rotate(-28)">
          <rect x="-85" y="-26" width="170" height="58" rx="6" fill="#e49524" />
          <rect x="-85" y="-30" width="170" height="55" rx="6" fill="#ffd153" />
          {items(21).map((i) => (
            <path key={i} d={`M${i * 7.5 - 75}-30v${i % 5 ? 11 : 22}`} stroke="#765228" strokeWidth="2" />
          ))}
        </g>
      )
    case 'angle':
      return (
        <g strokeLinejoin="round">
          <path d="M-55 48h105A105 105 0 0 0-3-43Z" fill="#ffb849" stroke="#ec8c1b" strokeWidth="4" />
          <path d="M11-38-55 48H80" fill="none" stroke="#168c85" strokeLinecap="round" strokeWidth="12" />
          <circle cx="-55" cy="48" r="12" fill="#fff" stroke="#168c85" strokeWidth="5" />
        </g>
      )
    case 'compass':
      return (
        <g transform="rotate(30)">
          <circle r="66" cy="7" fill="#176a79" />
          <circle r="64" stroke="#369aab" strokeWidth="9" fill="#fff" />
          {items(24).map((i) => (
            <path key={i} d="M0-56v8" stroke="#5396a6" strokeWidth="3" transform={`rotate(${i * 15})`} />
          ))}
          <path fill="#ff5947" d="M0-52 14 0H-14Z" />
          <path fill="#2978cb" d="M0 52 14 0H-14Z" />
          <circle r="7" fill="#fff" />
        </g>
      )
    case 'air':
      return (
        <g transform="rotate(19)">
          <path d="M0 42q-21 14 0 37" fill="none" stroke="#6688ab" strokeWidth="2" />
          <ellipse cy="-10" rx="48" ry="58" fill="#549ff6" />
          <path d="M-34-17q0-24 22-33" stroke="#a0e4ff" fill="none" strokeWidth="9" strokeLinecap="round" />
          <path d="M0 43l-9 14H9Z" fill="#367ddd" />
        </g>
      )
    default:
      return (
        <g transform="translate(0 6)">
          <path d="M-58 0h116L42 59h-84Z" fill="#dc6c3d" />
          <rect x="-66" y="-14" width="132" height="22" rx="5" fill="#ff9954" />
          <ellipse cy="-13" rx="60" ry="8" fill="#8a5036" />
          {(id === 'garden' ? [-36, 0, 36] : [0]).map((x) => (
            <g key={x} transform={`translate(${x} -12) scale(${id === 'garden' ? 0.8 : 1.45})`}>
              {id === 'soil' ? <path d="M0-41Q-31 0 0 0 31 0 0-41" fill="#40aff7" /> : <Sprout />}
            </g>
          ))}
        </g>
      )
  }
}

export function Cover({ lesson }: { lesson: Lesson }) {
  const dots = useId()
  return (
    <svg className="cover" aria-hidden="true" viewBox="0 0 360 178" style={{ background: lesson.color }}>
      <defs>
        <pattern id={dots} width="18" height="18" patternUnits="userSpaceOnUse">
          <circle r="1.2" cx="3" cy="3" fill="#3b6082" opacity=".105" />
        </pattern>
      </defs>
      <rect x="-120" width="600" height="178" fill={`url(#${dots})`} />
      <g transform="translate(180 87)">
        <ellipse cy="68" rx="78" ry="9" fill="#384765" opacity=".11" />
        <g fill="none" stroke="white" strokeWidth="2" strokeDasharray="6 6">
          <path d="M-198 67q28-58 66-29t36-29q-7-39-26-13t48 13M96-14q14-49 39-23t-26 28 80 45" />
        </g>
        {lesson.spring ? <SpringCover id={lesson.id} /> : <ObjectArt id={lesson.id} />}
        {[
          [88, 24],
          [-84, -28],
          [-105, 28],
          [97, -49],
        ].map(([x, y], i) => (
          <path
            key={i}
            transform={`translate(${x} ${y}) scale(${i % 2 ? 1 : 0.72})`}
            fill={i === 1 || i === 0 ? '#ffb119' : 'white'}
            d="M0-12Q1-1 10 0 1 1 0 12-1 1-10 0-1-1 0-12"
          />
        ))}
      </g>
    </svg>
  )
}
