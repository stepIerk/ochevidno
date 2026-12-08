const MAX_MATCHES = 400

async function resolvePageNumber(pdf, dest) {
  try {
    const resolved = typeof dest === 'string' ? await pdf.getDestination(dest) : dest
    if (!Array.isArray(resolved) || !resolved.length) return 0
    const ref = resolved[0]
    if (!ref || typeof ref !== 'object' || typeof ref.num !== 'number') return 0
    const index = await pdf.getPageIndex(ref)
    return Number.isInteger(index) && index >= 0 ? index + 1 : 0
  } catch {
    return 0
  }
}

export async function readOutline(pdf, limit = 200) {
  let nodes
  try {
    nodes = await pdf.getOutline()
  } catch {
    return []
  }
  if (!Array.isArray(nodes) || !nodes.length) return []

  const items = []
  const walk = async (list, depth) => {
    for (const node of list) {
      if (items.length >= limit) return
      const text = typeof node?.title === 'string' ? node.title.replace(/\s+/g, ' ').trim() : ''
      if (text) {
        const page = await resolvePageNumber(pdf, node?.dest)
        if (page > 0) items.push({ id: `pdf-outline-${items.length}`, depth: Math.min(depth, 4), text, page })
      }
      if (Array.isArray(node?.items) && node.items.length) await walk(node.items, depth + 1)
    }
  }
  await walk(nodes, 1)
  return items
}

export async function loadPageText(pdf, count, cache) {
  const pages = Array.isArray(cache) ? cache : []
  for (let number = 1; number <= count; number += 1) {
    if (typeof pages[number - 1] === 'string') continue
    try {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      const parts = []
      for (const item of content.items) {
        if (item && typeof item.str === 'string') parts.push(item.str)
      }
      pages[number - 1] = parts.join(' ').replace(/\s+/g, ' ').trim()
    } catch {
      pages[number - 1] = ''
    }
  }
  return pages
}

export function findInPages(pages, term, limit = MAX_MATCHES) {
  const needle = term.toLowerCase()
  if (!needle) return []
  const found = []
  for (let index = 0; index < pages.length && found.length < limit; index += 1) {
    const haystack = (pages[index] ?? '').toLowerCase()
    let localIndex = 0
    let position = 0
    let hit = haystack.indexOf(needle, position)
    while (hit !== -1 && found.length < limit) {
      found.push({ page: index + 1, localIndex, index: hit })
      localIndex += 1
      position = hit + needle.length
      hit = haystack.indexOf(needle, position)
    }
  }
  return found
}
