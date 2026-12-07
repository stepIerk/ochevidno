import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, FlipHorizontal, RotateCcw, Shuffle, Ticket } from 'lucide-react'
import { materialHref, subjectHref } from '../lib/router.js'
import { buildTicket, groupCardsByTopic, shuffledOrder } from '../lib/cards.js'
import Markdown from './Markdown.jsx'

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

export default function CardsPage({ material }) {
  const cards = material.cards
  const total = cards.length
  const topicGroups = useMemo(() => groupCardsByTopic(cards), [cards])
  const hasModes = topicGroups.length >= 2

  const [mode, setMode] = useState('all')
  const [selectedTopic, setSelectedTopic] = useState(() => topicGroups[0]?.name ?? null)
  const [shuffleAll, setShuffleAll] = useState(false)
  const [examCount, setExamCount] = useState(() => String(Math.min(12, Math.max(1, total))))
  const [ticket, setTicket] = useState(null)
  const [order, setOrder] = useState(() => identityOrder(total))
  const [baseOrder, setBaseOrder] = useState(() => identityOrder(total))
  const [position, setPosition] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [shuffled, setShuffled] = useState(false)
  const [motion, setMotion] = useState(null)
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
      if (nextMode === 'all' && shuffleAll) return shuffledOrder(total)
      return identityOrder(total)
    },
    [topicGroups, ticket, shuffleAll, total],
  )

  const move = useCallback(
    (delta) => {
      if (deckTotal === 0) return
      const target = Math.min(Math.max(position + delta, 0), deckTotal - 1)
      if (target === position || motion) return
      if (prefersReducedMotion()) {
        setPosition(target)
        setFlipped(false)
        return
      }
      clearTimers()
      const dir = delta > 0 ? 'next' : 'prev'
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

  const flip = useCallback(() => {
    if (motion) return
    setFlipped((value) => !value)
  }, [motion])

  const selectMode = useCallback(
    (nextMode) => {
      if (nextMode === mode) return
      setMode(nextMode)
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
        applyDeck(deckForMode('all'))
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
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flip, move])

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
        </p>
      </header>

      {hasModes && (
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
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'topic'}
              className={`chip${mode === 'topic' ? ' is-active' : ''}`}
              onClick={() => selectMode('topic')}
            >
              По теме
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'exam'}
              className={`chip${mode === 'exam' ? ' is-active' : ''}`}
              onClick={() => selectMode('exam')}
            >
              Собрать билет
            </button>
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

      {card ? (
        <section className="cards-deck" aria-label="Карточки для повторения">
          <div className="cards-progress">
            <span style={{ width: `${((position + 1) / deckTotal) * 100}%` }} />
          </div>

          <div
            className={`flashcard-stage${motion ? ` is-moving motion-${motion.phase} dir-${motion.dir}` : ''}`}
          >
            <div
              className={`flashcard${flipped ? ' is-flipped' : ''}`}
              role="button"
              tabIndex={0}
              aria-pressed={flipped}
              aria-label={flipped ? 'Показать вопрос' : 'Показать ответ'}
              onClick={onCardClick}
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
            >
              <div className="flashcard-inner">
                <div className="flashcard-face flashcard-front" aria-hidden={flipped}>
                  <span className="flashcard-label">Вопрос</span>
                  {card.topic && (
                    <span className="flashcard-topic" title={card.topic}>
                      {card.topic}
                    </span>
                  )}
                  <div className="flashcard-content md">
                    <Markdown source={card.question} />
                  </div>
                </div>
                <div className="flashcard-face flashcard-back" aria-hidden={!flipped}>
                  <span className="flashcard-label">Ответ</span>
                  {card.topic && (
                    <span className="flashcard-topic" title={card.topic}>
                      {card.topic}
                    </span>
                  )}
                  <div className="flashcard-content md">
                    <Markdown source={card.answer} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="cards-controls">
            <button
              type="button"
              className="icon-button"
              onClick={() => move(-1)}
              disabled={position === 0}
              aria-label="Предыдущая карточка"
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </button>
            <button type="button" className="cards-flip-button" onClick={flip}>
              <FlipHorizontal size={16} aria-hidden="true" />
              Перевернуть
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => move(1)}
              disabled={position === deckTotal - 1}
              aria-label="Следующая карточка"
            >
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>

          <div className="cards-meta">
            <span className="cards-counter">
              {position + 1} / {deckTotal}
            </span>
            <div className="cards-meta-actions">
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
            </div>
          </div>

          <p className="cards-hint">
            Отвечайте вслух, затем переворачивайте. <kbd>Пробел</kbd> — переворот, <kbd>←</kbd>
            <kbd>→</kbd> — навигация, на телефоне — свайп.
          </p>
        </section>
      ) : total === 0 ? (
        <p className="empty">Для этого материала пока нет карточек.</p>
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
