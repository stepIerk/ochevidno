import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, RotateCcw, Shuffle, X } from 'lucide-react'
import { materialHref, subjectHref } from '../lib/router.js'
import { getTestStats, saveTestResult } from '../lib/stats.js'
import { isMathAnswerCorrect } from '../lib/math.js'
import MathInput from './MathInput.jsx'
import Markdown from './Markdown.jsx'

function shuffledOrder(length) {
  const order = Array.from({ length }, (_, index) => index)
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

export default function TestPage({ material }) {
  const questions = material.tests
  const total = questions.length
  const [order, setOrder] = useState(() => shuffledOrder(total))
  const [position, setPosition] = useState(0)
  const [answers, setAnswers] = useState(() => Array(total).fill(''))
  const [submitted, setSubmitted] = useState(false)
  const [results, setResults] = useState(null)
  const [stats, setStats] = useState(() => getTestStats(material.id))
  const swipeStart = useRef(null)

  const questionIndex = order[position]
  const question = questions[questionIndex]
  const value = answers[questionIndex] ?? ''
  const answeredCount = answers.filter((item) => item.trim() !== '').length
  const correctCount = results ? results.filter(Boolean).length : 0

  const setValue = useCallback((nextValue) => {
    if (submitted) return
    setAnswers((prev) => {
      const next = [...prev]
      next[questionIndex] = nextValue
      return next
    })
  }, [submitted, questionIndex])

  const move = useCallback((delta) => {
    setPosition((current) => Math.min(Math.max(current + delta, 0), total - 1))
  }, [total])

  const shuffle = useCallback(() => {
    setOrder(shuffledOrder(total))
    setPosition(0)
    setSubmitted(false)
    setResults(null)
  }, [total])

  const reset = useCallback(() => {
    setOrder(Array.from({ length: total }, (_, index) => index))
    setPosition(0)
    setSubmitted(false)
    setResults(null)
  }, [total])

  const submit = useCallback(() => {
    if (submitted || total === 0) return
    const nextResults = questions.map((item, index) =>
      isMathAnswerCorrect(answers[index], item.answers),
    )
    const correct = nextResults.filter(Boolean).length
    setResults(nextResults)
    setSubmitted(true)
    saveTestResult(material.id, { correct, total })
    setStats(getTestStats(material.id))
  }, [submitted, total, questions, answers, material.id])

  const retry = useCallback(() => {
    setAnswers(Array(total).fill(''))
    setSubmitted(false)
    setResults(null)
    setOrder(shuffledOrder(total))
    setPosition(0)
  }, [total])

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
      move(dx < 0 ? 1 : -1)
    }
  }

  useEffect(() => {
    const onKey = (event) => {
      const target = event.target
      const tag = target instanceof HTMLElement ? target.tagName : ''
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return
      if (event.key === 'ArrowLeft') move(-1)
      else if (event.key === 'ArrowRight') move(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [move])

  const isCorrect = submitted ? (results?.[questionIndex] ?? false) : null

  return (
    <div className="test-page">
      <nav className="breadcrumbs" aria-label="Навигация">
        <a href="#/">Главная</a>
        <span className="breadcrumbs-sep">/</span>
        <a href={subjectHref(material.subjectId)}>{material.subjectName}</a>
        <span className="breadcrumbs-sep">/</span>
        <a href={materialHref(material.id)}>{material.title}</a>
        <span className="breadcrumbs-sep">/</span>
        <span className="breadcrumbs-current">Тест</span>
      </nav>

      <header className="test-head">
        <h1>Тест</h1>
        <p className="test-sub">
          {material.title} · {total} {total === 1 ? 'вопрос' : total < 5 ? 'вопроса' : 'вопросов'}
        </p>
        {stats && (
          <p className="test-stats">
            Лучший результат: {stats.bestCorrect}/{stats.bestTotal} · попыток: {stats.attempts}
          </p>
        )}
      </header>

      {total > 0 ? (
        <>
          <div className="test-progress">
            <span style={{ width: `${(answeredCount / total) * 100}%` }} />
          </div>
          <p className="test-progress-text">
            Отвечено: {answeredCount} / {total}
            {submitted && ` · Верно: ${correctCount} / ${total}`}
          </p>

          {submitted && (
            <div className={`test-result ${correctCount === total ? 'is-perfect' : ''}`}>
              <strong>{correctCount} из {total}</strong>
              <span>{correctCount === total ? 'Отлично!' : 'Повторите материал и попробуйте снова.'}</span>
            </div>
          )}

          <div className="test-dots" role="tablist" aria-label="Вопросы">
            {order.map((_, index) => {
              const qIdx = order[index]
              const status = submitted
                ? (results?.[qIdx] ? 'is-correct' : 'is-wrong')
                : answers[qIdx]?.trim()
                  ? 'is-answered'
                  : ''
              return (
                <button
                  key={index}
                  type="button"
                  role="tab"
                  aria-selected={index === position}
                  className={`test-dot${index === position ? ' is-active' : ''} ${status}`}
                  onClick={() => setPosition(index)}
                  aria-label={`Вопрос ${index + 1}`}
                />
              )
            })}
          </div>

          <section
            className={`test-question${submitted ? (isCorrect ? ' is-correct' : ' is-wrong') : ''}`}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            <div className="test-question-head">
              <span className="test-question-number">
                {position + 1} / {total}
              </span>
              {submitted && (
                <span className={`test-mark ${isCorrect ? 'is-correct' : 'is-wrong'}`}>
                  {isCorrect ? <Check size={14} /> : <X size={14} />}
                </span>
              )}
            </div>
            <div className="test-question-body md">
              <Markdown source={question.question} />
            </div>
            <MathInput
              key={`${question.id}-${submitted}`}
              value={value}
              onChange={setValue}
              placeholder="Введите ответ…"
              disabled={submitted}
            />
            {submitted && !isCorrect && (
              <div className="test-correct-answer">
                <span>Правильный ответ:</span>
                <Markdown source={question.answers[0]} />
              </div>
            )}
          </section>

          <div className="test-nav">
            <button
              type="button"
              className="icon-button"
              onClick={() => move(-1)}
              disabled={position === 0}
              aria-label="Предыдущий вопрос"
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </button>
            {!submitted ? (
              <button type="button" className="action-button" onClick={submit}>
                Проверить
              </button>
            ) : (
              <button type="button" className="action-button" onClick={retry}>
                <RotateCcw size={15} aria-hidden="true" />
                Ещё раз
              </button>
            )}
            <button
              type="button"
              className="icon-button"
              onClick={() => move(1)}
              disabled={position === total - 1}
              aria-label="Следующий вопрос"
            >
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>

          <div className="test-actions">
            <button type="button" className="cards-ghost-button" onClick={shuffle} disabled={submitted}>
              <Shuffle size={14} aria-hidden="true" />
              Перемешать
            </button>
            <button type="button" className="cards-ghost-button" onClick={reset} disabled={submitted}>
              <RotateCcw size={14} aria-hidden="true" />
              По порядку
            </button>
          </div>
        </>
      ) : (
        <p className="empty">Для этого материала пока нет теста.</p>
      )}

      <a className="back-link" href={materialHref(material.id)}>
        <ArrowLeft size={14} aria-hidden="true" />
        Вернуться к материалу
      </a>
    </div>
  )
}
