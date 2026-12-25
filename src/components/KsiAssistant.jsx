import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Plus,
  Send,
  Settings2,
  Square,
  X,
} from 'lucide-react'
import {
  DEFAULT_KSI_SYSTEM_PROMPT,
  addKsiUserModel,
  ksiSettingsError,
  useKsiSettings,
} from '../lib/ksiSettings.js'
import { buildKsiMessages, ksiEndpoint, ksiErrorMessage, streamKsiChat } from '../lib/ksiChat.js'
import { getKsiContextFromElement, getKsiContextFromSelection } from '../lib/ksiContext.js'
import Markdown from './Markdown.jsx'

// Ассистент Кси: выделение текста или двойной клик по блоку в любом .md-контенте
// показывает плашку «Подробнее у Кси»; клик открывает правый drawer-чат, куда
// уходит контекст (фрагмент + весь раздел/билет). Ответы стримятся, генерацию
// можно прервать. Провайдер — любой OpenAI-compatible (настройки в самом чате).

const SUGGESTIONS = [
  'Объясни подробней, что здесь происходит',
  'Расскажи простыми словами',
  'Приведи пример',
  'Что здесь самое важное и на что обращают внимание на экзамене?',
]

const BASE_URL_PRESETS = [
  { label: 'OpenRouter', value: 'https://openrouter.ai/api/v1' },
  { label: 'Groq', value: 'https://api.groq.com/openai/v1' },
  { label: 'OpenAI', value: 'https://api.openai.com/v1' },
  { label: 'Ollama (локально)', value: 'http://localhost:11434/v1' },
]

const MODEL_SUGGESTIONS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'openai/gpt-4o-mini',
  'deepseek/deepseek-chat',
  'anthropic/claude-sonnet-4.5',
]

