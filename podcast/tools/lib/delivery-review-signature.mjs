// Two-model delivery review signature check, shared by delivery and by the
// audience-brief revision verifier so both apply the exact same contract.
import crypto from 'node:crypto'
import fs from 'node:fs'
import { voiceDefenseCandidates } from './voice-defense-candidates.mjs'
import { reviewScopeSha256 } from './revision-baseline.mjs'

// From EP62 each signer also names the review scope (full/diff, baseline, diff) it read, so a
// diff review cannot later be relabelled as full. Earlier episodes were signed without it.
export const SCOPE_ECHO_SINCE = 62

const sha = value => crypto.createHash('sha256').update(value).digest('hex')
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'))

export function signedDeliveryReview(file, subject, ep, scriptFile, candidateReceipt, scope, { scopeEchoSince = SCOPE_ECHO_SINCE } = {}) {
  try {
    const review = json(file)
    const accepted = review.verdict === 'ACCEPT' && review.subject_sha256 === subject && Array.isArray(review.issues) && review.issues.length === 0 && typeof review.reason === 'string' && review.reason.trim().length >= 30
    if (accepted && Number(ep.slice(2)) >= scopeEchoSince && (!scope || typeof scope !== 'object' || review.review_scope_sha256 !== reviewScopeSha256(scope))) return false
    if (!accepted || Number(ep.slice(2)) < 59) return accepted
    if (!scriptFile || !candidateReceipt?.file || !candidateReceipt?.sha256) return false
    const script = fs.readFileSync(scriptFile, 'utf8')
    const candidateBytes = fs.readFileSync(candidateReceipt.file)
    if (sha(candidateBytes) !== candidateReceipt.sha256) return false
    const ledger = JSON.parse(candidateBytes.toString('utf8'))
    const ids = voiceDefenseCandidates(script).map(candidate => candidate.id)
    if (ledger.schema_version !== 'voice-defense-candidates/v1' || ledger.script_sha256 !== sha(script) ||
      JSON.stringify(ledger.candidates) !== JSON.stringify(voiceDefenseCandidates(script))) return false
    const audit = review.voice_defense_audit
    const dispositions = audit?.dispositions
    return audit?.script_sha256 === sha(script) && audit.candidates_sha256 === candidateReceipt.sha256 &&
      dispositions && typeof dispositions === 'object' && !Array.isArray(dispositions) &&
      JSON.stringify(Object.keys(dispositions).sort()) === JSON.stringify(ids.sort()) &&
      Object.values(dispositions).every(value => value === 'KEEP')
  } catch { return false }
}

// Diff-mode review: Codex must cover every changed fact token with evidence; returns the uncovered ones.
export function verifiedFacts(decision, facts) {
  const rows = Array.isArray(decision?.changed_facts_verified) ? decision.changed_facts_verified : []
  const ok = new Set(rows.filter(r => typeof r?.token === 'string' && typeof r?.evidence === 'string' && r.evidence.trim().length >= 4).map(r => r.token))
  return facts.filter(token => !ok.has(token))
}
