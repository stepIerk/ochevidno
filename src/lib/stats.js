const STORAGE_KEY = 'ochevidno:test-stats:v1'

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

export function getTestStats(materialId) {
  const all = readAll()
  const attempts = Array.isArray(all[materialId]) ? all[materialId] : []
  if (!attempts.length) return null
  const best = attempts.reduce((acc, item) => {
    if (!acc) return item
    const accRatio = acc.correct / (acc.total || 1)
    const itemRatio = item.correct / (item.total || 1)
    if (itemRatio > accRatio) return item
    if (itemRatio === accRatio && item.correct > acc.correct) return item
    return acc
  }, null)
  const last = attempts[attempts.length - 1]
  return {
    attempts: attempts.length,
    bestCorrect: best.correct,
    bestTotal: best.total,
    lastCorrect: last.correct,
    lastTotal: last.total,
    lastDate: last.date,
  }
}

export function saveTestResult(materialId, result) {
  const all = readAll()
  const attempts = Array.isArray(all[materialId]) ? all[materialId] : []
  attempts.push({
    date: new Date().toISOString(),
    correct: result.correct,
    total: result.total,
  })
  all[materialId] = attempts.slice(-20)
  writeAll(all)
}

export function getAllTestStats() {
  const all = readAll()
  return all
}
