// Контекст для Кси собирается из DOM: выделенный фрагмент (или блок под
// двойным кликом) + заголовки + весь текущий раздел (в экзамене — билет),
// чтобы модель отвечала по исходнику, а не галлюцинировала.

const MAX_SECTION_CHARS = 12000
const BLOCK_SELECTOR =
  '.md-callout, .exam-item, p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre'

function cleanText(node) {
  if (!node) return ''
  const clone = node.cloneNode(true)
  clone.querySelectorAll('button, input, textarea, select, .exam-state-row, .exam-reveal-row').forEach((el) => el.remove())
  const text = clone.innerText || clone.textContent || ''
  return text.replace(/[ \t]+\n/g, '\n').trim()
}

function topLevelChild(container, node) {
  let current = node
  while (current && current.parentElement !== container) current = current.parentElement
  return current
}

function headingLevelOf(el) {
  const match = /^H([1-6])$/.exec(el?.tagName ?? '')
  return match ? Number(match[1]) : null
}

// Окно вокруг фрагмента, если раздел длиннее капа: заголовок + ~половина лимита
// до фрагмента + сам фрагмент + остаток после него.
function windowAround(sectionText, fragment) {
  if (sectionText.length <= MAX_SECTION_CHARS) return { text: sectionText, truncated: false }
  const at = fragment ? sectionText.indexOf(fragment.slice(0, 40)) : -1
  const center = at >= 0 ? at + Math.min(fragment.length, 400) : Math.floor(sectionText.length / 2)
  const half = Math.floor(MAX_SECTION_CHARS / 2)
  const start = Math.max(0, center - half)
  const end = Math.min(sectionText.length, start + MAX_SECTION_CHARS)
  const head = start > 0 ? '…[начало раздела пропущено]…\n' : ''
  const tail = end < sectionText.length ? '\n…[конец раздела пропущен]…' : ''
  return { text: head + sectionText.slice(start, end) + tail, truncated: true }
}

function buildContext(container, blockEl, selectedText) {
  const topEl = topLevelChild(container, blockEl)
  if (!topEl) return null
  const siblings = Array.from(container.children)
  const topIndex = siblings.indexOf(topEl)

  // Цепочка заголовков перед блоком и граница раздела (последний h2, иначе h1).
  const headingPath = []
  let sectionStart = 0
  siblings.forEach((el, index) => {
    if (index > topIndex) return
    const level = headingLevelOf(el)
    if (!level) return
    headingPath.length = level - 1
    headingPath[level - 1] = cleanText(el)
    if (level <= 2) sectionStart = index
  })
  const sectionHeadingLevel = headingLevelOf(siblings[sectionStart]) ?? 2
  let sectionEnd = siblings.length
  for (let i = sectionStart + 1; i < siblings.length; i += 1) {
    const level = headingLevelOf(siblings[i])
    if (level && level <= sectionHeadingLevel) {
      sectionEnd = i
      break
    }
  }

  const blockText = cleanText(blockEl)
  const sectionRaw = siblings
    .slice(sectionStart, sectionEnd)
    .map((el) => cleanText(el))
    .filter(Boolean)
    .join('\n\n')
  const { text: sectionText, truncated } = windowAround(sectionRaw, blockText || selectedText || '')
  const title = [...headingPath].filter(Boolean).pop() || 'Фрагмент материала'

  return {
    selectedText: (selectedText || blockText || '').trim(),
    blockText,
    sectionTitle: title,
    headingPath: headingPath.filter(Boolean),
    sectionText,
    truncated,
  }
}

function findContainerAndBlock(node) {
  const el = node instanceof Element ? node : node?.parentElement
  if (!el) return null
  const container = el.closest('.md')
  if (!container || el.closest('.ksi-root')) return null
  const blockEl = el.closest(BLOCK_SELECTOR) ?? topLevelChild(container, el)
  if (!blockEl || !container.contains(blockEl)) return null
  return { container, blockEl }
}

// Контекст из текущего выделения пользователя (если оно внутри .md).
export function getKsiContextFromSelection() {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const selectedText = selection.toString().trim()
  if (selectedText.length < 2) return null
  // Не срабатываем на выделении внутри полей ввода самого чата/настроек.
  const anchor = selection.anchorNode
  const anchorEl = anchor instanceof Element ? anchor : anchor?.parentElement
  if (!anchorEl) return null
  if (anchorEl.closest('input, textarea, select, [contenteditable="true"]')) return null
  const found = findContainerAndBlock(anchor)
  if (!found) return null
  const range = selection.getRangeAt(0)
  const context = buildContext(found.container, found.blockEl, selectedText)
  return context ? { context, rect: range.getBoundingClientRect() } : null
}

// Контекст из точки двойного клика (блок целиком).
export function getKsiContextFromElement(target, clientX, clientY) {
  if (!(target instanceof Element)) return null
  if (target.closest('a, .ksi-root')) return null
  const found = findContainerAndBlock(target)
  if (!found) return null
  const context = buildContext(found.container, found.blockEl, null)
  if (!context || !context.blockText) return null
  return { context, x: clientX, y: clientY }
}
