// OpenAI-compatible чат-клиент для Кси: POST {baseUrl}/chat/completions.
// Работает почти со всеми провайдерами (OpenRouter, Groq, OpenAI, локальный
// Ollama…): стрим SSE по токенам, а если провайдер стрим игнорирует и вернул
// обычный JSON — понимается и он. Прерывание — AbortSignal вызывающего кода.

export class KsiError extends Error {
  constructor(message, { kind = 'http', status = null } = {}) {
    super(message)
    this.name = 'KsiError'
    this.kind = kind // auth | not-found | rate | network | bad-response | http
    this.status = status
  }
}

export function ksiErrorMessage(error) {
  if (error instanceof KsiError) {
    if (error.kind === 'auth') {
      return 'Провайдер отклонил ключ (401/403). Проверьте ключ в настройках Кси: ключ должен быть выдан именно тем сервисом, чей адрес стоит в base URL.'
    }
    if (error.kind === 'not-found') {
      return 'Модель или эндпоинт не найдены (404). Проверьте название модели (у OpenRouter это id вида «openai/gpt-4o-mini») и что base URL заканчивается на /v1.'
    }
    if (error.kind === 'rate') {
      return 'Провайдер ограничил запросы (429): исчерпан лимит тарифа или бесплатной модели. Подождите немного и повторите.'
    }
    if (error.kind === 'network') {
      return 'Не удалось связаться с провайдером. Проверьте адрес base URL, интернет и VPN при необходимости; локальные серверы могут блокировать браузерные запросы по CORS.'
    }
    if (error.kind === 'bad-response') {
      return 'Провайдер вернул ответ в неожиданном формате. Попробуйте другую модель или провайдера из пресетов в настройках.'
    }
    return error.message || 'Запрос к провайдеру не удался.'
  }
  return error?.message || 'Что-то пошло не так при обращении к провайдеру.'
}

function throwForStatus(status, detail) {
  const hint = detail ? ` ${detail}` : ''
  if (status === 401 || status === 403) {
    throw new KsiError(`Недействительный ключ.${hint}`, { kind: 'auth', status })
  }
  if (status === 404) {
    throw new KsiError(`Модель или эндпоинт не найдены.${hint}`, { kind: 'not-found', status })
  }
  if (status === 429) {
    throw new KsiError(`Лимит запросов провайдера.${hint}`, { kind: 'rate', status })
  }
  throw new KsiError(detail || `Провайдер ответил ${status}`, { kind: 'http', status })
}

async function readErrorDetail(response) {
  try {
    const body = await response.json()
    return body?.error?.message || body?.message || ''
  } catch {
    try {
      const text = await response.text()
      return text ? text.slice(0, 200) : ''
    } catch {
      return ''
    }
  }
}

function contentFromDelta(parsed) {
  const choice = parsed?.choices?.[0]
  return choice?.delta?.content || choice?.message?.content || ''
}

// Собрать сообщения для провайдера: системный промпт пользователя + блок
// контекста из материала + история (последние 12 сообщений, чтобы длинные
// диалоги не взрывали бюджет токенов).
export function buildKsiMessages(settings, context, history) {
  const system = [
    { role: 'system', content: settings.systemPrompt },
  ]
  if (context) {
    const parts = [
      `Контекст из материала пользователя. Раздел: ${context.sectionTitle}`,
      `\nВыделенный фрагмент:\n${context.selectedText}`,
    ]
    if (context.sectionText && context.sectionText !== context.selectedText) {
      parts.push(`\nВесь раздел (источник истины для ответа):\n${context.sectionText}`)
    }
    if (context.truncated) {
      parts.push('\n(Раздел длинный, поэтому здесь он показан не целиком: начало, фрагмент и конец.)')
    }
    system.push({ role: 'system', content: parts.join('\n') })
  }
  const recent = (history ?? []).slice(-12).map((message) => ({
    role: message.role,
    content: message.content,
  }))
  return [...system, ...recent]
}

// onToken(deltaText) вызывается по мере генерации. Возвращает полный текст.
// AbortError пробрасывается как есть — вызывающий код отличает прерывание от сбоя.
export async function streamKsiChat({ settings, messages, signal, onToken }) {
  const baseUrl = settings.baseUrl.replace(/\/+$/, '')
  const headers = { 'Content-Type': 'application/json' }
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`
  // OpenRouter рекомендует эти заголовки (не обязательны, но вежливы). 
  try {
    if (new URL(baseUrl).hostname === 'openrouter.ai' && typeof location !== 'undefined') {
      headers['HTTP-Referer'] = location.origin
      headers['X-Title'] = 'Ochevidno — Кси'
    }
  } catch {
    // некорректный URL обработает fetch ниже
  }

  let response
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: settings.model,
        messages,
        stream: true,
        temperature: 0.4,
      }),
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new KsiError(error?.message || 'Сеть недоступна', { kind: 'network' })
  }

  if (!response.ok) throwForStatus(response.status, await readErrorDetail(response))

  const contentType = response.headers?.get?.('content-type') ?? ''

  // Провайдер проигнорировал stream:true и вернул обычный JSON.
  if (contentType.includes('application/json')) {
    const body = await response.json().catch(() => null)
    if (body?.error?.message) {
      throw new KsiError(body.error.message, { kind: 'http', status: response.status })
    }
    const text = contentFromDelta(body)
    if (text) onToken?.(text)
    return text
  }

  const consumeSseText = (rawText, state) => {
    const buffer = state.buffer + rawText
    const lines = buffer.split('\n')
    state.buffer = lines.pop() ?? ''
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith(':')) continue // комментарии вида «: OPENROUTER PROCESSING»
      if (!trimmed.startsWith('data:')) continue
      const payload = trimmed.slice(5).trim()
      if (payload === '[DONE]') {
        state.done = true
        continue
      }
      let parsed
      try {
        parsed = JSON.parse(payload)
      } catch {
        continue
      }
      if (parsed?.error?.message) {
        throw new KsiError(parsed.error.message, { kind: 'http', status: response.status })
      }
      const delta = contentFromDelta(parsed)
      if (delta) {
        state.collected += delta
        onToken?.(delta)
      }
    }
  }

  const state = { buffer: '', collected: '', done: false }

  if (response.body?.getReader) {
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        consumeSseText(decoder.decode(value, { stream: true }), state)
        if (state.done) break
      }
      if (state.buffer.trim()) consumeSseText(`${state.buffer}\n`, state)
    } catch (error) {
      if (error?.name === 'AbortError') throw error
      if (error instanceof KsiError) throw error
      throw new KsiError(error?.message || 'Поток ответа оборвался', { kind: 'network' })
    } finally {
      try {
        reader.releaseLock()
      } catch {
        // уже освобождён
      }
    }
    return state.collected
  }

  // Нет ReadableStream (очень старое окружение) — читаем текст целиком.
  const rawText = await response.text()
  consumeSseText(rawText, state)
  return state.collected
}
