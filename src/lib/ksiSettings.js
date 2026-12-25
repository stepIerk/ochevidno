import { useCallback, useEffect, useState } from 'react'

// Настройки ассистента Кси: любой OpenAI-compatible провайдер (OpenRouter,
// Groq, OpenAI, локальный Ollama и т.п.). Ключ вносится самим пользователем,
// хранится только в его браузере и никуда, кроме выбранного провайдера, не уходит.
const STORAGE_KEY = 'ochevidno:ksi-settings:v1'

export const DEFAULT_KSI_SYSTEM_PROMPT = `Ты — Кси, персональный ИИ-помощник для учёбы. Пользователь учится по материалам сайта и попросил подробно объяснить фрагмент текста. Отвечай на русском языке.

Как отвечать:
- Опирайся прежде всего на контекст из материала (он идёт следующим системным сообщением). Не придумывай определения, формулы и факты, которых в контексте нет. Если контекста не хватает для ответа — честно скажи об этом, а своё предположение явно отдели от фактов из контекста.
- Сначала — короткий ответ в одном-двух предложениях. Затем подробно: объяснение по шагам, интуиция («почему это так»), пример, условия применимости и типичные ловушки/ошибки.
- Не пересказывай контекст дословно и не повторяй его целиком — объясняй своими словами, опираясь на него.
- Если вопрос вообще не про контекст — ответь по существу и отметь, что это дополнение за пределами фрагмента.

Оформление (сайт рендерит ответы этим же markdown-парсером, так что оформляй красиво):
- Заголовки ## и ### для структуры, списки, **жирный** для ключевых терминов и условий.
- Формулы — LaTeX: строчные $...$, выключные $$...$$.
- Смысловые блоки оборачивай тегами сайта — открывающий и закрывающий %%/%% на отдельных строках:
  %%определение%%, %%теорема%%, %%лемма%%, %%утверждение%%, %%следствие%%, %%замечание%%, %%доказательство%%, %%пример%%, %%свойство%% (после типа можно указать номер: %%теорема 1.1%%).
- Код — в фенсах \`\`\` с указанием языка.`

export const defaultKsiSettings = {
  // OpenRouter по умолчанию: владелец пользуется им; Groq — одна смена поля.
  baseUrl: 'https://openrouter.ai/api/v1',
  apiKey: '',
  model: '',
  // Модели, которые пользователь сам вводил раньше (свежие сверху, до 12) —
  // для быстрого переключения между своими частыми моделями.
  userModels: [],
  systemPrompt: DEFAULT_KSI_SYSTEM_PROMPT,
}

const MAX_USER_MODELS = 12

// Добавить модель в список пользователя: дедуп, свежая — первой, кап длины списка.
export function addKsiUserModel(list, model) {
  const value = String(model ?? '').trim()
  const existing = Array.isArray(list) ? list.filter((item) => item !== value) : []
  if (!value) return existing.slice(0, MAX_USER_MODELS)
  return [value, ...existing].slice(0, MAX_USER_MODELS)
}

let listeners = new Set()
let cached = null

function normalize(value) {
  const source = value && typeof value === 'object' ? value : {}
  // Можно вставлять и базу (/v1), и полный адрес эндпоинта: суффикс
  // /chat/completions срезается здесь и при построении запроса (ksiChat.js).
  const baseUrl =
    typeof source.baseUrl === 'string' && source.baseUrl.trim()
      ? source.baseUrl
          .trim()
          .replace(/\/+$/, '')
          .replace(/\/chat\/completions$/, '')
          .replace(/\/+$/, '')
      : defaultKsiSettings.baseUrl
  const userModels = Array.isArray(source.userModels)
    ? [...new Set(source.userModels.map((item) => String(item).trim()).filter(Boolean))].slice(
        0,
        MAX_USER_MODELS,
      )
    : []
  return {
    baseUrl,
    apiKey: typeof source.apiKey === 'string' ? source.apiKey.trim() : '',
    model: typeof source.model === 'string' ? source.model.trim() : '',
    userModels,
    systemPrompt:
      typeof source.systemPrompt === 'string' && source.systemPrompt.trim()
        ? source.systemPrompt
        : DEFAULT_KSI_SYSTEM_PROMPT,
  }
}

function read() {
  if (cached) return cached
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    cached = normalize(raw ? JSON.parse(raw) : null)
  } catch {
    cached = normalize(null)
  }
  return cached
}

function persist(next) {
  cached = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* localStorage may be unavailable */
  }
  listeners.forEach((listener) => listener(next))
}

export function useKsiSettings() {
  const [settings, setSettings] = useState(read)

  useEffect(() => {
    listeners.add(setSettings)
    return () => listeners.delete(setSettings)
  }, [])

  const update = useCallback((patch) => {
    persist(normalize({ ...read(), ...patch }))
  }, [])

  return [settings, update]
}

// Локальным провайдерам (Ollama и т.п. на localhost) ключ не нужен.
export function ksiKeyRequired(baseUrl) {
  try {
    const url = new URL(baseUrl)
    return !['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(url.hostname)
  } catch {
    return true
  }
}

export function ksiSettingsError(settings) {
  if (!settings.model) return 'Не указана модель. Впишите название модели в настройках Кси (шестерёнка в шапке чата).'
  if (!settings.baseUrl) return 'Не указан адрес API (base URL) в настройках Кси.'
  if (ksiKeyRequired(settings.baseUrl) && !settings.apiKey) {
    return 'Не вставлен ключ провайдера. Впишите ключ в настройках Кси (шестерёнка в шапке чата).'
  }
  return null
}
