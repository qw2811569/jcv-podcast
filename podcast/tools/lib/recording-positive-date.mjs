export function lineHasPositiveDateForm(line, form) {
  const escaped = form.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const withoutExcludedMentions = line.replace(
    new RegExp(`(?:不含|不包括|未含|未包含|排除)[^。！？；，,]{0,4}${escaped}`, 'gu'),
    '',
  )
  return withoutExcludedMentions.includes(form)
}
