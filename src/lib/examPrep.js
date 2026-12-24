import { parseCalloutTag } from './markdown.js'

// Разложение материала теории в структуру для подготовки к экзамену:
// документ → «билеты» (##) → сегменты по порядку (текст / подзаголовок ### /
// элемент — callout-блок %%тип%%). Элемент — один callout-блок со своим
// статусом; доказательство, идущее сразу после теоремы/леммы/утверждения/
// следствия/свойства, помечается attachedTo (визуально пристыковывается
// к нему в билете и берёт его формулировку как контекст в тренировке).
// Подзаголовок ### без callout-блоков становится элементом типа 'section'.
// Парсер включается только для материалов с флагом examPrep в манифесте.

const ATTACHABLE_TYPES = new Set(['theorem', 'lemma', 'proposition', 'corollary', 'property'])
const OPEN_TAG_RE = /^\s{0,3}%%([^%]*?)%%(.*)$/

// Стабильный ID элемента — хэш от его содержания (тип + название + нормализованное
// тело), а не от позиции: вставки/перестановки блоков не уводят чужие статусы,
// блок сохраняет отметку даже при переносе в другой билет. Меняется только сам
// отредактированный элемент. Полностью одинаковые дубли различаются порядковым
// суффиксом (-2, -3, …) в порядке документа.
function fnv1aHex(text) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function makeItemId(type, title, body, countsByHash) {
  const normalizedBody = String(body ?? '').replace(/\s+/g, ' ').trim()
  const base = `${type}-${fnv1aHex(`${type}\n${title ?? ''}\n${normalizedBody}`)}`
  const occurrence = (countsByHash.get(base) ?? 0) + 1
  countsByHash.set(base, occurrence)
  return occurrence === 1 ? base : `${base}-${occurrence}`
}

function isFenceLine(line) {
  const match = line.match(/^\s{0,3}(`{3,}|~{3,})/)
  return match ? match[1] : null
}

// Разрезать строки по заголовкам уровня `level` (## или ###) вне кодовых заборов.
// Возвращает [{ title: string|null, lines: string[] }]; первый кусок — до первого заголовка.
function splitByHeadings(lines, level) {
  const marker = '#'.repeat(level)
  const headingRe = new RegExp(`^${marker}\\s+(.*)$`)
  const chunks = [{ title: null, lines: [] }]
  let fence = null
  for (const line of lines) {
    const fenceMarker = isFenceLine(line)
    if (!fence && headingRe.test(line) && !new RegExp(`^${marker}#`).test(line)) {
      chunks.push({ title: line.replace(headingRe, '$1').trim(), lines: [] })
      continue
    }
    if (fenceMarker && !fence) fence = fenceMarker
    else if (fenceMarker && fence && fenceMarker[0] === fence[0] && fenceMarker.length >= fence.length) fence = null
    chunks[chunks.length - 1].lines.push(line)
  }
  return chunks
}

function openingTagOf(line) {
  const match = line.match(OPEN_TAG_RE)
  if (!match) return null
  const tag = parseCalloutTag(match[1])
  if (!tag || tag.closing) return null
  return { tag, rest: match[2] ?? '' }
}

function isClosingTagLine(line) {
  const match = line.match(OPEN_TAG_RE)
  if (!match) return null
  const tag = parseCalloutTag(match[1])
  return tag?.closing ? { rest: match[2] ?? '' } : null
}

function subsectionHasCallouts(lines) {
  let fence = null
  for (const line of lines) {
    const fenceMarker = isFenceLine(line)
    if (fenceMarker && !fence) {
      fence = fenceMarker
      continue
    }
    if (fenceMarker && fence && fenceMarker[0] === fence[0] && fenceMarker.length >= fence.length) {
      fence = null
      continue
    }
    if (!fence && openingTagOf(line)) return true
  }
  return false
}

// Абзацы тела как шаги доказательства для пошагового блюра.
export function splitExamSteps(body) {
  return String(body ?? '')
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
}

