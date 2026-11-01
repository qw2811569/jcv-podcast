import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { spawnSync } from 'node:child_process'
import { checkCoworkStaged } from '../check-cowork-staged.mjs'
import { checkRecordingReady } from '../check-recording-ready.mjs'
import { classifyRecordingState } from './recording-state.mjs'
import { COPIES } from './delivery-proposal-files.mjs'

const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const expected = { 'broadcast-script.md': 'draft.md', 'title-and-description.md': 'title-and-description.md' }
function regular(file) {
  const absolute = path.resolve(file)
  for (let cursor = absolute; ; cursor = path.dirname(cursor)) {
    if (fs.lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error('HANDOFF_SYMLINK_PATH')
    if (cursor === path.dirname(cursor)) break
  }
  const stat = fs.lstatSync(absolute, { throwIfNoEntry: false })
  if (!stat) return null
  if (!stat.isFile() || stat.nlink > 1) throw Error('HANDOFF_REGULAR_FILE_REQUIRED')
  return fs.readFileSync(absolute)
}
function bindingMarker(file) {
  const raw = regular(file)
  if (!raw) return undefined
  try { return { kind: 'regular', value: JSON.parse(raw) } }
  catch { return { kind: 'invalid' } }
}
function verifyBindingWithExistingCli(podcastDir, episode) {
  const child = spawnSync(process.execPath, [path.join(podcastDir, 'tools', 'bind-recording.mjs'), episode, '--verify'],
    { cwd: podcastDir, encoding: 'utf8', timeout: 120_000, maxBuffer: 1024 * 1024 })
  return { ok: !child.error && child.status === 0, exitCode: child.status,
    reason: child.error?.code ?? (child.status === 0 ? null : 'BIND_RECORDING_VERIFY_FAILED') }
}

// Shared read-only source verification; no canonical checker or Notion client runs here.
function receivedSources({ statePath, podcastDir }) {
  if (typeof statePath !== 'string' || !path.isAbsolute(statePath) || typeof podcastDir !== 'string'
    || !path.isAbsolute(podcastDir)) throw Error('HANDOFF_ABSOLUTE_PATH_REQUIRED')
  const root = path.resolve(podcastDir), candidateDir = path.dirname(path.resolve(statePath))
  const stateRaw = regular(statePath)
  const state = JSON.parse(stateRaw ?? 'null')
  if (path.basename(statePath) !== 'delivery-state.json' || state?.status !== 'DELIVERED'
    || ![true, false].includes(state.complete) || !/^ep[1-9]\d*$/u.test(state.episode ?? '')
    || !Number.isSafeInteger(state.revision) || state.revision < 0
    || candidateDir !== state.candidate_path || path.basename(candidateDir) !== `r${state.revision}`
    || path.basename(path.dirname(candidateDir)) !== state.episode) throw Error('HANDOFF_DELIVERY_STATE_INVALID')
  const episode = state.episode, source = state.sources
  const candidate = { episode, revision: state.revision,
    script_sha256: source?.['broadcast-script.md']?.sha256,
    title_sha256: source?.['title-and-description.md']?.sha256 }
  if (!Object.values(candidate).slice(2).every(value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value))) {
    throw Error('HANDOFF_SOURCE_VERSION_INVALID')
  }
  const result = (status, extra = {}) => ({ status, candidate, ...extra })
  const original = {}
  const checkCandidate = () => {
    if (!regular(statePath)?.equals(stateRaw)) return false
    for (const name of [...Object.keys(expected), ...(state.complete || source?.['candidate-review.md'] ? ['candidate-review.md'] : [])]) {
      const raw = regular(path.join(candidateDir, name)), row = source[name]
      if (!raw || !row || sha(raw) !== row.sha256 || raw.length !== row.bytes) return false
      original[name] = raw
    }
    return true
  }
  if (!checkCandidate()) return { failure: result('CANDIDATE_SOURCE_DRIFT') }
  const parent = path.dirname(candidateDir)
  for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
    const match = /^r(0|[1-9]\d*)$/u.exec(entry.name)
    if (!match || Number(match[1]) <= state.revision) continue
    const newer = regular(path.join(parent, entry.name, 'delivery-state.json'))
    if (newer) {
      const value = JSON.parse(newer)
      if (value.status === 'DELIVERED' && value.complete !== false) return { failure: result('STALE_CANDIDATE') }
    }
  }
  return { root, state, candidate, original, checkCandidate, result }
}

// This receipt proves only that a complete current candidate was received.
// Recording readiness, Notion and owner adoption remain independent gates.
export function inspectReceivedDriveCandidate(options) {
  const source = receivedSources(options)
  if (source.failure) return source.failure
  if (!source.checkCandidate()) return source.result('CANDIDATE_SOURCE_DRIFT')
  return source.result(source.state.complete ? 'CANDIDATE_RECEIVED' : 'PARTIAL_CANDIDATE',
    source.state.complete ? {} : { missing_files: [...Object.keys(expected), 'candidate-review.md'].filter(name => !source.original[name]) })
}

