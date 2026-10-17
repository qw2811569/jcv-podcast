// Episode-relative namespaces only. A suffix such as *-receipts is not authority
// to hide a public card; unknown/nested series must still reach the scope gates.
const EVIDENCE_ROOTS = new Set(['.editorial-intake-staging', 'editorial-intake-sources', 'wrapup-r2-receipts'])
const EXTENSIONS = { any: /\.(?:html?|png|jpe?g|webp)$/iu, html: /\.html?$/iu, image: /\.(?:png|jpe?g)$/iu }

export function isCardArtifactRel(rel, { kind = 'any' } = {}) {
  const normalized = String(rel).replaceAll('\\', '/').replace(/^\.\//u, '')
  if (!EXTENSIONS[kind]) throw new Error(`unknown card artifact kind: ${kind}`)
  if (!EXTENSIONS[kind].test(normalized)) return false
  const segments = normalized.split('/')
  // Malformed paths remain candidates for the consumer's path-safety rejection.
  if (segments.includes('..') || segments.includes('.') || segments.includes('')) return true
  return !EVIDENCE_ROOTS.has(segments[0]) && !segments.slice(0, -1).includes('sources')
}
