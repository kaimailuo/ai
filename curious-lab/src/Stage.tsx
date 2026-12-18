import { useState, type PointerEvent } from 'react'
import { Block, Bulb, Car, items, Pizza, Sprout, Wheel } from './Art'
import { distance, drained, soils } from './course'
import { SpringScene } from './SpringArt'

interface Props {
  id: string
  values: number[]
  change: (i: number, v: number) => void
  run: number
}

function Drag({ id, a, change }: { id: string; a: number; change: Props['change'] }) {
  const garden = id === 'garden'
  const x = garden ? 270 + a * 12 : 60 + (a * 420) / 900
  const y = garden ? 133 : 81
  function update(e: PointerEvent<SVGGElement>) {
    const matrix = e.currentTarget.getScreenCTM()
    if (!matrix) return
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
    change(0, garden ? (point.x - 270) / 12 : ((point.x - 60) * 900) / 420)
  }
  return (
    <g
      style={{ cursor: 'ew-resize', touchAction: 'none' }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        update(e)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) update(e)
      }}
    >
      <circle cx={x} cy={y} r="32" fill="transparent" />
      <circle cx={x} cy={y} r="18" fill="#087e69" stroke="white" strokeWidth="3" />
      <path d={`M${x - 4} ${y - 5}l-5 5 5 5m8-10 5 5-5 5`} stroke="white" strokeWidth="3" fill="none" />
    </g>
  )
}

function Slices({ n, count, change }: { n: number; count: number; change: Props['change'] }) {
  const [order, reorder] = useState(items(n))
  return (
    <g transform="translate(270 137) scale(1.14)">
      <circle r="114" fill="white" stroke="#e4b584" strokeWidth="4" />
      <Pizza
        n={n}
        selected={order.slice(0, count)}
        set={(i) => {
          const selected = order.indexOf(i) < count
          if (selected && count === 1) return
          const rest = order.filter((j) => j !== i)
          reorder(selected ? [...rest, i] : [i, ...rest])
          change(1, count + (selected ? -1 : 1))
        }}
      />
    </g>
  )
}

