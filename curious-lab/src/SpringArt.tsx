import { blockTravel, leftSalt, money, monthDays, phases } from './springLessons'

const list = (n: number) => Array.from({ length: n }, (_, i) => i)
const teal = '#008975',
  blue = '#4186de',
  gold = '#ffb53b',
  red = '#ed5d50'
function Berry() {
  return (
    <>
      <circle r="11" fill={red} />
      <ellipse cx="-4" cy="-4" rx="3" ry="4" fill="#ffb49b" />
      <path d="M0-9Q0-19 10-15Q9-8 0-9" fill="#279752" />
    </>
  )
}
function Flag() {
  return (
    <>
      <path d="M0-18L63 0 0 18Z" fill={red} />
      <path d="M0-18L63 0 0 0Z" fill="#ff9970" />
      <circle r="7" fill="#284b72" stroke="white" strokeWidth="3" />
    </>
  )
}
function Flower({ phase }: { phase: number }) {
  return (
    <g>
      {phase <= 2 && <ellipse rx="14" ry="9" fill="#bb6934" stroke="#eeab60" strokeWidth="4" />}
      {phase >= 2 && (
        <path
          d={`M0 0q-10 24 2 ${phase === 2 ? 27 : 50}${phase > 2 ? 'M-3 18l-22 18M-2 29l16 12M-2 12l12 7' : ''}`}
          stroke="#fff4c9"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
      )}
      {phase >= 3 && (
        <g transform={`scale(${phase === 3 ? 0.62 : 1})`}>
          <path d="M0 0Q-8-58 0-108" fill="none" stroke="#348e48" strokeWidth="8" strokeLinecap="round" />
          <path d="M-3-38Q-64-35-68-80Q-15-84-3-38" fill="#45ab54" />
          <path d="M-3-60Q43-56 61-104Q12-104-3-60" fill="#79c63f" />
          <path d="M-48-67L-4-39M0-61l39-30" stroke="#298740" strokeWidth="3" />
          {phase === 4 && (
            <g transform="translate(0 -123)">
              {list(6).map((i) => (
                <ellipse key={i} cy="-19" rx="13" ry="17" transform={`rotate(${60 * i})`} fill="#fc7185" />
              ))}
              <circle r="14" fill="#ffca32" />
            </g>
          )}
          {phase >= 5 && (
            <g transform="translate(0 -122)">
              <circle r="27" fill={phase === 5 ? '#98c94e' : red} />
              <path d="M-21-22L-4-21 0-34 7-22 21-22 6-14 1-8-5-16Z" fill="#328243" />
              {phase === 6 && (
                <>
                  <circle r="18" fill="#ffac74" />
                  {list(6).map((i) => (
                    <ellipse
                      key={i}
                      cy="-11"
                      rx="2.5"
                      ry="4"
                      transform={`rotate(${60 * i})`}
                      fill="#fff6b5"
                    />
                  ))}
                </>
              )}
            </g>
          )}
        </g>
      )}
    </g>
  )
}
function Flask({ temp }: { temp: number }) {
  return (
    <>
      <path d="M-11-174h22v116a45 45 0 1 1-22 0Z" fill="#ffffffcc" stroke="#689ab3" strokeWidth="4" />
      <circle cy="-14" r="39" fill={red} />
      <path d={`M0-14V${-104 - (temp - 20) * 2.6}`} stroke={red} strokeWidth="14" />
      <ellipse cx="-18" cy="-29" rx="7" ry="12" fill="#ffc9af" transform="rotate(25 -18 -29)" />
      {list(9).map((i) => (
        <path key={i} d={`M14 ${-52 - i * 13}h${i === 4 ? 26 : 13}`} stroke="#557693" strokeWidth="3" />
      ))}
    </>
  )
}
function Ball() {
  return (
    <>
      <circle r="18" fill="#ff8240" />
      <path
        d="M-18 0h36M0-18v36M-12-13Q-1 0-12 13M12-13Q1 0 12 13"
        fill="none"
        stroke="#934431"
        strokeWidth="2.3"
      />
    </>
  )
}
function Beaker({ water, left }: { water: number; left: number }) {
  return (
    <>
      <rect x="-85" y="-90" width="170" height="180" rx="9" fill="#ffffffaa" />
      <rect x="-81" y={86 - water * 1.5} width="162" height={1.5 * water} rx="5" fill="#67c7fa" />
      <path
        d="M-96-91h11V76q0 14 14 14H71q14 0 14-14V-91h11"
        fill="none"
        stroke="#417997"
        strokeWidth="6"
        strokeLinecap="round"
      />
      {list(4).map((i) => (
        <path key={i} d={`M-82 ${86 - (i + 1) * 37.5}h24`} stroke="#317595" strokeWidth="4" />
      ))}
      {list(left).map((i) => (
        <rect
          key={i}
          x={-75 + (i % 15) * 10}
          y={76 - Math.floor(i / 15) * 10}
          width="9"
          height="9"
          rx="2"
          fill="white"
          stroke="#348ec4"
        />
      ))}
    </>
  )
}
function Stationery({ pen }: { pen: boolean }) {
  return pen ? (
    <g transform="rotate(30)">
      <path d="M-13-50h26v84L0 57-13 34Z" fill="#ffc860" />
      <path d="M0 57l-6-11h12Z" fill="#254358" />
      <path d="M-13-50h26v84h-26Z" fill={blue} />
      <path d="M-7-48V32" stroke="#98dffc" strokeWidth="6" />
    </g>
  ) : (
    <g transform="rotate(-20)">
      <rect x="-44" y="-26" width="88" height="52" rx="9" fill="#ff8f99" />
      <path d="M-12-26h43v52h-43Z" fill="#fff" />
      <path d="M-3-10h24m-24 12h14" stroke={teal} strokeWidth="5" />
    </g>
  )
}

