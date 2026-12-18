import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  Calculator,
  CarFront,
  ChevronRight,
  Circle,
  CircleCheck,
  ClipboardCheck,
  Compass,
  DraftingCompass,
  FlaskConical,
  Hash,
  HeartPulse,
  House,
  LandPlot,
  Lightbulb,
  Magnet,
  NotebookPen,
  PanelsTopLeft,
  Percent,
  Radius,
  Ruler,
  Scale,
  Shapes,
  Shovel,
  Sprout,
  Star,
  Wind,
  CalendarDays,
  ChartColumn,
  Divide,
  Flag,
  Grid3X3,
  RectangleHorizontal,
  FlaskRound,
  Thermometer,
  Volleyball,
  Coins,
  type LucideIcon,
} from 'lucide-react'
import { Cover } from './Art'
import { lessons } from './course'
import {
  chapters,
  terms,
  termURL,
  termOf,
  type Term,
  type Curriculum,
  points,
  chapterLabs,
  inChapter,
  labURL,
  pointURL,
  progress,
  unitURL,
  type Chapter,
  type Learning,
  type Location,
  type Topic,
} from './knowledge'

export const destinations = [
  { page: '', name: '校园探索', icon: Compass },
  { page: 'catalog', name: '知识点目录', icon: BookOpen },
  { page: 'tools', name: '学习工具箱', icon: Calculator },
  { page: 'reference', name: '公式与符号速查', icon: DraftingCompass },
  { page: 'glossary', name: '知识小词典', icon: PanelsTopLeft },
  { page: 'notes', name: '实验笔记', icon: NotebookPen },
  { page: 'progress', name: '我的足迹', icon: Star },
]
const icons: Record<string, LucideIcon> = {
  views: Box,
  operations: Calculator,
  length: Ruler,
  weight: Scale,
  multiply: Sprout,
  code: Hash,
  lines: DraftingCompass,
  fractions: Radius,
  review: ClipboardCheck,
  magnets: Magnet,
  matter: Wind,
  electric: Lightbulb,
  body: HeartPulse,
  buildings: House,
  plots: LandPlot,
  ground: Shovel,
  motion: CarFront,
  transform: Flag,
  division: Divide,
  rectangles: RectangleHorizontal,
  area: Grid3X3,
  survey: ChartColumn,
  dates: CalendarDays,
  decimals: Coins,
  'spring-review': ClipboardCheck,
  solutions: FlaskRound,
  plants: Sprout,
  resources: Shovel,
  heat: Thermometer,
  energy: Volleyball,
  vehicles: CarFront,
}
export function UnitIcon({ chapter }: { chapter: Chapter }) {
  const Icon = icons[chapter.id] ?? BookOpen
  return <Icon size={18} />
}
export function Status({ checked }: { checked: boolean }) {
  return checked ? (
    <CircleCheck className="checked" size={16} aria-label="已学" />
  ) : (
    <Circle size={14} aria-label="未学" />
  )
}

