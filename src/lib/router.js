import { useEffect, useState } from 'react'

function parseHash() {
  const raw = window.location.hash.replace(/^#/, '')
  const [path, queryPart] = raw.split('?')
  const segments = path
    .split('/')
    .filter(Boolean)
    .map((segment) => decodeURIComponent(segment))
  const query = new URLSearchParams(queryPart ?? '')
  if (!segments.length) return { name: 'home', id: null, query }
  if (segments[0] === 'm' && segments[1]) return { name: 'material', id: segments[1], query }
  if (segments[0] === 's' && segments[1]) return { name: 'subject', id: segments[1], query }
  if (segments[0] === 'cards' && segments[1]) return { name: 'cards', id: segments[1], query }
  if (segments[0] === 'exam' && segments[1]) return { name: 'exam', id: segments[1], query }
  if (segments[0] === 'variant') return { name: 'variant', id: null, query }
  if (segments[0] === 'test' && segments[1]) return { name: 'test', id: segments[1], query }
  return { name: 'notfound', id: null, query }
}

export function useRoute() {
  const [route, setRoute] = useState(parseHash)
  useEffect(() => {
    const onHashChange = () => setRoute(parseHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  return route
}

export function navigate(to) {
  const target = to.startsWith('#') ? to : '#' + to
  if (window.location.hash === target) return
  window.location.hash = target
}

export function materialHref(id, query) {
  const base = `#/m/${encodeURIComponent(id)}`
  return query ? `${base}?q=${encodeURIComponent(query)}` : base
}

export function subjectHref(id) {
  return `#/s/${encodeURIComponent(id)}`
}

export function cardsHref(id) {
  return `#/cards/${encodeURIComponent(id)}`
}

export function testHref(id) {
  return `#/test/${encodeURIComponent(id)}`
}

export function examHref(id, query) {
  const base = `#/exam/${encodeURIComponent(id)}`
  return query ? `${base}?${query}` : base
}

// Вариант по всем карточкам: `#/variant?count=12`
export function variantHref({ count } = {}) {
  const parsed = Number.parseInt(count, 10)
  return Number.isFinite(parsed) && parsed > 0 ? `#/variant?count=${parsed}` : '#/variant'
}

// Экран карточек конкретного материала в заданном режиме:
// `#/cards/<id>?mode=daily&count=10` (mode: daily | forgotten | voiceWrong | voice | exam | topic | all)
export function cardsModeHref(id, { mode, count } = {}) {
  const params = new URLSearchParams()
  if (mode) params.set('mode', mode)
  const parsed = Number.parseInt(count, 10)
  if (Number.isFinite(parsed) && parsed > 0) params.set('count', String(parsed))
  const query = params.toString()
  const base = `#/cards/${encodeURIComponent(id)}`
  return query ? `${base}?${query}` : base
}
