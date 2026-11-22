import { numericDateSpeechForms, compactSpeechLines } from './recording-market-speech.mjs'
import { airDateBreadthClaimLines } from './recording-air-date-breadth.mjs'

export function inspectAirDateBreadthScope(speech, airDate, frozenDate) {
  const lines = compactSpeechLines(speech)
  const airForms = numericDateSpeechForms(airDate)
  const frozenForms = numericDateSpeechForms(frozenDate)
  const claimLines = airDateBreadthClaimLines(speech, airDate)
  const explicitOptIn = claimLines.length > 0
  const frozenScope = lines.some((line) => (
    /(?:產業|族群|籃子).{0,16}(?:截至|算到|仍到|仍算到)/u.test(line)
      && frozenForms.some((form) => line.includes(form))
  ))
  const broadClaim = lines.some((line) => (
    /(?:(?:全部|所有|整集|本集|這段|整段).{0,12}(?:市場|行情|盤勢|資料|快照)|(?:市場資料|市場快照|整體市場|盤勢|行情)).{0,12}(?:截至|更新到|到)/u.test(line)
      && airForms.some((form) => line.includes(form))
  ))
  return { explicitOptIn, frozenScope, broadClaim, claimLines }
}
