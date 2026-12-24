import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Mark from 'mark.js'
import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock, FileCheck, FlipHorizontal, GraduationCap, Hash, ListTree, TextSearch, X } from 'lucide-react'
import { getSiblings, materialStats } from '../lib/content.js'
import { extractToc } from '../lib/markdown.js'
import { escapeRegExp } from '../lib/search.js'
import { cardsHref, examHref, materialHref, subjectHref, testHref } from '../lib/router.js'
import { getReadingProgress, recordReadingProgress } from '../lib/readingProgress.js'
import Markdown from './Markdown.jsx'
import Toc from './Toc.jsx'
import TypeBadge from './TypeBadge.jsx'

const HIGHLIGHT_CLASS = 'md-hit'
const HIGHLIGHT_ACTIVE = 'md-hit-active'

export default function MaterialView({ material, initialQuery }) {
  const toc = useMemo(() => extractToc(material.raw, 4), [material])
  const stats = useMemo(() => materialStats(material), [material])
  const siblings = useMemo(() => getSiblings(material), [material])
  const articleRef = useRef(null)
  const inputRef = useRef(null)
  const [activeHeading, setActiveHeading] = useState('')
  const [savedProgress] = useState(() => getReadingProgress(material.id))
  const readingBarRef = useRef(null)
  const latestReadingRef = useRef(null)
  const saveTimerRef = useRef(0)
  const [query, setQuery] = useState(initialQuery ?? '')
  const [matchCount, setMatchCount] = useState(0)
  const [activeMatch, setActiveMatch] = useState(0)
  const [tocOpen, setTocOpen] = useState(false)

  const resolveHeadingNode = useCallback((item) => {
    const direct = document.getElementById(item.id)
    if (direct) return direct
    const root = articleRef.current
    if (!root) return null
    const probe = item.text.slice(0, 48)
    return (
      Array.from(root.querySelectorAll('h1, h2, h3, h4')).find((heading) => {
        const text = heading.textContent.replace(/\s+/g, ' ').trim()
        return text === item.text || text.startsWith(probe)
      }) ?? null
    )
  }, [])

  useEffect(() => {
    if (!toc.length) return undefined
    const resolved = toc
      .map((item) => {
        const node = resolveHeadingNode(item)
        return node ? { id: item.id, text: item.text, node } : null
      })
      .filter(Boolean)
    if (!resolved.length) return undefined
    let raf = 0
    const update = () => {
      let currentItem = resolved[0]
      for (const item of resolved) {
        if (item.node.getBoundingClientRect().top <= 110) currentItem = item
      }
      setActiveHeading(currentItem.id)

      const doc = document.documentElement
      const max = doc.scrollHeight - window.innerHeight
      const pct = max > 0 ? Math.min(Math.max(Math.round((window.scrollY / max) * 100), 0), 100) : 0
      if (readingBarRef.current) readingBarRef.current.style.width = `${pct}%`
      if (pct >= 1) {
        latestReadingRef.current = {
          pct,
          headingId: currentItem.id,
          headingText: currentItem.text,
        }
        if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
        saveTimerRef.current = window.setTimeout(() => {
          saveTimerRef.current = 0
          if (latestReadingRef.current) {
            recordReadingProgress(material.id, latestReadingRef.current)
          }
        }, 400)
      }
    }
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(update)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
      // Дописываем последнюю позицию при уходе со страницы.
      if (latestReadingRef.current && latestReadingRef.current.pct >= 1) {
        recordReadingProgress(material.id, latestReadingRef.current)
      }
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [toc, resolveHeadingNode, material.id])

  useEffect(() => {
    if (!tocOpen) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setTocOpen(false)
    }
    window.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
    }
  }, [tocOpen])

  const focusMatch = useCallback((index, smooth = true) => {
    const root = articleRef.current
    if (!root) return
    const hits = root.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`)
    if (!hits.length) return
    const target = ((index % hits.length) + hits.length) % hits.length
    hits.forEach((element) => element.classList.remove(HIGHLIGHT_ACTIVE))
    const element = hits[target]
    element.classList.add(HIGHLIGHT_ACTIVE)
    element.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
    setActiveMatch(target + 1)
  }, [])

  useEffect(() => {
    const root = articleRef.current
    if (!root) return undefined
    const marker = new Mark(root)
    const term = query.trim()
    marker.unmark({
      className: HIGHLIGHT_CLASS,
      done: () => {
        if (!term) {
          setMatchCount(0)
          setActiveMatch(0)
          return
        }
        let count = 0
        marker.markRegExp(new RegExp(escapeRegExp(term), 'giu'), {
          className: HIGHLIGHT_CLASS,
          exclude: ['.katex', 'script', 'style'],
          each: () => {
            count += 1
          },
          done: () => {
            setMatchCount(count)
            if (count > 0) requestAnimationFrame(() => focusMatch(0, false))
          },
        })
      },
    })
    return () => marker.unmark({ className: HIGHLIGHT_CLASS })
  }, [query, material.id, focusMatch])

  const step = useCallback(
    (delta) => {
      const root = articleRef.current
      if (!root) return
      const hits = root.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`)
      if (!hits.length) return
      const current = activeMatch > 0 ? activeMatch - 1 : 0
      focusMatch(current + delta, true)
    },
    [activeMatch, focusMatch],
  )

  const navigateToHeading = useCallback(
    (item) => {
      const target = resolveHeadingNode(item)
      if (!target) return
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    },
    [resolveHeadingNode],
  )

  const continueReading = useCallback(() => {
    const saved = getReadingProgress(material.id) ?? savedProgress
    if (!saved) return
    if (saved.headingId || saved.headingText) {
      const node = resolveHeadingNode({
        id: saved.headingId ?? '',
        text: saved.headingText ?? '',
      })
      if (node) {
        node.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
    }
    const doc = document.documentElement
    const max = doc.scrollHeight - window.innerHeight
    if (max > 0) {
      window.scrollTo({ top: (max * saved.pct) / 100, behavior: 'smooth' })
    }
  }, [material.id, resolveHeadingNode, savedProgress])

  const hasQuery = query.trim() !== ''

  return (
    <div className="material">
      <nav className="breadcrumbs" aria-label="Навигация">
        <a href="#/">Главная</a>
        <span className="breadcrumbs-sep">/</span>
        <a href={subjectHref(material.subjectId)}>{material.subjectName}</a>
        <span className="breadcrumbs-sep">/</span>
        <span className="breadcrumbs-current">{material.title}</span>
      </nav>

      <header className="material-head">
        <h1>{material.title}</h1>
        <div className="material-meta">
          <TypeBadge type={material.type} />
          <span className="material-meta-item">
            <Hash size={13} aria-hidden="true" />
            {toc.length} разделов
          </span>
          <span className="material-meta-item">
            <Clock size={13} aria-hidden="true" />
            {stats.minutes} мин чтения
          </span>
        </div>
        {savedProgress && (
          <div className="reading-progress" aria-hidden="true">
            <span ref={readingBarRef} style={{ width: `${savedProgress.pct}%` }} />
          </div>
        )}
        {savedProgress && savedProgress.pct < 100 && (
          <div className="material-actions continue-actions">
            <button type="button" className="action-button continue-button" onClick={continueReading}>
              <BookOpen size={15} aria-hidden="true" />
              Продолжить чтение
              <span
                className="action-button-count continue-count"
                title={savedProgress.headingText ?? undefined}
              >
                {savedProgress.pct}%
                {savedProgress.headingText ? ` · ${savedProgress.headingText}` : ''}
              </span>
            </button>
          </div>
        )}
        {(material.cardsCount > 0 || material.hasTest || material.hasExamPrep) && (
          <div className="material-actions">
            {material.cardsCount > 0 && (
              <a className="action-button" href={cardsHref(material.id)}>
                <FlipHorizontal size={15} aria-hidden="true" />
                Проверить знания
                <span className="action-button-count">{material.cardsCount}</span>
              </a>
            )}
            {material.hasTest && (
              <a className="action-button" href={testHref(material.id)}>
                <FileCheck size={15} aria-hidden="true" />
                Пройти тест
                <span className="action-button-count">{material.testCount}</span>
              </a>
            )}
            {material.hasExamPrep && (
              <a className="action-button" href={examHref(material.id)}>
                <GraduationCap size={15} aria-hidden="true" />
                Подготовка к экзамену
                <span className="action-button-count">{material.examBilets.length}</span>
              </a>
            )}
          </div>
        )}
      </header>

      <div className="material-toolbar">
        <button
          type="button"
          className="toc-toggle"
          onClick={() => setTocOpen(true)}
          aria-expanded={tocOpen}
          aria-label="Открыть содержание"
        >
          <ListTree size={15} aria-hidden="true" />
          Содержание
        </button>
        <div className="find">
          <TextSearch size={15} className="find-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                step(event.shiftKey ? -1 : 1)
              }
              if (event.key === 'Escape') setQuery('')
            }}
            placeholder="Поиск в тексте…"
            aria-label="Поиск в тексте материала"
          />
          {query !== '' && (
            <button
              type="button"
              className="find-clear"
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
              aria-label="Очистить поиск"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="find-status" aria-live="polite">
          {hasQuery && (matchCount > 0 ? `${activeMatch || 1} / ${matchCount}` : 'не найдено')}
        </div>
        <div className="find-nav">
          <button
            type="button"
            className="icon-button"
            onClick={() => step(-1)}
            disabled={matchCount === 0}
            aria-label="Предыдущее совпадение"
          >
            <ChevronUp size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => step(1)}
            disabled={matchCount === 0}
            aria-label="Следующее совпадение"
          >
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {tocOpen && (
        <div
          className="toc-sheet-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setTocOpen(false)
          }}
        >
          <div className="toc-sheet" role="dialog" aria-modal="true" aria-label="Содержание">
            <div className="toc-sheet-head">
              <span>Содержание</span>
              <button
                type="button"
                className="icon-button"
                onClick={() => setTocOpen(false)}
                aria-label="Закрыть содержание"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <Toc
              items={toc}
              activeId={activeHeading}
              onNavigate={(item) => {
                navigateToHeading(item)
                setTocOpen(false)
              }}
            />
          </div>
        </div>
      )}

      <div className="material-body">
        <article className="md" ref={articleRef}>
          <Markdown source={material.raw} />
        </article>
        <aside className="toc-desktop">
          <p className="toc-title">Содержание</p>
          <Toc items={toc} activeId={activeHeading} onNavigate={navigateToHeading} />
        </aside>
      </div>

      <nav className="pager" aria-label="Соседние материалы">
        {siblings.prev ? (
          <a className="pager-link pager-prev" href={materialHref(siblings.prev.id)}>
            <span className="pager-hint">
              <ChevronLeft size={13} aria-hidden="true" />
              Предыдущий
            </span>
            <span className="pager-title">{siblings.prev.title}</span>
          </a>
        ) : (
          <span />
        )}
        {siblings.next ? (
          <a className="pager-link pager-next" href={materialHref(siblings.next.id)}>
            <span className="pager-hint">
              Следующий
              <ChevronRight size={13} aria-hidden="true" />
            </span>
            <span className="pager-title">{siblings.next.title}</span>
          </a>
        ) : (
          <span />
        )}
      </nav>
    </div>
  )
}
