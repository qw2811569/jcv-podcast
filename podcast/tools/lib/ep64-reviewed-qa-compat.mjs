import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { fridayArtifactFileForPath } from './friday-copy-amendment.mjs'
import { stripFridayExplanations } from './friday-copy-cleanup-text.mjs'
import { validateCardFontIntegrity } from './card-font-integrity.mjs'
import { repairFile, repairPacketDigest, reviewedRepairConfirmDirectory } from './ep64-reviewed-repair-authority.mjs'
import { readPriorRenderProof } from '../ep64-reviewed-repair.mjs'
import { loadReviewedEvaluationDisposition, isFormalReviewedEvaluation } from './ep64-reviewed-evaluation.mjs'
import { REVISION_SCHEMA, readActiveRepairRevision } from './ep64-repair-revision.mjs'
import { DRAFT_MARKER, releaseMarker } from './friday-release-markers.mjs'
import { expectedFridayReleasePlan } from '../prepare-friday-release.mjs'

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const series = 'ep64/下週族群風向'
const htmlRel = `${series}/EP64-下週族群風向.html`
// Only the accepted candidate is immutable. Plans, nonce attestations and
// producer outputs are generated anew on deployment and must be verified by
// their existing authority chain, never pinned to one local execution.
const candidate = {
  packet_sha256: '0eb48eca0df7a2a4ec55bd8e4c91270292551b3405a291f4532ca7a4c475959e',
  subject_sha256: '0d1d76f68f2e9c49f2d62527765be7558f5ccd0329725b909ca254de25488344',
  source_sha256: 'a34d72648cdd765bb6fa59ae847bb815321973e034d73797f5eeafa0c09d081e',
  projection_sha256: '330f2d6985e5e08b1bcb4ad59558b363d0b40f41de6d7ef921e4c13e207bd8c5',
}
const cardSha = '5200e48351821a97cbadcacc300de42afb3a963041b8eec0f1f7c9584df85b35'
const htmlSha = '762b45950ed880850630b1d752847d5c6a88240e0d7126f10e12596a709fb2ec'
const configSha = 'ba9328b9763a417a4f97f046c826aba741a3f9582157d4d07a3b6171d9838d1b'
const predecessorSha = '808661ace2a9c868ac34b867ccb9d5b96446df187555c38d95cfa56d8b6a1c0a'
const cardRel = `${series}/card-data.json`
const projectionRel = `${series}/draft-roster-projection.json`

// Same five vendor binaries used by the canonical Friday presentation and the
// weekly-event bundled contract. Formal scoring paints Gloock score digits;
// qualitative rendering did not. Derive provenance from that vendor contract,
// never from actual.hashes.platformFonts or a caller-supplied font baseline.
const fonts = [
  ['Gloock', 'Gloock', 'Gloock-Regular', 'e86b4ce66dbd3f1f83eee8db99ec96e0da1128c3f53df0e9b3b7472025dfe960'],
  ['PlexMonoB', 'IBM Plex Mono', 'IBMPlexMono-Bold', 'dbd2a2fb024579438d6400a84e57579bfd2dbe67c306c8fd9fde92a61e4f2eea'],
  ['PlexMono', 'IBM Plex Mono', 'IBMPlexMono-Regular', 'ab08018ccd276b79fb2c636bb95b9c543598f9d50505fe92506fcb4dae7810cd'],
  ['Noto Sans TC', 'Noto Sans TC Thin', 'NotoSansTC-Thin', '864727d210d54f2537bbe23b3a839436c3992af72de9322af5270897246bd44f'],
  ['Noto Serif TC', 'Noto Serif TC ExtraLight', 'NotoSerifTC-ExtraLight', '0077e18f57c6908f4a000969880940bdb0dad057c0e8d98b49dc364c3d1b09c6'],
]
const platformProvenance = fonts.map(([, familyName, postScriptName]) => ({ familyName, postScriptName, isCustomFont: true }))
const platformHash = sha(JSON.stringify(platformProvenance))
const originalBaseline = {
  declarations: '45eb5aa8dcbebd438abbe146733fae38b49a6244aa3450d3183176ce47b75326',
  localFonts: '3b8ec8f531674cf2644e43660d2e90a974b8fe95e1e30740273e04332587ffa2',
  platformFonts: 'b208000df32a6734cb6fb3cd58002275f0859229d8c7cdf11b3afb5097eff8ef',
  remoteResources: '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
  systemFontFiles: [],
}

