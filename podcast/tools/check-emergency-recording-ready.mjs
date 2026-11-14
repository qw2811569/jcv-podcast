#!/usr/bin/env node
// Emergency fallback (owner exception R077) recording-ready exit. R077 allows
// production on the development machine; it does not relax recording gates.
// Mirrors lib/drive-candidate-handoff.mjs without a production receive receipt:
// a local candidate is promoted to RECORDING_READY only when its exact bytes
// are the canonical staged and episode files and the existing writing-phase
// staged gate and canonical recording gate both pass (Wednesday industry map
// and EP59+ same-version delivery/voice sign-offs live inside those gates).
// Read-only: it never copies, adopts or repairs files.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { checkCoworkStaged } from './check-cowork-staged.mjs'
import { checkRecordingReady } from './check-recording-ready.mjs'
import { diagnoseEmergencyCandidate, exitCode as diagnosticsExit } from './diagnose-emergency-candidate.mjs'
import { COPIES } from './lib/delivery-proposal-files.mjs'

const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const CANONICAL = { 'broadcast-script.md': 'draft.md', 'title-and-description.md': 'title-and-description.md' }
const CANDIDATE_FILES = [...Object.keys(CANONICAL), 'candidate-review.md']

function regular(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!stat) return null
  if (!stat.isFile()) throw Error('EMERGENCY_REGULAR_FILE_REQUIRED: ' + file)
  return fs.readFileSync(file)
}

export function inspectEmergencyRecording({ podcastDir, episode, candidateDir,
  checkStaged = ({ podcastDir: root, episodeArg }) => checkCoworkStaged({ podcastDir: root, episodeArg, phase: 'writing' }),
  checkReady = ({ podcastDir: root, episodeArg }) => checkRecordingReady({ podcastDir: root, episodeArg }) }) {
  if (!/^ep[1-9]\d*$/u.test(episode ?? '')) throw Error('EMERGENCY_EPISODE_INVALID')
  const root = path.resolve(podcastDir), dir = path.resolve(candidateDir)
  const original = {}
  for (const name of CANDIDATE_FILES) {
    const raw = regular(path.join(dir, name))
    if (raw?.toString('utf8').trim()) original[name] = raw
  }
  const candidate = Object.fromEntries(Object.entries(original).map(([name, raw]) => [name, { sha256: sha(raw), bytes: raw.length }]))
  const result = (status, extra = {}) => ({ status, episode, candidate, ...extra })
  const missing = CANDIDATE_FILES.filter(name => !original[name])
  if (missing.length) return result('PARTIAL_CANDIDATE', { missing_files: missing })
  const diagnostics = diagnoseEmergencyCandidate({ podcastDir: root, episode, candidateDir: dir })
  if (diagnosticsExit(diagnostics) !== 0) return result('CANDIDATE_DIAGNOSTICS_BLOCKED', { diagnostics })
  const unchanged = () => CANDIDATE_FILES.every(name => regular(path.join(dir, name))?.equals(original[name]))
  const compareCanonical = () => {
    for (const [name, target] of Object.entries(CANONICAL)) {
      if (COPIES[target] !== name) throw Error('EMERGENCY_CANONICAL_MAPPING_DRIFT')
      for (const relative of [`${episode}/cowork/staged/${name}`, `${episode}/${target}`]) {
        const raw = regular(path.join(root, relative))
        if (!raw) return { status: 'WAITING_CANONICAL', relative }
        if (!raw.equals(original[name])) return { status: 'CANONICAL_VERSION_MISMATCH', relative }
      }
    }
    return null
  }
  const before = compareCanonical()
  if (before) return result(before.status, { canonical: before.relative, diagnostics_warnings: diagnostics.warnings.length })
  const staged = checkStaged({ podcastDir: root, episodeArg: episode })
  if (staged?.ok !== true) return result('CANONICAL_BLOCKED', { staged: { ok: false, errors: staged?.errors ?? ['CHECK_NOT_RUN'] } })
  const ready = checkReady({ podcastDir: root, episodeArg: episode })
  if (ready?.status !== 'READY' || ready.exitCode !== 0) return result('CANONICAL_BLOCKED',
    { staged: { ok: true }, recording_ready: { status: ready?.status ?? 'NOT_RUN', issues: ready?.issues ?? [] } })
  if (!unchanged()) return result('CANDIDATE_SOURCE_DRIFT')
  const after = compareCanonical()
  if (after) return result(after.status, { canonical: after.relative })
  return result('RECORDING_READY', { staged: { ok: true }, recording_ready: { status: 'READY' },
    diagnostics_warnings: diagnostics.warnings.length })
}

export function main(argv = process.argv.slice(2), gates = {}) {
  try {
    const { values } = parseArgs({ args: argv, strict: true, allowPositionals: false, options: {
      'podcast-dir': { type: 'string' }, episode: { type: 'string' }, candidate: { type: 'string' } } })
    if (!values['podcast-dir'] || !values.episode || !values.candidate) throw Error('EMERGENCY_ARGUMENTS_REQUIRED')
    const result = inspectEmergencyRecording({ podcastDir: values['podcast-dir'], episode: values.episode,
      candidateDir: values.candidate, ...gates })
    console.log(JSON.stringify(result, null, 2))
    return result.status === 'RECORDING_READY' ? 0 : 1
  } catch (error) {
    console.log(JSON.stringify({ status: 'STOPPED', reason: error.message }))
    return 2
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main()
