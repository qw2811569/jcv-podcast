export function numericDateSpeechForms(iso) {
  const [, month, day] = iso.split('-').map(Number)
  return [iso, `${month}月${day}日`, `${month}月${day}號`, `${month}/${day}`]
}

export function compactSpeechLines(speech) {
  return speech.split('\n').map((line) => line.replace(/\s/gu, ''))
}