export function parseExamPrep(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return { bilets: [], items: [] }

  const lines = raw.split(/\r?\n/)
  let biletChunks = splitByHeadings(lines, 2).filter((chunk) => chunk.title !== null)
  if (!biletChunks.length) {
    const h1 = lines.find((line) => /^#\s+/.test(line))?.replace(/^#\s+/, '').trim()
    biletChunks = [{ title: h1 || 'Материал', lines }]
  }

  const bilets = []
  const allItems = []
  const idCountsByHash = new Map()

  biletChunks.forEach((chunk, biletIndex) => {
    const numberMatch = chunk.title.match(/Билет\s+(\d+)/i)
    const bilet = {
      index: biletIndex,
      number: numberMatch ? Number.parseInt(numberMatch[1], 10) : null,
      title: chunk.title,
      segments: [],
      items: [],
    }
    let lastItemSegment = null

    const subsections = splitByHeadings(chunk.lines, 3)
    for (const sub of subsections) {
      const subsection = sub.title

      // Фолбэк: подзаголовок без callout-блоков — один элемент «раздел».
      if (subsection && !subsectionHasCallouts(sub.lines)) {
        const body = sub.lines.join('\n').trim()
        if (body) {
          const item = {
            id: makeItemId('section', subsection, body, idCountsByHash),
            type: 'section',
            label: 'Раздел',
            title: '',
            body,
            biletIndex,
            subsection,
            attachedTo: null,
          }
          bilet.items.push(item)
          bilet.segments.push({ kind: 'item', item })
          lastItemSegment = item
        }
        continue
      }

      if (subsection) {
        bilet.segments.push({ kind: 'heading', text: subsection })
        lastItemSegment = null
      }

      let textBuf = []
      const flushText = () => {
        const md = textBuf.join('\n')
        textBuf = []
        if (md.trim()) {
          bilet.segments.push({ kind: 'text', md })
          lastItemSegment = null
        }
      }

      let capture = null // { tag, bodyLines, depth }
      const finishItem = () => {
        if (!capture) return
        const body = capture.bodyLines.join('\n').trim()
        const item = {
          id: makeItemId(capture.tag.type, capture.tag.title ?? '', body, idCountsByHash),
          type: capture.tag.type,
          label: capture.tag.label,
          title: capture.tag.title ?? '',
          body,
          biletIndex,
          subsection,
          attachedTo:
            capture.tag.type === 'proof' &&
            lastItemSegment &&
            ATTACHABLE_TYPES.has(lastItemSegment.type)
              ? lastItemSegment.id
              : null,
        }
        capture = null
        bilet.items.push(item)
        bilet.segments.push({ kind: 'item', item })
        lastItemSegment = item
      }

      let fence = null
      for (const line of sub.lines) {
        const fenceMarker = isFenceLine(line)
        if (capture) {
          if (!fence && isClosingTagLine(line)) {
            if (capture.depth > 1) {
              capture.depth -= 1
              capture.bodyLines.push(line)
            } else {
              const { rest } = isClosingTagLine(line)
              finishItem()
              if (rest.trim()) textBuf.push(rest)
            }
          } else if (!fence && openingTagOf(line)) {
            capture.depth += 1
            capture.bodyLines.push(line)
          } else {
            capture.bodyLines.push(line)
          }
          if (fenceMarker && !fence) fence = fenceMarker
          else if (fenceMarker && fence && fenceMarker[0] === fence[0] && fenceMarker.length >= fence.length) fence = null
          continue
        }

        if (!fence && openingTagOf(line)) {
          flushText()
          const opened = openingTagOf(line)
          capture = { tag: opened.tag, bodyLines: opened.rest.trim() ? [opened.rest] : [], depth: 1 }
          continue
        }
        if (fenceMarker && !fence) fence = fenceMarker
        else if (fenceMarker && fence && fenceMarker[0] === fence[0] && fenceMarker.length >= fence.length) fence = null
        textBuf.push(line)
      }
      finishItem()
      flushText()
    }

    bilets.push(bilet)
    allItems.push(...bilet.items)
  })

  return { bilets, items: allItems }
}
