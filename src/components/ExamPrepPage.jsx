import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  RotateCcw,
  Shuffle,
  Ticket,
  X,
} from 'lucide-react'
import { shuffledOrder } from '../lib/cards.js'
import { splitExamSteps } from '../lib/examPrep.js'
import {
  EXAM_STATUS_LEARNED,
  EXAM_STATUS_LEARNING,
  EXAM_STATUS_UNKNOWN,
  getExamProgress,
  setExamItemStatus,
} from '../lib/examProgress.js'
import { recordActivityDay } from '../lib/activity.js'
import { materialHref, subjectHref } from '../lib/router.js'
import Markdown from './Markdown.jsx'

// Подготовка к экзамену: материал разобран examPrep.js на билеты и элементы
// (callout-блоки основного файла). Три вида: обзор с билетами, просмотр билета
// целиком с блюром формулировок/доказательств и случайная тренировка по блокам.

function shuffled(list) {
  return shuffledOrder(list.length).map((index) => list[index])
}

function statusCountsFor(items, statuses) {
  let learned = 0
  let learning = 0
  let unknown = 0
  for (const item of items) {
    const status = statuses[item.id]
    if (status === EXAM_STATUS_LEARNED) learned += 1
    else if (status === EXAM_STATUS_LEARNING) learning += 1
    else if (status === EXAM_STATUS_UNKNOWN) unknown += 1
  }
  return { learned, learning, unknown, unmarked: items.length - learned - learning - unknown, total: items.length }
}

function StateButtons({ status, disabled, onStatus }) {
  return (
    <div className="exam-state-row" role="group" aria-label="Отметка знания элемента">
      <button
        type="button"
        className={`exam-state-btn is-unknown${status === EXAM_STATUS_UNKNOWN ? ' is-active' : ''}`}
        onClick={() => onStatus(EXAM_STATUS_UNKNOWN)}
        disabled={disabled}
        aria-pressed={status === EXAM_STATUS_UNKNOWN}
      >
        <X size={14} aria-hidden="true" />
        Не знаю
      </button>
      <button
        type="button"
        className={`exam-state-btn is-learning${status === EXAM_STATUS_LEARNING ? ' is-active' : ''}`}
        onClick={() => onStatus(EXAM_STATUS_LEARNING)}
        disabled={disabled}
        aria-pressed={status === EXAM_STATUS_LEARNING}
      >
        <BookOpen size={14} aria-hidden="true" />
        Подучить
      </button>
      <button
        type="button"
        className={`exam-state-btn is-learned${status === EXAM_STATUS_LEARNED ? ' is-active' : ''}`}
        onClick={() => onStatus(EXAM_STATUS_LEARNED)}
        disabled={disabled}
        aria-pressed={status === EXAM_STATUS_LEARNED}
      >
        <Check size={14} aria-hidden="true" />
        Выучил
      </button>
    </div>
  )
}

