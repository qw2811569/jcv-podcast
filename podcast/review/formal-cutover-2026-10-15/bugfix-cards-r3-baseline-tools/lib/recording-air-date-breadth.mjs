import { numericDateSpeechForms, compactSpeechLines } from './recording-market-speech.mjs'
import { lineHasPositiveDateForm } from './recording-positive-date.mjs'

export const AIR_DATE_BREADTH_CONTEXT = /(?:廣度|漲跌家數|(?:上漲|收紅|紅盤)(?:的)?(?:家數|檔數|比例|普通股|股票)|(?:普通股|股票).{0,4}(?:上漲|收紅))/u

export function airDateBreadthMentionLines(speech, airDate) {
  const exactForms = numericDateSpeechForms(airDate)
  const temporalForms = [...exactForms, '今天', '本集播出日']
  return compactSpeechLines(speech).filter((line) => (
    AIR_DATE_BREADTH_CONTEXT.test(line)
      && temporalForms.some((form) => lineHasPositiveDateForm(line, form))
  ))
}

export function airDateBreadthClaimLines(speech, airDate) {
  const exactForms = numericDateSpeechForms(airDate)
  return airDateBreadthMentionLines(speech, airDate).filter((line) => (
    line.includes('收盤') && exactForms.some((form) => line.includes(form))
  ))
}
