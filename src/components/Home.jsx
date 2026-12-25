import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Copy, Flame, FolderOpen, Zap } from 'lucide-react'
import { allMaterials, site, subjects, typeLabel } from '../lib/content.js'
import { getTestStats } from '../lib/stats.js'
import {
  CARD_STATUS_FORGOT,
  CARD_STATUS_LEARNED,
  CARD_STATUS_VOICE_WRONG,
  getAllCardProgress,
} from '../lib/cardProgress.js'
import { activityDaysFromRecords, computeStreak, getActivityDays } from '../lib/activity.js'
import { cardsHref, cardsModeHref, testHref } from '../lib/router.js'
import { subjectHref } from '../lib/router.js'
import MaterialList from './MaterialList.jsx'
import Markdown from './Markdown.jsx'
import KolyuchkaUsageBar from './KolyuchkaUsageBar.jsx'
import contentFormat from '../../CONTENT_FORMAT.md?raw'

const ALL = 'all'

function plural(count, one, few, many) {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

function buildCardProgress(records) {
  const byMaterial = new Map()
  for (const material of allMaterials) {
    if (!material.cards.length) continue
    byMaterial.set(material.id, {
      learned: 0,
      forgot: 0,
      voiceWrong: 0,
      total: material.cards.length,
      cardIds: new Set(material.cards.map((card) => card.id)),
    })
  }
  for (const record of records ?? []) {
    const entry = byMaterial.get(record.materialId)
    if (!entry || !entry.cardIds.has(record.cardId)) continue
    if (record.status === CARD_STATUS_LEARNED) entry.learned += 1
    else if (record.status === CARD_STATUS_FORGOT) entry.forgot += 1
    else if (record.status === CARD_STATUS_VOICE_WRONG) entry.voiceWrong += 1
  }
  return byMaterial
}

// Кольцевой график прогресса по материалу: внешнее кольцо — выучено,
// внутреннее — забыто, в центре — процент выученных.
function ProgressRings({ progress }) {
  const learnedPct = progress.total ? Math.round((progress.learned / progress.total) * 100) : 0
  const forgotPct = progress.total ? Math.round((progress.forgot / progress.total) * 100) : 0
  const outerRadius = 30
  const innerRadius = 22
  const outerCircumference = 2 * Math.PI * outerRadius
  const innerCircumference = 2 * Math.PI * innerRadius
  return (
    <div
      className="card-progress-rings"
      role="img"
      aria-label={`Выучено ${learnedPct}%, забыто ${forgotPct}%`}
    >
      <svg viewBox="0 0 72 72" aria-hidden="true">
        <circle className="track" cx="36" cy="36" r={outerRadius} />
        <circle className="track" cx="36" cy="36" r={innerRadius} />
        <circle
          className="value is-learned"
          cx="36"
          cy="36"
          r={outerRadius}
          strokeDasharray={outerCircumference}
          strokeDashoffset={outerCircumference * (1 - learnedPct / 100)}
        />
        <circle
          className="value is-forgot"
          cx="36"
          cy="36"
          r={innerRadius}
          strokeDasharray={innerCircumference}
          strokeDashoffset={innerCircumference * (1 - forgotPct / 100)}
        />
      </svg>
      <span className="card-progress-rings-label">{learnedPct}%</span>
    </div>
  )
}

export default function Home() {
  const [filter, setFilter] = useState(ALL)
  const [copied, setCopied] = useState(false)
  const [formatOpen, setFormatOpen] = useState(false)
  const [cardRecords, setCardRecords] = useState(null)
  const [dailyCount, setDailyCount] = useState('10')
  const [activityDays, setActivityDays] = useState(() => getActivityDays())
  const materialsWithCards = useMemo(() => allMaterials.filter((material) => material.cards.length > 0), [])
  const [manualDailyMaterialId, setManualDailyMaterialId] = useState(null)

  useEffect(() => {
    let cancelled = false
    getAllCardProgress().then((records) => {
      if (cancelled) return
      setCardRecords(records)
      setActivityDays(activityDaysFromRecords(records))
    })
    return () => {
      cancelled = true
    }
  }, [])

  const totalCardsAll = useMemo(
    () => allMaterials.reduce((sum, material) => sum + material.cards.length, 0),
    [],
  )

  const cardProgressByMaterial = useMemo(
    () => (cardRecords ? buildCardProgress(cardRecords) : null),
    [cardRecords],
  )

  const cardTotals = useMemo(() => {
    let learned = 0
    let forgot = 0
    let voiceWrong = 0
    if (cardProgressByMaterial) {
      for (const entry of cardProgressByMaterial.values()) {
        learned += entry.learned
        forgot += entry.forgot
        voiceWrong += entry.voiceWrong
      }
    }
    return { learned, forgot, voiceWrong, fresh: Math.max(totalCardsAll - learned - forgot - voiceWrong, 0) }
  }, [cardProgressByMaterial, totalCardsAll])

  // Показываем только материалы, по которым уже есть прогресс и есть что учить:
  // часть выучено/забыто, но выучено ещё не всё. Нетронутые и полностью выученные не показываем.
  const inProgressMaterials = useMemo(() => {
    if (!cardProgressByMaterial) return []
    return allMaterials
      .map((material) => ({ material, progress: cardProgressByMaterial.get(material.id) }))
      .filter(
        ({ progress }) =>
          progress &&
          progress.learned + progress.forgot + progress.voiceWrong > 0 &&
          progress.learned < progress.total,
      )
  }, [cardProgressByMaterial])

  const streakInfo = useMemo(() => computeStreak(activityDays), [activityDays])

  const parsedDailyCount = Number.parseInt(dailyCount, 10)
  const dailyCountForHref = Number.isFinite(parsedDailyCount) && parsedDailyCount > 0
    ? Math.min(parsedDailyCount, Math.max(totalCardsAll, 1))
    : 10

  // По умолчанию ежедневная тренировка — по материалу с наибольшим числом
  // забытых карточек, пока пользователь не выберет материал вручную.
  const autoDailyMaterialId = useMemo(() => {
    if (!cardProgressByMaterial) return materialsWithCards[0]?.id ?? ''
    let best = null
    for (const material of materialsWithCards) {
      const progress = cardProgressByMaterial.get(material.id)
      if (!progress) continue
      if (!best || progress.forgot > best.progress.forgot) best = { material, progress }
    }
    return best?.material.id ?? materialsWithCards[0]?.id ?? ''
  }, [cardProgressByMaterial, materialsWithCards])

  const dailyMaterialId = manualDailyMaterialId ?? autoDailyMaterialId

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
        <p className="hero-badge hero-badge-kolyuchka">
          <span className="hero-badge-version">v2.5</span>
          <span className="hero-badge-glyph" aria-hidden="true">Ξ</span>
          <span>
            Добавлен ии ассистент <strong>Кси</strong> — 
            подробные объяснения
          </span>
        </p>
        <h1>{site.title}</h1>
        {site.subtitle && <p className="hero-subtitle">{site.subtitle}</p>}
        <p className="hero-stats">
          {subjects.length} {plural(subjects.length, 'предмет', 'предмета', 'предметов')} ·{' '}
          {allMaterials.length} {plural(allMaterials.length, 'материал', 'материала', 'материалов')} ·{' '}
          поиск <kbd>⌘K</kbd>
        </p>
        <div className="hero-kolyuchka-bar">
          <KolyuchkaUsageBar hideWhenNoKey />
        </div>
      </section>

      {totalCardsAll > 0 && (
        <section className="daily-panel" aria-label="Тренировка по карточкам">
          <div className="daily-panel-top">
            <div>
              <h2>Тренировка</h2>
            </div>
            <span
              className={`streak streak-lg${streakInfo.practicedToday ? ' is-active' : ''}`}
              title={
                streakInfo.practicedToday
                  ? 'Тренировка сегодня уже пройдена'
                  : 'Оцените хотя бы одну карточку сегодня, чтобы серия не прервалась'
              }
            >
              <Flame size={22} aria-hidden="true" />
              <span>{streakInfo.streak}</span>
            </span>
          </div>

          <p className="streak-note">
            {streakInfo.practicedToday
              ? 'Сегодня тренировка уже пройдена — серия горит.'
              : streakInfo.streak > 0
                ? `Сегодня ещё не тренировались — оцените хотя бы одну карточку, чтобы не прерывать серию из ${streakInfo.streak} ${plural(streakInfo.streak, 'день', 'дня', 'дней')}.`
                : 'Оцените первую карточку — начнётся серия ежедневных тренировок.'}
          </p>

          <div className="daily-panel-controls">
            <label className="cards-exam-label" htmlFor="home-daily-material">
              Материал
              <select
                id="home-daily-material"
                className="daily-material-select"
                value={dailyMaterialId}
                onChange={(event) => setManualDailyMaterialId(event.target.value)}
              >
                {materialsWithCards.map((material) => (
                  <option key={material.id} value={material.id}>
                    {material.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="cards-exam-label" htmlFor="home-daily-count">
              Вопросов
              <input
                id="home-daily-count"
                className="cards-exam-input"
                type="number"
                min={1}
                max={totalCardsAll}
                value={dailyCount}
                onChange={(event) => setDailyCount(event.target.value)}
              />
            </label>
            <a
              className="action-button"
              href={cardsModeHref(dailyMaterialId || materialsWithCards[0]?.id || '', {
                mode: 'daily',
                count: dailyCountForHref,
              })}
            >
              <Zap size={15} aria-hidden="true" />
              Ежедневная тренировка
            </a>
            {/* <a
              className="cards-ghost-button daily-variant-button"
              href={variantHref({ count: dailyCountForHref })}
            >
              <Ticket size={14} aria-hidden="true" />
              Собрать вариант
            </a> */}
          </div>
        </section>
      )}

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

      {inProgressMaterials.length > 0 && (
        <section className="mini-tests">
          <div className="mini-tests-head">
            <h2>Прогресс по карточкам</h2>
            <span className="mini-tests-total">
              Выучено {cardTotals.learned} из {totalCardsAll}
            </span>
          </div>
          <div className="mini-tests-grid cards-progress-grid">
            {inProgressMaterials.map(({ material, progress }) => (
              <div key={material.id} className="mini-test-card mini-card-progress-card">
                <ProgressRings progress={progress} />
                <a className="mini-test-title card-progress-title" href={cardsHref(material.id)}>
                  {material.title}
                </a>
                <span className="mini-test-meta">
                  Выучено {progress.learned} из {progress.total} · забыто {progress.forgot}
                  {progress.voiceWrong > 0 ? ` · неверно голосом ${progress.voiceWrong}` : ''}
                </span>
                <span className="card-progress-remaining">
                  Осталось выучить: {progress.total - progress.learned}
                </span>
                <a
                  className="card-progress-daily"
                  href={cardsModeHref(material.id, { mode: 'daily', count: dailyCountForHref })}
                >
                  <Zap size={13} aria-hidden="true" />
                  Ежедневная по этому материалу
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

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
