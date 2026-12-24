import { EXAM_STORE_NAME, PROGRESS_DB_VERSION } from './cardProgress.js'

// Прогресс подготовки к экзамену в том же IndexedDB `ochevidno`, отдельный стор
// `exam-progress` (v2 базы, см. cardProgress.js). Запись:
//   { key: `${materialId}:${itemId}`, materialId, itemId, status, updatedAt }
// Статусов три, своих: 'learned' — выучил, 'learning' — подучить,
// 'unknown' — не знаю. Семантика карточек (learned/forgot/voice-wrong) сюда
// не примешивается. При недоступном IndexedDB — память сессии, как в карточках.

const DB_NAME = 'ochevidno'
const STORE_NAME = EXAM_STORE_NAME

export const EXAM_STATUS_LEARNED = 'learned'
export const EXAM_STATUS_LEARNING = 'learning'
export const EXAM_STATUS_UNKNOWN = 'unknown'

const VALID_STATUSES = new Set([EXAM_STATUS_LEARNED, EXAM_STATUS_LEARNING, EXAM_STATUS_UNKNOWN])

const memoryFallback = new Map()
let dbPromise = null

function recordKey(materialId, itemId) {
  return `${materialId}:${itemId}`
}

function memoryRecordsFor(materialId) {
  const result = {}
  for (const record of memoryFallback.values()) {
    if (record.materialId === materialId) result[record.itemId] = record.status
  }
  return result
}

function openDatabase() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB недоступен'))
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, PROGRESS_DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' })
          store.createIndex('materialId', 'materialId', { unique: false })
        }
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          dbPromise = null
        }
        resolve(db)
      }
      request.onerror = () => reject(request.error)
    })
    dbPromise.catch(() => {
      dbPromise = null
    })
  }
  return dbPromise
}

function runInStore(mode, run) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode)
        const request = run(tx.objectStore(STORE_NAME))
        tx.oncomplete = () => resolve(request.result)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      }),
  )
}

export function getExamProgress(materialId) {
  if (!materialId) return Promise.resolve({})
  return runInStore('readonly', (store) => store.index('materialId').getAll(materialId))
    .then((records) => {
      const result = {}
      for (const record of records ?? []) {
        if (record && VALID_STATUSES.has(record.status)) result[record.itemId] = record.status
      }
      return result
    })
    .catch((error) => {
      console.warn('[examProgress] Не удалось прочитать прогресс из IndexedDB, использую память сессии', error)
      return memoryRecordsFor(materialId)
    })
}

export function setExamItemStatus(materialId, itemId, status) {
  if (!materialId || !itemId) return Promise.resolve()
  const key = recordKey(materialId, itemId)

  if (status !== null && !VALID_STATUSES.has(status)) {
    console.warn(`[examProgress] Неизвестный статус элемента: ${status}`)
    return Promise.resolve()
  }

  const write = status === null
    ? () => runInStore('readwrite', (store) => store.delete(key))
    : () =>
        runInStore('readwrite', (store) =>
          store.put({ key, materialId, itemId, status, updatedAt: new Date().toISOString() }),
        )

  return write()
    .then(() => {
      if (status === null) memoryFallback.delete(key)
      else memoryFallback.set(key, { key, materialId, itemId, status, updatedAt: new Date().toISOString() })
    })
    .catch((error) => {
      console.warn('[examProgress] Не удалось сохранить прогресс в IndexedDB, использую память сессии', error)
      if (status === null) memoryFallback.delete(key)
      else memoryFallback.set(key, { key, materialId, itemId, status, updatedAt: new Date().toISOString() })
    })
}
