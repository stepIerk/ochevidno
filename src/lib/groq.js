// Клиент Groq для голосового режима: распознавание речи (Whisper Turbo) и
// проверка ответа (модель, которую в интерфейсе зовут «Колючка»).
//
// Бэкенда нет (статический GitHub Pages), поэтому запросы идут напрямую с
// браузера ключом самого пользователя. Ключ сюда приходит аргументом из
// voiceSettings и нигде не логируется.

const API_BASE = 'https://api.groq.com/openai/v1'
export const WHISPER_MODEL = 'whisper-large-v3-turbo'

export class GroqError extends Error {
  constructor(message, { kind = 'http', status = null, retryAfterSec = null } = {}) {
    super(message)
    this.name = 'GroqError'
    this.kind = kind // auth | rate | network | bad-response | http
    this.status = status
    this.retryAfterSec = retryAfterSec
  }
}

export function groqErrorMessage(error) {
  if (error instanceof GroqError) {
    if (error.kind === 'auth') {
      return 'Groq отклонил ключ (401/403). Проверьте ключ в настройках Колючки: нужен ключ с console.groq.com/keys, без пробелов по краям.'
    }
    if (error.kind === 'rate') {
      const wait = error.retryAfterSec ? ` Подождите примерно ${error.retryAfterSec} сек. и повторите.` : ''
      return `Groq ограничил запросы (429) — бесплатные лимиты на минуту/день исчерпаны.${wait} Точные цифры вашего тарифа — на странице Limits в консоли Groq.`
    }
    if (error.kind === 'network') {
      return 'Не удалось связаться с Groq. Проверьте интернет и повторите — запись уже сохранена, заново диктовать не нужно.'
    }
    if (error.kind === 'bad-response') {
      return 'Колючка вернула ответ, который не удалось прочитать. Повторите проверку или отметьте карточку вручную ниже.'
    }
    return error.message || 'Запрос к Groq не удался.'
  }
  return error?.message || 'Что-то пошло не так при обращении к Groq.'
}

function extensionForMime(mimeType) {
  const mime = (mimeType || '').toLowerCase()
  if (mime.includes('webm')) return 'webm'
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('x-m4a')) return 'mp4'
  if (mime.includes('ogg')) return 'ogg'
  if (mime.includes('wav')) return 'wav'
  return 'webm'
}

export function audioFilenameForMime(mimeType) {
  return `voice-answer.${extensionForMime(mimeType)}`
}

async function readError(response) {
  try {
    const body = await response.json()
    return body?.error?.message || body?.message || ''
  } catch {
    return ''
  }
}

function throwForStatus(response, detail) {
  if (response.status === 401 || response.status === 403) {
    throw new GroqError(detail || 'Недействительный ключ Groq', { kind: 'auth', status: response.status })
  }
  if (response.status === 429) {
    const retryAfter = Number.parseInt(response.headers?.get?.('retry-after') ?? '', 10)
    throw new GroqError(detail || 'Groq rate limit', {
      kind: 'rate',
      status: 429,
      retryAfterSec: Number.isFinite(retryAfter) ? retryAfter : null,
    })
  }
  throw new GroqError(detail || `Groq ответил ${response.status}`, { kind: 'http', status: response.status })
}

async function groqFetch(path, init) {
  try {
    return await fetch(`${API_BASE}${path}`, init)
  } catch (error) {
    // Отмена по инициативе пользователя (кнопка «Удалить запись») — не ошибка сети.
    if (error?.name === 'AbortError') throw error
    throw new GroqError(error?.message || 'Сеть недоступна', { kind: 'network' })
  }
}

