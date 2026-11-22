import { numericDateSpeechForms, compactSpeechLines } from './recording-market-speech.mjs'

export function speechHasMarketAsOf(speech, iso) {
  const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const lines = compactSpeechLines(speech)
  return numericDateSpeechForms(iso).some((form) => {
    const exact = escapeRegex(form)
    const pattern = new RegExp(`(?:截至|資料到|數據到|行情到|盤勢到)${exact}|${exact}(?:收盤)?為止`, 'u')
    return lines.some((line) => pattern.test(line))
  })
}

export function speechExcludesMarketDate(speech, iso, { includeToday = false } = {}) {
  const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const forms = [
    ...numericDateSpeechForms(iso),
    ...(includeToday ? ['今天', '本集播出日'] : []),
  ]
  const lines = compactSpeechLines(speech)
  const marketContext = '(?:市場|盤勢|行情|數據|資料|快照|大盤|廣度)'
  return forms.some((form) => {
    const target = escapeRegex(form)
    const exclusion = `(?:不含|不包括|未含|未包含|排除)${target}`
    const pattern = new RegExp(`${marketContext}.{0,24}${exclusion}|${exclusion}.{0,24}${marketContext}`, 'u')
    return lines.some((line) => pattern.test(line))
  })
}
