import { Sparkles } from 'lucide-react'
import { useVoiceSettings } from '../lib/voiceSettings.js'
import { useVoiceUsage } from '../lib/voiceUsage.js'

// Мини-бар «сколько проверок Колючки осталось сегодня из ~100 дневного лимита
// бесплатного тарифа Groq». На главной прячем, пока не вставлен ключ: без ключа
// цифра «100 осталось» вводила бы в заблуждение.
export default function KolyuchkaUsageBar({ hideWhenNoKey = false }) {
  const [settings] = useVoiceSettings()
  const { today, remaining, limit } = useVoiceUsage()
  const hasKey = Boolean(settings.groqApiKey)

  if (hideWhenNoKey && !hasKey) return null

  const pct = Math.round((remaining / limit) * 100)
  return (
    <div
      className={`voice-usage${hasKey && remaining <= 20 ? ' is-low' : ''}`}
      role="progressbar"
      aria-valuenow={remaining}
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-label={`Колючка: осталось ${remaining} из ${limit} запросов сегодня`}
      title="Локальный подсчёт отправленных проверок с этого браузера. Точный остаток по тарифу — на странице Limits в консоли Groq."
    >
      <span className="voice-usage-icon" aria-hidden="true">
        <Sparkles size={14} aria-hidden="true" />
      </span>
      <span className="voice-usage-bar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
      <span className="voice-usage-text">
        {hasKey
          ? `Колючка: осталось ${remaining} из ${limit} запросов сегодня`
          : `Колючка: ~${limit} запросов в день — сначала вставьте ключ Groq`}
        {hasKey && today > 0 ? ` · использовано ${today}` : ''}
      </span>
    </div>
  )
}
