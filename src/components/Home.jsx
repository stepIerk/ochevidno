import { useMemo, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Copy, FolderOpen } from 'lucide-react'
import { allMaterials, site, subjects, typeLabel } from '../lib/content.js'
import { getTestStats } from '../lib/stats.js'
import { testHref } from '../lib/router.js'
import { subjectHref } from '../lib/router.js'
import MaterialList from './MaterialList.jsx'
import Markdown from './Markdown.jsx'
import contentFormat from '../../CONTENT_FORMAT.md?raw'

const ALL = 'all'

function plural(count, one, few, many) {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

export default function Home() {
  const [filter, setFilter] = useState(ALL)
  const [copied, setCopied] = useState(false)
  const [formatOpen, setFormatOpen] = useState(false)

  async function copyFormat() {
    try {
      await navigator.clipboard.writeText(contentFormat)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const typesPresent = useMemo(() => {
    const seen = []
    for (const material of allMaterials) {
      if (!seen.includes(material.type)) seen.push(material.type)
    }
    return seen
  }, [])

  const groups = useMemo(
    () =>
      subjects
        .map((subject) => ({
          subject,
          items: subject.availableMaterials.filter(
            (material) => filter === ALL || material.type === filter,
          ),
        }))
        .filter((group) => group.items.length > 0),
    [filter],
  )

  return (
    <div className="home">
      <span className="home-theta" aria-hidden="true">Θ</span>
      <section className="hero">
        <p className="hero-badge">
          <span className="hero-badge-version">v1.3</span>
          <span>Теормин 1 семестра по матану и инструкция по формату материалов</span>
        </p>
        <h1>{site.title}</h1>
        {site.subtitle && <p className="hero-subtitle">{site.subtitle}</p>}
        <p className="hero-stats">
          {subjects.length} {plural(subjects.length, 'предмет', 'предмета', 'предметов')} ·{' '}
          {allMaterials.length} {plural(allMaterials.length, 'материал', 'материала', 'материалов')} ·{' '}
          поиск <kbd>⌘K</kbd>
        </p>
      </section>

      <section className="subject-grid">
        {subjects.map((subject) => (
          <a key={subject.id} className="subject-card" href={subjectHref(subject.id)}>
            <span className="subject-card-top">
              <FolderOpen size={16} aria-hidden="true" />
              <ArrowUpRight size={16} className="subject-card-arrow" aria-hidden="true" />
            </span>
            <span className="subject-card-name">{subject.name}</span>
            {subject.description && <span className="subject-card-desc">{subject.description}</span>}
            <span className="subject-card-count">
              {subject.availableMaterials.length}{' '}
              {plural(subject.availableMaterials.length, 'материал', 'материала', 'материалов')}
            </span>
          </a>
        ))}
      </section>

      {allMaterials.some((material) => material.hasTest) && (
        <section className="mini-tests">
          <div className="mini-tests-head">
            <h2>Мини-тесты</h2>
          </div>
          <div className="mini-tests-grid">
            {allMaterials
              .filter((material) => material.hasTest)
              .map((material) => {
                const stats = getTestStats(material.id)
                const percent = stats ? Math.round((stats.bestCorrect / stats.bestTotal) * 100) : 0
                const radius = 28
                const circumference = 2 * Math.PI * radius
                const offset = circumference * (1 - percent / 100)
                return (
                  <a key={material.id} className="mini-test-card" href={testHref(material.id)}>
                    <div className="mini-test-ring">
                      <svg viewBox="0 0 72 72" aria-hidden="true">
                        <circle className="track" cx="36" cy="36" r={radius} />
                        <circle
                          className="value"
                          cx="36"
                          cy="36"
                          r={radius}
                          strokeDasharray={circumference}
                          strokeDashoffset={offset}
                        />
                      </svg>
                      <span className="mini-test-ring-label">{percent}%</span>
                    </div>
                    <span className="mini-test-title">{material.title}</span>
                    <span className="mini-test-meta">
                      {stats ? `${stats.bestCorrect}/${stats.bestTotal}` : `0/${material.testCount}`}
                      {stats ? ` · ${stats.attempts} попыток` : ''}
                    </span>
                  </a>
                )
              })}
          </div>
        </section>
      )}

      <section className="materials-section">
        <div className="section-head">
          <h2>Все материалы</h2>
          <div className="chip-row" role="group" aria-label="Фильтр по типу материала">
            <button
              type="button"
              className={`chip${filter === ALL ? ' is-active' : ''}`}
              onClick={() => setFilter(ALL)}
            >
              Все
            </button>
            {typesPresent.map((type) => (
              <button
                key={type}
                type="button"
                className={`chip${filter === type ? ' is-active' : ''}`}
                onClick={() => setFilter(type)}
              >
                {typeLabel(type)}
              </button>
            ))}
          </div>
        </div>
        {groups.map(({ subject, items }) => (
          <div className="materials-group" key={subject.id}>
            <h3 className="materials-group-title">
              <a href={subjectHref(subject.id)}>{subject.name}</a>
            </h3>
            <MaterialList materials={items} />
          </div>
        ))}
        {groups.length === 0 && <p className="empty">Материалов пока нет.</p>}
      </section>

      <section className="format-guide">
        <div className="format-guide-head">
          <h2 className="format-guide-title">
            <button
              type="button"
              className="format-guide-toggle"
              onClick={() => setFormatOpen((v) => !v)}
              aria-expanded={formatOpen}
            >
              <ChevronDown size={16} className={formatOpen ? 'is-open' : ''} aria-hidden="true" />
              Формат материалов(для ии)
            </button>
          </h2>
          <button type="button" className="format-guide-copy" onClick={copyFormat}>
            {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copied ? 'Скопировано' : 'Скопировать md'}
          </button>
        </div>
        {formatOpen && (
          <div className="md format-guide-body">
            <Markdown source={contentFormat} />
          </div>
        )}
      </section>
    </div>
  )
}
