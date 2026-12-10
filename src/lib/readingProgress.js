// Позиция чтения по материалам для кнопки «Продолжить чтение».
//
// Хранится в localStorage картой по id материала:
//   { pct, headingId, headingText, page, pages, updatedAt }
// Для markdown-материалов pct — процент прокрутки, heading* — текущий раздел.
// Для PDF — страница и всего страниц (pct считается по ним).

const STORAGE_KEY = 'ochevidno:reading-progress:v1'

function readAll() {
  if (typeof window === 'undefined' || !window.localStorage) return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeAll(data) {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    // ignore storage errors
  }
}

function clampPct(value) {
  const parsed = Math.round(Number(value))
  if (!Number.isFinite(parsed)) return 0
  return Math.min(Math.max(parsed, 0), 100)
}

function positiveInt(value) {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

// Сохраняемая запись или null, если по материалу ещё не читали.
export function getReadingProgress(materialId) {
  if (!materialId) return null
  const entry = readAll()[materialId]
  if (!entry || typeof entry !== 'object') return null
  const pct = clampPct(entry.pct)
  const page = positiveInt(entry.page)
  if (pct < 1 && !(page && page > 1)) return null
  return {
    pct,
    headingId: typeof entry.headingId === 'string' && entry.headingId ? entry.headingId : null,
    headingText:
      typeof entry.headingText === 'string' && entry.headingText ? entry.headingText : null,
    page,
    pages: positiveInt(entry.pages),
    updatedAt: Number(entry.updatedAt) || 0,
  }
}

// Записывает/дополняет позицию чтения. Пустые поля не затирают прежние значения.
export function recordReadingProgress(materialId, patch) {
  if (!materialId || !patch) return null
  const all = readAll()
  const previous = all[materialId] && typeof all[materialId] === 'object' ? all[materialId] : {}
  const next = {
    pct: patch.pct != null ? clampPct(patch.pct) : clampPct(previous.pct),
    headingId: patch.headingId !== undefined ? patch.headingId : (previous.headingId ?? null),
    headingText:
      patch.headingText !== undefined ? patch.headingText : (previous.headingText ?? null),
    page: patch.page != null ? positiveInt(patch.page) : positiveInt(previous.page),
    pages: patch.pages != null ? positiveInt(patch.pages) : positiveInt(previous.pages),
    updatedAt: Date.now(),
  }
  all[materialId] = next
  writeAll(all)
  return getReadingProgress(materialId)
}

// Недавние позиции чтения (для списков с прогрессом чтения).
export function getRecentReadingProgress(limit = 3) {
  const all = readAll()
  return Object.entries(all)
    .map(([materialId]) => ({ materialId, progress: getReadingProgress(materialId) }))
    .filter((item) => item.progress)
    .sort((a, b) => b.progress.updatedAt - a.progress.updatedAt)
    .slice(0, limit)
}
