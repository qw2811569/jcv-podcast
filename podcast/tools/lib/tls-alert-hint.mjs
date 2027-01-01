export const TLS_CERT_HINT = '這是憑證問題，不是官方沒出檔：官方換了憑證，鎖死的憑證清單要更新（請 t8 做新的工具資料夾 -ca2）'
const TLS_CERT_RE = /certificate_verify_failed|certificate verify failed|sslcertverificationerror/iu

/** @param {string} text @returns {string} */
export function tlsCertHint(text) {
  return typeof text === 'string' && TLS_CERT_RE.test(text) ? TLS_CERT_HINT : ''
}