// Транскрипция голосового ответа. `prompt` — только вопрос карточки (подсказка
// по терминам для Whisper), ответ в промпт НЕ кладём, чтобы не подсказывать
// распознаванию «правильный» текст.
export async function transcribeAudio({ blob, apiKey, prompt = '', signal = undefined }) {
  const form = new FormData()
  form.append('file', blob, audioFilenameForMime(blob?.type))
  form.append('model', WHISPER_MODEL)
  form.append('language', 'ru')
  form.append('response_format', 'json')
  form.append('temperature', '0')
  const hint = String(prompt || '').replace(/\s+/g, ' ').trim().slice(0, 400)
  if (hint) form.append('prompt', hint)

  const response = await groqFetch('/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal,
  })
  if (!response.ok) throwForStatus(response, await readError(response))
  const body = await response.json().catch(() => null)
  if (!body || typeof body.text !== 'string') {
    throw new GroqError('Groq вернул пустой транскрипт', { kind: 'bad-response' })
  }
  return body.text.trim()
}

const VERIFY_SYSTEM_PROMPT = `Ты — Колючка. Строгий, но справедливый экзаменатор: проверяешь устный ответ студента по карточке для повторения (определения, теоремы, свойства из математики и других дисциплин).

Зачитай ответ студента (это транскрипт речи, возможны ошибки распознавания) и сравни с эталонным ответом.

Критерии зачёта:
- Ответ верный, только если проговорены ВСЕ существенные условия, определения и свойства эталона: условия теоремы, кванторы и их порядок («для любого эпсилон больше нуля существует номер, начиная с которого…»), области определения, непересекающиеся случаи, если эталон их содержит.
- Допустимы: перефразировка своими словами, другой порядок слов и условий, эквивалентные формулировки, устная речь вместо символов («икс меньше или равно эм» то же, что x ≤ M; «для любого» то же, что ∀).
- Нельзя засчитывать, если пропущено хотя бы одно существенное условие эталона, если перепутаны понятия (например, sup и максимум, верхняя и нижняя границы) или если порядок кванторов изменён по смыслу.
- Мелкие оговорки, запинки и очевидные ошибки распознавания речи (Whisper мог исказить слово) не считай ошибкой студента, если смысл ясен из контекста.
- Если студент сказал явно неверное утверждение — это ошибка, даже если остальное верно.

Верни строго один JSON-объект без пояснений вокруг:
{"correct": boolean, "missing": string[], "errors": string[], "feedback": string}
- missing: чего не хватает для полного ответа (пустой массив, если всё есть);
- errors: неверные утверждения студента (пустой массив, если их нет);
- feedback: 1–3 предложения по-русски: при верном ответе — короткое подтверждение; при неверном — точно назвать, чего не хватает или что перепутано. Без воды и без повторения всего эталона.`

function parseVerdict(content) {
  if (typeof content !== 'string' || !content.trim()) return null
  const withoutFences = content
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  const candidates = [withoutFences]
  const start = withoutFences.indexOf('{')
  const end = withoutFences.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(withoutFences.slice(start, end + 1))
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate)
      if (parsed && typeof parsed.correct === 'boolean') {
        const toStringArray = (value) =>
          Array.isArray(value) ? value.map((item) => String(item)).filter(Boolean) : []
        return {
          correct: parsed.correct,
          missing: toStringArray(parsed.missing),
          errors: toStringArray(parsed.errors),
          feedback: typeof parsed.feedback === 'string' ? parsed.feedback : '',
        }
      }
    } catch {
      // пробуем следующий вариант
    }
  }
  return null
}

// Проверка транскрипта Колючкой. Эталон шлём как есть, с LaTeX-разметкой:
// модель читает формулы и понимает их устную эквивалентность.
export async function verifyAnswer({ apiKey, model, question, referenceAnswer, transcript, signal = undefined }) {
  const response = await groqFetch('/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal,
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: VERIFY_SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            `Вопрос карточки:\n${question}`,
            `Эталонный ответ (может содержать LaTeX — это нормально):\n${referenceAnswer}`,
            `Ответ студента (транскрипт устной речи):\n${transcript}`,
            'Проверь и верни JSON по заданной схеме.',
          ].join('\n\n'),
        },
      ],
    }),
  })
  if (!response.ok) throwForStatus(response, await readError(response))
  const body = await response.json().catch(() => null)
  const content = body?.choices?.[0]?.message?.content
  const verdict = parseVerdict(content)
  if (!verdict) {
    throw new GroqError('Колючка вернула ответ не в JSON', { kind: 'bad-response' })
  }
  return verdict
}
