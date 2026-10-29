import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { checkWritingStyle } from './cowork-style.mjs'
import { checkTitleAndDescriptionOutput, checkWritingOutput } from '../check-cowork-staged.mjs'

const sha = value => crypto.createHash('sha256').update(value).digest('hex')

// Candidate-only, read-only diagnostics. These warnings never certify the
// canonical recording gate and never run the staged self-review/voice runner.
export function diagnoseDriveCandidate({ receipt, script, titleText, podcastDir }) {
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
  return { source_version, checks: [
    sourceCheck,
    { name: 'writing-style', status: style.audits.some(a => a.findings.length) ? 'WARN' : 'PASS' },
    { name: 'title-and-description', status: titleErrors.length ? 'WARN' : 'PASS' },
    rootCheck,
    { name: 'canonical-recording-ready', status: 'NOT_RUN',
      reason: 'The strict canonical gate consumes independent canonical files, not this candidate; it was not run.',
      missing_dependency: ['independent canonical recording-ready result'] },
  ], warnings }
}
