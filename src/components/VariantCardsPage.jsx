import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Flame, RotateCcw, Ticket } from 'lucide-react'
import { allMaterials } from '../lib/content.js'
import { shuffledOrder } from '../lib/cards.js'
import {
  CARD_STATUS_FORGOT,
  CARD_STATUS_LEARNED,
  CARD_STATUS_VOICE_WRONG,
  getAllCardProgress,
  setCardStatus,
} from '../lib/cardProgress.js'
import { activityDaysFromRecords, computeStreak, getActivityDays, recordActivityDay } from '../lib/activity.js'
import FlashcardDeck from './FlashcardDeck.jsx'

const DEFAULT_COUNT = 10

function cardsWord(count) {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'карточка'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'карточки'
  return 'карточек'
}

function dayWord(count) {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'день'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'дня'
  return 'дней'
}

function shuffledCopy(list) {
  return shuffledOrder(list.length).map((index) => list[index])
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  )
}

function allEntries() {
  const entries = []
  for (const material of allMaterials) {
    for (const card of material.cards) {
      entries.push({ key: `${material.id}:${card.id}`, material, card })
    }
  }
  return entries
}

// Вариант по всем карточкам: случайная выборка заданного размера,
// забытые карточки попадают в неё в первую очередь.
function buildVariantDeck(count, progress) {
  const entries = allEntries()
  const total = entries.length
  if (total === 0) return []
  const parsed = Number.parseInt(count, 10)
  const size = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), total) : Math.min(DEFAULT_COUNT, total)

  const forgot = []
  const voiceWrong = []
  const rest = []
  for (const entry of entries) {
    if (progress[entry.key] === CARD_STATUS_FORGOT) forgot.push(entry)
    else if (progress[entry.key] === CARD_STATUS_VOICE_WRONG) voiceWrong.push(entry)
    else rest.push(entry)
  }
  return [...shuffledCopy(forgot), ...shuffledCopy(voiceWrong), ...shuffledCopy(rest)].slice(0, size)
}

