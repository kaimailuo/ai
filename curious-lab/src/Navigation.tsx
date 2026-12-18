import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  FlaskConical,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Star,
  X,
} from 'lucide-react'
import {
  chapters,
  termURL,
  inChapter,
  chapterLabs,
  labURL,
  progress,
  pointURL,
  unitURL,
  type Learning,
  type Location,
} from './knowledge'
import { destinations, searchItems, Status, UnitIcon, TermTabs } from './Library'

type NavigationProps = { current: Location; learning: Learning; path: string; reset: () => void }

const sections = [
  ['guess', '猜一猜'],
  ['bench', '实验台'],
  ['challenge', '小挑战'],
  ['journal', '写笔记'],
  ['finish', '探索进度'],
]
function LabContents({ dismiss }: { dismiss?: () => void }) {
  return (
    <div className="labContents">
      <strong>本课目录</strong>
      {sections.map(([id, label]) => (
        <button
          key={id}
          onClick={() => {
            dismiss?.()
            requestAnimationFrame(() => {
              const section = document.getElementById(id)
              if (!section) return
              section.tabIndex = -1
              section.focus({ preventScroll: true })
              section.scrollIntoView({ block: 'start' })
            })
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function Finder({ close, current }: { close: () => void; current: Location }) {
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const q = query.toLowerCase().trim()
  const matches = searchItems(current.curriculum).filter((item) =>
    q ? [item.label, item.group, item.words].join(' ').toLowerCase().includes(q) : item.group === '常用页面',
  )
  matches.sort(
    (a, b) => Number(b.label.toLowerCase().includes(q)) - Number(a.label.toLowerCase().includes(q)),
  )
  useEffect(() => {
    input.current?.focus()
  }, [])
  return (
    <div
      className="finder"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter' && e.target === input.current && matches.length) {
          e.preventDefault()
          location.hash = matches[0].href
          close()
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          const choices = [input.current, ...e.currentTarget.querySelectorAll('a')]
          const index = choices.indexOf(e.target as HTMLAnchorElement)
          choices[(index + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length]?.focus()
        }
      }}
    >
      <div className="findField">
        <Search size={21} />
        <input
          ref={input}
          type="search"
          aria-label="全站搜索"
          placeholder="搜索知识点、实验、工具…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="square" aria-label="关闭搜索" onClick={close}>
          <X size={19} />
        </button>
      </div>
      <div className="findList" key={q}>
        <p role="status">{q ? `找到 ${matches.length} 条结果` : '常用页面'}</p>
        {matches.map((m) => (
          <a key={m.href + m.label} href={m.href} onClick={close}>
            {m.label}
            <small>{m.group}</small>
            <ChevronRight size={16} />
          </a>
        ))}
        {!matches.length && <p>换个关键词试试，比如「磁极」或「分数」。</p>}
      </div>
    </div>
  )
}

function Sidebar({
  current,
  learning,
  path,
  reset,
  hide,
  find,
  mobile,
}: NavigationProps & { hide: () => void; find: () => void; mobile: boolean }) {
  const { page, chapter, lesson, point } = current
  const [expanded, setExpanded] = useState<string[]>(() => (chapter ? [chapter.id] : []))
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (chapter) setExpanded((prev) => (prev.includes(chapter.id) ? prev : [...prev, chapter.id]))
  }, [chapter, path])
  useEffect(() => {
    const position = () => {
      const tree = list.current
      if (!tree) return
      const active = tree.querySelector('[aria-current="page"]')
      if (!active) {
        if (!chapter) tree.scrollTop = 0
        return
      }
      const rect = active.getBoundingClientRect(),
        bounds = tree.getBoundingClientRect()
      if (rect.top < bounds.top + 4 || rect.bottom > bounds.bottom - 4)
        tree.scrollTop += rect.top - bounds.top - bounds.height / 2 + rect.height / 2
    }
    const frame = requestAnimationFrame(position)
    window.addEventListener('resize', position)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', position)
    }
  }, [path, chapter])
  const { term, topics, labs, groups } = current.curriculum
  const count = labs.filter((l) => learning.completed.has(l.id)).length
  return (
    <div
      className="side"
      role="navigation"
      aria-label="学习导航"
      onClick={(e) => {
        const a = (e.target as Element).closest('a')
        if (!a) return
        if (a.hash === termURL(term)) reset()
        if (mobile) hide()
      }}
    >
      <div className="sideHead">
        <a className="brand" href={termURL(term)}>
          <img width="35" height="38" src="./seed.svg" alt="" />
          好奇实验室
        </a>
        <button className="square" aria-label="收起菜单" onClick={hide}>
          {mobile ? <X size={20} /> : <PanelLeftClose size={19} />}
        </button>
      </div>
      <button className="findButton" onClick={find}>
        <Search size={17} />
        搜索知识点、实验<kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl '}K</kbd>
      </button>
      <div className="tree" ref={list}>
        {destinations
          .filter((d) => d.page !== 'progress' && d.page !== 'catalog')
          .map((d) => (
            <a
              className="sideLink"
              key={d.page}
              href={termURL(term, d.page)}
              aria-current={page === d.page ? 'page' : undefined}
            >
              <d.icon size={18} />
              {d.name}
            </a>
          ))}
        <a
          href={termURL(term, 'catalog')}
          className="treeTitle"
          aria-current={page === 'catalog' ? 'page' : undefined}
        >
          <BookOpen size={18} />
          知识点目录{' '}
          <small>
            {topics.filter((p) => learning.read.has(p.key)).length} / {topics.length} 已学
          </small>
          <ChevronRight size={15} />
        </a>
        <TermTabs term={term} page={page === 'learn' || lesson ? 'catalog' : page} />
        {groups.map((group, i) => (
          <div key={group} className={`treeGroup group${i % 3}`}>
            <h3>{group}</h3>
            {chapters
              .filter((ch) => ch.group === group)
              .map((ch) => {
                const open = expanded.includes(ch.id)
                const selected = ch === chapter
                const topics = inChapter(ch)
                return (
                  <div key={ch.id}>
                    <div className={'branch' + (selected ? ' selected' : '')}>
                      <a
                        href={unitURL(ch)}
                        aria-current={selected && !lesson && !point ? 'page' : undefined}
                        onClick={() => {
                          if (!open) setExpanded([...expanded, ch.id])
                        }}
                      >
                        <UnitIcon chapter={ch} />
                        {ch.name}
                        <small>{progress(ch, learning.read)}</small>
                      </a>
                      <button
                        aria-label={`${open ? '收起' : '展开'}${ch.name}`}
                        aria-expanded={open}
                        onClick={() =>
                          setExpanded(open ? expanded.filter((id) => id !== ch.id) : [...expanded, ch.id])
                        }
                      >
                        <ChevronDown size={15} />
                      </button>
                    </div>
                    {open && (
                      <div className="leaves">
                        {topics.map((p) => (
                          <a
                            key={p.key}
                            href={pointURL(p)}
                            aria-current={!lesson && point === p ? 'page' : undefined}
                          >
                            <Status checked={learning.read.has(p.key)} />
                            {p.name}
                          </a>
                        ))}
                        {chapterLabs(ch).map((l) => (
                          <a
                            key={l.id}
                            className="sideLab"
                            href={labURL(
                              topics.find((p) => p === point && p.lab === l.id) ??
                                topics.find((p) => p.lab === l.id)!,
                            )}
                            aria-current={selected && lesson === l ? 'page' : undefined}
                          >
                            {learning.completed.has(l.id) ? (
                              <CircleCheck size={16} aria-label="已完成" />
                            ) : (
                              <FlaskConical size={16} />
                            )}
                            {l.title}
                          </a>
                        ))}
                        {selected && lesson && <LabContents dismiss={mobile ? hide : undefined} />}
                      </div>
                    )}
                  </div>
                )
              })}
          </div>
        ))}
      </div>
      <a
        href={termURL(term, 'progress')}
        className="footProgress"
        aria-current={page === 'progress' ? 'page' : undefined}
      >
        <div>
          <Star size={19} className="gold" />
          我的足迹
          <small>
            {count} / {labs.length} 个实验
          </small>
        </div>
        <span>
          <i style={{ width: `${(count / labs.length) * 100}%` }} />
        </span>
      </a>
    </div>
  )
}

export function Navigation(props: NavigationProps & { children: ReactNode }) {
  const [collapsed, collapse] = useState(false)
  const [modal, setModal] = useState<'menu' | 'search'>()
  const dialog = useRef<HTMLDialogElement>(null)
  const close = () => setModal(undefined)
  const find = () => setModal('search')
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        find()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  useEffect(() => {
    close()
  }, [props.path])
  useEffect(() => {
    const box = dialog.current
    if (!modal || !box) return
    box.showModal()
    return () => box.close()
  }, [modal])
  const { current, learning, reset, path, children } = props
  const shared = { current, learning, reset, path, find }
  return (
    <div className={collapsed ? 'shell collapsed' : 'shell'}>
      {!collapsed && (
        <div className="rail">
          <Sidebar {...shared} mobile={false} hide={() => collapse(true)} />
        </div>
      )}
      <div className="content">
        <header className="compactBar">
          <div className="wrap">
            <button className="square openMenu" aria-label="打开菜单" onClick={() => setModal('menu')}>
              <Menu size={22} />
            </button>
            <button className="square expandRail" aria-label="展开侧栏" onClick={() => collapse(false)}>
              <PanelLeftOpen size={21} />
            </button>
            <a className="brand" href={termURL(current.curriculum.term)} onClick={reset}>
              <img width="30" height="32" src="./seed.svg" alt="" />
              好奇实验室
            </a>
            <a href={termURL(current.curriculum.term, 'catalog')} className="compactIndex">
              <BookOpen size={17} />
              知识目录
            </a>
            <button className="square" aria-label="打开搜索" onClick={find}>
              <Search size={20} />
            </button>
          </div>
        </header>
        {children}
      </div>
      <dialog
        ref={dialog}
        className={modal === 'menu' ? 'drawer' : 'palette'}
        aria-label={modal === 'menu' ? '学习菜单' : '全站搜索'}
        onCancel={close}
        onClick={(e) => {
          if (e.target === e.currentTarget) close()
        }}
      >
        {modal === 'menu' && <Sidebar {...shared} mobile hide={close} />}
        {modal === 'search' && <Finder close={close} current={current} />}
      </dialog>
    </div>
  )
}
