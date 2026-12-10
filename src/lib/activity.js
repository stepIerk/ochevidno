// Дни активности для серии (streak) ежедневных тренировок.
//
// День засчитывается, когда пользователь оценил хотя бы одну карточку
// («Выучил»/«Забыл») в CardsPage или в ежедневной тренировке.
// Хранится в localStorage списком локальных дат `YYYY-MM-DD` (не UTC,
// чтобы день совпадал с календарным днём пользователя).

const STORAGE_KEY = 'ochevidno:activity-days:v1'
const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function pad(value) {
  return String(value).padStart(2, '0')
}

// Локальный календарный ключ даты (по умолчанию — сегодня).
export function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function keyToDate(key) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function addDays(key, delta) {
  const date = keyToDate(key)
  date.setDate(date.getDate() + delta)
  return dayKey(date)
}

export function getActivityDays() {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((item) => typeof item === 'string' && DAY_KEY_PATTERN.test(item)))].sort()
  } catch {
    return []
  }
}

function writeActivityDays(days) {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(days))
  } catch {
    // ignore storage errors
  }
}

// Добавляет дни в историю активности и возвращает объединённый список.
export function mergeActivityDays(days) {
  const merged = [...new Set([...getActivityDays(), ...(days ?? [])].filter((item) => DAY_KEY_PATTERN.test(item)))].sort()
  writeActivityDays(merged)
  return merged
}

// Дополняет историю активности датами из уже сохранённых записей прогресса
// карточек (`updatedAt`), чтобы серия не обнулялась при первом показе.
export function activityDaysFromRecords(records) {
  const days = (records ?? [])
    .map((record) => (record?.updatedAt ? new Date(record.updatedAt) : null))
    .filter((date) => date && !Number.isNaN(date.getTime()))
    .map((date) => dayKey(date))
  return mergeActivityDays(days)
}

// Отмечает сегодняшний день как день тренировки.
export function recordActivityDay() {
  return mergeActivityDays([dayKey()])
}

// Серия: подряд идущие дни с тренировкой, заканчивающиеся сегодня или вчера
// (вчера — серия ещё жива, но сегодня тренировка ещё не пройдена).
export function computeStreak(days, now = new Date()) {
  const set = new Set(days ?? [])
  const today = dayKey(now)
  const practicedToday = set.has(today)

  let cursor = null
  if (practicedToday) cursor = today
  else if (set.has(addDays(today, -1))) cursor = addDays(today, -1)
  if (!cursor) return { streak: 0, practicedToday: false }

  let streak = 0
  while (set.has(cursor)) {
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return { streak, practicedToday }
}