export function SpringCover({ id }: { id: string }) {
  switch (id) {
    case 'flag':
      return (
        <g transform="translate(-36 -23) scale(1.6)">
          <path d="M0-24V53M-17 53H17" stroke="#37557d" strokeWidth="6" strokeLinecap="round" />
          <Flag />
        </g>
      )
    case 'share':
      return (
        <g transform="scale(1.7)">
          {list(6).map((i) => (
            <g key={i} transform={`translate(${(i % 3) * 25 - 25} ${Math.floor(i / 3) * 20 - 12})`}>
              <Berry />
            </g>
          ))}
          <path d="M-43 6h86L34 36h-68Z" fill="#d47c30" />
          <rect x="-47" width="94" height="10" rx="4" fill={gold} />
        </g>
      )
    case 'tiles':
      return (
        <g transform="rotate(-12)">
          {list(12).map((i) => (
            <rect
              key={i}
              x={(i % 4) * 35 - 70}
              y={Math.floor(i / 4) * 35 - 52}
              width="33"
              height="33"
              rx="4"
              fill={[blue, '#8e78e8', '#79c9fa'][i % 3]}
            />
          ))}
        </g>
      )
    case 'salt':
      return (
        <g transform="scale(.7)">
          <Beaker water={75} left={24} />
        </g>
      )
    case 'growth':
      return (
        <g transform="translate(0 30) scale(.64)">
          <Flower phase={4} />
          <path d="M-54-7H54L39 54H-39Z" fill="#e4833c" />
        </g>
      )
    case 'tube':
      return (
        <g transform="translate(-10 42) rotate(15) scale(.67)">
          <Flask temp={35} />
        </g>
      )
    case 'ramp':
      return (
        <g transform="rotate(-16) scale(3.4)">
          <Ball />
        </g>
      )
    case 'calendar':
      return (
        <g transform="rotate(8)">
          <rect x="-69" y="-55" width="138" height="115" rx="14" fill="white" />
          <path d="M-69-20v-22q0-13 13-13H56q13 0 13 13v22Z" fill={red} />
          <path d="M-38-65v22M38-65v22" stroke="#435976" strokeWidth="10" strokeLinecap="round" />
          <text y="42" fill="#274e68" textAnchor="middle" fontWeight="800" fontSize="69">
            29
          </text>
        </g>
      )
    case 'votes':
      return (
        <g>
          {[68, 116, 90].map((h, i) => (
            <rect
              key={i}
              x={i * 48 - 68}
              y={57 - h}
              width="39"
              height={h}
              rx="8"
              fill={[blue, teal, gold][i]}
            />
          ))}
          <path d="M-82 60h164" stroke="#395478" strokeWidth="7" strokeLinecap="round" />
        </g>
      )
    case 'market':
      return (
        <>
          <g transform="translate(-25 -7) scale(1.2)">
            <Stationery pen />
          </g>
          <g transform="translate(32 25)">
            <Stationery pen={false} />
          </g>
        </>
      )
  }
}

