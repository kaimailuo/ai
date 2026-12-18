import { MapPin } from 'lucide-react'
import type { Place } from './course'

function Tree({ x, y, size = 1, tone = 0 }: { x: number; y: number; size?: number; tone?: number }) {
  const [light, mid, dark] = [
    ['#b3e357', '#75c759', '#3da469'],
    ['#66d69b', '#38b787', '#229777'],
    ['#f9d65e', '#ffa951', '#f28543'],
  ][tone]
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <ellipse rx="30" ry="6" fill="#459a64" opacity=".35" />
      <path d="M-29-42C-30-61-11-99 4-98C22-98 33-56 32-41C30-8-29-9-29-42" fill={dark} />
      <path d="M-29-42C-30-61-11-99 4-98C14-97 22-78 23-57C25-26-22-15-29-42" fill={mid} />
      <path d="M-29-42C-30-61-11-99 4-98C9-98 12-92 13-88Q-9-88-11-63Q-11-44-29-42" fill={light} />
      <path
        d="M0 0V-56M0-33l-13-12M0-45l10-12"
        stroke="#886046"
        fill="none"
        strokeLinecap="round"
        strokeWidth="4"
      />
      <path d="M-19-62l4-7m-1 14 2-3" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".5" />
    </g>
  )
}

function School() {
  return (
    <g transform="translate(683 91)">
      <ellipse cx="139" cy="150" rx="173" ry="13" fill="#6db97c" />
      <path fill="#e2ab69" d="M0 58h276v90H0z" />
      <path fill="#ffe6a7" d="M0 60h258v84H0z" />
      <path d="M0 102h257M0 140h257" stroke="#fff7da" strokeWidth="7" />
      <path fill="#e3854e" d="M-10 61h294l-22-39H12Z" />
      <path fill="#ff7953" d="M-10 56h273l-23-36H12Z" />
      {Array.from({ length: 17 }, (_, i) => (
        <path key={i} d={`M${15 + i * 14} 24l${i * 2.2 - 18} 28`} stroke="#ff9872" strokeWidth="3" />
      ))}
      <path d="M-9 57H265" stroke="#dc5941" strokeWidth="7" strokeLinecap="round" />
      {[12, 40, 68, 173, 201, 229].map((x) =>
        [69, 109].map((y) => (
          <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
            <rect width="19" height="25" fill="#6eb9d2" stroke="#fffef0" strokeWidth="4" rx="1" />
            <path fill="#9de0eb" d="M1 23 18 4v8L8 24H1Z" />
            <path fill="none" stroke="#498faa" strokeWidth="3" d="M1 25V1h17" />
            <path d="M0 8h19" stroke="#fffbe2" strokeWidth="2" />
          </g>
        )),
      )}
      <path d="M127 3v-55" stroke="#715043" strokeWidth="4" />
      <path d="M128-50q19-9 39 3t31 4l-6 10 6 12q-20 6-33-3t-37-2" fill="#f45443" />
      <circle cx="127" cy="-53" r="4" fill="#ffb536" />
      <path fill="#eeae6e" d="M90 31 128 0l44 31v116H90Z" />
      <path fill="#fff6d7" d="M90 31 127 0l38 32v114H90Z" />
      <path
        d="M82 36 127-3l46 39"
        stroke="#c24a37"
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M82 31 127-7l46 38"
        stroke="#ff794c"
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx="127" cy="41" r="20" fill="#fff" stroke="#2e777e" strokeWidth="5" />
      <path d="M127 28v13l10 5" fill="none" stroke="#285669" strokeLinecap="round" strokeWidth="3.5" />
      <path d="M100 145v-32a27 27 0 0 1 54 0v32" fill="#27758b" stroke="#ffba62" strokeWidth="6" />
      <path d="M108 143v-29a19 19 0 0 1 38 0v29" fill="#71bfd1" />
      <path d="M127 93v50m-23-28h44" stroke="#f8f3d8" strokeWidth="4" />
      <path d="M86 147h84m-91 6h98" stroke="#e2b694" strokeWidth="7" />
      <path d="M86 144h84m-91 6h98" stroke="#fffadf" strokeWidth="4" />
    </g>
  )
}

