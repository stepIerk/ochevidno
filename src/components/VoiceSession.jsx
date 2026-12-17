import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  Clock,
  Loader2,
  Mic,
  RotateCcw,
  Sparkles,
  Square,
  Ticket,
  Trash2,
  X,
} from 'lucide-react'
import { buildTicket } from '../lib/cards.js'
import {
  CARD_STATUS_LEARNED,
  CARD_STATUS_VOICE_WRONG,
} from '../lib/cardProgress.js'
import { groqErrorMessage, transcribeAudio, verifyAnswer } from '../lib/groq.js'
import { recordVerifyRequest } from '../lib/voiceUsage.js'
import { stripInline } from '../lib/markdown.js'
import FlashcardDeck from './FlashcardDeck.jsx'
import KolyuchkaUsageBar from './KolyuchkaUsageBar.jsx'

// Голосовой режим: карточки идут по одной, ответ диктуется в микрофон,
// Whisper Turbo превращает речь в текст, а Колючка (LLM на Groq) сверяет
// транскрипт с эталоном. Вердикт сам переворачивает карточку и проставляет
// статус learned / voice-wrong — вручную карточку до проверки не перевернуть.

const RECORDING_MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']

// Скриншоты инструкции по получению ключа лежат в public/groq-instruction/.
const INSTRUCTION_BASE = `${
  import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
}groq-instruction/`

function pickRecordingMime() {
  if (typeof MediaRecorder === 'undefined') return ''
  return RECORDING_MIME_CANDIDATES.find((mime) => MediaRecorder.isTypeSupported?.(mime)) ?? ''
}

