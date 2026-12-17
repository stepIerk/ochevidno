import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, Mic, RotateCcw, Shuffle, Ticket, Zap } from 'lucide-react'
import { materialHref, subjectHref } from '../lib/router.js'
import { buildTicket, groupCardsByTopic, shuffledOrder } from '../lib/cards.js'
import {
  CARD_STATUS_FORGOT,
  CARD_STATUS_LEARNED,
  CARD_STATUS_VOICE_WRONG,
  getCardProgress,
  setCardStatus,
} from '../lib/cardProgress.js'
import { recordActivityDay } from '../lib/activity.js'
import { useVoiceSettings } from '../lib/voiceSettings.js'
import FlashcardDeck from './FlashcardDeck.jsx'
import VoiceSession from './VoiceSession.jsx'

function cardsWord(count) {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'карточка'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'карточки'
  return 'карточек'
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  )
}

function identityOrder(length) {
  return Array.from({ length }, (_, index) => index)
}

function topicLabel(name, index) {
  if (/^\d+\./.test(name)) return name
  return `${index + 1}. ${name}`
}

function shuffledIndices(indices) {
  return shuffledOrder(indices.length).map((index) => indices[index])
}

// Лента номеров карточек для режима «Весь материал»: одна строка со скроллом
// по горизонтали. Точка над номером — статус карточки: залитая — выучено,
// полая — забыто, без точки — ещё не отмечено. Номера идут по порядку карточек
// в материале, поэтому при перемешивании клик всё равно ведёт к той же карточке.
function CardIndexStrip({ cards, statuses, currentCardIndex, onSelect }) {
  const stripRef = useRef(null)
  const itemRefs = useRef(new Map())
  const scrolledRef = useRef(false)

  // Текущий номер всегда держим по центру ленты (первый раз — без анимации).
  useEffect(() => {
    const strip = stripRef.current
    const item = itemRefs.current.get(currentCardIndex)
    if (!strip || !item) return
    const left = Math.max(0, item.offsetLeft - strip.clientWidth / 2 + item.clientWidth / 2)
    if (!scrolledRef.current) {
      scrolledRef.current = true
      strip.scrollLeft = left
      return
    }
    strip.scrollTo({ left, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [currentCardIndex])

  return (
    <div className="cards-index">
      <div className="cards-index-head">
        <span className="cards-index-title">Номера карточек</span>
        <span className="cards-index-legend" aria-hidden="true">
          <span className="cards-index-legend-item">
            <span className="cards-index-dot is-learned" />
            Выучено
          </span>
          <span className="cards-index-legend-item">
            <span className="cards-index-dot is-forgot" />
            Забыто
          </span>
          <span className="cards-index-legend-item">
            <span className="cards-index-dot is-voice-wrong" />
            Неверно (голос)
          </span>
        </span>
      </div>
      <div className="cards-index-strip" ref={stripRef} role="group" aria-label="Карточки по номерам">
        {cards.map((item, cardIndex) => {
          const status = statuses[item.id] ?? null
          const isCurrent = cardIndex === currentCardIndex
          const statusLabel =
            status === CARD_STATUS_LEARNED
              ? 'выучено'
              : status === CARD_STATUS_FORGOT
                ? 'забыто'
                : status === CARD_STATUS_VOICE_WRONG
                  ? 'неверно голосом'
                  : 'не отмечено'
          return (
            <button
              key={item.id}
              ref={(element) => {
                if (element) itemRefs.current.set(cardIndex, element)
                else itemRefs.current.delete(cardIndex)
              }}
              type="button"
              className={`cards-index-item${status ? ` is-${status}` : ''}${isCurrent ? ' is-current' : ''}`}
              onClick={() => onSelect(cardIndex)}
              aria-current={isCurrent ? 'true' : undefined}
              aria-label={`Карточка ${cardIndex + 1} — ${statusLabel}${isCurrent ? ', текущая' : ''}`}
              title={
                item.topic
                  ? `${cardIndex + 1}. ${item.topic} — ${statusLabel}`
                  : `Карточка ${cardIndex + 1} — ${statusLabel}`
              }
            >
              <span className={`cards-index-dot${status ? ` is-${status}` : ''}`} aria-hidden="true" />
              <span className="cards-index-number">{cardIndex + 1}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Ежедневная подборка по одному материалу: сначала забытые, затем новые,
// при нехватке — уже выученные для повторения. Всего — заданное количество.
function dailyDeckIndices(cards, countValue, statusMap) {
  const total = cards.length
  if (total === 0) return []
  const parsed = Number.parseInt(countValue, 10)
  const size = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), total) : Math.min(10, total)

  const forgot = []
  const voiceWrong = []
  const fresh = []
  const learned = []
  cards.forEach((card, index) => {
    const status = statusMap[card.id]
    if (status === CARD_STATUS_FORGOT) forgot.push(index)
    else if (status === CARD_STATUS_VOICE_WRONG) voiceWrong.push(index)
    else if (status === CARD_STATUS_LEARNED) learned.push(index)
    else fresh.push(index)
  })
  return [
    ...shuffledIndices(forgot),
    ...shuffledIndices(voiceWrong),
    ...shuffledIndices(fresh),
    ...shuffledIndices(learned),
  ].slice(0, size)
}

export default function CardsPage({ material, initialMode = '', initialCount = '' }) {
  const cards = material.cards
  const total = cards.length
  const topicGroups = useMemo(() => groupCardsByTopic(cards), [cards])
  const hasModes = topicGroups.length >= 2

  const [mode, setMode] = useState(() =>
    initialMode === 'daily' || initialMode === 'forgotten' || initialMode === 'voiceWrong' || initialMode === 'voice'
      ? initialMode
      : 'all',
  )
  const [selectedTopic, setSelectedTopic] = useState(() => topicGroups[0]?.name ?? null)
  const [shuffleAll, setShuffleAll] = useState(false)
  const [examCount, setExamCount] = useState(() => String(Math.min(12, Math.max(1, total))))
  const [dailyCount, setDailyCount] = useState(() => {
    const parsed = Number.parseInt(initialCount, 10)
    return String(Number.isFinite(parsed) && parsed > 0 ? parsed : Math.min(10, Math.max(1, total)))
  })
  const [ticket, setTicket] = useState(null)
  const [order, setOrder] = useState(() => identityOrder(total))
  const [baseOrder, setBaseOrder] = useState(() => identityOrder(total))
  const [position, setPosition] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [shuffled, setShuffled] = useState(false)
  const [motion, setMotion] = useState(null)
  const [statuses, setStatuses] = useState({})
  const [progressLoaded, setProgressLoaded] = useState(false)
  const [voiceSettings, updateVoiceSettings] = useVoiceSettings()
  const swipeStart = useRef(null)
  const suppressClick = useRef(false)
  const timersRef = useRef([])

  const deckTotal = order.length
  const card = cards[order[position]] ?? null

  const parsedExamCount = Number.parseInt(examCount, 10)
  const ticketSize = Number.isFinite(parsedExamCount)
    ? Math.min(Math.max(parsedExamCount, 1), total)
    : Math.min(12, Math.max(1, total))

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  useEffect(() => {
    let cancelled = false
    getCardProgress(material.id).then((progress) => {
      if (cancelled) return
      setStatuses(progress)
      setProgressLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [material.id])

  const statusCounts = useMemo(() => {
    let learned = 0
    let forgot = 0
    let voiceWrong = 0
    for (const item of cards) {
      const status = statuses[item.id]
      if (status === CARD_STATUS_LEARNED) learned += 1
      else if (status === CARD_STATUS_FORGOT) forgot += 1
      else if (status === CARD_STATUS_VOICE_WRONG) voiceWrong += 1
    }
    return { learned, forgot, voiceWrong }
  }, [cards, statuses])

  const currentStatus = card ? (statuses[card.id] ?? null) : null

  const applyDeck = useCallback(
    (indices) => {
      clearTimers()
      setMotion(null)
      setOrder(indices)
      setBaseOrder(indices)
      setPosition(0)
      setFlipped(false)
      setShuffled(false)
    },
    [clearTimers],
  )

  const deckForMode = useCallback(
    (nextMode, topicName) => {
      if (nextMode === 'topic' && topicName) {
        const group = topicGroups.find((item) => item.name === topicName)
        if (group) return [...group.indices]
      }
      if (nextMode === 'exam' && ticket) return [...ticket]
      if (nextMode === 'daily') return dailyDeckIndices(cards, dailyCount, statuses)
      if (nextMode === 'forgotten') {
        return cards.flatMap((item, index) => (statuses[item.id] === CARD_STATUS_FORGOT ? [index] : []))
      }
      if (nextMode === 'voiceWrong') {
        return cards.flatMap((item, index) => (statuses[item.id] === CARD_STATUS_VOICE_WRONG ? [index] : []))
      }
      if (nextMode === 'all' && shuffleAll) return shuffledOrder(total)
      return identityOrder(total)
    },
    [topicGroups, ticket, shuffleAll, total, cards, statuses, dailyCount],
  )

  // Стартовый режим из ссылки (например, ежедневная тренировка с дашборда:
  // `#/cards/<id>?mode=daily&count=10`) применяем один раз после загрузки прогресса.
  // Корректировка состояния во время рендера (паттерн React), а не в эффекте.
  const [initialApplied, setInitialApplied] = useState(false)
  if (
    progressLoaded &&
    !initialApplied &&
    (initialMode === 'daily' || initialMode === 'forgotten' || initialMode === 'voiceWrong')
  ) {
    setInitialApplied(true)
    const indices = deckForMode(initialMode)
    setOrder(indices)
    setBaseOrder(indices)
    setPosition(0)
    setFlipped(false)
    setShuffled(false)
  }

  const goToPosition = useCallback(
    (targetPosition) => {
      if (deckTotal === 0) return
      const target = Math.min(Math.max(targetPosition, 0), deckTotal - 1)
      if (target === position || motion) return
      if (prefersReducedMotion()) {
        setPosition(target)
        setFlipped(false)
        return
      }
      clearTimers()
      const dir = target > position ? 'next' : 'prev'
      setMotion({ dir, phase: 'out' })
      timersRef.current.push(
        window.setTimeout(() => {
          setPosition(target)
          setFlipped(false)
          setMotion({ dir, phase: 'in' })
          timersRef.current.push(window.setTimeout(() => setMotion(null), 240))
        }, 200),
      )
    },
    [position, deckTotal, motion, clearTimers],
  )

  const move = useCallback(
    (delta) => goToPosition(position + delta),
    [goToPosition, position],
  )

  // Карточка (по её номеру в материале) → позиция в текущей колоде.
  const positionByCard = useMemo(
    () => new Map(order.map((cardIndex, deckPosition) => [cardIndex, deckPosition])),
    [order],
  )

  const goToCard = useCallback(
    (cardIndex) => {
      const target = positionByCard.get(cardIndex)
      if (target !== undefined) goToPosition(target)
    },
    [positionByCard, goToPosition],
  )

  const flip = useCallback(() => {
    if (motion) return
    setFlipped((value) => !value)
  }, [motion])

  const mark = useCallback(
    (status) => {
      if (!card || !flipped || motion || !progressLoaded) return
      const cardId = card.id
      const cardIndex = order[position]
      const previousStatus = statuses[cardId] ?? null

      // Оптимистично обновляем UI, сохранение в IndexedDB идёт следом.
      setStatuses((prev) => ({ ...prev, [cardId]: status }))
      setCardStatus(material.id, cardId, status)
      recordActivityDay()

      if (
        (mode === 'forgotten' || mode === 'voiceWrong' || mode === 'daily') &&
        (previousStatus === CARD_STATUS_FORGOT || previousStatus === CARD_STATUS_VOICE_WRONG) &&
        status === CARD_STATUS_LEARNED
      ) {
        // В подборках «Забытые», «Неверные (голос)» и «Ежедневная» выученная карточка сразу покидает колоду.
        const nextOrder = order.filter((_, index) => index !== position)
        clearTimers()
        setMotion(null)
        setOrder(nextOrder)
        setBaseOrder((prev) => prev.filter((index) => index !== cardIndex))
        setFlipped(false)
        setPosition(nextOrder.length ? Math.min(position, nextOrder.length - 1) : 0)
        return
      }

      if (position < deckTotal - 1) {
        move(1)
      } else {
        setFlipped(false)
      }
    },
    [card, flipped, motion, progressLoaded, order, position, mode, deckTotal, move, clearTimers, material.id, statuses],
  )

  // Вердикт голосового режима (Колючка / таймаут / пропуск / ручная правка):
  // статус ставит не клик по кнопке, а VoiceSession по итогам проверки.
  const handleVoiceStatus = useCallback(
    (cardId, status) => {
      setStatuses((prev) => ({ ...prev, [cardId]: status }))
      setCardStatus(material.id, cardId, status)
      recordActivityDay()
    },
    [material.id],
  )

  const selectMode = useCallback(
    (nextMode) => {
      if (nextMode === mode) return
      setMode(nextMode)
      if (nextMode === 'voice') {
        // Колода голосовой сессии живёт внутри VoiceSession; обычную здесь не трогаем.
        clearTimers()
        setMotion(null)
        setFlipped(false)
        return
      }
      if (nextMode === 'topic') {
        const name = selectedTopic ?? topicGroups[0]?.name ?? null
        setSelectedTopic(name)
        applyDeck(deckForMode('topic', name))
      } else if (nextMode === 'exam') {
        if (ticket) {
          applyDeck([...ticket])
        } else {
          clearTimers()
          setMotion(null)
          setOrder([])
          setBaseOrder([])
          setPosition(0)
          setFlipped(false)
          setShuffled(false)
        }
      } else {
        applyDeck(deckForMode(nextMode))
      }
    },
    [mode, selectedTopic, topicGroups, ticket, applyDeck, deckForMode, clearTimers],
  )

  const selectTopic = useCallback(
    (name) => {
      setSelectedTopic(name)
      setMode('topic')
      applyDeck(deckForMode('topic', name))
    },
    [applyDeck, deckForMode],
  )

  const toggleShuffleAll = (event) => {
    const next = event.target.checked
    setShuffleAll(next)
    if (mode === 'all') {
      applyDeck(next ? shuffledOrder(total) : identityOrder(total))
    }
  }

  const generateTicket = useCallback(() => {
    const next = buildTicket(cards, ticketSize)
    if (next.length === 0) return
    setTicket(next)
    setMode('exam')
    applyDeck(next)
  }, [cards, ticketSize, applyDeck])

  const rebuildDaily = useCallback(() => {
    applyDeck(dailyDeckIndices(cards, dailyCount, statuses))
  }, [applyDeck, cards, dailyCount, statuses])

  const shuffle = useCallback(() => {
    clearTimers()
    setMotion(null)
    setOrder((prev) => shuffledOrder(prev.length).map((index) => prev[index]))
    setPosition(0)
    setFlipped(false)
    setShuffled(true)
  }, [clearTimers])

  const reset = useCallback(() => {
    applyDeck([...baseOrder])
  }, [applyDeck, baseOrder])

  useEffect(() => {
    const onKey = (event) => {
      // В голосовом режиме карточкой управляет VoiceSession, а не эти клавиши:
      // «1/2» и переворот здесь означали бы отметки мимо вердикта Колючки.
      if (mode === 'voice') return
      const target = event.target
      const tag = target instanceof HTMLElement ? target.tagName : ''
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return
      if (event.key === ' ' || event.key === 'Enter') {
        if (tag === 'BUTTON' || tag === 'A') return
        event.preventDefault()
        flip()
      } else if (event.key === 'ArrowLeft') {
        move(-1)
      } else if (event.key === 'ArrowRight') {
        move(1)
      } else if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key === '1') {
        mark(CARD_STATUS_FORGOT)
      } else if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key === '2') {
        mark(CARD_STATUS_LEARNED)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flip, move, mark, mode])

  const onTouchStart = (event) => {
    const touch = event.touches[0]
    swipeStart.current = { x: touch.clientX, y: touch.clientY }
  }

  const onTouchEnd = (event) => {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start) return
    const touch = event.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      suppressClick.current = true
      window.setTimeout(() => {
        suppressClick.current = false
      }, 350)
      move(dx < 0 ? 1 : -1)
    }
  }

  const onCardClick = () => {
    if (suppressClick.current) return
    flip()
  }

  const countLabel =
    deckTotal > 0 && deckTotal !== total
      ? `${deckTotal} из ${total} ${cardsWord(total)}`
      : `${total} ${cardsWord(total)}`

  const progressLabel =
    progressLoaded && statusCounts.learned + statusCounts.forgot + statusCounts.voiceWrong > 0
      ? ` · Выучено: ${statusCounts.learned} · Забыто: ${statusCounts.forgot}${
          statusCounts.voiceWrong > 0 ? ` · Неверно голосом: ${statusCounts.voiceWrong}` : ''
        }`
      : ''

  return (
    <div className="cards-page">
      <nav className="breadcrumbs" aria-label="Навигация">
        <a href="#/">Главная</a>
        <span className="breadcrumbs-sep">/</span>
        <a href={subjectHref(material.subjectId)}>{material.subjectName}</a>
        <span className="breadcrumbs-sep">/</span>
        <a href={materialHref(material.id)}>{material.title}</a>
        <span className="breadcrumbs-sep">/</span>
        <span className="breadcrumbs-current">Проверка знаний</span>
      </nav>

      <header className="cards-head">
        <h1>Проверка знаний</h1>
        <p className="cards-sub">
          {material.title} · {countLabel}
          {progressLabel}
        </p>
      </header>

      {total > 0 && (
        <div className="cards-modes">
          <div className="cards-mode-tabs" role="tablist" aria-label="Режим тренировки">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'all'}
              className={`chip${mode === 'all' ? ' is-active' : ''}`}
              onClick={() => selectMode('all')}
            >
              Весь материал
            </button>
            {hasModes && (
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'topic'}
                className={`chip${mode === 'topic' ? ' is-active' : ''}`}
                onClick={() => selectMode('topic')}
              >
                По теме
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'daily'}
              className={`chip${mode === 'daily' ? ' is-active' : ''}`}
              onClick={() => selectMode('daily')}
              disabled={!progressLoaded}
              title={progressLoaded ? undefined : 'Загрузка прогресса…'}
            >
              <Zap size={13} aria-hidden="true" /> Ежедневная
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'forgotten'}
              className={`chip${mode === 'forgotten' ? ' is-active' : ''}`}
              onClick={() => selectMode('forgotten')}
              disabled={!progressLoaded}
              title={progressLoaded ? undefined : 'Загрузка прогресса…'}
            >
              Забытые{progressLoaded ? ` (${statusCounts.forgot})` : ''}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'voiceWrong'}
              className={`chip${mode === 'voiceWrong' ? ' is-active' : ''}`}
              onClick={() => selectMode('voiceWrong')}
              disabled={!progressLoaded}
              title={progressLoaded ? undefined : 'Загрузка прогресса…'}
            >
              Неверные (голос){progressLoaded ? ` (${statusCounts.voiceWrong})` : ''}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'voice'}
              className={`chip chip-kolyuchka${mode === 'voice' ? ' is-active' : ''}`}
              onClick={() => selectMode('voice')}
              title="Новая функция: диктуйте ответ голосом — распознает Whisper, проверит Колючка"
            >
              <Mic size={13} aria-hidden="true" /> Колючка
              <span className="kolyuchka-new-badge">новое</span>
            </button>
            {hasModes && (
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'exam'}
                className={`chip${mode === 'exam' ? ' is-active' : ''}`}
                onClick={() => selectMode('exam')}
              >
                Собрать билет
              </button>
            )}
          </div>

          {mode === 'all' && (
            <label className="cards-mode-option">
              <input type="checkbox" checked={shuffleAll} onChange={toggleShuffleAll} />
              Перемешать
            </label>
          )}

          {mode === 'topic' && (
            <div className="cards-topic-chips chip-row">
              {topicGroups.map((group, index) => (
                <button
                  key={group.name}
                  type="button"
                  title={`${group.name} — ${group.indices.length} ${cardsWord(group.indices.length)}`}
                  className={`chip${selectedTopic === group.name ? ' is-active' : ''}`}
                  onClick={() => selectTopic(group.name)}
                >
                  {topicLabel(group.name, index)} ({group.indices.length})
                </button>
              ))}
            </div>
          )}

          {mode === 'daily' && (
            <>
              <div className="cards-exam">
                <label className="cards-exam-label" htmlFor="cards-daily-count">
                  Вопросов
                  <input
                    id="cards-daily-count"
                    className="cards-exam-input"
                    type="number"
                    min={1}
                    max={total}
                    value={dailyCount}
                    onChange={(event) => setDailyCount(event.target.value)}
                  />
                </label>
                <button type="button" className="cards-ghost-button" onClick={rebuildDaily}>
                  <Zap size={14} aria-hidden="true" />
                  Новая подборка
                </button>
              </div>
              <p className="cards-mode-note">
                Ежедневная тренировка по этому материалу: сначала забытые, затем новые карточки.
                Выученная карточка покидает подборку.
              </p>
            </>
          )}

          {mode === 'forgotten' && (
            <p className="cards-mode-note">
              Только карточки, отмеченные «Забыл». Отметьте «Выучил» — карточка уйдёт из этой подборки.
            </p>
          )}

          {mode === 'voiceWrong' && (
            <p className="cards-mode-note">
              Только карточки, проваленные в голосовом режиме («Неверные (голос)» — отдельный тип,
              не «Забыто»). Отметьте «Выучил» — карточка уйдёт из этой подборки.
            </p>
          )}

          {mode === 'voice' && (
            <p className="cards-mode-note">
              Диктуйте ответ вслух на время: Whisper Turbo распознает речь, Колючка сверит текст с
              эталоном. Верно — карточка станет выученной, неверно — отдельной подборкой «Неверные
              (голос)». Нужен свой ключ Groq — настройка ниже.
            </p>
          )}

          {mode === 'exam' && (
            <div className="cards-exam">
              <label className="cards-exam-label" htmlFor="cards-exam-count">
                Вопросов
                <input
                  id="cards-exam-count"
                  className="cards-exam-input"
                  type="number"
                  min={1}
                  max={total}
                  value={examCount}
                  onChange={(event) => setExamCount(event.target.value)}
                />
              </label>
              <button type="button" className="cards-ghost-button" onClick={generateTicket}>
                <Ticket size={14} aria-hidden="true" />
                {ticket ? 'Новый билет' : 'Сформировать билет'}
              </button>
            </div>
          )}
        </div>
      )}

      {mode === 'voice' ? (
        <VoiceSession
          cards={cards}
          total={total}
          initialCount={initialCount}
          settings={voiceSettings}
          updateSettings={updateVoiceSettings}
          statuses={statuses}
          onStatusChange={handleVoiceStatus}
          onExit={() => selectMode('all')}
        />
      ) : card ? (
        <>
          {mode === 'all' && deckTotal > 1 && (
            <CardIndexStrip
              cards={cards}
              statuses={statuses}
              currentCardIndex={order[position]}
              onSelect={goToCard}
            />
          )}
          <FlashcardDeck
            card={card}
            status={currentStatus}
            flipped={flipped}
            motion={motion}
            position={position}
            deckTotal={deckTotal}
            onCardClick={onCardClick}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            onMove={move}
            onMark={mark}
            markDisabled={!progressLoaded}
            metaActions={(
              <>
                <button type="button" className="cards-ghost-button" onClick={shuffle}>
                  <Shuffle size={14} aria-hidden="true" />
                  Перемешать
                </button>
                {shuffled && (
                  <button type="button" className="cards-ghost-button" onClick={reset}>
                    <RotateCcw size={14} aria-hidden="true" />
                    Сброс
                  </button>
                )}
              </>
            )}
          />
        </>
      ) : total === 0 ? (
        <p className="empty">Для этого материала пока нет карточек.</p>
      ) : mode === 'forgotten' || mode === 'voiceWrong' ? (
        <div className="empty cards-empty">
          <p>
            {progressLoaded
              ? mode === 'voiceWrong'
                ? 'Карточек, проваленных Колючкой, пока нет. Пройдите режим «Колючка» — неверные ответы она отметит сюда.'
                : 'Забытых карточек пока нет. Переверните карточку и отметьте «Забыл» — она появится в этой подборке.'
              : 'Загрузка прогресса…'}
          </p>
          {progressLoaded && (
            <button type="button" className="action-button" onClick={() => selectMode('all')}>
              Весь материал
            </button>
          )}
        </div>
      ) : mode === 'exam' && !ticket ? (
        <p className="empty">Сформируйте билет, чтобы начать тренировку.</p>
      ) : (
        <p className="empty">Выберите карточки для тренировки.</p>
      )}

      <a className="back-link" href={materialHref(material.id)}>
        <ChevronLeft size={14} aria-hidden="true" />
        Вернуться к материалу
      </a>
    </div>
  )
}
