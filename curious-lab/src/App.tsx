import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  FlaskConical,
  GraduationCap,
  Lightbulb,
  MapPin,
  Minus,
  NotebookPen,
  PencilLine,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shapes,
  Sparkles,
  Star,
  Target,
  Trophy,
  X,
} from 'lucide-react'
import { Campus } from './Campus'
import { Cover } from './Art'
import { Stage } from './Stage'
import { lessons, setValue, distance, type Lesson, type Place, type Subject } from './course'
import './style.css'
import { Navigation } from './Navigation'
import { destinations, Library, TermTabs } from './Library'
import {
  locate,
  points,
  pointURL,
  unitURL,
  terms,
  termOf,
  termURL,
  type Curriculum,
  type Location,
} from './knowledge'
import './library.css'

type Entry = {
  learned?: boolean
  values?: number[]
  guess?: number
  solved?: boolean
  passed?: boolean
  note?: string
  records?: number[][]
  lastRun?: number[]
  updated?: number
}
type Book = Record<string, Entry>
type Save = (patch: Entry) => void
const storageKey = 'curious-lab.grade3.v1'
function load(): Book {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || '{}') ?? {}
  } catch {
    return {}
  }
}
const done = (entry?: Entry) => Boolean(entry?.passed && entry.solved && entry.guess !== undefined)
const link = (id: string) => `#/${id}`
const route = () => location.hash.slice(2)
const readings = (l: Lesson, values: number[]) =>
  l.controls
    .map(({ choices, unit, label }, i) => `${label} ${choices?.[values[i]] ?? values[i] + unit}`)
    .join('，')

function Tag({ subject }: { subject: Subject }) {
  return (
    <span className={'tag ' + (subject === '数学' ? 'math' : 'science')}>
      {subject === '数学' ? <Shapes size={16} /> : <FlaskConical size={16} />}
      {subject}
    </span>
  )
}

function Home({ book, reset, curriculum }: { book: Book; reset: number; curriculum: Curriculum }) {
  const { labs, term, experiment } = curriculum
  const [filter, setFilter] = useState<Subject | '全部'>('全部')
  const [place, setPlace] = useState<Place>()
  const [search, setSearch] = useState('')
  const clear = () => {
    setSearch('')
    setPlace(undefined)
    setFilter('全部')
  }
  useEffect(() => {
    if (reset) clear()
  }, [reset])
  const list = labs.filter(
    (l) =>
      (!place || place === l.place) &&
      (filter === '全部' || l.subject === filter) &&
      [l.title, l.topic, l.subject, l.place, l.intro].join('').includes(search.trim()),
  )
  const resume = labs
    .filter((l) => book[l.id] && !done(book[l.id]))
    .sort((a, b) => (book[b.id].updated ?? 0) - (book[a.id].updated ?? 0))[0]
  const next = resume ?? labs.find((l) => !done(book[l.id])) ?? labs[0]
  return (
    <>
      <section className="hero">
        <Campus
          visit={(p) => {
            clear()
            setPlace(p)
            document.querySelector('#experiments')?.scrollIntoView({ behavior: 'smooth' })
          }}
        />
        <div className="intro">
          <span className="grade">
            <GraduationCap size={19} />
            三年级{terms[term]} · 校园探索
          </span>
          <h1>
            今天，探索<span>什么？</span>
          </h1>
          <p>动手做实验，发现校园里的数学和科学。</p>
          <a className="primary" href={experiment(next.id)}>
            {resume ? '继续探索' : '开始探索'}
            <ArrowRight size={20} />
          </a>
        </div>
      </section>
      <section id="experiments">
        <div className="termHeading campusTerms">
          <TermTabs term={term} />
          <a href={termURL(term, 'catalog')}>
            <BookOpen size={17} />
            {curriculum.topics.length} 个知识点
            <ChevronRight size={16} />
          </a>
        </div>
        <div className="browse">
          <h2>
            <span className="headingIcon">
              <FlaskConical />
            </span>
            实验乐园
          </h2>
          <div className="filters">
            {(['全部', '数学', '科学'] as const).map((s) => (
              <button key={s} aria-pressed={filter === s} onClick={() => setFilter(s)}>
                {s}
              </button>
            ))}
          </div>
          <label className="search">
            <Search size={19} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="搜索实验"
              placeholder="搜索实验..."
            />
          </label>
        </div>
        {place && (
          <button className="location" onClick={() => setPlace(undefined)}>
            <MapPin size={17} />
            {place} · {list.length} 个实验 <X size={18} />
          </button>
        )}
        <div className="cards">
          {list.map((l) => (
            <a key={l.id} href={experiment(l.id)} className="card">
              <Cover lesson={l} />
              <Tag subject={l.subject} />
              {done(book[l.id]) && (
                <span className="complete">
                  <CircleCheck size={15} />
                  已完成
                </span>
              )}
              <div className="caption">
                <h3>{l.title}</h3>
                <p>
                  {term === 'all'
                    ? l.spring
                      ? '下册 · '
                      : l.extra
                        ? '跨册 · '
                        : '上册 · '
                    : term === 'autumn' && l.extra
                      ? '拓展 · '
                      : ''}
                  {l.topic}
                </p>
                <div>
                  <Clock3 size={15} />
                  {l.minutes} 分钟
                  <i />
                  <MapPin size={15} />
                  {l.place}
                  <span className="go">
                    <ArrowRight size={17} />
                  </span>
                </div>
              </div>
            </a>
          ))}
        </div>
        {!list.length && (
          <div className="empty">
            <Search size={34} />
            <h3>没找到这个实验</h3>
            <button className="secondary" onClick={clear}>
              查看全部实验
            </button>
          </div>
        )}
      </section>
    </>
  )
}

