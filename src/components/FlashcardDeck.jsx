import { Check, ChevronLeft, ChevronRight, FlipHorizontal, MicOff, X } from 'lucide-react'
import { CARD_STATUS_FORGOT, CARD_STATUS_LEARNED, CARD_STATUS_VOICE_WRONG } from '../lib/cardProgress.js'
import Markdown from './Markdown.jsx'

function StatusBadge({ status }) {
  if (!status) return null
  const isVoiceWrong = status === CARD_STATUS_VOICE_WRONG
  return (
    <span className={`flashcard-status is-${status}`}>
      {status === CARD_STATUS_LEARNED ? (
        <Check size={11} aria-hidden="true" />
      ) : isVoiceWrong ? (
        <MicOff size={11} aria-hidden="true" />
      ) : (
        <X size={11} aria-hidden="true" />
      )}
      {status === CARD_STATUS_LEARNED ? 'Выучено' : isVoiceWrong ? 'Неверно (голос)' : 'Забыто'}
    </span>
  )
}

// Общий экран тренировки по карточкам: переворот по клику, свайп-навигация
// (обработчики приходят от владельца состояния), кнопки «Забыл»/«Выучил».
// Используется и на странице карточек материала, и в варианте по всем материалам.
export default function FlashcardDeck({
  card,
  materialLabel = null,
  status = null,
  flipped,
  motion,
  position,
  deckTotal,
  onCardClick,
  onTouchStart,
  onTouchEnd,
  onMove,
  onMark,
  markDisabled = false,
  metaActions = null,
  // Голосовой режим: карточку нельзя перевернуть вручную до вердикта Колючки,
  // а кнопки «Забыл/Выучил» заменяются на `footer` (запись, таймер, вердикт).
  flipLocked = false,
  footer = null,
}) {
  const markButtonsDisabled = !flipped || markDisabled || Boolean(motion)
  const statusBadge = <StatusBadge status={status} />

  return (
    <section className="cards-deck" aria-label="Карточки для повторения">
      <div className="cards-progress">
        <span style={{ width: `${((position + 1) / deckTotal) * 100}%` }} />
      </div>

      <div
        className={`flashcard-stage${motion ? ` is-moving motion-${motion.phase} dir-${motion.dir}` : ''}`}
      >
        <div
          className={`flashcard${flipped ? ' is-flipped' : ''}${flipLocked ? ' is-flip-locked' : ''}`}
          role="button"
          tabIndex={flipLocked ? -1 : 0}
          aria-pressed={flipped}
          aria-label={
            flipLocked
              ? flipped
                ? 'Ответ'
                : 'Вопрос. Карточка перевернётся после голосовой проверки'
              : flipped
                ? 'Показать вопрос'
                : 'Показать ответ'
          }
          onClick={flipLocked ? undefined : onCardClick}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <div className="flashcard-inner">
            <div className="flashcard-face flashcard-front" aria-hidden={flipped}>
              <span className="flashcard-label">Вопрос</span>
              {materialLabel && (
                <span className="flashcard-topic" title={materialLabel}>
                  {materialLabel}
                </span>
              )}
              {card.topic && (
                <span className="flashcard-topic" title={card.topic}>
                  {card.topic}
                </span>
              )}
              {statusBadge}
              <div className="flashcard-content md">
                <Markdown source={card.question} />
              </div>
              <span className="flashcard-flip-hint">
                <FlipHorizontal size={13} aria-hidden="true" />
                {flipLocked
                  ? 'Ответьте голосом ниже — карточка перевернётся после проверки'
                  : 'Нажмите, чтобы увидеть ответ'}
              </span>
            </div>
            <div className="flashcard-face flashcard-back" aria-hidden={!flipped}>
              <span className="flashcard-label">Ответ</span>
              {materialLabel && (
                <span className="flashcard-topic" title={materialLabel}>
                  {materialLabel}
                </span>
              )}
              {card.topic && (
                <span className="flashcard-topic" title={card.topic}>
                  {card.topic}
                </span>
              )}
              {statusBadge}
              <div className="flashcard-content md">
                <Markdown source={card.answer} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {footer ? (
        footer
      ) : (
      <div className="cards-controls">
        <button
          type="button"
          className="icon-button"
          onClick={() => onMove(-1)}
          disabled={position === 0}
          aria-label="Предыдущая карточка"
        >
          <ChevronLeft size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`cards-rate-button is-forgot${status === CARD_STATUS_FORGOT ? ' is-active' : ''}`}
          onClick={() => onMark(CARD_STATUS_FORGOT)}
          disabled={markButtonsDisabled}
          aria-pressed={status === CARD_STATUS_FORGOT}
          title={!flipped ? 'Сначала переверните карточку' : undefined}
        >
          <X size={16} aria-hidden="true" />
          Забыл
        </button>
        <button
          type="button"
          className={`cards-rate-button is-learned${status === CARD_STATUS_LEARNED ? ' is-active' : ''}`}
          onClick={() => onMark(CARD_STATUS_LEARNED)}
          disabled={markButtonsDisabled}
          aria-pressed={status === CARD_STATUS_LEARNED}
          title={!flipped ? 'Сначала переверните карточку' : undefined}
        >
          <Check size={16} aria-hidden="true" />
          Выучил
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={() => onMove(1)}
          disabled={position === deckTotal - 1}
          aria-label="Следующая карточка"
        >
          <ChevronRight size={17} aria-hidden="true" />
        </button>
      </div>
      )}

      <div className="cards-meta">
        <span className="cards-counter">
          {position + 1} / {deckTotal}
        </span>
        {metaActions && <div className="cards-meta-actions">{metaActions}</div>}
      </div>

      {!footer && (
        <p className="cards-hint">
          Отвечайте вслух, затем нажимайте на карточку, чтобы перевернуть её и оценить себя.{' '}
          <kbd>Пробел</kbd> — переворот, <kbd>1</kbd> — забыл, <kbd>2</kbd> — выучил, <kbd>←</kbd>
          <kbd>→</kbd> — навигация, на телефоне — свайп.
        </p>
      )}
    </section>
  )
}
