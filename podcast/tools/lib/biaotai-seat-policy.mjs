import { resolveFridayCopy } from './friday-copy-amendment.mjs'
// R065 affects public seats only. Q1 strategy and all eligibility contracts keep their identities.
import fs from './podcast-native-read-fs.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'
import crypto from 'node:crypto'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
export const R065_POLICY_VERSION = 'q34-r7-2026-10-11'
export const R065_POLICY_SHA256 = 'aecdbf04257605b5f0cbaba23b432c667221c45e8673ee926d2d2f70c8634b48'
const ROOT = path.resolve(import.meta.dirname, '../..')
const finite = x => typeof x === 'number' && Number.isFinite(x)
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const codePointOrder = (a,b) => String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0
export const policyPathForEpisode = episode => `data/biaotai-policy-q34-${Number(episode) >= 64 ? 'r7-2026-10-11' : 'r6-2026-08-09'}.json`
export function ma20DistancePct(row) {
  const { end_close: close, ma20 } = row.price ?? {}
  return finite(close) && close > 0 && finite(ma20) && ma20 > 0 ? Math.abs(close / ma20 - 1) * 100 : Infinity
}
export function rankPublicSeats(rows, quadrant) {
  const preferred = row => {
    const m = row.metrics ?? row
    return finite(m.adjusted_return_pct) && m.adjusted_return_pct <= 0 && finite(m.excess_pct_points) && m.excess_pct_points <= 0
  }
  return rows.map((row,index)=>({row,index})).sort((a,b)=>
    (quadrant === 3 ? Number(!preferred(a.row)) - Number(!preferred(b.row)) : 0)
    || (ma20DistancePct(a.row) - ma20DistancePct(b.row)) || a.index - b.index
    || codePointOrder(a.row.stock_id,b.row.stock_id)).map(x=>x.row)
}
export function seatSnapshotBindings(scan) {
  return scan.policy?.policy_version === R065_POLICY_VERSION ? {q234_policy_sha256: R065_POLICY_SHA256} : {}
}
export function legacySeatRankings(scan) {
  const q2 = scan.evidence.filter(row => row.status?.trigger === true && row.metrics?.display_bucket === 'expressed')
    .sort((a,b)=>b.metrics.display_score-a.metrics.display_score || b.metrics.raw_lane_score-a.metrics.raw_lane_score || codePointOrder(a.stock_id,b.stock_id))
  const eligible = (bucket,quadrant) => {
    const cooled = new Set((scan.same_quadrant_cooldown ?? []).filter(r=>r.quadrant===quadrant).map(r=>String(r.stock_id)))
    const raw=scan.quadrant_34_raw_rankings[bucket]
    if(raw.some(r=>!Number.isInteger(r.original_rank)||r.original_rank<1)||new Set(raw.map(r=>r.original_rank)).size!==raw.length)throw Error('invalid original rank')
    // original_rank preserves the producer's full-precision share-ratio order;
    // ranking_score is a rounded display field and cannot reconstruct it.
    return raw.filter(r=>r.public_eligibility==='eligible' && !cooled.has(String(r.stock_id)))
      .sort((a,b)=>a.original_rank-b.original_rank || codePointOrder(a.stock_id,b.stock_id))
  }
  return {q2:q2.map(r=>String(r.stock_id)),q3:eligible('flow_out',3).map(r=>String(r.stock_id)),q4:eligible('divergence',4).map(r=>String(r.stock_id))}
}
export function auditPublicSeatPolicy(scan, {podcastDir = ROOT} = {}) {
  const errors = [], ep = scan.metadata?.episode, next = scan.policy?.policy_version === R065_POLICY_VERSION
  if (ep < 64 && !next) return {legacy_rankings:null,errors}
  const exception = ep === 62 && next && typeof scan.r066_receipt_sha256 === 'string'
  if (!Number.isInteger(ep) || (ep < 64 && !exception) || !next) return {legacy_rankings:null,errors:['R065 policy 與生效集數不一致']}
  const slot = scan.metadata.selection_slot_date ?? scan.metadata.selection_week_end
  if (!/^\d{4}-\d{2}-\d{2}$/.test(slot ?? '') || (!exception && slot < '2026-10-16')) errors.push('R065 selection slot before effective date')
  try {
    const raw = fs.readFileSync(path.join(podcastDir,exception ? 'data/biaotai-policy-q34-r7-2026-10-11.json' : policyPathForEpisode(ep)))
    const canonical = JSON.parse(raw)
    if (sha(raw) !== R065_POLICY_SHA256 || !isDeepStrictEqual(scan.policy,canonical) || scan.metadata.policy_sha256 !== R065_POLICY_SHA256 || scan.metadata.policy_version !== R065_POLICY_VERSION) errors.push('R065 canonical policy bytes/version/hash drift')
    if (exception) {
      const effective = resolveFridayCopy({podcastDir,episodeArg:'ep62'})
      if (!effective.reselection || effective.reselection.sha256 !== scan.r066_receipt_sha256) throw Error('EP62 r7 requires sealed R066 receipt')
      const original=JSON.parse(fs.readFileSync(path.join(podcastDir,'ep62/biaotai-scan.json')))
      const projection=structuredClone(original)
      projection.policy=canonical
      Object.assign(projection.metadata,{policy_version:R065_POLICY_VERSION,policy_sha256:R065_POLICY_SHA256})
      Object.assign(projection.provisional_rankings,effective.r066_preflight.rankings)
      projection.legacy_seat_rankings=legacySeatRankings(original)
      projection.r066_receipt_sha256=effective.reselection.sha256
      if (!isDeepStrictEqual(scan,projection)) throw Error('EP62 R066 projection changed frozen evidence or eligibility')
    }
    const q2 = canonical.public_seat_selection.q2_policy
    if (sha(fs.readFileSync(path.join(podcastDir,q2.path))) !== q2.sha256) errors.push('R065 Q2 seat policy bytes drift')
    const legacy = legacySeatRankings(scan), evidence = new Map(scan.evidence.map(row=>[String(row.stock_id),row]))
    for (const q of ['q2','q3','q4']) {
      if (legacy[q].some(id=>!evidence.has(id))) throw Error('candidate evidence missing')
      const ranked = rankPublicSeats(legacy[q].map(id=>evidence.get(id)),Number(q.slice(1))).map(r=>String(r.stock_id))
      if (!isDeepStrictEqual(scan.provisional_rankings?.[q],ranked)) errors.push(`R065 ${q} primitive ranking mismatch`)
    }
    if (!isDeepStrictEqual(scan.legacy_seat_rankings,legacy)) errors.push('R065 legacy rankings drift')
    return {legacy_rankings:legacy,errors}
  } catch (error) { if (isNativeReadContextError(error)) throw error; errors.push(`R065 audit: ${error.message}`);return {legacy_rankings:null,errors} }
}