const references = [
  ['＋ − × ÷', '加、减、乘、除', '有括号先算括号里，再乘除，后加减。', 'operations/3'],
  ['＝ ＞ ＜', '等于、大于、小于', '开口朝大数，尖角朝小数。比如 8 ＞ 3，2 ＜ 5。', 'fractions/3'],
  ['每份数 × 份数', '总数', '每袋 12 颗，3 袋共有 12 × 3 = 36 颗。', 'review/1'],
  ['a / b', '分数', 'b 是分母，不能是 0。a 是分子。3/5 表示平均分成 5 份，取其中 3 份。', 'fractions/2'],
  ['mm · cm · dm', '毫米、厘米、分米', '1 分米 = 10 厘米 = 100 毫米。', 'length/1'],
  ['m · km', '米、千米', '1 千米 = 1000 米，1 米 = 10 分米。', 'length/3'],
  ['g · kg · t', '克、千克、吨', '1 吨 = 1000 千克，1 千克 = 1000 克。', 'weight/1'],
  ['∠ · °', '角与度', '∠ 表示角，° 表示度。一个直角是 90°。', 'lines/3'],
  ['N · S', '北极与南极', '磁铁的 N 极和 S 极相互吸引，同名磁极相互排斥。', 'magnets/2'],
  [
    '(长 + 宽) × 2',
    '长方形周长',
    '把四条边的长度相加，结果用米、厘米等长度单位表示。',
    'rectangles/3',
    'plots/1',
  ],
  ['长 × 宽', '长方形面积', '长 4 米、宽 3 米，面积是 12 平方米，写作 12 m²。', 'area/3', 'plots/2'],
  ['边长 × 4', '正方形周长', '正方形有 4 条一样长的边。边长 3 米，周长是 12 米。', 'rectangles/3'],
  ['边长 × 边长', '正方形面积', '边长 3 米的正方形，面积是 9 平方米。', 'area/3'],
  ['商 × 除数 + 余数', '验算除法', '结果应等于被除数，余数要小于除数。', 'division/5'],
  ['cm² · dm² · m²', '面积单位', '1 平方米 = 100 平方分米 = 10000 平方厘米。', 'area/4'],
  ['元 · 角 · 分', '用小数表示钱数', '1 角 = 0.1 元，1 分 = 0.01 元。', 'decimals/1'],
  ['时 · 分 · 秒', '时间单位', '1 天 = 24 时，1 时 = 60 分，1 分 = 60 秒。', 'dates/4'],
  ['°C', '摄氏度', '20°C 读作二十摄氏度。', 'heat/1'],
]
export const tools = [
  ['length', '长度换算', '毫米 厘米 分米 米 千米 公里 mm cm dm m km'],
  ['mass', '质量换算', '克 千克 吨 重量 kg g t'],
  ['area', '面积换算', '平方厘米 平方分米 平方米 cm² dm² m²'],
  ['multiply', '乘法拆一拆', '口算 乘法 计算器 多位数 拆分'],
]
const units = {
  length: { 毫米: 1, 厘米: 10, 分米: 100, 米: 1000, 千米: 1000000 },
  mass: { 克: 1, 千克: 1000, 吨: 1000000 },
  area: { 平方厘米: 1, 平方分米: 100, 平方米: 10000 },
}
function ToolBox({ tool, term }: { tool: string; term: Term }) {
  const kind =
    tool === 'multiply' || tool === 'mass' || tool === 'area' || tool === 'length'
      ? tool
      : term === 'spring'
        ? 'area'
        : 'length'
  const product = kind === 'multiply'
  const choices: Record<string, number> = product ? {} : units[kind]
  const [value, setValue] = useState(
    product ? '26' : kind === 'length' ? '150' : kind === 'area' ? '10000' : '2000',
  )
  const [unit, setUnit] = useState(Object.keys(choices)[0] ?? '')
  const conversions = Object.entries(choices).sort(([a], [b]) => Number(b === unit) - Number(a === unit))
  const [factor, setFactor] = useState(3)
  const n = Number(value)
  const parts = [100, 10, 1].map((base) => (Math.floor(n / base) % 10) * base).filter(Boolean)
  const max = product ? 999 : 999999
  return (
    <>
      <div className="toolTabs">
        {tools.map(([id, name]) => (
          <a
            key={id}
            className={id === kind ? 'primary' : 'secondary'}
            href={`${termURL(term, 'tools')}/${id}`}
          >
            {name}
          </a>
        ))}
      </div>
      <section className="panel tool">
        <h3>
          {product ? <Percent /> : <Ruler />}
          {product
            ? '把一个数拆开，再分别乘'
            : `输入${kind === 'length' ? '长度' : kind === 'area' ? '面积' : '质量'}，看看换个单位是多少`}
        </h3>
        <div className="toolFields">
          <input
            type="number"
            min="0"
            max={max}
            step="1"
            aria-label={product ? '被乘数' : '换算数值'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          {product ? (
            <>
              ×{' '}
              <select aria-label="乘数" value={factor} onChange={(e) => setFactor(Number(e.target.value))}>
                {Array.from({ length: 10 }, (_, i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </>
          ) : (
            <select aria-label="原单位" value={unit} onChange={(e) => setUnit(e.target.value)}>
              {Object.keys(choices).map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          )}
        </div>
        <div className="reading" aria-live="polite">
          {!value || !Number.isInteger(n) || n < 0 || n > max ? (
            `请输入 0 到 ${max} 之间的整数。`
          ) : product ? (
            <>
              <b>
                {n} × {factor} = {n * factor}
              </b>
              {parts.length > 1 ? (
                <>
                  <p>
                    {n} = {parts.join(' + ')}
                  </p>
                  {parts.map((part) => (
                    <p key={part}>
                      {part} × {factor} = {part * factor}
                    </p>
                  ))}
                  <p>
                    合起来，{parts.map((part) => part * factor).join(' + ')} = {n * factor}。
                  </p>
                </>
              ) : (
                <p>{n === 0 ? '0 乘任何数都得 0。' : `把 ${n} 看作一份，一共有 ${factor} 份。`}</p>
              )}
            </>
          ) : (
            conversions.map(([name, rate]) => (
              <div key={name}>
                {name !== unit ? '= ' : ''}
                <b>{(n * choices[unit]) / rate}</b> {name}
              </div>
            ))
          )}
        </div>
        <a className="cross" href={`#/learn/${kind === 'mass' ? 'weight' : kind}`}>
          看看对应单元 <ArrowRight size={17} />
        </a>
      </section>
    </>
  )
}

function referencesFor(term: Term) {
  return references.map(([symbol, name, detail, key, autumnKey]) => [
    symbol,
    name,
    detail,
    term === 'autumn' && autumnKey ? autumnKey : key,
  ])
}
function currentFirst<T>(items: T[], selected: T[]) {
  return [...selected, ...items.filter((item) => !selected.includes(item))]
}
export const searchItems = (curriculum: Curriculum) => [
  ...destinations.map((d) => ({
    label: d.name,
    href: termURL(curriculum.term, d.page),
    group: '常用页面',
    words: '',
  })),
  ...tools.map(([id, label, words]) => ({
    label,
    href: `${termURL(curriculum.term, 'tools')}/${id}`,
    group: '学习工具箱',
    words,
  })),
  ...currentFirst(chapters, curriculum.units).map((ch) => ({
    label: ch.name,
    href: unitURL(ch),
    group: `${terms[termOf(ch)]}单元`,
    words: ch.group,
  })),
  ...currentFirst(points, curriculum.topics).map((p) => ({
    label: p.name,
    href: pointURL(p),
    group: `${terms[termOf(p.chapter)]}知识点`,
    words: [p.chapter.name, p.chapter.group, p.explanation, p.example].join(' '),
  })),
  ...lessons.map((l) => ({
    label: l.title,
    href: curriculum.experiment(l.id),
    group: '动手实验',
    words: [
      l.topic,
      l.subject,
      l.place,
      l.intro,
      l.spring ? '下册' : l.extra ? '上册拓展 下册' : '上册',
    ].join(' '),
  })),
  ...referencesFor(curriculum.term).map(([symbol, name, detail, key]) => ({
    label: `${symbol} · ${name}`,
    href: `#/learn/${key}`,
    group: '公式与符号',
    words: detail,
  })),
]

export function TermTabs({ term, page = '' }: { term: Term; page?: string }) {
  return (
    <div className="termTabs" role="group" aria-label="选择册次">
      {(Object.keys(terms) as Term[]).map((key) => (
        <a key={key} aria-current={term === key ? 'true' : undefined} href={termURL(key, page)}>
          {terms[key]}
        </a>
      ))}
    </div>
  )
}

export function Catalog({ read, curriculum }: { read: Set<string>; curriculum: Curriculum }) {
  const { term, groups, topics, labs } = curriculum
  return (
    <section className="paper catalog">
      <div className="termHeading">
        <h1>知识点目录</h1>
        <TermTabs term={term} page="catalog" />
      </div>
      <p className="lead">
        已学 {topics.filter((p) => read.has(p.key)).length} / {topics.length} 个知识点 · {labs.length}{' '}
        个动手实验
      </p>
      {groups.map((group, i) => (
        <section className={`subjectBlock group${i % 3}`} key={group}>
          <h2>
            {i % 3 === 0 ? <Shapes /> : i % 3 === 1 ? <FlaskConical /> : <Sprout />}
            {group}
          </h2>
          <div className="unitGrid">
            {chapters
              .filter((ch) => ch.group === group)
              .map((ch) => (
                <div key={ch.id} className="panel unitBox">
                  <a className="unitTitle" href={unitURL(ch)}>
                    <UnitIcon chapter={ch} />
                    {ch.name}
                    <small>{progress(ch, read)}</small>
                  </a>
                  {inChapter(ch).map((p) => (
                    <a key={p.key} href={pointURL(p)}>
                      <Status checked={read.has(p.key)} />
                      {p.name}
                      {p.lab && <FlaskConical size={15} aria-label="有实验" />}
                    </a>
                  ))}
                </div>
              ))}
          </div>
        </section>
      ))}
    </section>
  )
}

function Unit({ chapter, learning, units }: { chapter: Chapter; learning: Learning; units: Chapter[] }) {
  const labs = chapterLabs(chapter)
  const next = units[units.indexOf(chapter) + 1]
  return (
    <>
      <h1>{chapter.name}</h1>
      <p className="lead">
        已学 {progress(chapter, learning.read)} 个知识点{labs.length > 0 && ` · ${labs.length} 个动手实验`}
      </p>
      <div className="panel unitLinks">
        {inChapter(chapter).map((p) => (
          <a key={p.key} href={pointURL(p)}>
            <Status checked={learning.read.has(p.key)} />
            <div>
              <h3>{p.name}</h3>
              <p>{p.explanation}</p>
            </div>
            <ChevronRight size={19} />
          </a>
        ))}
      </div>
      {labs.length > 0 && (
        <>
          <h2 className="labHeading">
            <FlaskConical size={22} />
            配套实验
          </h2>
          <div className="unitLabs">
            {labs.map((l) => (
              <a
                className="panel miniLab"
                key={l.id}
                href={labURL(inChapter(chapter).find((p) => p.lab === l.id)!)}
              >
                <Cover lesson={l} />
                <div>
                  <small>{learning.completed.has(l.id) ? '已完成' : `${l.minutes} 分钟`}</small>
                  <h3>{l.title}</h3>
                </div>
                <ArrowRight size={19} />
              </a>
            ))}
          </div>
        </>
      )}
      {next && (
        <a className="nextUnit" href={unitURL(next)}>
          下一单元 · {next.name} <ArrowRight size={16} />
        </a>
      )}
    </>
  )
}
function TopicPage({
  point,
  topics,
  learning,
  toggle,
}: {
  point: Topic
  topics: Topic[]
  learning: Learning
  toggle: (key: string) => void
}) {
  const checked = learning.read.has(point.key)
  const lab = lessons.find((l) => l.id === point.lab)
  const i = topics.indexOf(point),
    previous = topics[i - 1],
    next = topics[i + 1]
  return (
    <>
      <h1>{point.name}</h1>
      <p className="lead">
        第 {inChapter(point.chapter).indexOf(point) + 1} / {point.chapter.points.length} 个知识点
      </p>
      <section className="panel explanation">
        <h3>
          <BookOpen />
          想一想
        </h3>
        <p>{point.explanation}</p>
        <div className="example">
          <h3>
            <Lightbulb />
            举个例子
          </h3>
          <p>{point.example}</p>
        </div>
        {lab && (
          <a className="miniLab" href={labURL(point)}>
            <Cover lesson={lab} />
            <div>
              <small>
                {learning.completed.has(lab.id) ? '再做一次' : '动手试试'} · {lab.minutes} 分钟
              </small>
              <h3>{lab.title}</h3>
            </div>
            <ArrowRight size={20} />
          </a>
        )}
        <button
          className={checked ? 'secondary' : 'primary'}
          onClick={() => toggle(point.key)}
          aria-pressed={checked}
        >
          <CircleCheck size={19} />
          {checked ? '已学会 · 撤销' : '我学会了'}
        </button>
      </section>
      <div className="turnPage">
        {previous && (
          <a href={pointURL(previous)}>
            <ArrowLeft size={16} />
            {previous.name}
          </a>
        )}
        <a href={next ? pointURL(next) : termURL(termOf(point.chapter), 'progress')}>
          {next?.name ?? '我的足迹'}
          <ArrowRight size={16} />
        </a>
      </div>
    </>
  )
}
function Glossary({ topics }: { topics: Topic[] }) {
  const [query, setQuery] = useState('')
  const items = topics.filter((p) =>
    (p.name + p.explanation).toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <>
      <label className="glossSearch">
        <input
          type="search"
          aria-label="查词"
          placeholder="输入知识点或讲解中的词语"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {items.length} 条
      </label>
      {items.map((p) => (
        <a key={p.key} className="term" href={pointURL(p)}>
          <b>{p.name}</b> {p.explanation}
          <span>
            看例子 <ChevronRight size={14} />
          </span>
        </a>
      ))}
      {!items.length && <p className="lead">没有找到这个词，试试更短的关键词。</p>}
    </>
  )
}
export function Library({
  current,
  learning,
  toggle,
  path,
}: {
  current: Location
  learning: Learning
  toggle: (key: string) => void
  path: string
}) {
  const { chapter, point, page } = current
  if (page === 'catalog' || (page === 'learn' && !chapter))
    return <Catalog read={learning.read} curriculum={current.curriculum} />
  return (
    <article className="reader">
      {chapter ? (
        <>
          <div className="crumbs">
            <a href={termURL(current.curriculum.term, 'catalog')}>{chapter.group}</a>
            <ChevronRight size={15} />
            <a href={unitURL(chapter)}>
              {chapter.number} · {chapter.name}
            </a>
          </div>
          {point ? (
            <TopicPage point={point} topics={current.curriculum.topics} learning={learning} toggle={toggle} />
          ) : (
            <Unit chapter={chapter} units={current.curriculum.units} learning={learning} />
          )}
        </>
      ) : (
        <>
          <div className="termHeading">
            <h1>{destinations.find((d) => d.page === page)?.name}</h1>
            {page !== 'tools' && <TermTabs term={current.curriculum.term} page={page} />}
          </div>
          {page === 'tools' && (
            <ToolBox key={path} tool={path.split('/').at(-1) ?? ''} term={current.curriculum.term} />
          )}
          {page === 'reference' && (
            <div className="references">
              {referencesFor(current.curriculum.term)
                .filter((ref) => current.curriculum.topics.some((p) => p.key === ref[3]))
                .map(([symbol, name, detail, key]) => (
                  <a className="panel" key={symbol} href={`#/learn/${key}`}>
                    <b>{symbol}</b>
                    <h3>
                      {name}
                      <ChevronRight size={17} />
                    </h3>
                    <p>{detail}</p>
                  </a>
                ))}
            </div>
          )}
          {page === 'glossary' && <Glossary topics={current.curriculum.topics} />}
        </>
      )}
    </article>
  )
}
