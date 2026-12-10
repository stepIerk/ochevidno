import { BookOpen, ChevronRight, Clock, FileCheck } from 'lucide-react'
import { materialStats } from '../lib/content.js'
import { getTestStats } from '../lib/stats.js'
import { getReadingProgress } from '../lib/readingProgress.js'
import { materialHref } from '../lib/router.js'
import TypeBadge from './TypeBadge.jsx'

export default function MaterialList({ materials, showSubject = false }) {
  return (
    <ul className="material-list">
      {materials.map((material) => {
        const stats = materialStats(material)
        const testStats = material.hasTest ? getTestStats(material.id) : null
        const reading = getReadingProgress(material.id)
        return (
          <li key={material.id}>
            <a className="material-row" href={materialHref(material.id)}>
              <span className="material-row-main">
                <span className="material-row-title">{material.title}</span>
                <span className="material-row-meta">
                  <TypeBadge type={material.type} />
                  {showSubject && <span className="material-row-subject">{material.subjectName}</span>}
                  {material.pdf ? (
                    <span className="material-row-stat">PDF</span>
                  ) : (
                    <span className="material-row-stat">
                      <Clock size={13} aria-hidden="true" />
                      {stats.minutes} мин
                    </span>
                  )}
                  {reading && (
                    <span className="material-row-stat" title="Прочитано в прошлый раз">
                      <BookOpen size={13} aria-hidden="true" />
                      {reading.pct}% прочитано
                    </span>
                  )}
                  {material.hasTest && (
                    <span className="material-row-stat">
                      <FileCheck size={13} aria-hidden="true" />
                      {testStats ? `${testStats.bestCorrect}/${testStats.bestTotal}` : `0/${material.testCount}`}
                    </span>
                  )}
                </span>
              </span>
              <ChevronRight size={16} className="material-row-arrow" aria-hidden="true" />
            </a>
          </li>
        )
      })}
    </ul>
  )
}