function Records({
  lesson,
  entry,
  restore,
}: {
  lesson: Lesson
  entry: Entry
  restore?: (r: number[]) => void
}) {
  return (
    <div className="records">
      {entry.records?.map((r, i) => (
        <div key={r.join('-')}>
          <span>{i + 1}</span>
          <div>
            {readings(lesson, r)}
            <strong>{lesson.read(r[0], r[1]).result}</strong>
          </div>
          {restore && <button onClick={() => restore(r)}>复现</button>}
        </div>
      ))}
    </div>
  )
}

function Question({
  lesson,
  guess,
  answer,
  select,
}: {
  lesson: Lesson
  guess?: boolean
  answer?: number
  select: (i: number) => void
}) {
  const q = guess ? lesson.guess : lesson.challenge
  const right = answer === q.correct
  return (
    <section id={guess ? 'guess' : 'challenge'} className="panel question">
      <h3>
        {guess ? <Lightbulb /> : <Target />}
        {guess ? '猜一猜' : '小挑战'}
      </h3>
      <p>{q.question}</p>
      <div className="answers">
        {q.answers.map((label, i) => (
          <button
            key={label}
            aria-pressed={answer === i}
            className={answer === i ? (right ? 'right' : 'retry') : ''}
            onClick={() => select(i)}
          >
            {answer === i && right && <Check size={18} />}
            {label}
          </button>
        ))}
      </div>
      {answer !== undefined && (
        <p role="status" className={'feedback ' + (right ? 'right' : 'retry')}>
          {right ? q.why : q.hint(answer)}
        </p>
      )}
    </section>
  )
}

