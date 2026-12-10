import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Mark from 'mark.js'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import 'react-pdf/dist/Page/TextLayer.css'
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  ExternalLink,
  File,
  ListTree,
  Minus,
  Plus,
  Rows3,
  TextSearch,
  X,
} from 'lucide-react'
import { subjectHref } from '../lib/router.js'
import { getReadingProgress, recordReadingProgress } from '../lib/readingProgress.js'
import { escapeRegExp } from '../lib/search.js'
import { findInPages, loadPageText, readOutline } from '../lib/pdfText.js'
import Toc from './Toc.jsx'

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

const MODE_KEY = 'ochevidno:pdf-view-mode'
const RENDER_BEFORE = 2
const RENDER_AFTER = 3
const SMALL_DOC_PAGES = 12
const HIGHLIGHT_CLASS = 'md-hit'
const HIGHLIGHT_ACTIVE = 'md-hit-active'
const SEARCH_DEBOUNCE = 220

function resolveSrc(src) {
  if (typeof src !== 'string' || !src.startsWith('/')) return src
  const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : import.meta.env.BASE_URL + '/'
  return base + src.slice(1)
}

function readMode() {
  try {
    return window.localStorage.getItem(MODE_KEY) === 'continuous' ? 'continuous' : 'paged'
  } catch {
    return 'paged'
  }
}

function headerOffset() {
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue('--header-h')
  const value = Number.parseFloat(raw)
  return Number.isFinite(value) ? value : 60
}

function renderRange(numPages, pageNumber, continuous) {
  const total = Math.max(numPages, 1)
  if (!continuous) return { start: pageNumber, end: pageNumber }
  if (total <= SMALL_DOC_PAGES) return { start: 1, end: total }
  return {
    start: Math.max(1, pageNumber - RENDER_BEFORE),
    end: Math.min(total, pageNumber + RENDER_AFTER),
  }
}