// Read-only handoff. Candidate bytes are never promoted by this check; the
// existing review/adoption path owns staged and canonical files.
export function inspectDriveCandidateHandoff({ statePath, podcastDir,
  checkStaged = ({ podcastDir: root, episodeArg }) => checkCoworkStaged({ podcastDir: root, episodeArg, phase: 'writing' }),
  checkReady = checkRecordingReady, verifyBinding = verifyBindingWithExistingCli }) {
  const sourceCheck = receivedSources({ statePath, podcastDir })
  if (sourceCheck.failure) return sourceCheck.failure
  const { root, state, candidate, original, checkCandidate, result } = sourceCheck
  const episode = state.episode, source = state.sources
  // A recorded reading declaration is verified against its own preserved bytes
  // and the existing audio verifier. It never grants canonical recording-ready.
  const readingBindingPath = path.join(root, episode, 'recording-binding.json')
  const readingBindingRaw = regular(readingBindingPath)
  const readingBinding = readingBindingRaw ? JSON.parse(readingBindingRaw) : null
  if (readingBinding?.reading_version !== undefined) {
    if (!isDeepStrictEqual(readingBinding.reading_version.source_version, candidate)) {
      return result('BINDING_VERSION_MISMATCH', { binding: { status: 'VERSION_MISMATCH' } })
    }
    const verified = verifyBinding(root, episode)
    if (verified?.ok !== true) return result('BINDING_BLOCKED',
      { binding: { status: 'VERIFY_FAILED', reason: verified?.reason ?? 'BIND_RECORDING_VERIFY_FAILED' } })
    if (!checkCandidate() || !regular(readingBindingPath)?.equals(readingBindingRaw)) return result('CANDIDATE_SOURCE_DRIFT')
    return result('RECORDED_READING_BOUND', { binding: { status: 'VERIFIED' },
      canonical_recording_ready: { status: 'NOT_RUN', reason: 'Reading binding is mechanical evidence only; canonical gates remain independent.' } })
  }
  if (!state.complete) return result('PARTIAL_CANDIDATE', { binding: { status: 'AWAITING_EXPLICIT_READING_RECEIPT' } })
  const canonical = {}
  const compareCanonical = () => {
    for (const [name, target] of Object.entries(expected)) {
      if (COPIES[target] !== name) throw Error('HANDOFF_CANONICAL_MAPPING_DRIFT')
      for (const relative of [`${episode}/cowork/staged/${name}`, `${episode}/${target}`]) {
        const raw = regular(path.join(root, relative))
        if (!raw) return 'WAITING_CANONICAL'
        canonical[relative] = sha(raw)
        if (!raw.equals(original[name])) return 'CANONICAL_VERSION_MISMATCH'
      }
    }
    return null
  }
  const fileStatus = compareCanonical()
  if (fileStatus) return result(fileStatus, { canonical })
  const staged = checkStaged({ podcastDir: root, episodeArg: episode, phase: 'writing' })
  if (staged?.ok !== true) return result('CANONICAL_BLOCKED', { canonical, staged: { ok: false, errors: staged?.errors ?? ['CHECK_NOT_RUN'] } })
  const ready = checkReady({ podcastDir: root, episodeArg: episode })
  if (ready?.status !== 'READY' || ready.exitCode !== 0) return result('CANONICAL_BLOCKED',
    { canonical, staged: { ok: true }, recording_ready: { status: ready?.status ?? 'NOT_RUN', issues: ready?.issues ?? [] } })
  if (!checkCandidate()) return result('CANDIDATE_SOURCE_DRIFT', { canonical })
  const after = compareCanonical()
  if (after) return result(after, { canonical })
  const binding = bindingMarker(path.join(root, episode, 'recording-binding.json'))
  const completed = bindingMarker(path.join(root, episode, 'cowork', 'recording-completed.json'))
  const registryRaw = regular(path.join(root, 'episode-registry.json'))
  const entry = registryRaw ? JSON.parse(registryRaw).episodes?.[episode] : undefined
  const recorded = binding || completed || ['recorded', 'published'].includes(entry?.status)
  if (!recorded) return result('RECORDING_READY', { canonical, staged: { ok: true }, recording_ready: { status: 'READY' },
    binding: { status: 'AWAITING_RECORDING', next: `node tools/bind-recording.mjs ${episode} --audio <mp3>` } })
  const recordingState = classifyRecordingState({ episode, entry, binding, completed })
  if (!binding || recordingState.state === 'RECORDING_STATE_BLOCKED') return result('RECORDING_UNBOUND',
    { canonical, recording_ready: { status: 'READY' }, binding: { status: 'MISSING_OR_INVALID' } })
  const targets = binding.value?.targets
  if (!Array.isArray(targets) || Object.entries(expected).some(([name, rel]) =>
    !targets.some(row => row?.kind === 'text' && row.rel === rel && row.sha256 === source[name].sha256
      && row.bytes === source[name].bytes))) return result('BINDING_VERSION_MISMATCH',
        { canonical, recording_ready: { status: 'READY' }, binding: { status: 'VERSION_MISMATCH' } })
  const verified = verifyBinding(root, episode)
  if (verified?.ok !== true) return result('BINDING_BLOCKED', { canonical, recording_ready: { status: 'READY' },
    binding: { status: 'VERIFY_FAILED', reason: verified?.reason ?? 'BIND_RECORDING_VERIFY_FAILED' } })
  if (!checkCandidate()) return result('CANDIDATE_SOURCE_DRIFT', { canonical })
  const finalStatus = compareCanonical()
  if (finalStatus) return result(finalStatus, { canonical })
  return result('RECORDED_BOUND', { canonical, recording_ready: { status: 'READY' }, binding: { status: 'VERIFIED' } })
}
