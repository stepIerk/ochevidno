import { useCallback, useEffect, useRef, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import 'react-pdf/dist/Page/TextLayer.css'
import { ChevronLeft, ChevronRight, Download, ExternalLink, Minus, Plus } from 'lucide-react'
import { subjectHref } from '../lib/router.js'

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

function resolveSrc(src) {
  if (typeof src !== 'string' || !src.startsWith('/')) return src
  const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : import.meta.env.BASE_URL + '/'
  return base + src.slice(1)
}

export default function PdfView({ material }) {
  const [numPages, setNumPages] = useState(0)
  const [pageNumber, setPageNumber] = useState(1)
  const [scale, setScale] = useState(1)
  const [containerWidth, setContainerWidth] = useState(0)
  const [loadError, setLoadError] = useState(null)
  const containerRef = useRef(null)

  const url = resolveSrc(material.pdf)

  useEffect(() => {
    const node = containerRef.current
    if (!node) return undefined
    const update = () => setContainerWidth(node.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const onLoadSuccess = useCallback(({ numPages: total }) => {
    setNumPages(total)
    setLoadError(null)
  }, [])

  const onLoadError = useCallback((error) => {
    setLoadError(error?.message ?? 'Не удалось загрузить PDF')
  }, [])

  const goTo = useCallback(
    (next) => {
      if (!numPages) return
      const value = Math.min(Math.max(1, next), numPages)
      setPageNumber(value)
    },
    [numPages],
  )

  const pageWidth = containerWidth ? Math.min(containerWidth, 1100) : undefined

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
        <div className="material-actions">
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

      <div className="pdf-toolbar">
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

      <div className="pdf-stage" ref={containerRef}>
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
            onLoadSuccess={onLoadSuccess}
            onLoadError={onLoadError}
            loading={<div className="pdf-loading">Загрузка документа…</div>}
            error={<div className="pdf-loading">Ошибка загрузки</div>}
          >
            <Page
              pageNumber={pageNumber}
              scale={scale}
              width={pageWidth}
              renderTextLayer
              renderAnnotationLayer
              loading={<div className="pdf-loading">Загрузка страницы…</div>}
            />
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
    </div>
  )
}
