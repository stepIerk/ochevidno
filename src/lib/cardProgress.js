// Локальное сохранение статусов карточек в IndexedDB.
//
// База `ochevidno`, стор `card-progress`. Запись:
//   { key: `${materialId}:${cardId}`, materialId, cardId, status, updatedAt }
// где status — 'learned' («выучил»), 'forgot' («забыл») или
// 'voice-wrong' («неверно голосом» — провал в голосовом режиме).
// Если IndexedDB недоступна (приватный режим, старый браузер), прогресс
// держится в памяти вкладки: сессия работает как раньше, просто не переживает перезагрузку.

const DB_NAME = 'ochevidno'
// Версия общая с examProgress.js: разные версии открытия одной базы дали бы
// VersionError. v2 добавила стор exam-progress, card-progress не тронут.
export const PROGRESS_DB_VERSION = 2
const DB_VERSION = PROGRESS_DB_VERSION
const STORE_NAME = 'card-progress'
export const EXAM_STORE_NAME = 'exam-progress'

export const CARD_STATUS_LEARNED = 'learned'
export const CARD_STATUS_FORGOT = 'forgot'
// «Неверно голосом»: карточка не выучена по самооценке, а провалена в голосовом
// режиме (ответ проверял не пользователь, а Колючка по транскрипту). Отдельный
// тип, а не тот же forgot: подборки, счётчики и значки у них свои.
export const CARD_STATUS_VOICE_WRONG = 'voice-wrong'

const VALID_STATUSES = new Set([CARD_STATUS_LEARNED, CARD_STATUS_FORGOT, CARD_STATUS_VOICE_WRONG])

const memoryFallback = new Map() // key -> record
let dbPromise = null

function recordKey(materialId, cardId) {
  return `${materialId}:${cardId}`
}

function memoryRecordsFor(materialId) {
  const result = {}
  for (const record of memoryFallback.values()) {
    if (record.materialId === materialId) result[record.cardId] = record.status
  }
  return result
}

function openDatabase() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB недоступен'))
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' })
          store.createIndex('materialId', 'materialId', { unique: false })
        }
        if (!db.objectStoreNames.contains(EXAM_STORE_NAME)) {
          const examStore = db.createObjectStore(EXAM_STORE_NAME, { keyPath: 'key' })
          examStore.createIndex('materialId', 'materialId', { unique: false })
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
    // Сброс кэша при ошибке, чтобы следующая попытка могла пересоздать соединение.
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

// Возвращает объект { [cardId]: status } только для карточек этого материала.
export function getCardProgress(materialId) {
  if (!materialId) return Promise.resolve({})
  return runInStore('readonly', (store) => store.index('materialId').getAll(materialId))
    .then((records) => {
      const result = {}
      for (const record of records ?? []) {
        if (record && VALID_STATUSES.has(record.status)) result[record.cardId] = record.status
      }
      return result
    })
    .catch((error) => {
      console.warn('[cardProgress] Не удалось прочитать прогресс из IndexedDB, использую память сессии', error)
      return memoryRecordsFor(materialId)
    })
}

// Все записи прогресса по всем материалам (для дашборда и ежедневной тренировки).
export function getAllCardProgress() {
  return runInStore('readonly', (store) => store.getAll())
    .then((records) =>
      (records ?? []).filter((record) => record && VALID_STATUSES.has(record.status)),
    )
    .catch((error) => {
      console.warn('[cardProgress] Не удалось прочитать весь прогресс из IndexedDB, использую память сессии', error)
      return [...memoryFallback.values()].filter((record) => VALID_STATUSES.has(record.status))
    })
}

// Сохраняет статус карточки. status === null удаляет запись.
export function setCardStatus(materialId, cardId, status) {
  if (!materialId || !cardId) return Promise.resolve()
  const key = recordKey(materialId, cardId)

  if (status !== null && !VALID_STATUSES.has(status)) {
    console.warn(`[cardProgress] Неизвестный статус карточки: ${status}`)
    return Promise.resolve()
  }

  const write = status === null
    ? () => runInStore('readwrite', (store) => store.delete(key))
    : () =>
        runInStore('readwrite', (store) =>
          store.put({ key, materialId, cardId, status, updatedAt: new Date().toISOString() }),
        )

  return write()
    .then(() => {
      if (status === null) memoryFallback.delete(key)
      else {
        memoryFallback.set(key, {
          key,
          materialId,
          cardId,
          status,
          updatedAt: new Date().toISOString(),
        })
      }
    })
    .catch((error) => {
      console.warn('[cardProgress] Не удалось сохранить прогресс в IndexedDB, использую память сессии', error)
      if (status === null) memoryFallback.delete(key)
      else memoryFallback.set(key, { key, materialId, cardId, status, updatedAt: new Date().toISOString() })
    })
}
