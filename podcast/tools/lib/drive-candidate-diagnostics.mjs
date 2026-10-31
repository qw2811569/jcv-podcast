import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { checkWritingStyle } from './cowork-style.mjs'
import { checkTitleAndDescriptionOutput, checkWritingOutput } from '../check-cowork-staged.mjs'

const sha = value => crypto.createHash('sha256').update(value).digest('hex')

function notionVersion(evidence, sourceVersion) {
  const check = { name: 'notion-reading-version', status: 'NOT_RUN',
    reason: 'No app declaration or owner readback evidence was supplied; no Notion page was fetched.' }
  if (!evidence) return { check, version: { status: 'UNKNOWN', native_verified: false } }
  const version = { status: 'UNKNOWN', native_verified: false }
  try {
    const declaration = evidence.declaration
    if (!['APP_DECLARATION', 'OWNER_READBACK'].includes(evidence.kind)
      || !declaration || ['page_id', 'declared_by', 'declared_at'].some(key => typeof declaration[key] !== 'string' || !declaration[key].trim())
      || !Number.isFinite(Date.parse(declaration.declared_at))) throw Error('NOTION_EVIDENCE_DECLARATION_INVALID')
    Object.assign(version, { status: 'APP_DECLARED', declaration, matches_candidate: isDeepStrictEqual(declaration.source_version, sourceVersion) })
    if (evidence.kind === 'OWNER_READBACK') {
      const row = evidence.readback
      if (!row || !path.isAbsolute(row.path ?? '') || !/^[a-f0-9]{64}$/u.test(row.sha256 ?? '')
        || !Number.isSafeInteger(row.bytes) || row.bytes < 0) throw Error('NOTION_READBACK_RECEIPT_INVALID')
      for (let cursor = path.resolve(row.path); ; cursor = path.dirname(cursor)) {
        if (fs.lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error('NOTION_READBACK_SYMLINK')
        if (cursor === path.dirname(cursor)) break
      }
      const stat = fs.statSync(row.path)
      if (!stat.isFile() || stat.nlink > 1) throw Error('NOTION_READBACK_REGULAR_FILE_REQUIRED')
      const raw = fs.readFileSync(row.path)
      if (sha(raw) !== row.sha256 || raw.length !== row.bytes) throw Error('NOTION_READBACK_BYTES_MISMATCH')
      Object.assign(version, { status: 'OWNER_READBACK_RECORDED', readback: row })
    }
    Object.assign(check, { status: version.matches_candidate
      ? (version.status === 'OWNER_READBACK_RECORDED' ? 'PASS' : 'DECLARED_UNVERIFIED') : 'ERROR',
      reason: version.matches_candidate
        ? 'Supplied declaration matches candidate hashes; this is not independent native Notion verification.'
        : 'NOTION_READING_VERSION_MISMATCH' })
  } catch (error) {
    version.status = 'UNKNOWN'
    Object.assign(check, { status: error.code === 'ENOENT' ? 'NOT_RUN' : 'ERROR', reason: error.message,
      ...(error.code === 'ENOENT' ? { missing_dependency: [evidence.readback.path] }
        : { error: { name: error.name, code: error.code ?? null, message: error.message } }) })
  }
  return { check, version }
}

// Candidate-only, read-only diagnostics. These warnings never certify the
// canonical recording gate and never run the staged self-review/voice runner.
export function diagnoseDriveCandidate({ receipt, script, titleText, podcastDir, notionEvidence = null }) {
  const episodeNumber = Number(receipt.episode.replace(/^ep/u, ''))
  const source_version = { episode: receipt.episode, revision: receipt.revision,
    script_sha256: sha(script), title_sha256: sha(titleText) }
  const mismatches = []
  for (const [file, actual, hash] of [
    ['broadcast-script.md', script, source_version.script_sha256],
    ['title-and-description.md', titleText, source_version.title_sha256],
  ]) {
    const expected = receipt.files?.find(row => row.name === file)
    if (!expected || expected.sha256 !== hash || expected.bytes !== Buffer.byteLength(actual)) {
      mismatches.push({ file, expected_sha256: expected?.sha256 ?? null, actual_sha256: hash,
        expected_bytes: expected?.bytes ?? null, actual_bytes: Buffer.byteLength(actual) })
    }
  }
  const sourceCheck = { name: 'receipt-source-version', status: mismatches.length ? 'ERROR' : 'PASS', mismatches }
  if (mismatches.length) sourceCheck.reason = 'Candidate bytes do not match the received receipt; do not claim the same reading version.'
  const style = checkWritingStyle({ episodeNumber, script, title: titleText })
  const warnings = style.audits.flatMap(audit => audit.findings.map(finding => ({ ...finding, severity: 'warning' })))
  const titleErrors = checkTitleAndDescriptionOutput({ episode_number: episodeNumber }, titleText)
  warnings.push(...titleErrors.map(detail => ({ file: 'title-and-description.md', rule: 'metadata-format', severity: 'warning', detail })))
  const rootCheck = { name: 'writing-structure' }
  try {
    const missing = []
    for (const relative of ['episode-registry.json', 'tools/episode-types.json']) {
      try { fs.readFileSync(path.join(podcastDir, relative)) }
      catch (error) {
        if (error.code === 'ENOENT') missing.push(relative)
        else { error.message = relative+': '+error.message; throw error }
      }
    }
    if (missing.length) Object.assign(rootCheck, { status: 'NOT_RUN',
      reason: 'Root dependencies are missing; no producer or model was run.', missing_dependency: missing })
    else {
      const errors = checkWritingOutput(podcastDir, { episode: receipt.episode }, script)
      Object.assign(rootCheck, { status: errors.length ? 'WARN' : 'PASS', findings: errors })
      warnings.push(...errors.map(detail => ({ file: 'broadcast-script.md', rule: 'writing-structure', severity: 'warning', detail })))
    }
  } catch (error) {
    Object.assign(rootCheck, { status: error.code === 'ENOENT' ? 'NOT_RUN' : 'ERROR', reason: error.message,
      ...(error.code === 'ENOENT' ? { missing_dependency: [error.path] }
        : { error: { name: error.name, code: error.code ?? null, message: error.message } }) })
  }
  const notion = notionVersion(notionEvidence, source_version)
  return { source_version, notion_version: notion.version, checks: [
    sourceCheck,
    notion.check,
    { name: 'writing-style', status: style.audits.some(a => a.findings.length) ? 'WARN' : 'PASS' },
    { name: 'title-and-description', status: titleErrors.length ? 'WARN' : 'PASS' },
    rootCheck,
    { name: 'canonical-recording-ready', status: 'NOT_RUN',
      reason: 'The strict canonical gate consumes independent canonical files, not this candidate; it was not run.',
      missing_dependency: ['independent canonical recording-ready result'] },
  ], warnings }
}
