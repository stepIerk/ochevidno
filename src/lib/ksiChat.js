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
      const target = error.message && error.message !== 'Failed to fetch' ? ` (${error.message})` : ''
      return `Не удалось связаться с провайдером${target}. Проверьте адрес base URL (запрос уходит на /chat/completions от него), интернет и VPN при необходимости; локальные серверы могут блокировать браузерные запросы по CORS.`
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

// Эндпоинт из base URL пользователя. Можно вставлять и базу (/v1), и полный
// адрес …/chat/completions — суффикс срезается, чтобы не дублировался.
export function ksiEndpoint(baseUrl) {
  let base = String(baseUrl ?? '').trim().replace(/\/+$/, '')
  if (base.endsWith('/chat/completions')) base = base.slice(0, -'/chat/completions'.length).replace(/\/+$/, '')
  return `${base}/chat/completions`
}

// Собрать сообщения для провайдера: системный промпт пользователя + блок
// контекста из материала + история (последние 12 сообщений, чтобы длинные
// диалоги не взрывали бюджет токенов). reasoning_details ассистентских
// сообщений пробрасываются без изменений: reasoning-модели OpenRouter
// (z-ai/glm, o-серия и т.п.) требуют их в следующем запросе как есть.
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
  const recent = (history ?? []).slice(-12).map((message) => {
    const out = { role: message.role, content: message.content }
    if (message.role === 'assistant' && Array.isArray(message.reasoningDetails) && message.reasoningDetails.length) {
      out.reasoning_details = message.reasoningDetails
    }
    return out
  })
  return [...system, ...recent]
}

// onToken(deltaText) вызывается по мере генерации. Возвращает
// { text, reasoningDetails } — reasoning_details нужны reasoning-моделям
// OpenRouter для следующего запроса (пробрасываются вызывающим кодом).
// AbortError пробрасывается как есть — вызывающий код отличает прерывание от сбоя.
export async function streamKsiChat({ settings, messages, signal, onToken }) {
  const endpoint = ksiEndpoint(settings.baseUrl)
  // Из браузера шлём только стандартные заголовки: кастомные (HTTP-Referer,
  // X-Title у OpenRouter) ломают CORS-preflight у части провайдеров, и запрос
  // падает ещё до сети с «Failed to fetch». temperature тоже не шлём:
  // reasoning-модели его отклоняют.
  const headers = { 'Content-Type': 'application/json' }
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`

  let response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: settings.model,
        messages,
        stream: true,
      }),
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new KsiError(endpoint, { kind: 'network' })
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
    const reasoningDetails = body?.choices?.[0]?.message?.reasoning_details
    return { text, reasoningDetails: Array.isArray(reasoningDetails) ? reasoningDetails : [] }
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
      const reasoningDetails = parsed?.choices?.[0]?.delta?.reasoning_details
      if (Array.isArray(reasoningDetails)) state.reasoningDetails.push(...reasoningDetails)
      if (delta) {
        state.collected += delta
        onToken?.(delta)
      }
    }
  }

  const state = { buffer: '', collected: '', done: false, reasoningDetails: [] }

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
      throw new KsiError(endpoint, { kind: 'network' })
    } finally {
      try {
        reader.releaseLock()
      } catch {
        // уже освобождён
      }
    }
    return { text: state.collected, reasoningDetails: state.reasoningDetails }
  }

  // Нет ReadableStream (очень старое окружение) — читаем текст целиком.
  const rawText = await response.text()
  consumeSseText(rawText, state)
  return { text: state.collected, reasoningDetails: state.reasoningDetails }
}