type SceneProps = { id: string; values: number[]; change: (index: number, value: number) => void }
export function SpringScene({ id, values: [a, b], change }: SceneProps) {
  switch (id) {
    case 'flag':
      return (
        <>
          {list(11).map((i) => (
            <path key={i} d={`M${70 + 40 * i} 37v200`} stroke="#b4d8ef" strokeWidth="2" />
          ))}
          {list(6).map((i) => (
            <path key={i} d={`M70 ${37 + 40 * i}h400`} stroke="#b4d8ef" strokeWidth="2" />
          ))}
          <path
            d="M150 117v-18l63 18-63 18Z"
            fill="none"
            stroke="#516f8b"
            strokeDasharray="6 4"
            strokeWidth="3"
          />
          {list(7).map((i) => (
            <circle
              key={i}
              cx={150 + i * 40}
              cy="117"
              r="10"
              stroke="white"
              strokeWidth="3"
              fill={i === a ? teal : '#88b5ce'}
              style={{ cursor: 'pointer' }}
              onClick={() => change(0, i)}
            />
          ))}
          <g
            transform={`translate(${150 + a * 40} 117) rotate(${b * 90})`}
            onClick={() => change(1, (b + 1) % 5)}
            style={{ cursor: 'pointer' }}
          >
            <Flag />
          </g>
          <text x="270" y="225">
            点圆点平移 · 点小旗旋转
          </text>
        </>
      )
    case 'share':
      return (
        <>
          {list(b).map((i) => {
            const cols = b === 2 ? 2 : 3,
              q = Math.floor(a / b)
            return (
              <g
                key={i}
                transform={`translate(${270 + ((i % cols) - (cols - 1) / 2) * 169} ${b > 3 ? 63 + Math.floor(i / 3) * 96 : 107})`}
              >
                <rect
                  x="-79"
                  y="-44"
                  width="158"
                  height="88"
                  rx="12"
                  fill="#d78039"
                  stroke="#eba352"
                  strokeWidth="5"
                />
                {list(q).map((j) => (
                  <g
                    key={j}
                    transform={`translate(${-60 + (j % 7) * 20} ${-24 + Math.floor(j / 7) * 24}) scale(.85)`}
                  >
                    <Berry />
                  </g>
                ))}
              </g>
            )
          })}
          <text x="145" y="248">
            余下 {a % b} 颗
          </text>
          {list(a % b).map((i) => (
            <g key={i} transform={`translate(${238 + i * 35} 240)`}>
              <Berry />
            </g>
          ))}
        </>
      )
    case 'tiles':
      return (
        <g transform={`translate(${270 - 10 * a} ${122 - 10 * b})`}>
          {list(a * b).map((i) => (
            <rect
              key={i}
              x={(i % a) * 20}
              y={Math.floor(i / a) * 20}
              width="19"
              height="19"
              rx="2"
              fill={Math.floor(i / a) % 2 ? blue : '#78baee'}
            />
          ))}
          <rect width={20 * a} height={20 * b} stroke="#365697" strokeWidth="3" fill="none" />
          <text x={a * 10} y={b * 20 + 32}>
            {a} 分米
          </text>
          <text x={20 * a + 51} y={10 * b + 6}>
            {b} 分米
          </text>
        </g>
      )
    case 'salt': {
      const water = 100 - b * 25,
        left = leftSalt(a, water)
      return (
        <>
          <g transform="translate(149 135)">
            <Beaker water={water} left={left} />
          </g>
          {[
            [`水 ${water} 克`, blue],
            [`已溶解 ${a - left} 克`, teal],
            [`杯底 ${left} 克`, '#a86223'],
          ].map(([label, color], i) => (
            <g key={i} transform={`translate(379 ${74 + i * 62})`}>
              <rect x="-110" y="-26" width="220" height="50" rx="15" fill="white" />
              <text y="6" fill={color}>
                {label}
              </text>
            </g>
          ))}
        </>
      )
    }
    case 'growth':
      return (
        <>
          <circle cx="83" cy="57" r="31" fill="#ffc745" />
          <path d="M0 154q135-14 270 16t270-14v118H0Z" fill="#b68151" />
          <path d="M0 154q135-14 270 16t270-14" fill="none" stroke="#84c658" strokeWidth="10" />
          <g transform="translate(270 173)">
            <Flower phase={a} />
          </g>
          {phases.map((name, i) => (
            <g
              key={name}
              transform={`translate(${50 + i * 88} 246)`}
              style={{ cursor: 'pointer' }}
              onClick={() => change(0, i + 1)}
            >
              <rect x="-41" y="-18" width="82" height="36" rx="12" fill={i === a - 1 ? teal : 'white'} />
              <text fontSize="18" y="6" fill={i === a - 1 ? 'white' : '#28464c'}>
                {name}
              </text>
            </g>
          ))}
        </>
      )
    case 'tube':
      return (
        <>
          {[20, a].map((temp, i) => (
            <g key={i} transform={`translate(${151 + i * 238} 200)`}>
              <rect
                x="-89"
                y="-67"
                width="178"
                height="102"
                rx="13"
                fill={temp === 20 ? '#a5d4e9' : temp > 20 ? '#ffce93' : '#85baf4'}
              />
              <Flask temp={temp} />
              <text y="60">
                {i ? '实验瓶' : '对照瓶'} {temp}°C
              </text>
            </g>
          ))}
          <path d="M75 96H465" stroke="#326288" strokeWidth="2" strokeDasharray="7 5" />
        </>
      )
    case 'ramp': {
      const x = 259 + blockTravel(a, b) * 14
      return (
        <>
          <path d="M42 62L240 206H42Z" fill="#dc9853" />
          <path d="M42 62L240 206H510" fill="none" stroke="#98633c" strokeWidth="7" />
          <g transform={`translate(${229 - a * 22} ${174 - a * 16})`}>
            <Ball />
          </g>
          <rect
            x="259"
            y="161"
            width="40"
            height="40"
            stroke="#98633c"
            fill="none"
            strokeDasharray="5 4"
            strokeWidth="3"
          />
          <rect x={x} y="161" width="40" height="40" rx="5" fill={teal} />
          <path d={`M259 149H${x}`} stroke="#4871b0" strokeWidth="4" />
          <text x="375" y="85">
            移动 {blockTravel(a, b)} 厘米
          </text>
          <text x="358" y="249">
            {b ? '粗糙板' : '光滑板'} · 虚线是起点
          </text>
        </>
      )
    }
    case 'votes':
      return (
        <>
          <rect x="27" y="23" width="486" height="221" rx="18" fill="white" />
          {[
            ['项目', '跳绳', '踢毽子', '合计'],
            ['一班', a, 20 - a, 20],
            ['二班', b, 20 - b, 20],
            ['合计', a + b, 40 - a - b, 40],
          ].map((row, i) => (
            <g key={i} transform={`translate(0 ${58 + i * 55})`}>
              {row.map((v, j) => (
                <text key={j} x={88 + j * 121} fill={i === 3 ? teal : j === 0 ? '#476176' : '#234666'}>
                  {v}
                </text>
              ))}
              {i < 3 && <path d="M42 20H498" stroke="#d9e4f2" strokeWidth="2" />}
            </g>
          ))}
        </>
      )
    case 'calendar': {
      const start = new Date(Date.UTC(a, b - 1, 1)).getUTCDay(),
        days = monthDays(a, b)
      return (
        <>
          <rect x="60" y="7" width="420" height="260" rx="18" fill="white" />
          <text x="270" y="36">
            {a} 年 {b} 月
          </text>
          {'日一二三四五六'.split('').map((w, i) => (
            <text key={w} x={90 + i * 60} y="68" fill={i === 0 || i === 6 ? red : teal}>
              {w}
            </text>
          ))}
          {list(days).map((i) => (
            <g
              key={i}
              transform={`translate(${90 + ((start + i) % 7) * 60} ${93 + Math.floor((start + i) / 7) * 30})`}
            >
              {i === days - 1 && <rect x="-21" y="-15" width="42" height="29" rx="10" fill={gold} />}
              <text y="6">{i + 1}</text>
            </g>
          ))}
        </>
      )
    }
    case 'market':
      return (
        <>
          {[a, b].map((v, i) => (
            <g key={i} transform={`translate(${144 + i * 252} 91)`}>
              <rect x="-110" y="-72" width="220" height="185" rx="18" fill="white" />
              <Stationery pen={i === 0} />
              <text y="92">
                {i ? '橡皮' : '彩笔'} {money(v)} 元
              </text>
            </g>
          ))}
          <path d="M60 240H480" stroke="#fff" strokeWidth="18" strokeLinecap="round" />
          <path d={`M60 240h${a * 6}`} stroke={blue} strokeWidth="18" />
          <path d={`M${60 + a * 6} 240h${b * 6}`} stroke={red} strokeWidth="18" />
          <path d="M360 216v48" stroke="#47546c" strokeWidth="3" />
          <text x="390" y="225" fontSize="17">
            5 元
          </text>
        </>
      )
  }
}
