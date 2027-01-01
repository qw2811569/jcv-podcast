import fs from 'node:fs'

export const TLS_CERT_HINT = '這是憑證問題，不是官方沒出檔：官方換了憑證，鎖死的憑證清單要更新（請 t8 做新的工具資料夾 -ca2）'
export const TLS_CHECK_FAILED = '憑證檢查沒跑起來'

/** @returns {string[]} */
export function readTlsCertMarkers() {
  const config = JSON.parse(fs.readFileSync(new URL('./pinned-python.json', import.meta.url), 'utf8'))
  const markers = config?.tls_cert_markers
  if (!Array.isArray(markers) || !markers.length || !markers.every(word => typeof word === 'string' && word.trim())) {
    throw new Error('TLS_CONFIG: tls_cert_markers')
  }
  return markers.map(word => word.toUpperCase())
}

/** @param {string} text @param {string[]} [markers] @returns {string} */
export function tlsCertHint(text, markers = readTlsCertMarkers()) {
  if (typeof text !== 'string') return ''
  const message = text.toUpperCase()
  return markers.some(word => message.includes(word)) ? TLS_CERT_HINT : ''
}
