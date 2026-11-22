export function breadthSpeechForms(percent) {
  const roundedWhole = Math.round(percent)
  const digits = '零一二三四五六七八九'
  const tens = Math.floor(roundedWhole / 10)
  const ones = roundedWhole % 10
  const colloquial = tens > 0 && tens < 10
    ? `${digits[tens]}成${ones === 0 ? '' : digits[ones]}`
    : null
  return [
    `${percent.toFixed(1)}%`,
    `${roundedWhole}%`,
    colloquial,
  ].filter(Boolean)
}
