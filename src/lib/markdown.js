import GithubSlugger from 'github-slugger'

const DISPLAY_MATH = /\\\[([\s\S]*?)\\\]/g
const INLINE_MATH = /\\\(([\s\S]*?)\\\)/g
const CODE_FENCE = /^\s{0,3}(```+|~~~+)/
const INLINE_CODE = /`[^`\n]*`/g
const CONTAINER_PREFIX = /^[ \t>]*$/

function escapeDollars(text) {
  return text.replace(/\$/g, '\\$')
}

function containerPrefixAt(text, offset) {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1
  return /^[ \t>]*/.exec(text.slice(lineStart, offset))[0]
}

function stripClosingPrefix(inner) {
  const lastNewline = inner.lastIndexOf('\n')
  if (lastNewline === -1) return inner
  return CONTAINER_PREFIX.test(inner.slice(lastNewline + 1)) ? inner.slice(0, lastNewline) : inner
}

function toDisplayMath(match, inner, offset, whole) {
  const prefix = containerPrefixAt(whole, offset)
  const lines = escapeDollars(stripClosingPrefix(inner).trim()).split('\n')
  const body = lines
    .map((line) => (line.trim() && prefix && !line.startsWith(prefix) ? prefix + line : line))
    .join('\n')
  return body ? `\n\n${prefix}$$\n${body}\n${prefix}$$\n\n` : match
}

function toInlineMath(match, inner) {
  const body = escapeDollars(inner.replace(/\s*\n\s*/g, ' ').trim())
  return body ? `$${body}$` : match
}

function transformMath(segment) {
  const codeSpans = []
  const masked = segment.replace(INLINE_CODE, (span) => {
    codeSpans.push(span)
    return `\uE000${codeSpans.length - 1}\uE001`
  })
  const transformed = masked.replace(DISPLAY_MATH, toDisplayMath).replace(INLINE_MATH, toInlineMath)
  return transformed.replace(/\uE000(\d+)\uE001/g, (match, index) => codeSpans[Number(index)])
}

export function normalizeMathDelimiters(source) {
  const lines = source.split('\n')
  const output = []
  let buffer = []
  let fence = null
  const flush = () => {
    if (buffer.length) {
      output.push(transformMath(buffer.join('\n')))
      buffer = []
    }
  }
  for (const line of lines) {
    const match = CODE_FENCE.exec(line)
    if (fence === null) {
      if (match) {
        flush()
        fence = match[1][0]
        output.push(line)
      } else {
        buffer.push(line)
      }
      continue
    }
    output.push(line)
    if (match && match[1][0] === fence) fence = null
  }
  flush()
  return output.join('\n')
}

// Выделяемые блоки: %%тип%% … %%/%% — определение, теорема, доказательство и т.п.
// Оборачиваются в <div class="md-callout md-callout--тип"> с подписью сверху;
// стилизация по типам — в index.css. Синтаксис не пересекается с остальной
// разметкой: %% в материалах больше нигде не используется, а внутри кода и
// математики теги не распознаются. Неизвестный тип оставляется как есть,
// незакрытый блок перед концом документа автоматически закрывается.
const CALLOUT_ALIASES = {}
for (const [type, label, aliases] of [
  ['definition', 'Определение', ['definition', 'def', 'определение']],
  ['theorem', 'Теорема', ['theorem', 'thm', 'теорема']],
  ['lemma', 'Лемма', ['lemma', 'лемма']],
  ['proposition', 'Утверждение', ['proposition', 'prop', 'утверждение', 'предложение']],
  ['corollary', 'Следствие', ['corollary', 'следствие']],
  ['remark', 'Замечание', ['remark', 'note', 'замечание', 'примечание']],
  ['proof', 'Доказательство', ['proof', 'доказательство']],
  ['example', 'Пример', ['example', 'пример']],
  ['property', 'Свойство', ['property', 'свойство']],
  ['task', 'Задача', ['task', 'задача']],
  ['exercise', 'Упражнение', ['exercise', 'упражнение']],
]) {
  for (const alias of aliases) CALLOUT_ALIASES[alias] = { type, label }
}

function escapeHtmlText(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// Разбор тега %%…%%: {closing} | {closing:false, type, label, title} | null.
// Экспортируется для парсера экзаменационной подготовки (examPrep.js),
// чтобы таблица алиасов типов жила в одном месте.
export function parseCalloutTag(inner) {
  const trimmed = inner.trim()
  if (trimmed.startsWith('/')) return { closing: true }
  const match = trimmed.match(/^([^\s:]+)(?:\s+([\s\S]*\S))?\s*$/)
  if (!match) return null
  const keyword = match[1].replace(/[*_`]/g, '').toLowerCase().replace(/[:.]+$/, '')
  const known = CALLOUT_ALIASES[keyword]
  if (!known) return null
  const title = (match[2] ?? '').replace(/\s+/g, ' ').trim()
  return { closing: false, type: known.type, label: known.label, title }
}

export function transformCallouts(source) {
  if (typeof source !== 'string' || !source.includes('%%')) return source

  // Сначала режем документ на кодовые заборы (``` / ~~~) и обычный текст:
  // теги внутри кода не трогаем, а стек открытых блоков живёт через заборы —
  // блок может содержать кодовый пример.
  const parts = []
  let textBuf = []
  let codeBuf = null
  let fenceMarker = null
  const flushText = () => {
    if (textBuf.length) {
      parts.push({ code: false, text: textBuf.join('\n') })
      textBuf = []
    }
  }
  for (const line of source.split(/\r?\n/)) {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/)
    if (codeBuf) {
      codeBuf.push(line)
      if (fenceMatch && fenceMatch[1][0] === fenceMarker[0] && fenceMatch[1].length >= fenceMarker.length) {
        parts.push({ code: true, text: codeBuf.join('\n') })
        codeBuf = null
      }
    } else if (fenceMatch) {
      flushText()
      codeBuf = [line]
      fenceMarker = fenceMatch[1]
    } else {
      textBuf.push(line)
    }
  }
  flushText()
  if (codeBuf) parts.push({ code: true, text: codeBuf.join('\n') })

  // В обычном тексте защищаем инлайн-код и математику: %% внутри них — не тег.
  const tokenRe = /%%[\s\S]*?%%|`[^`\n]*`|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$[^$\n]+\$/g
  const stack = []
  const rendered = parts.map((part) => {
    if (part.code) return part.text
    let out = ''
    let last = 0
    for (const match of part.text.matchAll(tokenRe)) {
      out += part.text.slice(last, match.index)
      const token = match[0]
      last = match.index + token.length
      if (!token.startsWith('%%')) {
        out += token
        continue
      }
      const tag = parseCalloutTag(token.slice(2, -2))
      if (!tag) {
        out += token
      } else if (tag.closing) {
        if (stack.length) {
          stack.pop()
          out += '\n\n</div>\n\n'
        } else {
          out += token
        }
      } else {
        stack.push(tag.type)
        const label = tag.title ? `${tag.label} ${escapeHtmlText(tag.title)}` : tag.label
        out += `\n\n<div class="md-callout md-callout--${tag.type}">\n\n<span class="md-callout-label">${label}</span>\n\n`
      }
    }
    out += part.text.slice(last)
    return out
  })

  let result = rendered.join('\n')
  if (stack.length) {
    console.warn(`[markdown] Незакрытый блок %%…%% (${stack.join(', ')}), закрыт автоматически`)
    result += '\n\n</div>\n\n'.repeat(stack.length)
  }
  return result
}

export function stripInline(text) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\\\[([\s\S]*?)\\\]/g, '$1')
    .replace(/\\\(([\s\S]*?)\\\)/g, '$1')
    .replace(/\$([^$]*)\$/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/[*_~]{1,3}/g, '')
    .replace(/\\([a-zA-Z]+)/g, '$1')
    .trim()
}

export function extractToc(markdown, maxDepth = 4) {
  const slugger = new GithubSlugger()
  const all = []
  let inFence = false
  for (const line of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (!match) continue
    const text = stripInline(match[2])
    if (!text) continue
    all.push({ depth: match[1].length, text, id: slugger.slug(text) })
  }
  return all.filter((item) => item.depth <= maxDepth)
}

export function toPlainText(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/\\\[[\s\S]*?\\\]/g, ' ')
    .replace(/\\\([\s\S]*?\\\)/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]*\$/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\^[^\]]*\]/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s{0,3}([-*+]|\d+\.)\s+/gm, '')
    .replace(/[|\t]/g, ' ')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