function KsiSettingsPanel({ settings, update, onBack }) {
  const [showKey, setShowKey] = useState(false)
  const rememberModel = () => {
    const model = settings.model.trim()
    if (model) update({ userModels: addKsiUserModel(settings.userModels, model) })
  }
  const modelSuggestions = [...new Set([...(settings.userModels ?? []), ...MODEL_SUGGESTIONS])]
  return (
    <div className="ksi-settings">
      <div className="ksi-settings-head">
        <button type="button" className="cards-ghost-button" onClick={onBack}>
          <ArrowLeft size={14} aria-hidden="true" />
          К чату
        </button>
        <span className="ksi-settings-title">Настройки Кси</span>
      </div>

      <label className="ksi-field" htmlFor="ksi-base-url">
        Адрес API (base URL)
        <input
          id="ksi-base-url"
          className="ksi-input"
          type="url"
          inputMode="url"
          spellCheck={false}
          autoComplete="off"
          placeholder="https://openrouter.ai/api/v1"
          value={settings.baseUrl}
          onChange={(event) => update({ baseUrl: event.target.value })}
        />
      </label>
      <div className="ksi-preset-row" role="group" aria-label="Быстрый выбор провайдера">
        {BASE_URL_PRESETS.map((preset) => (
          <button
            key={preset.value}
            type="button"
            className={`chip${settings.baseUrl === preset.value ? ' is-active' : ''}`}
            onClick={() => update({ baseUrl: preset.value })}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <p className="ksi-field-hint">
        Можно вставить и полный адрес эндпоинта — запрос уйдёт на{' '}
        <code>{ksiEndpoint(settings.baseUrl)}</code>.
      </p>

      <label className="ksi-field" htmlFor="ksi-api-key">
        Ключ провайдера
        <span className="voice-key-row">
          <input
            id="ksi-api-key"
            className="ksi-input"
            type={showKey ? 'text' : 'password'}
            spellCheck={false}
            autoComplete="off"
            placeholder="sk-… / gsk_…"
            value={settings.apiKey}
            onChange={(event) => update({ apiKey: event.target.value })}
          />
          <button type="button" className="cards-ghost-button" onClick={() => setShowKey((v) => !v)}>
            {showKey ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
            {showKey ? 'Скрыть' : 'Показать'}
          </button>
        </span>
      </label>

      <label className="ksi-field" htmlFor="ksi-model">
        Модель
        <input
          id="ksi-model"
          className="ksi-input"
          type="text"
          spellCheck={false}
          autoComplete="off"
          placeholder="Например, openai/gpt-4o-mini"
          value={settings.model}
          onChange={(event) => update({ model: event.target.value })}
          onBlur={rememberModel}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
          list="ksi-model-presets"
        />
        <datalist id="ksi-model-presets">
          {modelSuggestions.map((model) => (
            <option key={model} value={model} />
          ))}
        </datalist>
      </label>
      <p className="ksi-field-hint">
        Название пишется точно как id у провайдера: у OpenRouter это, например, «openai/gpt-4o-mini» или «deepseek/deepseek-chat».
        Введённые вами модели запоминаются — ниже можно быстро переключаться между своими.
      </p>
      {settings.userModels?.length > 0 && (
        <div className="ksi-preset-row" role="group" aria-label="Ваши модели">
          {settings.userModels.map((model) => (
            <button
              key={model}
              type="button"
              className={`chip${settings.model === model ? ' is-active' : ''}`}
              onClick={() => update({ model })}
              title={model}
              aria-pressed={settings.model === model}
            >
              {model}
            </button>
          ))}
        </div>
      )}

      <label className="ksi-field" htmlFor="ksi-system-prompt">
        Системный промпт
        <textarea
          id="ksi-system-prompt"
          className="ksi-input ksi-prompt-input"
          rows={9}
          spellCheck={false}
          value={settings.systemPrompt}
          onChange={(event) => update({ systemPrompt: event.target.value })}
        />
      </label>
      <button
        type="button"
        className="cards-ghost-button ksi-prompt-reset"
        onClick={() => update({ systemPrompt: DEFAULT_KSI_SYSTEM_PROMPT })}
      >
        Сбросить промпт по умолчанию
      </button>

      <p className="ksi-settings-note">
        Ключ хранится только в этом браузере и уходит напрямую провайдеру из поля выше. Для Groq и
        OpenRouter из России может понадобиться VPN.
      </p>
    </div>
  )
}

export default function KsiAssistant() {
  const [settings, updateSettings] = useKsiSettings()
  const [popover, setPopover] = useState(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [settingsView, setSettingsView] = useState(false)
  const [activeContext, setActiveContext] = useState(null)
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamError, setStreamError] = useState(null)
  const [canRetry, setCanRetry] = useState(false)

  const popoverRef = useRef(null)
  const abortRef = useRef(null)
  const drawerOpenRef = useRef(false)
  const activeContextKeyRef = useRef(null)
  const messagesRef = useRef(null)
  const composerRef = useRef(null)

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const closeDrawer = useCallback(() => {
    stopStreaming()
    setDrawerOpen(false)
    setSettingsView(false)
  }, [stopStreaming])

  useEffect(() => {
    drawerOpenRef.current = drawerOpen
  }, [drawerOpen])

  useEffect(() => {
    messagesRef.current?.scrollTo({ top: messagesRef.current.scrollHeight, behavior: streaming ? 'auto' : 'smooth' })
  }, [messages, streaming, settingsView])

  useEffect(() => {
    if (!drawerOpen || settingsView) return undefined
    if (window.matchMedia?.('(min-width: 641px)').matches) return undefined
    composerRef.current?.focus({ preventScroll: true })
    return undefined
  }, [drawerOpen, settingsView])

  // Мобильная блокировка скролла фона под drawer-ом.
  useEffect(() => {
    if (!drawerOpen) return undefined
    if (!window.matchMedia?.('(max-width: 640px)').matches) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [drawerOpen])

  useEffect(() => {
    if (!drawerOpen) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') closeDrawer()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen, closeDrawer])

  const placePopover = useCallback((context, place) => {
    const margin = 10
    const halfWidth = 105
    const x = Math.min(Math.max(place.x, halfWidth + margin), window.innerWidth - halfWidth - margin)
    setPopover({ context, x, y: place.y, above: place.above })
  }, [])

  // Вотчер выделений и двойных кликов по всему приложению.
  useEffect(() => {
    let timer = null
    const clearTimer = () => {
      if (timer) window.clearTimeout(timer)
      timer = null
    }
    const onSelectionChange = () => {
      clearTimer()
      timer = window.setTimeout(() => {
        if (drawerOpenRef.current) return
        const found = getKsiContextFromSelection()
        if (!found) {
          setPopover(null)
          return
        }
        const rect = found.rect
        placePopover(found.context, {
          x: rect.left + rect.width / 2,
          y: rect.top > 72 ? rect.top - 10 : rect.bottom + 10,
          above: rect.top > 72,
        })
      }, 160)
    }
    const onDblClick = (event) => {
      if (drawerOpenRef.current) return
      const found = getKsiContextFromElement(event.target, event.clientX, event.clientY)
      if (!found) return
      placePopover(found.context, {
        x: found.x,
        y: found.y > 72 ? found.y - 10 : found.y + 24,
        above: found.y > 72,
      })
    }
    const onPointerDown = (event) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) setPopover(null)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setPopover(null)
    }
    const hide = () => setPopover(null)

    document.addEventListener('selectionchange', onSelectionChange)
    document.addEventListener('dblclick', onDblClick)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', hide, { capture: true, passive: true })
    window.addEventListener('resize', hide)
    return () => {
      clearTimer()
      document.removeEventListener('selectionchange', onSelectionChange)
      document.removeEventListener('dblclick', onDblClick)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', hide, { capture: true })
      window.removeEventListener('resize', hide)
    }
  }, [placePopover])

  const openDrawer = useCallback(
    (context) => {
      const key = `${context.sectionTitle}|${context.selectedText.slice(0, 120)}`
      if (activeContextKeyRef.current !== key) {
        activeContextKeyRef.current = key
        setMessages([])
        setStreamError(null)
        setCanRetry(false)
      }
      setActiveContext(context)
      setPopover(null)
      setSettingsView(false)
      setDrawerOpen(true)
    },
    [],
  )

  const runExchange = useCallback(
    async (history) => {
      const controller = new AbortController()
      abortRef.current = controller
      setStreaming(true)
      setStreamError(null)
      setCanRetry(false)
      setMessages((prev) => [...prev, { role: 'assistant', content: '', pending: true }])
      let gotAny = false
      try {
        const result = await streamKsiChat({
          settings,
          messages: buildKsiMessages(settings, activeContext, history),
          signal: controller.signal,
          onToken: (delta) => {
            gotAny = true
            setMessages((prev) => {
              const next = [...prev]
              const last = next[next.length - 1]
              if (last?.role === 'assistant') next[next.length - 1] = { ...last, content: last.content + delta, pending: false }
              return next
            })
          },
        })
        setMessages((prev) => {
          const next = [...prev]
          const last = next[next.length - 1]
          if (last?.role === 'assistant') {
            next[next.length - 1] = {
              ...last,
              pending: false,
              // reasoning-модели (OpenRouter) требуют проброса reasoning_details
              // в следующем запросе без изменений — сохраняем на сообщении.
              reasoningDetails:
                result?.reasoningDetails?.length > 0 ? result.reasoningDetails : last.reasoningDetails,
            }
          }
          return next
        })
      } catch (error) {
        if (error?.name === 'AbortError') {
          setMessages((prev) => {
            const next = [...prev]
            const last = next[next.length - 1]
            if (last?.role === 'assistant') next[next.length - 1] = { ...last, pending: false, stopped: true }
            return next
          })
        } else {
          setStreamError(ksiErrorMessage(error))
          setCanRetry(!gotAny)
          setMessages((prev) => {
            if (gotAny) {
              const next = [...prev]
              const last = next[next.length - 1]
              if (last?.role === 'assistant') next[next.length - 1] = { ...last, pending: false, stopped: true }
              return next
            }
            return prev.slice(0, -1)
          })
        }
      } finally {
        setStreaming(false)
        abortRef.current = null
      }
    },
    [settings, activeContext],
  )

  const validateSettings = useCallback(() => {
    const problem = ksiSettingsError(settings)
    if (!problem) return true
    setStreamError(problem)
    setCanRetry(false)
    setSettingsView(true)
    return false
  }, [settings])

  const sendText = useCallback(
    (rawText) => {
      const text = rawText.trim()
      if (!text || streaming) return false
      if (!validateSettings()) return false
      const remembered = addKsiUserModel(settings.userModels, settings.model)
      if (remembered.join('\u0001') !== (settings.userModels ?? []).join('\u0001')) {
        updateSettings({ userModels: remembered })
      }
      const history = [...messages, { role: 'user', content: text }]
      setMessages(history)
      runExchange(history)
      return true
    },
    [messages, streaming, runExchange, validateSettings, settings, updateSettings],
  )

  const retry = useCallback(() => {
    if (streaming) return
    if (!validateSettings()) return
    runExchange(messages)
  }, [messages, streaming, runExchange, validateSettings])

  const newDialog = useCallback(() => {
    stopStreaming()
    setMessages([])
    setStreamError(null)
    setCanRetry(false)
  }, [stopStreaming])

  const onComposerKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      if (sendText(draft)) setDraft('')
    }
  }

  const lastAssistantIsPending = streaming && messages[messages.length - 1]?.pending

  return (
    <div className="ksi-root">
      {popover && !drawerOpen && (
        <div
          ref={popoverRef}
          className={`ksi-popover${popover.above ? ' is-above' : ' is-below'}`}
          style={{ left: popover.x, top: popover.y }}
        >
          <button
            type="button"
            className="ksi-popover-btn"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => openDrawer(popover.context)}
          >
            <span className="ksi-glyph" aria-hidden="true">Ξ</span>
            Подробнее у Кси
          </button>
        </div>
      )}

      {drawerOpen && (
        <>
          <div className="ksi-backdrop" onClick={closeDrawer} aria-hidden="true" />
          <aside className="ksi-drawer" role="dialog" aria-modal="true" aria-label="Чат с ассистентом Кси">
            <header className="ksi-head">
              <span className="ksi-avatar" aria-hidden="true">Ξ</span>
              <div className="ksi-head-text">
                <span className="ksi-title">Кси</span>
                {activeContext && (
                  <span className="ksi-context-chip" title={activeContext.sectionTitle}>
                    {activeContext.sectionTitle}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={newDialog}
                disabled={streaming}
                title="Новый диалог с этим же контекстом"
                aria-label="Новый диалог"
              >
                <Plus size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={`icon-button${settingsView ? ' is-active' : ''}`}
                onClick={() => setSettingsView((value) => !value)}
                title="Настройки Кси"
                aria-label="Настройки Кси"
                aria-pressed={settingsView}
              >
                <Settings2 size={17} aria-hidden="true" />
              </button>
              <button type="button" className="icon-button" onClick={closeDrawer} aria-label="Закрыть чат Кси">
                <X size={17} aria-hidden="true" />
              </button>
            </header>

            {settingsView ? (
              <KsiSettingsPanel settings={settings} update={updateSettings} onBack={() => setSettingsView(false)} />
            ) : (
              <>
                {activeContext && (
                  <details className="ksi-context">
                    <summary>Контекст: {activeContext.sectionTitle}</summary>
                    <div className="ksi-context-body">
                      <p>
                        <strong>Фрагмент:</strong> {activeContext.selectedText}
                      </p>
                      {activeContext.truncated && (
                        <p className="ksi-context-note">Раздел длинный — Кси получит начало, фрагмент и конец.</p>
                      )}
                    </div>
                  </details>
                )}

                <div className="ksi-messages" ref={messagesRef}>
                  {messages.length === 0 && (
                    <div className="ksi-empty">
                      <span className="ksi-empty-avatar" aria-hidden="true">Ξ</span>
                      <p className="ksi-empty-title">Спросите у Кси про этот фрагмент</p>
                      <p className="ksi-empty-text">
                        Кси объяснит подробно и опираясь на контекст раздела. Нажмите на подсказку ниже или
                        напишите свой вопрос.
                      </p>
                      <div className="ksi-suggestions">
                        {SUGGESTIONS.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            className="chip"
                            onClick={() => sendText(suggestion)}
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {messages.map((message, index) =>
                    message.role === 'user' ? (
                      <div key={index} className="ksi-msg ksi-msg-user">
                        {message.content}
                      </div>
                    ) : (
                      <div key={index} className="ksi-msg ksi-msg-assistant">
                        {message.pending && !message.content ? (
                          <span className="ksi-thinking" role="status">
                            <span className="ksi-dot" />
                            <span className="ksi-dot" />
                            <span className="ksi-dot" />
                            Кси думает…
                          </span>
                        ) : (
                          <>
                            <div className="md ksi-msg-md">
                              <Markdown source={message.content} />
                            </div>
                            {message.stopped && <span className="ksi-stopped">— остановлено</span>}
                          </>
                        )}
                      </div>
                    ),
                  )}

                  {streamError && (
                    <div className="ksi-error" role="alert">
                      <span>{streamError}</span>
                      <span className="ksi-error-actions">
                        {canRetry && (
                          <button type="button" className="cards-ghost-button" onClick={retry}>
                            Повторить
                          </button>
                        )}
                        <button type="button" className="cards-ghost-button" onClick={() => setSettingsView(true)}>
                          Настройки Кси
                        </button>
                      </span>
                    </div>
                  )}
                </div>

                <div className="ksi-composer">
                  <textarea
                    ref={composerRef}
                    className="ksi-composer-input"
                    rows={1}
                    value={draft}
                    placeholder="Спросите Кси подробней…"
                    aria-label="Сообщение Кси"
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={onComposerKeyDown}
                  />
                  {streaming ? (
                    <button type="button" className="ksi-send-btn is-stop" onClick={stopStreaming}>
                      <Square size={15} aria-hidden="true" />
                      Прервать
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ksi-send-btn"
                      disabled={!draft.trim()}
                      onClick={() => {
                        if (sendText(draft)) setDraft('')
                      }}
                      aria-label="Отправить"
                    >
                      <Send size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p className="ksi-composer-hint">Enter — отправить · Shift+Enter — новая строка</p>
                {lastAssistantIsPending && <span className="ksi-sr-only" role="status">Кси генерирует ответ</span>}
              </>
            )}
          </aside>
        </>
      )}
    </div>
  )
}
