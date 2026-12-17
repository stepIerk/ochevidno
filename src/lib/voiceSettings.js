import { useCallback, useEffect, useState } from 'react'

// Настройки голосового режима: ключ Groq, модель проверки (Колючка), лимит
// времени на карточку. Ключ вносится каждым пользователем сам и хранится
// только в его браузере — в репозиторий и в сборку он не попадает и не должен
// попадать (сайт — публичная статика на GitHub Pages).
const STORAGE_KEY = 'ochevidno:voice-settings:v1'

export const defaultVoiceSettings = {
  groqApiKey: '',
  // Модель Колючки по умолчанию: точная проверка. Альтернатива — быстрая
  // openai/gpt-oss-20b (выбирается в настройках голосового режима).
  verifyModel: 'openai/gpt-oss-120b',
  timeLimitSec: 60,
}

let listeners = new Set()
let cached = null

function normalize(value) {
  const source = value && typeof value === 'object' ? value : {}
  const timeLimitSec = Number.parseInt(source.timeLimitSec, 10)
  return {
    groqApiKey: typeof source.groqApiKey === 'string' ? source.groqApiKey.trim() : '',
    verifyModel:
      typeof source.verifyModel === 'string' && source.verifyModel.trim()
        ? source.verifyModel.trim()
        : defaultVoiceSettings.verifyModel,
    timeLimitSec: Number.isFinite(timeLimitSec) ? Math.min(Math.max(timeLimitSec, 10), 600) : 60,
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

export function useVoiceSettings() {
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
