// Shared raw-to-logical identity used by the card runner and signed archives.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fridayArtifactFileForPath } from './friday-copy-amendment.mjs'
import { resolveFridayCardLifecycle } from './research-card-lane.mjs'
import { expectedResearchMainlinePolicyEntry, loadResearchMainlinePolicyLineage } from './research-mainline-lineage.mjs'
import { scopedCardRegistryBytes } from './card-registry-source.mjs'
const read = file => JSON.parse(fs.readFileSync(fridayArtifactFileForPath(file), 'utf8'))
export function effectiveCardPolicyRef(root, index, episode) {
  const target = index.entries?.find(entry => entry.episode === episode)
  if (!target || !/^data\/strategy-evaluation\/research-mainline-shadow-policy-v\d+\.json$/u.test(index.active_policy_ref?.path ?? '')) return null
  let pinned = null
  try {
    const receipt = read(path.join(root, resolveFridayCardLifecycle(root, episode).directory, 'latest.json'))
    pinned = receipt.effective_policy_ref ?? null
    if (!pinned && (receipt.status === 'CARDS_VERIFIED' || receipt.prior_status === 'CARDS_VERIFIED'
      || receipt.last_verified_source_digest || receipt.previously_verified)) {
      throw new Error(`已驗收 ${episode} 的 effective_policy_ref 遺失；不可改用現行政策重算舊卡`)
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error }
  const lineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: pinned ?? index.active_policy_ref })
  return expectedResearchMainlinePolicyEntry(lineage, {
    episode, selection_date: target.selection_date,
  }).ref
}
export function cardMainlineIndexProjection(file, root, episode, rawBytes = null) {
  const bytes = rawBytes ?? fs.readFileSync(fridayArtifactFileForPath(file))
  const index = JSON.parse(bytes)
  let scoped = index
  const target = index.entries?.find(entry => entry.episode === episode)
  // A policy taking effect after this card, or a later cohort, cannot change
  // this card's issued roster.  Keep the effective historical policy and all
  // entries through this episode bound; do not weaken the current-episode check.
  if (target && /^data\/strategy-evaluation\/research-mainline-shadow-policy-v\d+\.json$/u.test(index.active_policy_ref?.path ?? '')) {
    const effective = effectiveCardPolicyRef(root, index, episode)
    const episodeNo = Number(episode.slice(2))
    scoped = { ...index, active_policy_ref: effective,
      entries: index.entries.filter(entry => Number(entry.episode?.slice(2)) <= episodeNo)
        .map(entry => episodeNo >= 60 && entry.episode === episode && entry.issuance_ref
          ? { ...entry, settlement_ref: null } : entry) }
  }
  // A Wednesday card uses the already-recorded cohorts, not the policy for a
  // later Friday.  Pin its index view to entries available through this episode;
  // a subsequent Friday issuance or policy bump must not revoke Wednesday's
  // signed pixels or manufacture an old-card debt.
  if (!target && Number(episode.slice(2)) >= 59
    && read(path.join(root, 'episode-registry.json')).episodes?.[episode]?.slot_type === 'wed'
    && Array.isArray(index.entries)) {
    const episodeNo = Number(episode.slice(2))
    scoped = { ...index, active_policy_ref: null,
      entries: index.entries.filter(entry => Number(entry.episode?.slice(2)) <= episodeNo) }
  }
  if (scoped === index && (!Array.isArray(index.reviews) || index.reviews.length === 0)) return bytes
  return Buffer.from(`${JSON.stringify({ ...scoped, reviews: [] }, null, 2)}\n`)
}
export function cardMainlineIndexSha(file, root, episode) {
  return crypto.createHash('sha256').update(cardMainlineIndexProjection(file, root, episode)).digest('hex')
}

// Every archive keeps the full raw ref. Only these two established source
// identities are projections; no callback or proof-supplied normalizer exists.
export function fridaySourceBindingSha({ root, episode, name, bytes }) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw Error('FRIDAY_SOURCE_RAW_REQUIRED')
  let logical = bytes
  if (name === 'episode-registry.json') logical = scopedCardRegistryBytes(bytes, episode)
  else if (name === 'data/strategy-evaluation/research-mainline-shadow-index.json') {
    if (!root) throw Error('FRIDAY_SOURCE_ROOT_REQUIRED')
    logical = cardMainlineIndexProjection(path.join(root, name), root, episode, bytes)
  }
  return crypto.createHash('sha256').update(logical).digest('hex')
}