export function resolveEp64ReviewedQaCompatibility({ podcastDir, episode, role, html, configFile }) {
  if (episode !== 64 || role !== 'friday_carousel'
    || path.resolve(html) !== path.resolve(podcastDir, htmlRel)
    || path.resolve(configFile) !== path.resolve(podcastDir, 'ep64/card-qa.config.json')) return null
  try {
    const root = fs.realpathSync(podcastDir)
    if (root !== path.resolve(podcastDir)) return null
    const bytes = rel => {
      const file = repairFile(root, rel)
      if (path.resolve(fridayArtifactFileForPath(file)) !== file) throw Error('QA source alias')
      return fs.readFileSync(file)
    }
    const read = rel => JSON.parse(bytes(rel))
    if (sha(bytes('ep64/card-qa.config.json')) !== configSha) return null
    const state = read('data/card-jobs/ep64/latest.json')
    const prior = readPriorRenderProof(root, state)
    const plan = read(`data/ep64-reviewed-repair/${prior.id}/plan.json`)
    if (plan.schema_version !== REVISION_SCHEMA || plan.episode !== 'ep64'
      || Object.entries(candidate).some(([key, value]) => plan[key] !== value)
      || sha(JSON.stringify(plan.predecessor)) !== predecessorSha
      || repairPacketDigest(plan.files) !== candidate.packet_sha256
      || prior.proof.subject_sha256 !== candidate.subject_sha256
      || prior.proof.source_sha256 !== candidate.source_sha256
      || prior.proof.model_render_calls !== 0
      || prior.proof.log !== `data/ep64-reviewed-repair/${prior.id}/deterministic-render.log`) return null
    const revision = readActiveRepairRevision(root)
    if (revision?.predecessor_sha256 !== predecessorSha || revision.packet_sha256 !== candidate.packet_sha256
      || revision.rows[0]?.stage !== 'PREPARING' || revision.rows.at(-1)?.stage !== 'FROZEN'
      || revision.rows.filter(row => row.stage === 'PREPARING').length !== 1) return null
    const preparing = revision.rows[0]
    const binding = sha(JSON.stringify([candidate.subject_sha256, candidate.source_sha256, candidate.projection_sha256]))
    if (!state.draft_acceptance || state.manual_draft_confirm_binding !== binding
      || !isDeepStrictEqual(Object.keys(state.manual_draft_confirm_provenance ?? {}).sort(), ['claude', 'codex'])
      || preparing.acceptance?.path !== state.draft_acceptance
      || sha(bytes(state.draft_acceptance)) !== preparing.acceptance.sha256) return null
    // Reuse the wrapper-result / exact review-body / nonce-path validator.
    // Parsing an ACCEPT line ourselves would not establish model provenance.
    reviewedRepairConfirmDirectory(root, { id: prior.id, plan }, state, binding)
    const stored = loadReviewedEvaluationDisposition(root, { required: true })
    if (stored.card_sha256 !== cardSha || stored.accepted_card.draft !== true
      || !isFormalReviewedEvaluation(stored.accepted_card)
      || !isDeepStrictEqual(preparing.accepted_card, stored.accepted_card)
      || preparing.draft?.[cardRel] !== cardSha || preparing.draft?.[htmlRel] !== htmlSha) return null
    for (const refs of [stored.source_refs, stored.historical_source_refs, stored.registration_source_refs]) {
      for (const ref of Object.keys(refs)) bytes(/^ep\d+\//u.test(ref) ? ref : `ep64/${ref}`)
    }
    const acceptance = read(state.draft_acceptance)
    const projectionBytes = bytes(projectionRel)
    if (sha(projectionBytes) !== acceptance.draft_projection?.[projectionRel]
      || plan.files.find(item => item.path === projectionRel)?.sha256 !== sha(projectionBytes)) return null
    const source = bytes(htmlRel).toString('utf8')
    const card = read(cardRel)
    if (card.draft !== false || !isFormalReviewedEvaluation(card)
      || stripFridayExplanations(source) !== source) return null
    if (!Number.isFinite(Date.parse(preparing.issued_at))) return null
    const issueDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(preparing.issued_at))
    const draftHtml = source.replace(releaseMarker(issueDate), DRAFT_MARKER)
    if (sha(draftHtml) !== htmlSha) return null
    // Recompute legal PROMOTED bytes from the accepted card/projection and
    // this run's issue timestamp. Mutable claimed hashes alone are insufficient.
    const expected = expectedFridayReleasePlan({ root, episodeArg: 'ep64', projection: JSON.parse(projectionBytes),
      draftHtml, draftCard: stored.accepted_card, issuedAt: preparing.issued_at })
    for (const item of expected) {
      if (preparing.outputs?.[item.rel] !== item.planned || !bytes(item.rel).equals(Buffer.from(item.bytes))) return null
    }
    for (const row of revision.rows) {
      if (row.episode !== 'ep64' || row.q1 !== 'CASH' || !isDeepStrictEqual(row.calls, preparing.calls)) return null
      for (const [rel, value] of Object.entries(row.outputs ?? {})) {
        if (sha(bytes(rel)) !== value) return null
      }
    }
    // Render-QA timestamps/roots and release attestations are intentionally
    // not prerequisites. The QA now running must not depend on its own success;
    // its live CDP five-face/binary/anti-paint validation remains mandatory.
    return Object.freeze({ ruling: 'R068', fontContract: 'ep64-reviewed-formal-bundled/v1' })
  } catch {
    // No evidence, no migration. Keep the original sealed-baseline validator.
    return null
  }
}

export function validateEp64ReviewedFonts(actual, expected, loadedFonts) {
  if (!isDeepStrictEqual(expected, originalBaseline)) return ['EP64 reviewed compatibility 只允許原已簽 qualitative font baseline']
  // Preserve every original check, including declarations, local binaries,
  // remote resources, dynamic FontFace and system-fallback reconciliation.
  const errors = validateCardFontIntegrity(actual, { ...expected, platformFonts: platformHash })
  if (actual.declarations.imports.length || actual.declarations.inaccessibleStylesheets.length
    || actual.remoteResources.length || actual.dynamicFontFaces.length) errors.push('EP64 reviewed 字型只允許本地靜態 bundled fonts')
  if (actual.declarations.fontFaces.length !== 5 || actual.localFonts.length !== 5) errors.push('EP64 reviewed 字型必須恰好五份宣告與 binary')
  for (const [family, , , hash] of fonts) {
    if (loadedFonts[family] !== true) errors.push(`EP64 reviewed 字型未載入：${family}`)
    if (actual.localFonts.filter(entry => entry.sha256 === hash && entry.bytes > 0).length !== 1) errors.push(`EP64 reviewed vendor binary 不符：${family}`)
  }
  return errors
}