function Garden() {
  return (
    <g transform="translate(468 228)">
      <path d="M20-9v-35l41-31 40 31v35" fill="#fff9dc" />
      <path d="M101-44h52V-9h-52" fill="#fed077" />
      <path d="M58-75h55l48 35h-58Z" fill="#319985" />
      <path
        d="m13-40 47-37 46 37"
        fill="none"
        stroke="#4bbd9e"
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M44-9v-31h29v31m37 0v-28h32v28" fill="#7ac7d4" stroke="#fff" strokeWidth="4" />
      <path d="M-25 6h220M-25 19h220" stroke="#fff8dc" strokeWidth="5" />
      {Array.from({ length: 13 }, (_, i) => (
        <path d={`M${i * 18 - 24} 24v-25`} key={i} stroke="#fff7da" strokeWidth="7" strokeLinecap="round" />
      ))}
      {[0, 1].map((row) => (
        <g transform={`translate(${-row * 25} ${row * 44})`} key={row}>
          <path d="m-22 60 22-30h185l-14 30v8H-22Z" fill="#b97543" />
          <path d="m-22 60 22-30h185l-14 30Z" fill="#d39058" stroke="#f9c274" strokeWidth="5" />
          {Array.from({ length: 8 }, (_, i) => (
            <g transform={`translate(${i * 22 + 2} 46)`} key={i}>
              <ellipse rx="10" ry="4" fill="#a76d41" />
              <circle cy="-5" r="8" fill={row ? '#ff7143' : '#ffc034'} />
              <path d="M0-9q-15 0-11-12 9 0 11 12Q3-26 13-23 11-11 0-9" fill={row ? '#248d5c' : '#5ba740'} />
              <path d="M0-9q-5-9 0-18 7 2 0 18" fill="#92d743" />
            </g>
          ))}
        </g>
      ))}
    </g>
  )
}

