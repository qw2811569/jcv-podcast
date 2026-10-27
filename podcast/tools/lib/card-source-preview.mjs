// 缺證值只能從檢查用預覽移除；原 card-data 與正式數值 gate 不變。
import crypto from 'node:crypto'

export const SOURCE_PREVIEW_MARKER = 'data-source-preview="true"'
export function sourcePreviewOmissions(card, bytes, manifest) {
  const fail = () => { throw Error('source preview manifest 不符原件、欄位或缺證理由') }
  if (!/^EP[1-9]\d*$/u.test(card?.episode ?? '') || manifest?.schema_version !== 'card-source-preview/v1' || manifest.episode !== card.episode
    || manifest.card_sha256 !== crypto.createHash('sha256').update(bytes).digest('hex')
    || !Array.isArray(manifest.omissions) || !manifest.omissions.length) fail()
  const result = new Set()
  for (const entry of manifest.omissions) {
    const match = /^(ranking|score)\.(\d{4})\.(foreign_lots|trust_lots|adjusted_return_pct|published_return_pct|excess_pp)$/u.exec(entry?.field ?? '')
    if (!match || !entry.row_id?.trim() || !entry.reason?.trim() || result.has(entry.field)) fail()
    const [, group, code, field] = match
    if (!(group === 'ranking' ? ['foreign_lots', 'trust_lots', 'adjusted_return_pct'] : ['published_return_pct', 'excess_pp']).includes(field)) fail()
    const rows = group === 'ranking' ? card.ranking : card.score?.items
    const found = rows?.filter(row => group === 'ranking' ? String(row.code) === code : String(row.stock).split(/\s+/u)[0] === code)
    if (found?.length !== 1 || !Number.isFinite(entry.value) || found[0][field] !== entry.value) fail()
    result.add(entry.field)
  }
  return result
}

export function assertNotSourcePreview(html) {
  if (/\bdata-source-preview\b/iu.test(html)) throw Error('source preview 缺證值已移除；不得升格或發行')
}

export function eventSourcePreviewOmissions(card, bytes, manifest) {
  if (!/^EP[1-9]\d*$/u.test(card?.episode ?? '') || manifest?.schema_version !== 'card-source-preview/v1' || manifest.episode !== card.episode
    || manifest.card_sha256 !== crypto.createHash('sha256').update(bytes).digest('hex')
    || !Array.isArray(manifest.omissions) || !manifest.omissions.length) throw Error('event source preview manifest 不符原件')
  const result = new Set()
  for (const entry of manifest.omissions) {
    const match = /^cards\.([A-Za-z0-9-]+)\.fact$/u.exec(entry?.field ?? '')
    const found = match && card.cards.filter(row => row.event_id === match[1])
    if (!match || found.length !== 1 || found[0].fact !== entry.value || result.has(match[1])
      || !entry.reason?.trim() || !entry.row_id?.trim()) throw Error('event source preview fact 不符原件或缺證理由')
    result.add(match[1])
  }
  return result
}