export default function PdfView({ material, initialQuery }) {
  const [numPages, setNumPages] = useState(0)
  const [pageNumber, setPageNumber] = useState(1)
  const [scale, setScale] = useState(1)
  const [mode, setMode] = useState(readMode)
  const [aspect, setAspect] = useState(0)
  const [containerWidth, setContainerWidth] = useState(0)
  const [loadError, setLoadError] = useState(null)
  const [query, setQuery] = useState(initialQuery ?? '')
  const [matches, setMatches] = useState([])
  const [activeIndex, setActiveIndex] = useState(0)
  const [searching, setSearching] = useState(false)
  const [outline, setOutline] = useState([])
  const [tocOpen, setTocOpen] = useState(false)
  const [textLayerReady, setTextLayerReady] = useState(0)
  const [savedProgress] = useState(() => getReadingProgress(material.id))
  const skipInitialSaveRef = useRef(true)

  const containerRef = useRef(null)
  const toolbarRef = useRef(null)
  const inputRef = useRef(null)
  const sheetRefs = useRef([])
  const syncFrameRef = useRef(0)
  const jumpFrameRef = useRef(0)
  const settleFrameRef = useRef(0)
  const settleAbortRef = useRef(null)
  const pagedAnchorRef = useRef(null)
  const modeRef = useRef(mode)
  const pdfRef = useRef(null)
  const pageTextRef = useRef([])
  const searchTokenRef = useRef(0)
  const searchTimerRef = useRef(0)
  const queryRef = useRef(query)
  const focusRef = useRef(null)

  const url = resolveSrc(material.pdf)
  const continuous = mode === 'continuous'
  const pageWidth = containerWidth ? Math.min(containerWidth, 1100) : undefined
  const hasQuery = query.trim() !== ''
  const activeMatch = matches.length ? Math.min(activeIndex, matches.length - 1) + 1 : 0

  const handleTextLayerRender = useCallback(() => {
    setTextLayerReady((value) => value + 1)
  }, [])

  const runSearch = useCallback((rawQuery, pageCount) => {
    const term = rawQuery.trim()
    const pdf = pdfRef.current
    searchTokenRef.current += 1
    const token = searchTokenRef.current
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current)
      searchTimerRef.current = 0
    }
    focusRef.current = null
    setQuery(rawQuery)
    setActiveIndex(0)
    if (!term || !pdf || !pageCount) {
      setMatches([])
      setSearching(false)
      return
    }
    setMatches([])
    setSearching(true)
    searchTimerRef.current = setTimeout(() => {
      searchTimerRef.current = 0
      loadPageText(pdf, pageCount, pageTextRef.current)
        .then((pages) => {
          if (searchTokenRef.current !== token) return
          const found = findInPages(pages, term)
          setMatches(found)
          setActiveIndex(0)
          setSearching(false)
          focusRef.current = found.length
            ? { page: found[0].page, localIndex: found[0].localIndex, smooth: false }
            : null
        })
        .catch(() => {
          if (searchTokenRef.current !== token) return
          setMatches([])
          setSearching(false)
        })
    }, SEARCH_DEBOUNCE)
  }, [])

  useEffect(() => {
    queryRef.current = query
  }, [query])

  const onLoadSuccess = useCallback((pdf) => {
    pdfRef.current = pdf
    pageTextRef.current = []
    setNumPages(pdf.numPages)
    setLoadError(null)
    pdf
      .getPage(1)
      .then((page) => {
        const viewport = page.getViewport({ scale: 1 })
        if (viewport.width > 0) setAspect(viewport.height / viewport.width)
      })
      .catch(() => undefined)
    readOutline(pdf)
      .then((items) => setOutline(items))
      .catch(() => setOutline([]))
    if (queryRef.current.trim()) runSearch(queryRef.current, pdf.numPages)
  }, [runSearch])

  const onLoadError = useCallback((error) => {
    setLoadError(error?.message ?? 'Не удалось загрузить PDF')
  }, [])

  // Запоминаем текущую страницу для кнопки «Продолжить чтение».
  // Первая запись после загрузки пропускается, иначе стартовая страница 1
  // затёрла бы сохранённую позицию до того, как пользователь успеет нажать кнопку.
  useEffect(() => {
    if (!numPages) return
    if (skipInitialSaveRef.current) {
      skipInitialSaveRef.current = false
      return
    }
    recordReadingProgress(material.id, {
      page: pageNumber,
      pages: numPages,
      pct: Math.round((pageNumber / numPages) * 100),
    })
  }, [pageNumber, numPages, material.id])

  const syncFromScroll = useCallback(() => {
    const toolbar = toolbarRef.current
    const marker = (toolbar ? toolbar.getBoundingClientRect().bottom : 0) + 24
    const sheets = sheetRefs.current
    let current = 0
    for (let index = 0; index < sheets.length; index += 1) {
      const node = sheets[index]
      if (!node) continue
      if (node.getBoundingClientRect().top <= marker) current = index + 1
      else break
    }
    if (current > 0) setPageNumber(current)
  }, [])

  const requestSync = useCallback(() => {
    if (syncFrameRef.current) cancelAnimationFrame(syncFrameRef.current)
    syncFrameRef.current = requestAnimationFrame(() => {
      syncFrameRef.current = 0
      syncFromScroll()
    })
  }, [syncFromScroll])

  const jumpTo = useCallback((target) => {
    if (jumpFrameRef.current) cancelAnimationFrame(jumpFrameRef.current)
    let attempts = 0
    let restTop = null
    let stable = 0
    const step = () => {
      attempts += 1
      const node = sheetRefs.current[target - 1]
      if (node) {
        const top = node.getBoundingClientRect().top
        if (restTop === null || Math.abs(top - restTop) > 1) {
          node.scrollIntoView({ behavior: 'instant', block: 'start' })
          restTop = node.getBoundingClientRect().top
          stable = 0
        } else {
          stable += 1
        }
      }
      if (stable < 10 && attempts < 120) jumpFrameRef.current = requestAnimationFrame(step)
      else jumpFrameRef.current = 0
    }
    jumpFrameRef.current = requestAnimationFrame(step)
  }, [])

  const scrollToPage = useCallback(
    (value) => {
      requestAnimationFrame(() => {
        const node = sheetRefs.current[value - 1]
        if (node) node.scrollIntoView({ behavior: 'smooth', block: 'start' })
        else jumpTo(value)
      })
    },
    [jumpTo],
  )

  const settleScrollTo = useCallback((target) => {
    if (settleFrameRef.current) cancelAnimationFrame(settleFrameRef.current)
    if (settleAbortRef.current) settleAbortRef.current()
    let attempts = 0
    let stable = 0
    const stop = () => {
      if (settleFrameRef.current) cancelAnimationFrame(settleFrameRef.current)
      settleFrameRef.current = 0
      settleAbortRef.current = null
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchstart', stop)
      window.removeEventListener('keydown', stop)
    }
    const step = () => {
      attempts += 1
      if (Math.abs(window.scrollY - target) > 1) {
        window.scrollTo({ top: target, behavior: 'instant' })
        stable = 0
      } else {
        stable += 1
      }
      if (stable < 8 && attempts < 150) settleFrameRef.current = requestAnimationFrame(step)
      else stop()
    }
    settleAbortRef.current = stop
    window.addEventListener('wheel', stop, { passive: true })
    window.addEventListener('touchstart', stop, { passive: true })
    window.addEventListener('keydown', stop)
    settleFrameRef.current = requestAnimationFrame(step)
  }, [])

  const stageTopAnchor = useCallback(() => {
    const stage = containerRef.current
    const toolbar = toolbarRef.current
    if (!stage || !toolbar) return null
    return Math.max(
      0,
      Math.round(
        window.scrollY +
          stage.getBoundingClientRect().top -
          headerOffset() -
          toolbar.getBoundingClientRect().height -
          16,
      ),
    )
  }, [])

  const goTo = useCallback(
    (next, options = {}) => {
      const { stageScroll = true } = options
      if (!numPages) return
      const value = Math.min(Math.max(1, next), numPages)
      setPageNumber(value)
      if (continuous) {
        scrollToPage(value)
        return
      }
      if (!stageScroll) return
      const anchor = stageTopAnchor()
      if (anchor !== null) settleScrollTo(anchor)
    },
    [numPages, continuous, scrollToPage, settleScrollTo, stageTopAnchor],
  )

  const changeMode = useCallback(
    (next) => {
      if (next === mode) return
      if (next === 'paged' && mode === 'continuous') pagedAnchorRef.current = stageTopAnchor()
      setMode(next)
      try {
        window.localStorage.setItem(MODE_KEY, next)
      } catch {
        // ignore storage failures
      }
    },
    [mode, stageTopAnchor],
  )

  useEffect(() => {
    const stage = containerRef.current
    if (!stage) return undefined
    let cancelled = false
    let attempt = 0
    let timer = 0

    const applyMarks = () => {
      if (cancelled) return
      const term = query.trim()
      if (!term || !matches.length) return
      const active = matches[activeIndex] ?? matches[0]
      if (!active) return
      const pageEl = stage.querySelector(`.react-pdf__Page[data-page-number="${active.page}"]`)
      const layer = pageEl?.querySelector('.react-pdf__Page__textContent')
      if (!layer || !layer.children.length) {
        // the match lives on a page that is not rendered yet (or is still rendering)
        if (attempt === 0 && active.page !== pageNumber) goTo(active.page)
        attempt += 1
        if (attempt <= 80) timer = setTimeout(applyMarks, 50)
        return
      }
      new Mark(layer).markRegExp(new RegExp(escapeRegExp(term), 'giu'), {
        className: HIGHLIGHT_CLASS,
        done: () => {
          const hits = layer.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`)
          if (!hits.length) return
          const pending = focusRef.current
          const wantsFocus = Boolean(pending) && pending.page === active.page
          const localIndex = wantsFocus ? pending.localIndex : active.localIndex
          const target = Math.min(Math.max(0, localIndex), hits.length - 1)
          hits.forEach((element) => element.classList.remove(HIGHLIGHT_ACTIVE))
          const element = hits[target]
          element.classList.add(HIGHLIGHT_ACTIVE)
          if (wantsFocus) {
            focusRef.current = null
            element.scrollIntoView({ block: 'center', behavior: pending.smooth ? 'smooth' : 'instant' })
          }
        },
      })
    }

    new Mark(stage).unmark({ className: HIGHLIGHT_CLASS })
    applyMarks()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, matches, activeIndex, pageNumber, textLayerReady, goTo])

  const focusMatch = useCallback(
    (delta) => {
      if (!matches.length) return
      const next = (((activeIndex + delta) % matches.length) + matches.length) % matches.length
      const active = matches[next]
      setActiveIndex(next)
      focusRef.current = { page: active.page, localIndex: active.localIndex, smooth: true }
      if (active.page !== pageNumber) goTo(active.page, { stageScroll: false })
    },
    [matches, activeIndex, pageNumber, goTo],
  )

  const navigateToToc = useCallback(
    (item) => {
      if (item.page) goTo(item.page)
      setTocOpen(false)
    },
    [goTo],
  )

  const activeTocId = useMemo(() => {
    if (!outline.length) return ''
    let current = outline[0].id
    for (const item of outline) {
      if (item.page <= pageNumber) current = item.id
    }
    return current
  }, [outline, pageNumber])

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

  useEffect(() => {
    const node = containerRef.current
    if (!node) return undefined
    const update = () => setContainerWidth(node.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!continuous) return undefined
    window.addEventListener('scroll', requestSync, { passive: true, capture: true })
    window.addEventListener('resize', requestSync)
    requestSync()
    return () => {
      window.removeEventListener('scroll', requestSync, { capture: true })
      window.removeEventListener('resize', requestSync)
      if (syncFrameRef.current) {
        cancelAnimationFrame(syncFrameRef.current)
        syncFrameRef.current = 0
      }
    }
  }, [continuous, requestSync])

  useEffect(() => {
    if (continuous) requestSync()
  }, [continuous, containerWidth, scale, numPages, aspect, requestSync])

  useEffect(() => {
    const previous = modeRef.current
    modeRef.current = mode
    if (previous === mode) return undefined

    if (mode === 'continuous') {
      jumpTo(pageNumber)
      return undefined
    }

    const anchor = pagedAnchorRef.current
    pagedAnchorRef.current = null
    if (anchor !== null) settleScrollTo(anchor)
    return undefined
  }, [mode, pageNumber, jumpTo, settleScrollTo])

  useEffect(
    () => () => {
      if (syncFrameRef.current) cancelAnimationFrame(syncFrameRef.current)
      if (jumpFrameRef.current) cancelAnimationFrame(jumpFrameRef.current)
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
      if (settleAbortRef.current) settleAbortRef.current()
      else if (settleFrameRef.current) cancelAnimationFrame(settleFrameRef.current)
    },
    [],
  )

  const total = Math.max(numPages, 1)
  const { start, end } = renderRange(numPages, pageNumber, continuous)
  const renderedWidth = pageWidth ? pageWidth * scale : 0
  const reservedHeight = aspect > 0 && renderedWidth > 0 ? Math.round(renderedWidth * aspect) : 0

  return (
    <div className="pdf-view">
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
          <span className="material-meta-item">PDF-документ</span>
          {numPages > 0 && <span className="material-meta-item">{numPages} стр.</span>}
        </div>
        {savedProgress && numPages > 0 && (
          <div className="reading-progress" aria-hidden="true">
            <span style={{ width: `${Math.round((pageNumber / numPages) * 100)}%` }} />
          </div>
        )}
        <div className="material-actions">
          {savedProgress && savedProgress.page > 1 && numPages > 0 && (
            <button
              type="button"
              className="action-button continue-button"
              onClick={() => goTo(savedProgress.page)}
            >
              <BookOpen size={15} aria-hidden="true" />
              Продолжить чтение
              <span className="action-button-count continue-count">
                стр. {savedProgress.page}
                {savedProgress.pages ? ` из ${savedProgress.pages}` : ''} · {savedProgress.pct}%
              </span>
            </button>
          )}
          <a className="action-button" href={url} target="_blank" rel="noreferrer">
            <ExternalLink size={15} aria-hidden="true" />
            Открыть в новой вкладке
          </a>
          <a className="action-button" href={url} download>
            <Download size={15} aria-hidden="true" />
            Скачать
          </a>
        </div>
      </header>

      <div className="pdf-toolbar" ref={toolbarRef}>
        <div className="pdf-nav">
          <button type="button" className="icon-button" onClick={() => goTo(pageNumber - 1)} disabled={pageNumber <= 1} aria-label="Предыдущая страница">
            <ChevronLeft size={15} aria-hidden="true" />
          </button>
          <label className="pdf-page-input">
            <input
              type="number"
              min={1}
              max={numPages || 1}
              value={pageNumber}
              onChange={(event) => goTo(Number(event.target.value))}
              aria-label="Номер страницы"
            />
            <span>/ {numPages || '—'}</span>
          </label>
          <button type="button" className="icon-button" onClick={() => goTo(pageNumber + 1)} disabled={numPages === 0 || pageNumber >= numPages} aria-label="Следующая страница">
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>

        {outline.length > 0 && (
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
        )}

        <div className="find">
          <TextSearch size={15} className="find-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => runSearch(event.target.value, numPages)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                focusMatch(event.shiftKey ? -1 : 1)
              }
              if (event.key === 'Escape') runSearch('', 0)
            }}
            placeholder="Поиск в тексте…"
            aria-label="Поиск в тексте PDF"
          />
          {query !== '' && (
            <button
              type="button"
              className="find-clear"
              onClick={() => {
                runSearch('', 0)
                inputRef.current?.focus()
              }}
              aria-label="Очистить поиск"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="find-status" aria-live="polite">
          {hasQuery && (searching ? '…' : matches.length ? `${activeMatch} / ${matches.length}` : 'не найдено')}
        </div>
        <div className="find-nav">
          <button
            type="button"
            className="icon-button"
            onClick={() => focusMatch(-1)}
            disabled={matches.length === 0}
            aria-label="Предыдущее совпадение"
          >
            <ChevronUp size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => focusMatch(1)}
            disabled={matches.length === 0}
            aria-label="Следующее совпадение"
          >
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="pdf-mode" role="group" aria-label="Режим просмотра">
          <button
            type="button"
            className={`pdf-mode-button${continuous ? '' : ' is-active'}`}
            aria-pressed={!continuous}
            title="Показывать по одной странице"
            onClick={() => changeMode('paged')}
          >
            <File size={14} aria-hidden="true" />
            <span className="pdf-mode-label">Страницы</span>
          </button>
          <button
            type="button"
            className={`pdf-mode-button${continuous ? ' is-active' : ''}`}
            aria-pressed={continuous}
            title="Листать документ вниз"
            onClick={() => changeMode('continuous')}
          >
            <Rows3 size={14} aria-hidden="true" />
            <span className="pdf-mode-label">Скролл</span>
          </button>
        </div>

        <div className="pdf-zoom">
          <button type="button" className="icon-button" onClick={() => setScale((value) => Math.max(0.5, +(value - 0.25).toFixed(2)))} aria-label="Уменьшить">
            <Minus size={15} aria-hidden="true" />
          </button>
          <span className="pdf-zoom-value">{Math.round(scale * 100)}%</span>
          <button type="button" className="icon-button" onClick={() => setScale((value) => Math.min(3, +(value + 0.25).toFixed(2)))} aria-label="Увеличить">
            <Plus size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {outline.length > 0 && tocOpen && (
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
            <Toc items={outline} activeId={activeTocId} onNavigate={navigateToToc} />
          </div>
        </div>
      )}

      <div className={`material-body pdf-body${outline.length ? '' : ' no-toc'}`}>
        <div className={`pdf-stage${continuous ? ' is-continuous' : ''}`} ref={containerRef}>
          {loadError ? (
            <div className="pdf-error">
              <p>Не удалось показать PDF.</p>
              <p className="pdf-error-detail">{loadError}</p>
              <a className="action-button" href={url} target="_blank" rel="noreferrer">
                Открыть в браузере
              </a>
            </div>
          ) : (
            <Document
              file={url}
              suspense={false}
              onLoadSuccess={onLoadSuccess}
              onLoadError={onLoadError}
              loading={<div className="pdf-loading">Загрузка документа…</div>}
              error={<div className="pdf-loading">Ошибка загрузки</div>}
            >
              {continuous ? (
                Array.from({ length: total }, (_, index) => index + 1).map((value) => {
                  const inWindow = value >= start && value <= end
                  return (
                    <div
                      key={value}
                      className={`pdf-sheet${inWindow ? '' : ' is-empty'}`}
                      data-page={value}
                      ref={(node) => {
                        sheetRefs.current[value - 1] = node
                      }}
                      style={
                        renderedWidth
                          ? {
                              width: `${renderedWidth}px`,
                              ...(reservedHeight ? { minHeight: `${reservedHeight}px` } : null),
                            }
                          : undefined
                      }
                    >
                      {inWindow && (
                        <Page
                          pageNumber={value}
                          scale={scale}
                          width={pageWidth}
                          suspense={false}
                          renderTextLayer
                          renderAnnotationLayer
                          loading={<div className="pdf-loading">Загрузка страницы…</div>}
                          onRenderSuccess={requestSync}
                          onRenderTextLayerSuccess={handleTextLayerRender}
                        />
                      )}
                    </div>
                  )
                })
              ) : (
                <Page
                  pageNumber={pageNumber}
                  scale={scale}
                  width={pageWidth}
                  suspense={false}
                  renderTextLayer
                  renderAnnotationLayer
                  loading={<div className="pdf-loading">Загрузка страницы…</div>}
                  onRenderTextLayerSuccess={handleTextLayerRender}
                />
              )}
            </Document>
          )}
        </div>

        {numPages > 1 && (
          <nav className="pager" aria-label="Страницы">
            <button
              type="button"
              className="pager-link pager-prev"
              onClick={() => goTo(pageNumber - 1)}
              disabled={pageNumber <= 1}
            >
              <span className="pager-hint">
                <ChevronLeft size={13} aria-hidden="true" />
                Предыдущая
              </span>
              <span className="pager-title">Страница {Math.max(1, pageNumber - 1)}</span>
            </button>
            <button
              type="button"
              className="pager-link pager-next"
              onClick={() => goTo(pageNumber + 1)}
              disabled={pageNumber >= numPages}
            >
              <span className="pager-hint">
                Следующая
                <ChevronRight size={13} aria-hidden="true" />
              </span>
              <span className="pager-title">Страница {Math.min(numPages, pageNumber + 1)}</span>
            </button>
          </nav>
        )}

        {outline.length > 0 && (
          <aside className="toc-desktop">
            <p className="toc-title">Содержание</p>
            <Toc items={outline} activeId={activeTocId} onNavigate={navigateToToc} />
          </aside>
        )}
      </div>
    </div>
  )
}