export default function VariantCardsPage({ initialCount = null }) {
  const totalCards = useMemo(() => allMaterials.reduce((sum, material) => sum + material.cards.length, 0), [])

  const [countInput, setCountInput] = useState(() => {
    const parsed = Number.parseInt(initialCount, 10)
    return String(Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_COUNT)
  })
  const [loaded, setLoaded] = useState(false)
  const [progress, setProgress] = useState({})
  const [deck, setDeck] = useState([])
  const [position, setPosition] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [motion, setMotion] = useState(null)
  const [done, setDone] = useState(false)
  const [sessionMarks, setSessionMarks] = useState({})
  const [streakInfo, setStreakInfo] = useState(() => computeStreak(getActivityDays()))
  const swipeStart = useRef(null)
  const suppressClick = useRef(false)
  const timersRef = useRef([])

  const deckTotal = deck.length
  const entry = deck[position] ?? null
  const card = entry?.card ?? null
  const currentStatus = entry ? (progress[entry.key] ?? null) : null

  const sessionCounts = useMemo(() => {
    let learned = 0
    let forgot = 0
    for (const status of Object.values(sessionMarks)) {
      if (status === CARD_STATUS_LEARNED) learned += 1
      else if (status === CARD_STATUS_FORGOT) forgot += 1
    }
    return { learned, forgot, marked: learned + forgot }
  }, [sessionMarks])

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
  }, [])

  useEffect(() => clearTimers, [clearTimers])

  useEffect(() => {
    let cancelled = false
    getAllCardProgress().then((records) => {
      if (cancelled) return
      const progressMap = {}
      for (const record of records) {
        progressMap[record.key] = record.status
      }
      setStreakInfo(computeStreak(activityDaysFromRecords(records)))
      setProgress(progressMap)
      setDeck(buildVariantDeck(initialCount, progressMap))
      setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [initialCount])

  const move = useCallback(
    (delta) => {
      if (deckTotal === 0 || done) return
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
    [position, deckTotal, motion, clearTimers, done],
  )

  const flip = useCallback(() => {
    if (motion || done) return
    setFlipped((value) => !value)
  }, [motion, done])

  const mark = useCallback(
    (status) => {
      if (!entry || !flipped || motion || !loaded || done) return

      setProgress((prev) => ({ ...prev, [entry.key]: status }))
      setCardStatus(entry.material.id, entry.card.id, status)
      recordActivityDay()
      setStreakInfo(computeStreak(getActivityDays()))
      setSessionMarks((prev) => ({ ...prev, [entry.key]: status }))

      if (position < deckTotal - 1) {
        move(1)
      } else {
        setFlipped(false)
        setDone(true)
      }
    },
    [entry, flipped, motion, loaded, done, position, deckTotal, move],
  )

  const generateNew = useCallback(() => {
    clearTimers()
    setMotion(null)
    setDeck(buildVariantDeck(countInput, progress))
    setPosition(0)
    setFlipped(false)
    setDone(false)
    setSessionMarks({})
  }, [clearTimers, countInput, progress])

  const restartSame = useCallback(() => {
    clearTimers()
    setMotion(null)
    setPosition(0)
    setFlipped(false)
    setDone(false)
    setSessionMarks({})
  }, [clearTimers])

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
      } else if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key === '1') {
        mark(CARD_STATUS_FORGOT)
      } else if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key === '2') {
        mark(CARD_STATUS_LEARNED)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flip, move, mark])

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

  const streakLabel =
    streakInfo.streak > 0 ? `${streakInfo.streak} ${dayWord(streakInfo.streak)} подряд` : null

  return (
    <div className="cards-page">
      <nav className="breadcrumbs" aria-label="Навигация">
        <a href="#/">Главная</a>
        <span className="breadcrumbs-sep">/</span>
        <span className="breadcrumbs-current">Вариант по карточкам</span>
      </nav>

      <header className="cards-head">
        <h1>Вариант по карточкам</h1>
        <p className="cards-sub">
          {loaded
            ? `${deckTotal} ${cardsWord(deckTotal)} · со всех материалов, всего карточек: ${totalCards}`
            : 'Собираем вариант…'}
          {streakLabel && (
            <span className={`daily-streak-sub${streakInfo.practicedToday ? ' is-active' : ''}`}>
              <Flame size={13} aria-hidden="true" />
              {streakLabel}
            </span>
          )}
        </p>
      </header>

      {totalCards > 0 && (
        <div className="cards-modes">
          <div className="cards-exam">
            <label className="cards-exam-label" htmlFor="variant-count">
              Вопросов
              <input
                id="variant-count"
                className="cards-exam-input"
                type="number"
                min={1}
                max={totalCards}
                value={countInput}
                onChange={(event) => setCountInput(event.target.value)}
              />
            </label>
            <button type="button" className="cards-ghost-button" onClick={generateNew} disabled={!loaded}>
              <Ticket size={14} aria-hidden="true" />
              Новый вариант
            </button>
          </div>
          <p className="cards-mode-note">
            Случайная подборка со всех материалов; забытые карточки попадают в вариант в первую очередь.
          </p>
        </div>
      )}

      {!loaded ? (
        <p className="empty">Загрузка прогресса…</p>
      ) : totalCards === 0 ? (
        <p className="empty">Карточек пока нет ни в одном материале.</p>
      ) : done ? (
        <section className="daily-done" aria-label="Итог варианта">
          <span className="daily-done-icon" aria-hidden="true">
            <Check size={26} />
          </span>
          <h2>Вариант пройден</h2>
          <p className="daily-done-stats">
            Оценено: {sessionCounts.marked} · Выучил: {sessionCounts.learned} · Забыл:{' '}
            {sessionCounts.forgot}
            {streakLabel ? ` · серия: ${streakLabel}` : ''}
          </p>
          <div className="daily-done-actions">
            <button type="button" className="action-button" onClick={generateNew}>
              <Ticket size={15} aria-hidden="true" />
              Новый вариант
            </button>
            <button type="button" className="cards-ghost-button" onClick={restartSame}>
              <RotateCcw size={14} aria-hidden="true" />
              Перепройти эти же
            </button>
            <a className="cards-ghost-button" href="#/">
              На главную
            </a>
          </div>
        </section>
      ) : entry && card ? (
        <FlashcardDeck
          card={card}
          materialLabel={entry.material.title}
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
          markDisabled={!loaded}
          metaActions={
            streakInfo.streak > 0 ? (
              <span className={`streak${streakInfo.practicedToday ? ' is-active' : ''}`}>
                <Flame size={13} aria-hidden="true" />
                {streakInfo.streak}
              </span>
            ) : null
          }
        />
      ) : (
        <p className="empty">Выберите карточки для тренировки.</p>
      )}
    </div>
  )
}