function Lab({
  lesson: l,
  entry,
  save,
  imported,
  current,
}: {
  current: Location
  lesson: Lesson
  entry: Entry
  save: Save
  imported?: number
}) {
  const initial = l.controls.map((c) => c.initial)
  const values = entry.values ?? initial
  const [attempt, setAttempt] = useState<number>()
  const [run, setRun] = useState(0)
  const [version, resetStage] = useState(0)
  const car = l.id === 'car'
  const ready = !car || entry.lastRun?.join() === values.join()
  const reading = l.read(values[0], values[1])
  const records = entry.records ?? []
  const recorded = records.some((r) => r.join() === values.join())
  const apply = (v: number[], start = false) => {
    const hit = (!car || start) && l.read(v[0], v[1]).reached
    if (car && start) setRun((n) => n + 1)
    save({ values: v, solved: entry.solved || hit, ...(start ? { lastRun: v } : {}) })
  }
  const change = (i: number, v: number) => apply(setValue(l, values, i, v))
  const reset = () => {
    resetStage((n) => n + 1)
    save({ values: initial, lastRun: undefined })
    setRun(0)
  }
  const { term, labs, experiment } = current.curriculum
  const next = labs[(labs.indexOf(l) + 1) % labs.length]
  const completed = done(entry)
  const mark = ready && reading.reached
  return (
    <article>
      <div className="crumbs">
        <a className="back" href={termURL(term)}>
          <ArrowLeft size={18} />
          返回校园
        </a>
        {current.chapter && (
          <>
            <ChevronRight size={15} />
            <a href={unitURL(current.chapter)}>{current.chapter.name}</a>
          </>
        )}
        {current.point && (
          <>
            <ChevronRight size={15} />
            <a href={pointURL(current.point)}>回到「{current.point.name}」</a>
          </>
        )}
      </div>
      <div className="lessonTitle">
        <Tag subject={l.subject} />
        {l.place} · 三年级{l.extra && term === 'autumn' ? '拓展' : terms[term]} · {l.topic}
      </div>
      <h1>{l.title}</h1>
      <p className="lead">{l.intro}</p>
      <div className="workspace">
        <div>
          <section id="bench" className="panel bench">
            <div className={'task ' + (mark ? 'right' : '')}>
              {mark ? <CircleCheck /> : <Target />}
              <strong>{mark ? '成功啦！' : '试一试'}</strong>
              {l.task}
            </div>
            <div style={{ background: l.color }}>
              <Stage
                key={version}
                id={l.id}
                values={car ? (entry.lastRun ?? [0, 0]) : values}
                run={run}
                change={change}
              />
            </div>
            <div className="instruments">
              {l.controls.map((c, i) => {
                const max = l.id === 'pizza' && i === 1 ? values[0] : c.max
                return (
                  <div key={c.label} className="control">
                    <label htmlFor={`value${i}`}>
                      {c.label}
                      {!c.choices && (
                        <strong>
                          {values[i]} {c.unit}
                        </strong>
                      )}
                    </label>
                    {c.choices ? (
                      <div className="answers">
                        {c.choices.map((s, j) => (
                          <button key={s} aria-pressed={j === values[i]} onClick={() => change(i, j)}>
                            {s}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="range">
                        <button
                          disabled={values[i] === c.min}
                          onClick={() => change(i, values[i] - 1)}
                          aria-label={`减少${c.label}`}
                        >
                          <Minus size={17} />
                        </button>
                        <input
                          id={`value${i}`}
                          type="range"
                          min={c.min}
                          max={max}
                          value={values[i]}
                          onChange={(e) => change(i, e.target.valueAsNumber)}
                        />
                        <button
                          disabled={values[i] === max}
                          onClick={() => change(i, values[i] + 1)}
                          aria-label={`增加${c.label}`}
                        >
                          <Plus size={17} />
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
              {car && (
                <button className="primary" onClick={() => apply(values, true)}>
                  <Play size={18} />
                  发车
                </button>
              )}
              {l.id === 'measure' && imported !== undefined && (
                <button className="secondary" onClick={() => apply([imported])}>
                  读入小车上次试跑的 {imported} 毫米
                </button>
              )}
              <div className="reading" aria-live="polite">
                <b>{ready ? reading.result : '准备出发'}</b>
                <p>{ready ? reading.detail : '按「发车」试试这组设置。刻度上保留着上一次的停车位置。'}</p>
              </div>
              <div className="buttons">
                <button className="bare" onClick={reset}>
                  <RotateCcw size={17} />
                  重置实验
                </button>
                <button
                  className="secondary"
                  disabled={!ready || recorded}
                  onClick={() => save({ records: [...records, values] })}
                >
                  {recorded ? <Check size={18} /> : <NotebookPen size={18} />}
                  {recorded ? '已记录' : '记下这次'}
                </button>
              </div>
              {car && entry.lastRun && (
                <a href={link('measure/from-car')} className="cross">
                  带着 {distance(entry.lastRun[0], entry.lastRun[1])} 毫米去量一量 <ArrowRight size={18} />
                </a>
              )}
            </div>
          </section>
          <section id="journal" className="panel journal">
            <h3>
              <NotebookPen />
              我的实验笔记
            </h3>
            <Records
              lesson={l}
              entry={entry}
              restore={(v) => {
                resetStage((n) => n + 1)
                apply(v, car)
                document.querySelector('.bench')?.scrollIntoView({ behavior: 'smooth' })
              }}
            />
            <textarea
              maxLength={500}
              aria-label="我的发现"
              value={entry.note ?? ''}
              onChange={(e) => save({ note: e.target.value })}
              placeholder="写下你的发现，自动保存在本机…"
            />
          </section>
        </div>
        <aside>
          <Question lesson={l} guess answer={entry.guess} select={(guess) => save({ guess })} />
          <Question
            lesson={l}
            answer={attempt ?? (entry.passed ? l.challenge.correct : undefined)}
            select={(i) => {
              setAttempt(i)
              save({ passed: i === l.challenge.correct || entry.passed })
            }}
          />
          <section id="finish" className="panel finish">
            <h3>
              {completed ? <Trophy /> : <Sparkles />}
              {completed ? '实验完成' : '探索进度'}
            </h3>
            <div className="checklist">
              {['做出猜想', '完成实验目标', '答对小挑战'].map((text, i) => (
                <span
                  key={text}
                  className={[entry.guess !== undefined, entry.solved, entry.passed][i] ? 'checked' : ''}
                >
                  <CircleCheck size={17} />
                  {text}
                </span>
              ))}
            </div>
            <p>
              <b>回到校园</b> {l.field}
            </p>
            <a className={completed ? 'primary' : 'secondary'} href={experiment(next.id)}>
              下一站 · {next.topic}
              <ArrowRight size={17} />
            </a>
          </section>
          <section className="panel related">
            <h3>
              <BookOpen />
              相关知识点
            </h3>
            {points
              .filter((p) => p.lab === l.id)
              .sort((a, b) => Number(termOf(b.chapter) === term) - Number(termOf(a.chapter) === term))
              .map((p) => (
                <a className="row" key={p.key} href={pointURL(p)}>
                  {termOf(p.chapter) !== term && `${terms[termOf(p.chapter)]} · `}
                  {p.name}
                  <ChevronRight size={17} />
                </a>
              ))}
          </section>
        </aside>
      </div>
    </article>
  )
}

function Notebook({ book, curriculum }: { book: Book; curriculum: Curriculum }) {
  const written = curriculum.labs
    .filter((l) => book[l.id]?.records?.length || book[l.id]?.note?.trim())
    .sort((a, b) => (book[b.id]?.updated ?? 0) - (book[a.id]?.updated ?? 0))
  return (
    <section className="paper">
      <div className="termHeading">
        <h1>实验笔记</h1>
        <TermTabs term={curriculum.term} page="notes" />
      </div>
      <p className="lead">在同一台设备上，回看你的实验数据和发现。</p>
      {written.length === 0 ? (
        <div className="empty">
          <NotebookPen size={42} />
          <h3>还没有实验笔记</h3>
          <p>做实验时点「记下这次」，就能在这里比较每次的结果。</p>
          <a className="primary" href={termURL(curriculum.term)}>
            去做实验
            <ArrowRight size={18} />
          </a>
        </div>
      ) : (
        <div className="pages">
          {written.map((l) => (
            <section key={l.id} className="panel journal">
              <a href={curriculum.experiment(l.id)}>
                <Tag subject={l.subject} />
                <h3>{l.title}</h3>
                <ChevronRight size={20} />
              </a>
              <Records lesson={l} entry={book[l.id]} />
              <p className="noteText">{book[l.id].note}</p>
            </section>
          ))}
        </div>
      )}
    </section>
  )
}

function Progress({ book, read, curriculum }: { book: Book; read: Set<string>; curriculum: Curriculum }) {
  const { term, labs, topics, experiment } = curriculum
  return (
    <section className="paper">
      <div className="termHeading">
        <h1>我的足迹</h1>
        <TermTabs term={term} page="progress" />
      </div>
      <p className="lead">猜一猜、完成目标、答对挑战，就能点亮一颗星。</p>
      <a className="reading bookProgress" href={termURL(term, 'catalog')}>
        <BookOpen size={20} />
        知识点已学 {topics.filter((p) => read.has(p.key)).length} / {topics.length}
        <ChevronRight size={18} />
      </a>
      <div className="pages">
        {(['数学', '科学'] as const).map((s) => {
          const group = labs.filter((l) => l.subject === s)
          const count = group.filter((l) => done(book[l.id])).length
          return (
            <div key={s} className="panel journal">
              <h3>
                <Tag subject={s} />
                {count} / {group.length} {count === group.length && <BadgeCheck />}
              </h3>
              {group.map((l) => (
                <a className="row" key={l.id} href={experiment(l.id)}>
                  <Star size={20} className={done(book[l.id]) ? 'gold' : ''} />
                  {l.title}
                  <ChevronRight size={18} />
                </a>
              ))}
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function App() {
  const [path, go] = useState(route)
  const [reset, clear] = useState(0)
  const [book, write] = useState<Book>(load)
  const [local, available] = useState(true)
  const current = locate(path)
  const { page, lesson, chapter, point } = current
  const destination = destinations.find((d) => d.page === page)
  const home = !lesson && page !== 'learn' && (!page || !destination)
  const learning = {
    read: new Set(points.filter((p) => book[p.key]?.learned).map((p) => p.key)),
    completed: new Set(lessons.filter((l) => done(book[l.id])).map((l) => l.id)),
  }
  const title = lesson?.title ?? point?.name ?? chapter?.name ?? destination?.name ?? '校园探索'
  useEffect(() => {
    document.title = `${title} · 好奇实验室`
  }, [title])
  useEffect(() => {
    const navigate = () => {
      const [id, from] = route().split('/')
      if (id === 'measure' && from === 'from-car') {
        write((previous) => {
          const trip = previous.car?.lastRun
          if (!trip) return previous
          const mm = distance(trip[0], trip[1])
          return { ...previous, measure: { ...previous.measure, values: [mm] } }
        })
      }
      go(route())
      scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(book))
    } catch {
      available(false)
    }
  }, [book])
  const trip = book.car?.lastRun
  return (
    <Navigation path={path} current={current} learning={learning} reset={() => clear((n) => n + 1)}>
      {!local && <p role="alert">当前无法写入浏览器存储，笔记和进度仅在本次打开时保留。</p>}
      <main className="wrap">
        {home && (
          <Home book={book} reset={reset} curriculum={current.curriculum} key={current.curriculum.term} />
        )}
        {!home && !lesson && page !== 'notes' && page !== 'progress' && (
          <Library
            current={current}
            path={path}
            learning={learning}
            toggle={(key) => write((prev) => ({ ...prev, [key]: { learned: !prev[key]?.learned } }))}
          />
        )}
        {lesson && (
          <Lab
            key={lesson.id}
            lesson={lesson}
            current={current}
            entry={book[lesson.id] ?? {}}
            imported={trip ? distance(trip[0], trip[1]) : undefined}
            save={(patch) => {
              const updated = Date.now()
              write((prev) => ({ ...prev, [lesson.id]: { ...prev[lesson.id], ...patch, updated } }))
            }}
          />
        )}
        {page === 'notes' && <Notebook book={book} curriculum={current.curriculum} />}
        {page === 'progress' && <Progress book={book} read={learning.read} curriculum={current.curriculum} />}
      </main>
      <footer className="wrap">
        <PencilLine size={16} /> 三年级 · 人教版数学与人教／鄂教版科学主题实验
      </footer>
    </Navigation>
  )
}
