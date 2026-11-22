// Visible matrix names may contain a share-class marker before or after -KY.
export function disclosureStockName(text, code, { legacy = false } = {}) {
  if (!/^[1-9]\d{3}$/u.test(String(code))) throw Error('invalid disclosure stock code')
  const pattern = legacy
    ? `([\\u4e00-\\u9fa5]{2,8}(?:-KY)?)[*＊†\\s]*${code}\\b`
    : `([\\u4e00-\\u9fa5]{2,8}[*＊†]*(?:-KY)?)[*＊†\\s]*${code}\\b`
  const match = String(text).match(new RegExp(pattern, 'u'))
  return match ? match[1].replace(/[*＊†]/gu, '') : null
}