export function Campus({ visit }: { visit: (place: Place) => void }) {
  return (
    <div className="map">
      <svg viewBox="0 0 1200 340" aria-hidden="true" preserveAspectRatio="none">
        <defs>
          <linearGradient id="sky" x2="0" y2="1">
            <stop stopColor="#abdefd" />
            <stop offset=".69" stopColor="#f9fce5" />
          </linearGradient>
          <linearGradient id="haze">
            <stop stopColor="#e2f6ff" />
            <stop offset=".26" stopColor="#e2f6ff" />
            <stop offset=".48" stopColor="#e2f6ff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="grass" x2="0" y2="1">
            <stop stopColor="#bef08b" />
            <stop offset="1" stopColor="#83d36c" />
          </linearGradient>
          <path
            id="cloud"
            fill="white"
            d="M0 0q-5-13 20-16 4-28 31-24 13-32 48-21 19 5 22 27 32-4 33 20 19-1 20 14Z"
          />
          <g id="daisy">
            <path d="M0 0v13m-6-5 6 4 5-6" stroke="#469d55" strokeWidth="2" fill="none" />
            <path d="M0 0h.1" stroke="white" strokeWidth="11" strokeLinecap="round" />
            <circle r="2.6" fill="#ffbb23" />
          </g>
        </defs>
        <path fill="url(#sky)" d="M0 0h1200v340H0z" />
        <circle cx="1070" cy="66" r="46" fill="#fff6bc" opacity=".52" />
        <circle cx="1070" cy="66" r="36" fill="#ffdc69" />
        <g opacity=".86">
          <use href="#cloud" transform="translate(343 115) scale(.75)" />
          <use href="#cloud" transform="translate(602 80) scale(.68)" />
          <use href="#cloud" transform="translate(935 103) scale(1.04)" />
          <use href="#cloud" transform="translate(1106 47) scale(.61)" />
        </g>
        <path
          d="M0 201Q230 91 367 165Q446 89 547 151Q663 77 772 170T1020 149Q1158 66 1200 125V340H0Z"
          fill="#96d8d2"
        />
        <path d="M0 228Q335 142 496 201Q604 99 706 180Q898 102 1000 192Q1118 130 1200 161V340H0Z" fill="#7dccad" />
        {Array.from({ length: 33 }, (_, i) => (
          <circle
            key={i}
            cx={385 + 26 * i}
            cy={207 - 13 * Math.sin(i * 2)}
            r={29 + (i % 3) * 5}
            fill={i % 2 ? '#69c58a' : '#58bc91'}
          />
        ))}
        <path d="M0 255Q385 200 756 211T1200 183v157H0" fill="url(#grass)" />
        <path d="M807 228C884 289 705 261 684 340" fill="none" stroke="#fff2c1" strokeWidth="53" />
        <path d="M814 233C891 294 712 266 691 340" fill="none" stroke="#ffdfa0" strokeWidth="42" />
        <g transform="translate(945 217) skewX(-19)">
          <rect width="408" height="124" rx="62" fill="#fb8863" stroke="#fffce7" strokeWidth="4" />
          {[10, 20, 30].map((i) => (
            <rect
              key={i}
              x={i}
              y={i}
              width={408 - i * 2}
              height={124 - i * 2}
              rx={62 - i}
              fill={i === 30 ? '#76d790' : 'none'}
              stroke="#fffce7"
              strokeWidth="2"
            />
          ))}
          <path d="M137 0v30m23-30v30m23-30v30m-46 64v30m23-30v30m23-30v30" stroke="#fff9eb" strokeWidth="2" />
        </g>
        <path
          d="M1018 285v-41h67v41m-67-41 14-10h63v40l-10 11v-41l10-10"
          fill="#ddf7ee55"
          stroke="#fff"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="M1032 234v39h63m-77 12 14-12m-14-18h67m-67 10h67m-51-21v40m16-40v40m16-40v40"
          fill="none"
          stroke="white"
          opacity=".9"
        />
        <Tree x={964} y={221} size={1.2} />
        <Tree x={1007} y={227} size={0.8} tone={1} />
        <Tree x={1162} y={210} size={1.14} tone={1} />
        <Tree x={1198} y={207} size={0.86} />
        <School />
        <Tree x={679} y={244} size={1.32} tone={1} />
        <Tree x={648} y={246} size={0.76} />
        <Tree x={935} y={249} size={0.85} />
        <Tree x={502} y={230} size={1.1} />
        <Garden />
        <Tree x={422} y={279} size={1.15} tone={1} />
        <Tree x={411} y={321} size={0.8} />
        <Tree x={890} y={302} size={0.82} tone={1} />
        <path d="M0 0h660v340H0" fill="url(#haze)" transform="scale(1.55 1)" />
        <path d="M0 297Q161 263 315 305Q395 268 495 340H0" fill="#b6ea98" />
        <path d="M0 320q88-42 197 20H0" fill="#92dca0" />
        <path d="M715 340Q825 302 901 319T1200 306V340" fill="#96da68" />
        <Tree x={1170} y={371} size={1.47} />
        <Tree x={1214} y={350} size={1.7} tone={1} />
        {[0, 1, 2, 3].map((n) => (
          <g key={n} transform={`translate(${[4, 390, 845, 1112][n]} ${[330, 342, 355, 341][n]})`}>
            {[0, 1, 2, 3, 4].map((i) => (
              <circle
                key={i}
                cx={i * 27 - 48}
                cy={5}
                r={[25, 39, 42, 34, 23][i]}
                fill={i % 2 ? '#40b77d' : '#52c985'}
              />
            ))}
            {[-39, -28, 11, 34].map((i) => (
              <use key={i} href="#daisy" x={i} y={-18 + (i % 10)} />
            ))}
          </g>
        ))}
        {[112, 124, 274, 303, 613, 625, 783, 951, 977, 1084].map((x, i) => (
          <use key={x} href="#daisy" x={x} y={309 + (i % 3) * 6} />
        ))}
        <path
          d="M419 118C503 130 529 42 474 59S482 148 579 56"
          stroke="#519fc0"
          strokeWidth="2.4"
          strokeDasharray="5 7"
          strokeLinecap="round"
          fill="none"
        />
        <g transform="translate(553 30) rotate(-12)">
          <path fill="#fff" d="m0 4 72 1-39 44-7-25Z" />
          <path fill="#589fc7" d="M23 22 72 5 27 39Z" />
          <path fill="#b4d9ef" d="M72 5 30 27l-3 12Z" />
        </g>
        <path
          d="M900 59q7-5 13 4 4-11 12-10m8-17q5-4 9 3 4-8 9-7"
          stroke="#488ca2"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
      {(['菜园', '教学楼', '操场'] as const).map((place, i) => (
        <button key={place} onClick={() => visit(place)} className={`pin pin${i}`}>
          <MapPin size={17} strokeWidth={2.5} />
          {place}
        </button>
      ))}
    </div>
  )
}