function formatSeconds(total) {
  const seconds = Math.max(0, Math.floor(total))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export default function VoiceSession({
  cards,
  total,
  initialCount = '',
  settings,
  updateSettings,
  statuses,
  onStatusChange,
  onExit,
}) {
  const timeLimitSec = settings.timeLimitSec || 60
  const hasKey = Boolean(settings.groqApiKey)

  const parsedInitialCount = Number.parseInt(initialCount, 10)
  const [countInput, setCountInput] = useState(() =>
    String(
      Number.isFinite(parsedInitialCount) && parsedInitialCount > 0
        ? Math.min(parsedInitialCount, Math.max(total, 1))
        : Math.min(10, Math.max(total, 1)),
    ),
  )
  const [showKey, setShowKey] = useState(false)
  const [deck, setDeck] = useState(null)
  const [position, setPosition] = useState(0)
  const [done, setDone] = useState(false)
  const [results, setResults] = useState([])

  // idle → recording → (стоп записи) transcribing → verifying → checked:
  // распознавание и проверка Колючкой стартуют сами, без промежуточных кнопок.
  // (+ failed с повторением), checked наступает и по таймауту/пропуску.
  const [stage, setStage] = useState('idle')
  const [verdict, setVerdict] = useState(null)
  const [transcript, setTranscript] = useState('')
  const [audioUrl, setAudioUrl] = useState(null)
  const [hasAudio, setHasAudio] = useState(false)
  const [recorderError, setRecorderError] = useState('')
  const [actionError, setActionError] = useState('')
  const [failedAction, setFailedAction] = useState(null)
  const [secondsLeft, setSecondsLeft] = useState(timeLimitSec)

  const blobRef = useRef(null)
  const chunksRef = useRef([])
  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const discardRecordingRef = useRef(false)
  const deadlineRef = useRef(null)
  const remainingMsRef = useRef(null)
  const requestTokenRef = useRef(0)
  const abortRef = useRef(null)
  const autoCheckRef = useRef(() => {})
  const stageRef = useRef(stage)
  const verdictRef = useRef(verdict)
  const timeoutHandlerRef = useRef(() => {})

  const card = deck ? (cards[deck[position]] ?? null) : null
  const cardRef = useRef(card)
  const onStatusChangeRef = useRef(onStatusChange)
  useEffect(() => {
    cardRef.current = card
  }, [card])
  useEffect(() => {
    onStatusChangeRef.current = onStatusChange
  }, [onStatusChange])

  const isBusy = stage === 'transcribing' || stage === 'verifying'
  const isChecked = stage === 'checked'
  const timerRuns = stage === 'idle' || stage === 'recording'

  useEffect(() => {
    stageRef.current = stage
  }, [stage])
  useEffect(() => {
    verdictRef.current = verdict
  }, [verdict])

  const resetDeadline = useCallback(() => {
    deadlineRef.current = Date.now() + timeLimitSec * 1000
    remainingMsRef.current = null
    setSecondsLeft(timeLimitSec)
  }, [timeLimitSec])

  // Пока идёт распознавание/проверка, таймер на паузе: серверное время не наше.
  function pauseTimer() {
    if (deadlineRef.current) {
      remainingMsRef.current = Math.max(0, deadlineRef.current - Date.now())
      deadlineRef.current = null
    }
  }

  function resumeTimer() {
    if (remainingMsRef.current != null) {
      deadlineRef.current = Date.now() + remainingMsRef.current
      setSecondsLeft(Math.ceil(remainingMsRef.current / 1000))
      remainingMsRef.current = null
    }
  }

  // Отмена летящего запроса (удаление записи): токен + AbortController.
  function cancelInFlight() {
    requestTokenRef.current += 1
    abortRef.current?.abort()
    abortRef.current = null
  }

  // Сброс на новую карточку: таймер заново, запись/транскрипт/вердикт сброшены.
  // Вызывается явно из goNext/startSession/restartSame, а не из эффекта.
  function resetCardState() {
    cancelInFlight()
    discardRecordingRef.current = true
    stopRecorderHardware()
    clearAudio()
    setStage('idle')
    setVerdict(null)
    setTranscript('')
    setRecorderError('')
    setActionError('')
    setFailedAction(null)
    resetDeadline()
  }

  // Тик таймера, пока идёт ответ. По истечении — timeoutHandlerRef (свежие замыкания).
  useEffect(() => {
    if (!timerRuns || done) return undefined
    const timer = window.setInterval(() => {
      if (!deadlineRef.current) return
      const left = Math.ceil((deadlineRef.current - Date.now()) / 1000)
      if (left <= 0) {
        setSecondsLeft(0)
        timeoutHandlerRef.current()
      } else {
        setSecondsLeft(left)
      }
    }, 200)
    return () => window.clearInterval(timer)
  }, [timerRuns, done, position, deck])

  function stopRecorderHardware() {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop()
      } catch {
        // уже остановлен
      }
    }
    recorderRef.current = null
    streamRef.current?.getTracks?.().forEach((track) => track.stop())
    streamRef.current = null
  }

  function clearAudio() {
    blobRef.current = null
    chunksRef.current = []
    setHasAudio(false)
    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
  }

  // Размонтирование: микрофон не должен остаться включённым.
  useEffect(
    () => () => {
      cancelInFlight()
      discardRecordingRef.current = true
      stopRecorderHardware()
      if (audioUrl) URL.revokeObjectURL(audioUrl)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const applyVerdict = useCallback((nextVerdict, transcriptText) => {
    const currentCard = cardRef.current
    if (!currentCard) return
    setVerdict(nextVerdict)
    setStage('checked')
    onStatusChangeRef.current(
      currentCard.id,
      nextVerdict.correct ? CARD_STATUS_LEARNED : CARD_STATUS_VOICE_WRONG,
    )
    setResults((prev) => {
      const next = [...prev]
      next[position] = {
        cardId: currentCard.id,
        question: currentCard.question,
        outcome: nextVerdict.correct ? 'correct' : nextVerdict.reason || 'wrong',
        transcript: transcriptText || '',
        feedback: nextVerdict.feedback || '',
      }
      return next
    })
  }, [position])

  const handleTimeout = useCallback(() => {
    if (verdictRef.current) return
    if (!['idle', 'recording'].includes(stageRef.current)) return
    discardRecordingRef.current = true
    stopRecorderHardware()
    clearAudio()
    applyVerdict(
      {
        correct: false,
        reason: 'timeout',
        missing: ['Ответ не был дан за отведённое время.'],
        errors: [],
        feedback: 'Время вышло — карточка помечена как неверная голосом, без проверки Колючкой.',
      },
      '',
    )
  }, [applyVerdict])

  useEffect(() => {
    timeoutHandlerRef.current = handleTimeout
  }, [handleTimeout])

  const startRecording = useCallback(async () => {
    setRecorderError('')
    setActionError('')
    setFailedAction(null)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecorderError(
        'Этот браузер не умеет записывать звук (нужны разрешение микрофона и защищённое соединение HTTPS). Можно ввести ответ текстом ниже.',
      )
      return
    }
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setRecorderError(
        'Нет доступа к микрофону. Разрешите доступ в браузере или введите ответ текстом ниже.',
      )
      return
    }
    discardRecordingRef.current = false
    clearAudio()
    setTranscript('')
    setVerdict(null)
    streamRef.current = stream
    const mimeType = pickRecordingMime()
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    chunksRef.current = []
    recorder.ondataavailable = (event) => {
      if (event.data?.size > 0) chunksRef.current.push(event.data)
    }
    recorder.onstop = () => {
      // Поздний onstop уже заменённого рекордера (удалили и сразу начали дубль) не запускаем.
      if (recorderRef.current && recorderRef.current !== recorder) return
      streamRef.current?.getTracks?.().forEach((track) => track.stop())
      streamRef.current = null
      recorderRef.current = null
      if (discardRecordingRef.current) return
      const type = recorder.mimeType || mimeType || 'audio/webm'
      const blob = new Blob(chunksRef.current, { type })
      chunksRef.current = []
      if (!blob.size) {
        setRecorderError('Запись получилась пустой — микрофон молчал или был занят. Попробуйте ещё раз.')
        setStage('idle')
        return
      }
      blobRef.current = blob
      setHasAudio(true)
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return URL.createObjectURL(blob)
      })
      // Сразу после стопа: Whisper Turbo → транскрипт → Колючка, без кнопок.
      autoCheckRef.current(blob)
    }
    recorderRef.current = recorder
    recorder.start()
    // Таймер идёт с показа карточки; запись его не перезапускает. Возобновляем
    // только если он был на паузе (удалили предыдущую провалившуюся запись).
    resumeTimer()
    if (!deadlineRef.current) resetDeadline()
    setStage('recording')
  }, [resetDeadline])

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    }
  }, [])

  // Авто-цепочка после стопа записи: транскрипция → сразу проверка Колючкой.
  const runAutoCheck = useCallback(
    async (blobToSend) => {
      const currentCard = cardRef.current
      const blob = blobToSend || blobRef.current
      if (!currentCard || !blob) return
      if (!settings.groqApiKey) {
        setActionError('Сначала вставьте ключ Groq в настройках выше.')
        setFailedAction('transcribe')
        setStage('failed')
        return
      }
      const token = ++requestTokenRef.current
      const controller = new AbortController()
      abortRef.current = controller
      pauseTimer()
      setStage('transcribing')
      setActionError('')
      setFailedAction(null)
      setRecorderError('')
      let phase = 'transcribe'
      try {
        const text = await transcribeAudio({
          blob,
          apiKey: settings.groqApiKey,
          prompt: stripInline(currentCard.question),
          signal: controller.signal,
        })
        if (requestTokenRef.current !== token) return
        if (!text) {
          setRecorderError(
            'Whisper ничего не разобрал — похоже на тишину. Удалите запись и запишите ещё раз, ближе к микрофону.',
          )
          setFailedAction('transcribe')
          setStage('failed')
          return
        }
        setTranscript(text)
        phase = 'verify'
        setStage('verifying')
        recordVerifyRequest()
        const result = await verifyAnswer({
          apiKey: settings.groqApiKey,
          model: settings.verifyModel,
          question: stripInline(currentCard.question),
          referenceAnswer: currentCard.answer,
          transcript: text,
          signal: controller.signal,
        })
        if (requestTokenRef.current !== token) return
        applyVerdict({ ...result, reason: 'ai' }, text)
      } catch (error) {
        if (requestTokenRef.current !== token || error?.name === 'AbortError') return
        setActionError(groqErrorMessage(error))
        setFailedAction(phase === 'verify' ? 'verify' : 'transcribe')
        setStage('failed')
      }
    },
    [applyVerdict, settings.groqApiKey, settings.verifyModel],
  )

  useEffect(() => {
    autoCheckRef.current = runAutoCheck
  })

  // «Удалить запись»: отменяет летящий запрос, выбрасывает аудио и транскрипт.
  // Во время записи — сразу начинает новый дубль; в остальных случаях — назад
  // в idle, таймер возобновляется с оставшегося времени.
  const deleteRecording = useCallback(
    (restart = false) => {
      cancelInFlight()
      discardRecordingRef.current = true
      stopRecorderHardware()
      clearAudio()
      setTranscript('')
      setActionError('')
      setFailedAction(null)
      setRecorderError('')
      if (restart) {
        startRecording()
      } else {
        setStage('idle')
        resumeTimer()
      }
    },
    [startRecording],
  )

  const runVerify = useCallback(
    async (textOverride) => {
      const currentCard = cardRef.current
      const text = (textOverride ?? transcript).trim()
      if (!currentCard || !text) return
      if (!settings.groqApiKey) {
        setActionError('Сначала вставьте ключ Groq в настройках выше.')
        return
      }
      const token = ++requestTokenRef.current
      const controller = new AbortController()
      abortRef.current = controller
      pauseTimer()
      setStage('verifying')
      setActionError('')
      setFailedAction(null)
      recordVerifyRequest()
      try {
        const result = await verifyAnswer({
          apiKey: settings.groqApiKey,
          model: settings.verifyModel,
          question: stripInline(currentCard.question),
          referenceAnswer: currentCard.answer,
          transcript: text,
          signal: controller.signal,
        })
        if (requestTokenRef.current !== token) return
        applyVerdict({ ...result, reason: 'ai' }, text)
      } catch (error) {
        if (requestTokenRef.current !== token || error?.name === 'AbortError') return
        setActionError(groqErrorMessage(error))
        setFailedAction('verify')
        setStage('failed')
      }
    },
    [applyVerdict, settings.groqApiKey, settings.verifyModel, transcript],
  )

  const skipCard = useCallback(() => {
    cancelInFlight()
    discardRecordingRef.current = true
    stopRecorderHardware()
    clearAudio()
    applyVerdict(
      {
        correct: false,
        reason: 'skip',
        missing: ['Ответ не был дан.'],
        errors: [],
        feedback: 'Пропущено без ответа — карточка помечена как неверная голосом.',
      },
      transcript.trim(),
    )
  }, [applyVerdict, transcript])

  const overrideVerdict = useCallback(
    (correctNow) => {
      const currentCard = cardRef.current
      if (!currentCard || !verdictRef.current) return
      const status = correctNow ? CARD_STATUS_LEARNED : CARD_STATUS_VOICE_WRONG
      onStatusChangeRef.current(currentCard.id, status)
      setVerdict((prev) => (prev ? { ...prev, correct: correctNow, overridden: true } : prev))
      setResults((prev) => {
        const next = [...prev]
        const entry = next[position]
        if (entry) next[position] = { ...entry, outcome: correctNow ? 'correct' : 'wrong' }
        return next
      })
    },
    [position],
  )

  const goNext = useCallback(() => {
    if (!deck) return
    if (position >= deck.length - 1) {
      setDone(true)
    } else {
      resetCardState()
      setPosition((prev) => prev + 1)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, position])

  const startSession = useCallback(() => {
    const parsed = Number.parseInt(countInput, 10)
    const count = Number.isFinite(parsed) ? parsed : Math.min(10, Math.max(total, 1))
    const nextDeck = buildTicket(cards, count)
    if (!nextDeck.length) return
    setResults([])
    setDone(false)
    setPosition(0)
    setDeck(nextDeck)
    resetCardState()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, countInput, total])

  const restartSame = useCallback(() => {
    setResults([])
    setDone(false)
    setPosition(0)
    setDeck((prev) => (prev ? [...prev] : prev))
    resetCardState()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const summary = useMemo(() => {
    const correct = results.filter((item) => item?.outcome === 'correct').length
    const timeouts = results.filter((item) => item?.outcome === 'timeout').length
    const answered = results.filter(Boolean).length
    return { correct, wrong: answered - correct - timeouts, timeouts, answered }
  }, [results])

  if (!deck) {
    return (
      <div className="voice-setup">
        <p className="voice-setup-title">
          <Sparkles size={17} aria-hidden="true" />
          Колючка — голосовая проверка карточек
          <span className="kolyuchka-new-badge">новое</span>
        </p>
        <KolyuchkaUsageBar />
        <div className="voice-setup-row">
          <label className="cards-exam-label" htmlFor="voice-count">
            Вопросов
            <input
              id="voice-count"
              className="cards-exam-input"
              type="number"
              min={1}
              max={total}
              value={countInput}
              onChange={(event) => setCountInput(event.target.value)}
            />
          </label>
          <label className="cards-exam-label" htmlFor="voice-model">
            Колючка
            <select
              id="voice-model"
              className="voice-select"
              value={settings.verifyModel}
              onChange={(event) => updateSettings({ verifyModel: event.target.value })}
            >
              <option value="openai/gpt-oss-120b">Точная (gpt-oss-120b)</option>
              <option value="openai/gpt-oss-20b">Быстрая (gpt-oss-20b)</option>
            </select>
          </label>
          <label className="cards-exam-label" htmlFor="voice-time">
            Время на ответ
            <select
              id="voice-time"
              className="voice-select"
              value={String(timeLimitSec)}
              onChange={(event) =>
                updateSettings({ timeLimitSec: Number.parseInt(event.target.value, 10) })
              }
            >
              <option value="30">30 сек</option>
              <option value="60">60 сек</option>
              <option value="90">90 сек</option>
              <option value="120">120 сек</option>
            </select>
          </label>
        </div>

        <label className="voice-key-label" htmlFor="voice-api-key">
          Ключ Groq
          <span className="voice-key-row">
            <input
              id="voice-api-key"
              className="voice-key-input"
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              placeholder="gsk_…"
              value={settings.groqApiKey}
              onChange={(event) => updateSettings({ groqApiKey: event.target.value })}
            />
            <button
              type="button"
              className="cards-ghost-button"
              onClick={() => setShowKey((value) => !value)}
            >
              {showKey ? 'Скрыть' : 'Показать'}
            </button>
          </span>
        </label>
        <p className="cards-mode-note">
          Ключ хранится только в вашем браузере, на сервер сайта не отправляется. Аудио уходит
          напрямую в Groq для распознавания, текст — Колючке для проверки.
        </p>

        <details className="voice-help">
          <summary>Как получить ключ Groq и сколько у меня лимитов</summary>
          <div className="voice-help-body">
            <p className="voice-vpn-warning">
              <strong>Сначала включите VPN.</strong> Без него <code>groq.com</code> и{' '}
              <code>console.groq.com</code> обычно не открываются. VPN нужен и самой Колючке:
              запросы к <code>api.groq.com</code> идут через него же — без VPN ни распознавание,
              ни проверка не заработают.
            </p>
            <ol className="voice-steps">
              <li>
                <p>
                  Откройте <a href="https://groq.com" target="_blank" rel="noreferrer">groq.com</a>{' '}
                  и нажмите <strong>Start Building</strong> в правом верхнем углу.
                </p>
                <figure className="voice-step-photo">
                  <a href={`${INSTRUCTION_BASE}1.png`} target="_blank" rel="noreferrer">
                    <img src={`${INSTRUCTION_BASE}1.png`} alt="Главная страница groq.com, кнопка Start Building в правом верхнем углу" loading="lazy" />
                  </a>
                </figure>
              </li>
              <li>
                <p>
                  Создайте аккаунт: проще всего <strong>Continue with Google</strong> или GitHub,
                  либо регистрация по email. Бесплатно, карта не нужна.
                </p>
                <figure className="voice-step-photo">
                  <a href={`${INSTRUCTION_BASE}2.png`} target="_blank" rel="noreferrer">
                    <img src={`${INSTRUCTION_BASE}2.png`} alt="Страница создания аккаунта Groq: вход через Google, GitHub или email" loading="lazy" />
                  </a>
                </figure>
              </li>
              <li>
                <p>
                  В консоли нажмите <strong>API Keys</strong> в верхнем меню (или откройте сразу{' '}
                  <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">
                    console.groq.com/keys
                  </a>
                  ).
                </p>
                <figure className="voice-step-photo">
                  <a href={`${INSTRUCTION_BASE}3.png`} target="_blank" rel="noreferrer">
                    <img src={`${INSTRUCTION_BASE}3.png`} alt="Консоль Groq, пункт API Keys в верхнем меню" loading="lazy" />
                  </a>
                </figure>
              </li>
              <li>
                <p>
                  Нажмите кнопку <strong>+ Create API Key</strong> справа вверху.
                </p>
                <figure className="voice-step-photo">
                  <a href={`${INSTRUCTION_BASE}4.png`} target="_blank" rel="noreferrer">
                    <img src={`${INSTRUCTION_BASE}4.png`} alt="Список API-ключей, кнопка Create API Key" loading="lazy" />
                  </a>
                </figure>
              </li>
              <li>
                <p>
                  В окне создания введите имя ключа (например, <code>Ochevidno</code>), срок{' '}
                  Expiration оставьте <strong>No expiration</strong> и нажмите <strong>Submit</strong>.
                  Скопируйте ключ (начинается с <code>gsk_</code>) и вставьте его в поле «Ключ Groq»
                  выше — всё, Колючка готова.
                </p>
                <figure className="voice-step-photo">
                  <a href={`${INSTRUCTION_BASE}5.png`} target="_blank" rel="noreferrer">
                    <img src={`${INSTRUCTION_BASE}5.png`} alt="Окно Create API Key: имя Ochevidno, Expiration — No expiration, кнопка Submit" loading="lazy" />
                  </a>
                </figure>
              </li>
              <li>
                Ключ никому не показывайте, не публикуйте и не вставляйте на чужие сайты. Если
                ключ утёк — удалите его на странице API Keys (корзина рядом с ключом) и создайте
                новый по этой же инструкции.
              </li>
            </ol>
            <p>
              <strong>Примерные лимиты бесплатного тарифа Groq</strong> (если этим ключом больше
              нигде не пользоваться; Groq их регулярно меняет, точные цифры по вашему аккаунту —
              страница{' '}
              <a href="https://console.groq.com/settings/limits" target="_blank" rel="noreferrer">
                console.groq.com/settings/limits
              </a>
              ):
            </p>
            <ul>
              <li>
                Распознавание речи (Whisper Turbo): примерно 10 запросов в минуту, до ~100
                запросов в день, 30 минут аудио в час (~1800 сек) и ~2 часа аудио в день (~7200
                сек).
              </li>
              <li>
                Колючка (проверка текста): примерно 10 запросов в минуту и до ~100 запросов в
                день, 8000 токенов в минуту и 200 000 токенов в день. Одна проверка — 1 запрос и
                ориентировочно 0,5–1 тыс. токенов.
              </li>
              <li>
                В пересчёте на этот режим: одна карточка = 1 распознавание + 1 проверка. Сессия
                из 10 вопросов — 10+10 запросов и не больше 10 минут аудио. За день на бесплатном
                тарифе выходит порядка 90–100 проверенных ответов. Перезапись и повторы после
                ошибок тратят лимит дополнительно.
              </li>
            </ul>
            <p className="voice-help-note">
              Если Groq отвечает 429 — лимит исчерпан, Колючка так и напишет; дождитесь сброса
              (минутного или дневного) и повторите.
            </p>
          </div>
        </details>

        <button
          type="button"
          className="action-button voice-start-button"
          onClick={startSession}
          disabled={!hasKey || total === 0}
          title={hasKey ? undefined : 'Сначала вставьте ключ Groq'}
        >
          <Mic size={15} aria-hidden="true" />
          Начать тренировку с Колючкой
        </button>
        {!hasKey && (
          <p className="cards-mode-note">Вставьте ключ Groq выше — кнопка старта активируется.</p>
        )}
      </div>
    )
  }

  if (done) {
    const wrongResults = results.filter((item) => item && item.outcome !== 'correct')
    return (
      <section className="daily-done voice-done" aria-label="Итог тренировки с Колючкой">
        <span className="daily-done-icon" aria-hidden="true">
          {summary.correct === deck.length ? <Check size={26} /> : <Mic size={26} />}
        </span>
        <h2>Тренировка с Колючкой пройдена</h2>
        <p className="daily-done-stats">
          Верно: {summary.correct} · Неверно: {summary.wrong}
          {summary.timeouts > 0 ? ` · по времени: ${summary.timeouts}` : ''} · Всего: {deck.length}
        </p>
        {wrongResults.length > 0 && (
          <ul className="voice-done-wrong">
            {wrongResults.map((item, index) => (
              <li key={`${item.cardId}-${index}`}>
                {stripInline(item.question)}
                {item.feedback ? <span> — {item.feedback}</span> : null}
              </li>
            ))}
          </ul>
        )}
        <div className="daily-done-actions">
          <button type="button" className="action-button" onClick={startSession}>
            <Ticket size={15} aria-hidden="true" />
            Новый вариант
          </button>
          <button type="button" className="cards-ghost-button" onClick={restartSame}>
            <RotateCcw size={14} aria-hidden="true" />
            Перепройти эти же
          </button>
          <button type="button" className="cards-ghost-button" onClick={onExit}>
            Обычные карточки
          </button>
        </div>
      </section>
    )
  }

  if (!card) return <p className="empty">Выберите карточки для тренировки.</p>

  const verdictTitle = !verdict
    ? ''
    : verdict.correct
      ? 'Верно — Колючка засчитала ответ'
      : verdict.reason === 'timeout'
        ? 'Время вышло'
        : verdict.reason === 'skip'
          ? 'Пропущено без ответа'
          : 'Неверно — Колючка нашла ошибку'

  const canVerifyTyped = stage === 'idle' && transcript.trim().length > 0

  const footer = (
    <div className="voice-panel">
      <KolyuchkaUsageBar />
      <div className={`voice-timer${secondsLeft <= 10 && timerRuns ? ' is-urgent' : ''}`} aria-live="off">
        <span className="voice-timer-icon">
          <Clock size={14} aria-hidden="true" />
        </span>
        <span className="voice-timer-bar" aria-hidden="true">
          <span style={{ width: `${Math.min(100, (secondsLeft / timeLimitSec) * 100)}%` }} />
        </span>
        <span className="voice-timer-text">
          {isChecked || isBusy ? 'время остановлено' : `${formatSeconds(secondsLeft)} из ${formatSeconds(timeLimitSec)}`}
        </span>
      </div>

      {recorderError && !isChecked && <p className="voice-error">{recorderError}</p>}
      {actionError && (stage === 'failed' || isBusy) && <p className="voice-error">{actionError}</p>}

      {!isChecked && (
        <div className="voice-controls">
          {stage === 'recording' ? (
            <button type="button" className="voice-rec-button is-recording" onClick={stopRecording}>
              <Square size={16} aria-hidden="true" />
              Стоп ({formatSeconds(secondsLeft)})
            </button>
          ) : (
            <button
              type="button"
              className="voice-rec-button"
              onClick={startRecording}
              disabled={isBusy}
            >
              <Mic size={16} aria-hidden="true" />
              {stage === 'failed' ? 'Записать заново' : 'Начать запись'}
            </button>
          )}

          {stage === 'recording' ? (
            <button
              type="button"
              className="cards-ghost-button"
              onClick={() => deleteRecording(true)}
              title="Выбросить текущую запись и начать новый дубль"
            >
              <Trash2 size={14} aria-hidden="true" />
              Удалить запись
            </button>
          ) : null}

          {(isBusy || stage === 'failed') && (
            <button
              type="button"
              className="cards-ghost-button"
              onClick={() => deleteRecording(false)}
              title="Отменить проверку, удалить запись и начать сначала"
            >
              <Trash2 size={14} aria-hidden="true" />
              Удалить запись
            </button>
          )}

          {canVerifyTyped && (
            <button type="button" className="action-button" onClick={() => runVerify()}>
              Проверить текст у Колючки
            </button>
          )}

          {stage === 'failed' && (
            <button
              type="button"
              className="cards-ghost-button"
              onClick={() => (failedAction === 'transcribe' ? runAutoCheck(blobRef.current) : runVerify())}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Повторить
            </button>
          )}

          <button type="button" className="cards-ghost-button" onClick={skipCard} disabled={isBusy}>
            Не знаю
          </button>
        </div>
      )}

      {hasAudio && audioUrl && !isChecked && (
        <audio className="voice-audio" src={audioUrl} controls preload="metadata" />
      )}

      {isBusy && (
        <p className="voice-busy" role="status">
          <Loader2 className="voice-spinner" size={15} aria-hidden="true" />
          {stage === 'transcribing'
            ? 'Whisper Turbo распознаёт вашу речь — и сразу отправит текст Колючке…'
            : 'Колючка проверяет ответ…'}
        </p>
      )}

      {!isChecked && stage !== 'recording' && (
        <label className="voice-transcript-label" htmlFor="voice-transcript">
          {stage === 'idle'
            ? 'Или введите ответ текстом (если микрофон недоступен)'
            : 'Транскрипт'}
          <textarea
            id="voice-transcript"
            className="voice-transcript"
            rows={3}
            value={transcript}
            placeholder="Здесь появится распознаный текст…"
            disabled={isBusy}
            onChange={(event) => setTranscript(event.target.value)}
          />
        </label>
      )}

      {isChecked && verdict && (
        <div className={`voice-verdict${verdict.correct ? ' is-correct' : ' is-wrong'}`} role="status">
          <p className="voice-verdict-title">
            {verdict.correct ? <Check size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}
            {verdictTitle}
            {verdict.overridden ? ' (отметка исправлена вручную)' : ''}
          </p>
          {transcript.trim() && (
            <p className="voice-verdict-transcript">
              <span>Вы сказали:</span> {transcript}
            </p>
          )}
          {verdict.feedback && <p className="voice-verdict-feedback">{verdict.feedback}</p>}
          {Array.isArray(verdict.missing) && verdict.missing.length > 0 && (
            <div className="voice-verdict-list">
              <span>Не хватает:</span>
              <ul>
                {verdict.missing.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {Array.isArray(verdict.errors) && verdict.errors.length > 0 && (
            <div className="voice-verdict-list">
              <span>Ошибки:</span>
              <ul>
                {verdict.errors.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="voice-verdict-actions">
            {verdict.correct ? (
              <button type="button" className="cards-ghost-button" onClick={() => overrideVerdict(false)}>
                <X size={14} aria-hidden="true" />
                Отметить неверным
              </button>
            ) : (
              <button type="button" className="cards-ghost-button" onClick={() => overrideVerdict(true)}>
                <Check size={14} aria-hidden="true" />
                Всё равно верно
              </button>
            )}
            <button
              type="button"
              className="action-button"
              onClick={() => {
                clearAudio()
                goNext()
              }}
            >
              {position >= deck.length - 1 ? 'К итогу' : 'Следующая'}
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  )

  return (
    <FlashcardDeck
      card={card}
      status={statuses[card.id] ?? null}
      flipped={isChecked}
      motion={null}
      position={position}
      deckTotal={deck.length}
      onCardClick={() => {}}
      onTouchStart={() => {}}
      onTouchEnd={() => {}}
      onMove={() => {}}
      onMark={() => {}}
      flipLocked
      footer={footer}
    />
  )
}