// Один элемент (callout-блок): тело по абзацам под блюром; клик по самому
// блюру раскрывает фрагмент, повторный клик скрывает обратно (поверх блюра —
// подсказка «Нажмите, чтобы раскрыть»). Оформление — те же md-callout классы,
// поэтому рамка/подпись/пристыковка доказательства работают как в рендере md.
function ExamItemBlock({ item, status, statusDisabled, onStatus }) {
  const steps = useMemo(() => splitExamSteps(item.body), [item.body])
  const [openSteps, setOpenSteps] = useState(() => new Set())
  const isProof = item.type === 'proof'
  const prompt = item.title || item.subsection || ''

  const toggleStep = (index, event) => {
    // Клики по ссылкам внутри раскрытого текста не должны закрывать фрагмент.
    if (event.target instanceof HTMLElement && event.target.closest('a,button,input,textarea,select')) return
    setOpenSteps((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const onStepKeyDown = (index) => (event) => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      toggleStep(index, event)
    }
  }

  return (
    <div className={`md-callout md-callout--${item.type} exam-item`}>
      <span className="md-callout-label">
        {item.label}
        {item.title ? ` ${item.title}` : ''}
      </span>
      {prompt && item.type !== 'section' && <p className="exam-item-prompt">{prompt}</p>}

      <div className="exam-item-steps">
        {steps.map((step, index) => {
          const visible = openSteps.has(index)
          return (
            <div
              key={index}
              className="exam-step"
              role="button"
              tabIndex={0}
              aria-expanded={visible}
              aria-label={
                isProof
                  ? `Шаг ${index + 1} доказательства: ${visible ? 'нажмите, чтобы скрыть' : 'нажмите, чтобы раскрыть'}`
                  : visible
                    ? 'Нажмите, чтобы скрыть фрагмент'
                    : 'Нажмите, чтобы раскрыть фрагмент'
              }
              onClick={(event) => toggleStep(index, event)}
              onKeyDown={onStepKeyDown(index)}
            >
              <div
                className={visible ? 'exam-revealed' : 'exam-blurred'}
                aria-hidden={!visible || undefined}
                {...(!visible ? { inert: true } : {})}
              >
                <Markdown source={step} />
              </div>
              {!visible && (
                <span className="exam-blur-hint" aria-hidden="true">
                  <span>Нажмите, чтобы раскрыть</span>
                </span>
              )}
            </div>
          )
        })}
        {steps.length === 0 && <p className="exam-item-empty">Пустой блок.</p>}
      </div>

      <StateButtons status={status} disabled={statusDisabled} onStatus={onStatus} />
    </div>
  )
}

const DRILL_FILTERS = [
  { key: 'all', label: 'Все блоки' },
  { key: 'definition', label: 'Только определения' },
  { key: 'theoremProof', label: 'Теоремы и доказательства' },
  { key: 'proof', label: 'Только доказательства' },
  { key: 'weak', label: 'Слабые (не знаю + подучить)' },
]

function drillPool(items, statuses, filter) {
  let pool = items
  if (filter === 'definition') pool = items.filter((item) => item.type === 'definition')
  else if (filter === 'proof') pool = items.filter((item) => item.type === 'proof')
  else if (filter === 'theoremProof') {
    pool = items.filter((item) =>
      ['theorem', 'lemma', 'proposition', 'corollary', 'property', 'proof'].includes(item.type),
    )
  } else if (filter === 'weak') {
    pool = items.filter(
      (item) => statuses[item.id] === EXAM_STATUS_UNKNOWN || statuses[item.id] === EXAM_STATUS_LEARNING,
    )
  }
  const buckets = { unknown: [], learning: [], unmarked: [], learned: [] }
  for (const item of pool) {
    const status = statuses[item.id]
    if (status === EXAM_STATUS_UNKNOWN) buckets.unknown.push(item)
    else if (status === EXAM_STATUS_LEARNING) buckets.learning.push(item)
    else if (status === EXAM_STATUS_LEARNED) buckets.learned.push(item)
    else buckets.unmarked.push(item)
  }
  return [
    ...shuffled(buckets.unknown),
    ...shuffled(buckets.learning),
    ...shuffled(buckets.unmarked),
    ...shuffled(buckets.learned),
  ]
}

function ExamDrill({ items, itemById, statuses, statusDisabled, onStatus, onExit }) {
  const [filter, setFilter] = useState('all')
  const [countInput, setCountInput] = useState('10')
  const [queue, setQueue] = useState(null)
  const [position, setPosition] = useState(0)
  const [results, setResults] = useState({})

  const poolSize = useMemo(
    () => drillPool(items, statuses, filter).length,
    [items, statuses, filter],
  )

  const start = useCallback(() => {
    const pool = drillPool(items, statuses, filter)
    const parsed = Number.parseInt(countInput, 10)
    const size = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), pool.length) : Math.min(10, pool.length)
    if (!size) return
    setQueue(pool.slice(0, size))
    setPosition(0)
    setResults({})
  }, [items, statuses, filter, countInput])

  const current = queue?.[position] ?? null

  const answer = useCallback(
    (status) => {
      if (!current) return
      onStatus(current.id, status)
      setResults((prev) => ({ ...prev, [current.id]: status }))
      setPosition((prev) => prev + 1)
    },
    [current, onStatus],
  )

  if (!queue) {
    return (
      <div className="voice-setup exam-drill-setup">
        <div className="cards-topic-chips chip-row" role="group" aria-label="Фильтр блоков">
          {DRILL_FILTERS.map((option) => (
            <button
              key={option.key}
              type="button"
              className={`chip${filter === option.key ? ' is-active' : ''}`}
              onClick={() => setFilter(option.key)}
              aria-pressed={filter === option.key}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="cards-exam">
          <label className="cards-exam-label" htmlFor="exam-drill-count">
            Вопросов
            <input
              id="exam-drill-count"
              className="cards-exam-input"
              type="number"
              min={1}
              max={Math.max(poolSize, 1)}
              value={countInput}
              onChange={(event) => setCountInput(event.target.value)}
            />
          </label>
          <button type="button" className="action-button" onClick={start} disabled={poolSize === 0}>
            <Shuffle size={15} aria-hidden="true" />
            Начать тренировку
          </button>
          <button type="button" className="cards-ghost-button" onClick={onExit}>
            К обзору
          </button>
        </div>
        <p className="cards-mode-note">
          {poolSize > 0
            ? `В подборке ${poolSize} блоков. Слабые (не знаю → подучить → новые → выученные) идут первыми. Сначала расскажите формулировку или доказательство вслух — потом раскрывайте и отмечайте себя.`
            : filter === 'weak'
              ? 'Слабых блоков пока нет: ничего не отмечено «Не знаю» или «Подучить».'
              : 'В такой подборке блоков нет.'}
        </p>
      </div>
    )
  }

  if (position >= queue.length) {
    const values = Object.values(results)
    const learned = values.filter((status) => status === EXAM_STATUS_LEARNED).length
    const learning = values.filter((status) => status === EXAM_STATUS_LEARNING).length
    const unknown = values.filter((status) => status === EXAM_STATUS_UNKNOWN).length
    return (
      <section className="daily-done" aria-label="Итог тренировки по блокам">
        <span className="daily-done-icon" aria-hidden="true">
          <GraduationCap size={26} />
        </span>
        <h2>Тренировка по блокам пройдена</h2>
        <p className="daily-done-stats">
          Выучил: {learned} · Подучить: {learning} · Не знаю: {unknown} · Всего: {queue.length}
        </p>
        <div className="daily-done-actions">
          <button
            type="button"
            className="action-button"
            onClick={() => {
              setResults({})
              setPosition(0)
            }}
          >
            <RotateCcw size={15} aria-hidden="true" />
            Ещё раз эти же
          </button>
          <button type="button" className="cards-ghost-button" onClick={() => setQueue(null)}>
            <Shuffle size={14} aria-hidden="true" />
            Новый набор
          </button>
          <button type="button" className="cards-ghost-button" onClick={onExit}>
            К обзору
          </button>
        </div>
      </section>
    )
  }

  const contextItem = current.attachedTo ? itemById.get(current.attachedTo) : null

  return (
    <div className="exam-drill">
      <div className="cards-progress" aria-hidden="true">
        <span style={{ width: `${((position + 1) / queue.length) * 100}%` }} />
      </div>
      <p className="cards-counter">
        {position + 1} / {queue.length}
        {current.subsection ? ` · ${current.subsection}` : ''}
      </p>
      <div className="md">
        {contextItem && (
          <div className="md-callout md-callout--theorem exam-drill-context">
            <span className="md-callout-label">
              {contextItem.label}
              {contextItem.title ? ` ${contextItem.title}` : ''}
            </span>
            <Markdown source={contextItem.body} />
          </div>
        )}
        <ExamItemBlock
          key={current.id}
          item={current}
          status={statuses[current.id] ?? null}
          statusDisabled={statusDisabled}
          onStatus={(_itemId, status) => answer(status)}
        />
      </div>
    </div>
  )
}

export default function ExamPrepPage({ material, initialBilet = '' }) {
  const bilets = useMemo(() => material.examBilets ?? [], [material])
  const items = useMemo(() => material.examItems ?? [], [material])
  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items])
  const [statuses, setStatuses] = useState({})
  const [progressLoaded, setProgressLoaded] = useState(false)

  const parsedBilet = Number.parseInt(initialBilet, 10)
  const initialBiletIndex = Number.isFinite(parsedBilet) ? Math.min(Math.max(parsedBilet, 0), Math.max(bilets.length - 1, 0)) : null
  const [view, setView] = useState(initialBiletIndex !== null && bilets.length ? 'bilet' : 'overview')
  const [activeBilet, setActiveBilet] = useState(initialBiletIndex ?? 0)

  useEffect(() => {
    let cancelled = false
    getExamProgress(material.id).then((progress) => {
      if (cancelled) return
      // Одноразовая миграция со старых позиционных ID (b<билет>i<порядковый>):
      // если у элемента ещё нет статуса, а по старому ID он был — переносим.
      const merged = { ...progress }
      const byBilet = new Map()
      for (const item of items) {
        const list = byBilet.get(item.biletIndex) ?? []
        list.push(item)
        byBilet.set(item.biletIndex, list)
      }
      for (const list of byBilet.values()) {
        list.forEach((item, ordinal) => {
          const legacyId = `b${item.biletIndex}i${ordinal}`
          if (progress[legacyId] && !merged[item.id]) {
            merged[item.id] = progress[legacyId]
            setExamItemStatus(material.id, item.id, progress[legacyId])
          }
        })
      }
      setStatuses(merged)
      setProgressLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [material.id, items])

  const setStatus = useCallback(
    (itemId, status) => {
      setStatuses((prev) => ({ ...prev, [itemId]: status }))
      setExamItemStatus(material.id, itemId, status)
      recordActivityDay()
    },
    [material.id],
  )

  const totals = useMemo(() => statusCountsFor(items, statuses), [items, statuses])
  const learnedPct = totals.total ? Math.round((totals.learned / totals.total) * 100) : 0

  const openBilet = useCallback((index) => {
    setActiveBilet(index)
    setView('bilet')
  }, [])

  const openRandomBilet = useCallback(() => {
    if (!bilets.length) return
    setActiveBilet(Math.floor(Math.random() * bilets.length))
    setView('bilet')
  }, [bilets.length])

  const crumbs = (
    <nav className="breadcrumbs" aria-label="Навигация">
      <a href="#/">Главная</a>
      <span className="breadcrumbs-sep">/</span>
      <a href={subjectHref(material.subjectId)}>{material.subjectName}</a>
      <span className="breadcrumbs-sep">/</span>
      <a href={materialHref(material.id)}>{material.title}</a>
      <span className="breadcrumbs-sep">/</span>
      <span className="breadcrumbs-current">Подготовка к экзамену</span>
    </nav>
  )

  if (!material.hasExamPrep) {
    return (
      <div className="exam-page">
        {crumbs}
        <header className="cards-head">
          <h1>Подготовка к экзамену</h1>
        </header>
        <p className="empty">
          Для этого материала подготовка к экзамену не включена (флаг examPrep в манифесте) или в
          тексте не нашлось блоков для тренировки.
        </p>
        <a className="back-link" href={materialHref(material.id)}>
          <ChevronLeft size={14} aria-hidden="true" />
          Вернуться к материалу
        </a>
      </div>
    )
  }

  if (view === 'drill') {
    return (
      <div className="exam-page">
        {crumbs}
        <header className="cards-head">
          <h1>Тренировка по блокам</h1>
          <p className="cards-sub">
            {material.title} · {items.length} блоков из {bilets.length} билетов
          </p>
        </header>
        <ExamDrill
          items={items}
          itemById={itemById}
          statuses={statuses}
          statusDisabled={!progressLoaded}
          onStatus={setStatus}
          onExit={() => setView('overview')}
        />
      </div>
    )
  }

  if (view === 'bilet') {
    const bilet = bilets[activeBilet]
    if (!bilet) {
      setView('overview')
    } else {
      const counts = statusCountsFor(bilet.items, statuses)
      const marked = counts.learned + counts.learning + counts.unknown
      return (
        <div className="exam-page">
          {crumbs}
          <header className="cards-head">
            <h1>{bilet.title}</h1>
            <p className="cards-sub">
              {material.title} · Отмечено {marked} из {counts.total} · Выучил: {counts.learned} ·
              Подучить: {counts.learning} · Не знаю: {counts.unknown}
            </p>
          </header>

          <div className="exam-bilet-nav">
            <button type="button" className="cards-ghost-button" onClick={() => setView('overview')}>
              <ChevronLeft size={14} aria-hidden="true" />
              Все билеты
            </button>
            <span className="exam-bilet-nav-mid">
              <button
                type="button"
                className="icon-button"
                onClick={() => setActiveBilet((prev) => Math.max(0, prev - 1))}
                disabled={activeBilet === 0}
                aria-label="Предыдущий билет"
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <span className="cards-counter">
                Билет {activeBilet + 1} / {bilets.length}
              </span>
              <button
                type="button"
                className="icon-button"
                onClick={() => setActiveBilet((prev) => Math.min(bilets.length - 1, prev + 1))}
                disabled={activeBilet === bilets.length - 1}
                aria-label="Следующий билет"
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </span>
          </div>

          <div className="md exam-bilet" key={activeBilet}>
            {bilet.segments.map((segment, index) => {
              if (segment.kind === 'heading') return <h3 key={index}>{segment.text}</h3>
              if (segment.kind === 'text') return <Markdown key={index} source={segment.md} />
              return (
                <ExamItemBlock
                  key={segment.item.id}
                  item={segment.item}
                  status={statuses[segment.item.id] ?? null}
                  statusDisabled={!progressLoaded}
                  onStatus={setStatus}
                />
              )
            })}
            {bilet.items.length === 0 && <p className="empty">В этом билете пока нет блоков для тренировки.</p>}
          </div>

          <a className="back-link" href={materialHref(material.id)}>
            <ChevronLeft size={14} aria-hidden="true" />
            Вернуться к материалу
          </a>
        </div>
      )
    }
  }

  return (
    <div className="exam-page">
      {crumbs}
      <header className="cards-head">
        <h1>Подготовка к экзамену</h1>
        <p className="cards-sub">
          {material.title} · {bilets.length} билетов · {items.length} блоков
          {progressLoaded
            ? ` · Выучил: ${totals.learned} · Подучить: ${totals.learning} · Не знаю: ${totals.unknown} · Не отмечено: ${totals.unmarked}`
            : ' · Загрузка прогресса…'}
        </p>
      </header>

      <div className="exam-overview-progress" aria-hidden="true">
        <span style={{ width: `${learnedPct}%` }} />
      </div>

      <div className="cards-modes">
        <div className="cards-exam">
          <button type="button" className="action-button" onClick={openRandomBilet}>
            <Ticket size={15} aria-hidden="true" />
            Случайный билет
          </button>
          <button type="button" className="cards-ghost-button" onClick={() => setView('drill')}>
            <Shuffle size={14} aria-hidden="true" />
            Тренировка по блокам
          </button>
        </div>
        <p className="cards-mode-note">
          Открывайте билеты целиком и рассказывайте доказательства по шагам (абзацы под блюром),
          либо тренируйте блоки в случайном порядке. Отметки: «выучил», «подучить», «не знаю» — у
          каждого блока своя.
        </p>
      </div>

      <div className="exam-bilet-grid">
        {bilets.map((bilet, index) => {
          const counts = statusCountsFor(bilet.items, statuses)
          const pct = counts.total ? Math.round((counts.learned / counts.total) * 100) : 0
          return (
            <button
              key={bilet.index}
              type="button"
              className="exam-bilet-card"
              onClick={() => openBilet(index)}
              aria-label={`Открыть ${bilet.title}`}
            >
              <span className="exam-bilet-card-title">{bilet.title}</span>
              <span className="exam-bilet-card-meta">
                Блоков: {counts.total} · Выучил {counts.learned}
                {counts.learning ? ` · Подучить ${counts.learning}` : ''}
                {counts.unknown ? ` · Не знаю ${counts.unknown}` : ''}
              </span>
              <span className="exam-bilet-card-bar" aria-hidden="true">
                <span style={{ width: `${pct}%` }} />
              </span>
            </button>
          )
        })}
      </div>

      <a className="back-link" href={materialHref(material.id)}>
        <ChevronLeft size={14} aria-hidden="true" />
        Вернуться к материалу
      </a>
    </div>
  )
}
