export function parseTests(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return []
  const tests = []
  let question = null
  let answerLines = []
  let inFence = false

  const flush = () => {
    if (question == null) return
    const answer = answerLines.join('\n').trim()
    if (answer === '') {
      console.warn(`[tests] Пропущен вопрос без ответа: «${question}»`)
      return
    }
    const answers = answer
      .split(/\|\|/)
      .map((item) => item.trim())
      .filter(Boolean)
    tests.push({ id: `test-${tests.length + 1}`, question, answers: answers.length ? answers : [answer] })
  }

  for (const line of raw.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
    const match = inFence ? null : line.match(/^##\s+(.+?)\s*$/)
    if (match) {
      flush()
      question = match[1]
      answerLines = []
      continue
    }
    if (question != null) answerLines.push(line)
  }
  flush()
  return tests
}