function Scene({ id, values: [a, b], change, run }: Props) {
  switch (id) {
    case 'magnet':
      return (
        <>
          <path d="M20 204H520" stroke="#85adc3" strokeWidth="9" strokeLinecap="round" />
          {[a, 1 - b].map((pole, i) => {
            const x = 270 + (i ? 1 : -1) * (a === b ? 74 : 172)
            return (
              <g
                key={i}
                style={{
                  transform: `translate(${x}px,184px)`,
                  transition: 'transform .58s ease',
                  cursor: 'pointer',
                }}
                onClick={() => change(i, i ? (b ? 0 : 1) : a ? 0 : 1)}
              >
                <Wheel x={-43} />
                <Wheel x={43} />
                <rect x="-73" y="-32" width="146" height="22" rx="9" fill="#345476" />
                {[0, 1].map((j) => {
                  const north = (j === i) === !!pole
                  return (
                    <g key={j}>
                      <rect
                        x={-68 + j * 68}
                        y="-93"
                        width="68"
                        height="61"
                        rx="5"
                        fill={north ? '#ef5145' : '#3180df'}
                      />
                      <text x={j * 68 - 34} y="-52" fill="white" fontSize="31">
                        {north ? 'N' : 'S'}
                      </text>
                    </g>
                  )
                })}
                <path
                  d="M-35 0h70m-14-13L35 0 21 13"
                  transform={`translate(0 -128) scale(${(a === b) !== !!i ? 1 : -1} 1)`}
                  stroke="#187e72"
                  strokeWidth="8"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            )
          })}
          <text x="270" y="247">
            点一辆小车，翻转磁铁
          </text>
        </>
      )
    case 'pizza':
      return <Slices key={a} n={a} count={b} change={change} />
    case 'lamp': {
      const on = !!a && !b
      return (
        <>
          <path
            d="M250 198H115V55h105m100 0h104v166H270v-6"
            stroke="#455881"
            strokeWidth="7"
            strokeLinejoin="round"
            fill="none"
          />
          <rect x="88" y="79" width="54" height="108" rx="8" fill="#30556c" />
          <rect x="101" y="71" width="28" height="10" fill="#987869" />
          <rect x="88" y="79" width="54" height="45" rx="6" fill="#ffad35" />
          <text x="115" y="109" fontSize="26">
            +
          </text>
          <text x="115" y="175" fill="#fff">
            −
          </text>
          <g transform="translate(270 144)" onClick={() => change(0, 1 - a)} style={{ cursor: 'pointer' }}>
            {on && <circle r="65" fill="#fff5a8" />}
            <Bulb on={on} />
          </g>
          <circle cx="250" cy="198" r="5" fill="#344560" />
          <circle cx="270" cy="216" r="5" fill="#344560" />
          <g onClick={() => change(0, 1 - a)} style={{ cursor: 'pointer' }}>
            <rect x="199" y="0" width="150" height="71" fill="transparent" />
            <path
              d={`M218 55L${a ? '322 55' : '310 12'}`}
              stroke="#148774"
              strokeWidth="12"
              strokeLinecap="round"
            />
            {[218, 322].map((x) => (
              <circle key={x} cx={x} cy="55" r="9" fill="#f9ad30" stroke="#5b5771" strokeWidth="3" />
            ))}
          </g>
          <rect x="385" y="90" width="78" height="85" rx="7" fill={['#da8548', '#a4c8dd', '#ea90a7'][b]} />
          <text x="424" y="140">
            {['铜片', '塑料片', '橡皮'][b]}
          </text>
          <text x="270" y="258">
            {on ? '通路' : '断路'} · 点开关试一试
          </text>
        </>
      )
    }
    case 'garden':
      return (
        <g>
          <rect
            x={270 - a * 12}
            y={133 - (10 - a) * 12}
            width={a * 24}
            height={(10 - a) * 24}
            stroke="#ad6535"
            fill="#ebb679"
            strokeWidth="7"
          />
          {items(a * (10 - a)).map((i) => (
            <g
              key={i}
              transform={`translate(${270 - a * 12 + (i % a) * 24} ${133 - (10 - a) * 12 + Math.floor(i / a) * 24})`}
            >
              <rect width="24" height="24" stroke="#fff2c9" fill="none" />
              <g transform="translate(12 21) scale(.35)">
                <Sprout />
              </g>
            </g>
          ))}
          <text x="270" y={123 - (10 - a) * 12}>
            {a} 米
          </text>
          <text x={229 - a * 12} y="141">
            {10 - a} 米
          </text>
          <Drag id={id} a={a} change={change} />
        </g>
      )
    case 'soil':
      return (
        <>
          {[1, a].map((soil, i) => {
            const water = drained(soil, b)
            return (
              <g key={i} transform={`translate(${155 + 230 * i} 0)`}>
                <text y="29">{soils[soil]}</text>
                <path
                  d="M-77 46H77l-30 75h-94Z"
                  fill={['#d39953', '#9e643b', '#ae513d'][soil]}
                  stroke="#684937"
                  strokeWidth="4"
                />
                {items(22).map((j) => (
                  <circle
                    key={j}
                    cx={((j * 17) % 95) - 44}
                    cy={57 + (j % 5) * 13}
                    r={[5, 3, 1.5][soil]}
                    fill="#ffcfa2"
                  />
                ))}
                <path d="M-56 151v78H56v-78" fill="#ffffffb0" stroke="#708ca3" strokeWidth="5" />
                <rect x="-53" y={226 - water} width="106" height={water} fill="#65c4f6" />
                <path d="M0 130q-16 22 0 22t0-22" fill="#259bdb" />
                <text y="257">{water} 毫升</text>
              </g>
            )
          })}
        </>
      )
    case 'blocks': {
      const points =
        a === 2
          ? [
              [0, 0],
              [1, 0],
              [2, 0],
              [0, 1],
            ]
          : [...items(a === 0 ? 3 : 2).map((i) => [i, 0]), ...items(b - 1).map((i) => [0, i + 1])]
      return (
        <>
          <g transform="translate(138 161) scale(1.13)">
            <Block x={0} y={0} alt={3} />
            {[2, 1].map((i) => (
              <Block key={i} x={i * 28 - 28} y={14 + i * 14} alt={i} />
            ))}
            {items(b).map((i) => (
              <Block key={i} x={-28} y={14 - i * 31} alt={i} />
            ))}
          </g>
          {points.map(([x, y]) => (
            <rect
              key={`${x},${y}`}
              x={345 + x * 40}
              y={165 - y * 40}
              width="40"
              height="40"
              rx="4"
              fill="#409ee3"
              stroke="white"
              strokeWidth="3"
            />
          ))}
          <text x="130" y="257">
            积木模型
          </text>
          <text x="403" y="257">
            从{['正面', '右面', '上面'][a]}看
          </text>
        </>
      )
    }
    case 'measure':
    case 'car': {
      const lab = id === 'car',
        mm = lab ? distance(a, b) : a,
        x = 60 + (420 * mm) / 900
      return (
        <>
          <rect x="26" y="102" width="488" height="36" rx="9" fill={b ? '#bb9167' : '#87a8b8'} />
          {items(10).map((i) => (
            <g key={i} transform={`translate(${60 + (i * 420) / 9} 0)`}>
              <path d="M0 103v11" stroke="white" strokeWidth="3" />
              <text y="134" fontSize="16" fill="white">
                {i * 100}
              </text>
            </g>
          ))}
          <g transform={`translate(${x} 88)`} key={run}>
            <g
              className={lab && run ? 'racing' : ''}
              style={{ '--from': `${60 - x}px` } as React.CSSProperties}
            >
              <Car />
            </g>
          </g>
          {!lab && (
            <>
              <path
                d={`M${x} 91v52L270 177`}
                stroke="#00806e"
                strokeWidth="3"
                fill="none"
                strokeDasharray="5 3"
              />
              <Drag id={id} a={a} change={change} />
              <rect x="37" y="178" width="466" height="85" rx="12" fill="#fff" />
              {items(41).map((i) => {
                const n = mm + i - 20
                return n < 0 ? null : (
                  <g key={i} transform={`translate(${70 + i * 10} 179)`}>
                    <path
                      d={`M0 0v${n % 10 === 0 ? 44 : n % 5 === 0 ? 32 : 20}`}
                      stroke={i === 20 ? '#f65c38' : '#556780'}
                      strokeWidth={i === 20 ? 4 : 2}
                    />
                    {n % 10 === 0 && <text y="69">{n}</text>}
                  </g>
                )
              })}
            </>
          )}
          {lab && (
            <>
              <path d={`M${x} 96v18m0 25v19`} stroke="#df4b36" strokeWidth="4" />
              <text x="270" y="201">
                终点 {mm} 毫米
              </text>
              <text x="270" y="243" fontSize="17">
                每大格 100 毫米
              </text>
            </>
          )}
        </>
      )
    }
    case 'compass':
      return (
        <g transform="translate(270 149)">
          <circle r="110" fill="#fff" stroke="#39ae9e" strokeWidth="9" />
          <g transform={`rotate(${a * 45})`}>
            {['北', '东', '南', '西'].map((v, i) => (
              <text key={i} transform={`rotate(${i * 90})`} y="-79">
                {v}
              </text>
            ))}
            <path d="M0-124l-9 16H9Z" fill="#213d55" />
          </g>
          <path d="M0-74 16 0H-16Z" fill="#f35249" />
          <path d="M0 74 16 0H-16Z" fill="#2d7fe7" />
          <circle r="8" fill="#344960" />
          <text x="-163" y="-99">
            北方 ↑
          </text>
          <text x="-28" y="-36" fill="#c23921">
            N
          </text>
        </g>
      )
    case 'angle': {
      const r = (a * Math.PI) / 180
      return (
        <g transform="translate(270 224)">
          <path d="M-211 0h422M0 0v-187" stroke="#b49979" strokeDasharray="7 6" strokeWidth="3" />
          <path
            d={`M0 0H78A78 78 0 0 0 ${78 * Math.cos(r)} ${-78 * Math.sin(r)}Z`}
            fill="#ffc04a"
            stroke="#e99715"
            strokeWidth="4"
          />
          <path d={`M0 0h${b * 1.7}`} stroke="#98573c" strokeWidth="12" strokeLinecap="round" />
          <g transform={`rotate(${-a})`}>
            <rect width={b * 1.7} y="-10" height="20" fill="#38a898" rx="5" />
            <circle cx={b * 1.7 - 16} r="7" fill="#ffe66b" />
          </g>
          <circle r="11" fill="#fff" stroke="#225560" strokeWidth="4" />
          <text x="125" y="37">
            关门的位置
          </text>
        </g>
      )
    }
    case 'air': {
      const w = a ? 290 : 290 / (1 + b / 4)
      return (
        <g transform="translate(77 68)">
          <rect x="-42" y="43" width="50" height="39" fill="#478dac" rx="8" />
          <rect width="305" height="120" fill="#ffffffaa" stroke="#6797b1" strokeWidth="5" rx="6" />
          {a ? (
            <rect x="2" y="3" width={w} height="114" fill="#68c2f4" />
          ) : (
            items(32).map((i) => (
              <circle
                key={i}
                cx={w * (0.07 + (i % 8) * 0.12)}
                cy={25 + Math.floor(i / 8) * 24 + 6 * Math.sin(i * 9)}
                r="6"
                fill="#3f95c8"
              />
            ))
          )}
          <g transform={`translate(${w} 0)`}>
            <rect y="48" width="124" height="24" fill="#829fbd" />
            <rect x="118" y="7" width="16" height="100" rx="6" fill="#527898" />
            <rect width="16" height="120" rx="4" fill="#264867" />
          </g>
          {items(5).map((i) => (
            <g key={i} transform={`translate(${i * 72.5} 120)`}>
              <path d="M0 0v10" stroke="#6797b1" strokeWidth="4" />
              <text y="36">{i * 5}</text>
            </g>
          ))}
          <text x="354" y="156">
            毫升
          </text>
        </g>
      )
    }
    case 'seeds':
      return (
        <>
          {items(b).map((i) => (
            <g transform={`translate(${20 + (i % 3) * 170} ${38 + Math.floor(i / 3) * 113})`} key={i}>
              <rect width="156" height="78" rx="12" fill="#a36946" stroke="#d19b6d" strokeWidth="6" />
              {items(a).map((j) => (
                <ellipse
                  key={j}
                  cx={15 + (j % 10) * 14}
                  cy={17 + Math.floor(j / 10) * 22}
                  rx="5"
                  ry="8"
                  fill={j < a - (a % 10) ? '#ffe066' : '#b6f28c'}
                />
              ))}
            </g>
          ))}
        </>
      )
    default:
      return <SpringScene id={id} values={[a, b]} change={change} />
  }
}
export function Stage(props: Props) {
  return (
    <svg
      className="stage"
      viewBox="0 0 540 274"
      textAnchor="middle"
      fill="#233e54"
      fontSize="20"
      fontWeight="700"
    >
      <Scene {...props} />
    </svg>
  )
}
