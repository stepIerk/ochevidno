import { useEffect, useState } from 'react'
import { dayKey } from './activity.js'

// Локальный счётчик отправленных проверок Колючке за сегодня. У Groq на
// бесплатном тарифе ~100 запросов в день на chat-модель, поэтому показываем
// «осталось из 100». Это оценка по отправленным с этого браузера запросам
// (повторы тоже считаются): точный остаток по аккаунту — страница Limits у Groq.
const STORAGE_KEY = 'ochevidno:voice-usage:v1'

export const VERIFY_DAILY_LIMIT = 100

let listeners = new Set()

function readAll() {
  if (typeof window === 'undefined' || !window.localStorage) return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeAll(data) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    /* ignore */
  }
}

export function getVerifyRequestsToday() {
  const count = Number(readAll()[dayKey()])
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
}

// Записать одну отправленную проверку Колючке (вызывается перед verifyAnswer).
export function recordVerifyRequest() {
  const today = dayKey()
  const all = readAll()
  const next = { [today]: (Number(all[today]) || 0) + 1 }
  // Старые дни не держим: бар всегда про «сегодня».
  writeAll(next)
  listeners.forEach((listener) => listener())
  return next[today]
}

export function useVoiceUsage() {
  const [today, setToday] = useState(getVerifyRequestsToday)

  useEffect(() => {
    const refresh = () => setToday(getVerifyRequestsToday())
    listeners.add(refresh)
    // Вкладка может остаться открытой через полночь: без этого бар показывал бы
    // вчерашний счётчик до первого нового запроса. Перечитываем день по таймеру
    // (setState тем же числом React просто игнорирует) и при возврате во вкладку.
    const interval = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      listeners.delete(refresh)
      window.clearInterval(interval)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  return {
    today,
    remaining: Math.max(0, VERIFY_DAILY_LIMIT - today),
    limit: VERIFY_DAILY_LIMIT,
  }
}
