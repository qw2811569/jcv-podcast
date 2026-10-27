#!/usr/bin/env node
// EP65 同包候選與本人選稿；明配 consumer 後才受控採用，正式頁沿既有 writer。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { recordingProjection, syncRecordingNotion } from './lib/notion-recording-delivery.mjs'
import { withProductionLock } from './lib/production-lock.mjs'
import { SUPPORT } from './lib/delivery-proposal-files.mjs'
import { inspectCoworkHandoff } from './run-cowork-handoff.mjs'
import { checkRecordingReady } from './check-recording-ready.mjs'
import { planCandidateAdoption, adoptCandidateTransaction, rollbackCandidateAdoption, planSha, armEp65Comparison, inspectEp65ComparisonIntent, renderCandidateSectorPreview, renderCandidateWeeklyPreview } from './ep65-candidate-consumer.mjs'
import { appIntakeCapability, appReceiveInput, receiveAppOriginals } from './ep65-app-receive.mjs'
import { withEp65WriterLock } from './ep65-writer-lock.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const MiB = 1024 ** 2
const LIMITS = Object.freeze({ fileBytes: 16 * MiB, manifestBytes: 4 * MiB, sourceFiles: 256, sourceBytes: 128 * MiB, sandboxBytes: 512 * MiB, checkerBytes: 128 * MiB, treeFiles: 4096, treeEntries: 8192, treeDepth: 32 })
const HASH = /^[a-f0-9]{64}$/u
const FILES = ['broadcast-script.md', 'candidate-review.md', 'title-and-description.md']
const PREVIEW_CARDS = Object.freeze({
  'sector-board': { title: '本週族群榜焦點預覽', series: 'sector_board', producer: 'gen-sector-card.mjs', schema: 'ep65-sector-focus-preview/1', renderable: true },
  'weekly-scorecard': { title: '每週對帳單預覽', series: 'weekly_scorecard', producer: 'gen-weekly-scorecard.mjs', schema: 'ep65-weekly-scorecard-preview/1', renderable: true },
})
const previewId = preview => preview.cardId ?? 'sector-board'
const FORMAL_DB = '2f241c31-5276-80b9-aacb-dec0a438b0a8'
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v
const canonical = v => `${JSON.stringify(sort(v))}\n`
const digest = v => sha(canonical(v))
const requireValue = (ok, code, status = 422) => { if (!ok) throw Object.assign(Error(code), { status }) }
const json = p => JSON.parse(fs.readFileSync(p, 'utf8'))
function regular(root, relative, maxBytes = LIMITS.fileBytes) {
  requireValue(typeof relative === 'string' && relative && !path.isAbsolute(relative) && !relative.includes('\\') && !relative.includes('\0') && !relative.split('/').some(p => ['', '.', '..'].includes(p)), 'UNSAFE_PATH')
  let current = path.resolve(root)
  requireValue(fs.existsSync(current) && !fs.lstatSync(current).isSymbolicLink(), 'ROOT_MISSING_OR_SYMLINK')
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    requireValue(fs.existsSync(current) && !fs.lstatSync(current).isSymbolicLink(), 'FILE_MISSING_OR_SYMLINK')
  }
  const stat = fs.statSync(current)
  requireValue(stat.isFile() && stat.size <= maxBytes, 'FILE_NOT_REGULAR_OR_TOO_LARGE')
  return current
}
function bytes(root, relative, expected, maxBytes = LIMITS.fileBytes) {
  const value = fs.readFileSync(regular(root, relative, maxBytes))
  requireValue(value.length <= maxBytes, 'FILE_NOT_REGULAR_OR_TOO_LARGE')
  if (expected) requireValue(HASH.test(expected.sha256) && value.length === expected.bytes && sha(value) === expected.sha256, 'FILE_SHA_OR_BYTES_CHANGED')
  return value
}
const directory = root => path.join(path.resolve(root), 'data/ep65-flow')
function safeDirectory(root) {
  let current = path.parse(path.resolve(root)).root
  for (const part of path.resolve(root).slice(current.length).split(path.sep)) {
    current = path.join(current, part)
    requireValue(!fs.existsSync(current) || !fs.lstatSync(current).isSymbolicLink(), 'DIRECTORY_SYMLINK')
  }
}
function write(p, value, durable = false, plannedTemp = null) {
  safeDirectory(path.dirname(p)); fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 })
  const temp = plannedTemp ?? `${p}.${process.pid}.${crypto.randomBytes(5).toString('hex')}.tmp`
  fs.writeFileSync(temp, typeof value === 'string' || Buffer.isBuffer(value) ? value : canonical(value), { mode: 0o600, flag: 'wx' })
  if (durable) { const fd = fs.openSync(temp, 'r'); try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) } }
  fs.renameSync(temp, p)
  if (durable) { const fd = fs.openSync(path.dirname(p), 'r'); try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) } }
}
async function locked(root, fn, request = null) {
  root = path.resolve(root)
  const base = directory(root); safeDirectory(base); fs.mkdirSync(base, { recursive: true, mode: 0o700 })
  const recoveryIdentity = request ? () => {
    let source = null
    const sourcePin = (sourceRoot, relative) => {
      safeDirectory(sourceRoot)
      const p = regular(sourceRoot, relative), st = fs.lstatSync(p)
      requireValue(st.nlink === 1, 'FLOW_WRITER_SOURCE_LINKED', 409)
      return { path: p, dev: st.dev, ino: st.ino, uid: st.uid, gid: st.gid, mode: st.mode, sha: sha(bytes(sourceRoot, relative)) }
    }
    if (request.channel === 'cli' && request.command === 'register') {
      const manifest = path.resolve(request.opts['--candidate'])
      source = sourcePin(path.dirname(manifest), path.basename(manifest))
    }
    if (request.channel === 'cli' && request.command === 'capture-author') source = [
      'data/author-jobs/ep65/latest.json', 'ep65/cowork/brief.research.json', 'ep65/cowork/brief.writing.json',
      'ep65/cowork/staged/broadcast-script.md', 'ep65/cowork/staged/title-and-description.md', 'ep65/cowork/review.md',
    ].map(relative => sourcePin(root, relative))
    return { request, source, configSha: sha(bytes(base, 'config.json')), stateSha: sha(bytes(base, 'state.json')) }
  } : null
  return withEp65WriterLock({ root, base, recoveryIdentity }, fn)
}
function protectedEpisode(root) {
  for (const name of ['recording-binding.json', 'cowork/recording-completed.json', 'cowork/.session-lock']) {
    requireValue(!fs.existsSync(path.join(root, 'ep65', name)), 'RECORDED_OR_AUTHOR_BUSY', 409)
  }
  const r = json(regular(root, 'episode-registry.json'))
  const ep = r.episodes?.ep65
  requireValue(ep?.air_date === '2026-10-21' && ep.slot_type === 'wed' && ['planned', 'in_production'].includes(ep.status), 'EP65_REGISTRY_NOT_AVAILABLE', 409)
  return r
}
function verifyPackage(config, captureProof = false) {
  const helper = path.join(HERE, 'ep65-package-proof.py')
  requireValue(fs.existsSync(helper), 'PACKAGE_PROOF_HELPER_MISSING', 503)
  try {
    const raw = bytes(config.packageDirectory, 'manifest.json', null, LIMITS.manifestBytes)
    requireValue(sha(raw) === config.packageSha, 'PACKAGE_SHA_CHANGED')
    const manifest = JSON.parse(raw)
    requireValue(manifest.schema_version === 'ep65-frozen-export/v1', 'PACKAGE_NATIVE_RUN_REQUIRED')
    const helperSha = sha(bytes(HERE, 'ep65-package-proof.py'))
    const result = spawnSync('python3', [helper, '--root', config.packageDirectory, '--expected-sha', config.packageSha], {
      shell: false, encoding: 'utf8', timeout: 60000, maxBuffer: MiB,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    })
    requireValue(!result.error && !result.signal, 'PACKAGE_PROOF_EXECUTION_FAILED', 503)
    let proof
    try { proof = JSON.parse(result.stdout) } catch { throw Error('PACKAGE_PROOF_RESPONSE_INVALID') }
    requireValue(result.status === 0 && proof.ok === true && proof.manifest_sha256 === config.packageSha, `PACKAGE_PROOF_REJECTED:${proof.error ?? 'INVALID_RECEIPT'}`)
    requireValue(sha(bytes(HERE, 'ep65-package-proof.py')) === helperSha && bytes(config.packageDirectory, 'manifest.json', null, LIMITS.manifestBytes).equals(raw), 'PACKAGE_PROOF_INPUT_DRIFT')
    // Pins record the exact verified run; helper alone owns chain/CORE/method validation.
    const receipt = { scope: 'OPERATOR_PINNED_NATIVE_RECEIPT_INTEGRITY_NOT_REMOTE_SIGNATURE',
      manifestSha: config.packageSha, helperSha,
      nativeSha: sha(bytes(config.packageDirectory, 'native.json', null, MiB)),
      transportSha: sha(bytes(config.packageDirectory, 'native-transport.json', null, MiB)),
      sourceManifestSha: sha(bytes(config.packageDirectory, 'source-manifest.json', null, MiB)),
      exporterSha: sha(bytes(config.packageDirectory, 'export-source.py', null, MiB)),
      templateSha: sha(bytes(path.resolve(HERE, '..'), 'review/claude-app-skills-pilot-2026-10-16/ep65-data-export.py', null, MiB)) }
    for (const [key, field] of [['helperSha', 'helper_sha256'], ['nativeSha', 'native_sha256'], ['transportSha', 'transport_sha256'], ['sourceManifestSha', 'source_manifest_sha256'], ['exporterSha', 'exporter_sha256'], ['templateSha', 'template_sha256']]) requireValue(receipt[key] === proof[field], 'PACKAGE_PROOF_INPUT_DRIFT')
    requireValue(HASH.test(proof.index_sha256) && Number.isSafeInteger(proof.chunk_count) && proof.chunk_count > 0 && proof.chunk_count <= 512, 'PACKAGE_PROOF_RESPONSE_INVALID')
    Object.assign(receipt, { indexSha: proof.index_sha256, chunkCount: proof.chunk_count, sourceCount: proof.source_count, sourceBytes: proof.source_bytes })
    if (config.packageProof) requireValue(canonical(config.packageProof) === canonical(receipt), 'PACKAGE_PROOF_PIN_DRIFT')
    return captureProof ? receipt : manifest
  } catch (e) { throw Object.assign(Error(`PACKAGE_INVALID:${e.message}`), { status: e.status ?? 422 }) }
}
function load(root) {
  const config = json(regular(directory(root), 'config.json'))
  requireValue(config.schema === 'ep65-flow/1' && config.root === fs.realpathSync(root), 'FLOW_CONFIG_INVALID')
  requireValue(config.packageProof?.manifestSha === config.packageSha, 'FLOW_NATIVE_PROOF_PIN_MISSING', 503)
  verifyPackage(config)
  const state = json(regular(directory(root), 'state.json'))
  requireValue(state.schema === 'ep65-flow-state/1' && state.packageSha === config.packageSha, 'FLOW_STATE_INVALID')
  for (const candidate of Object.values(state.candidates)) verifyCandidate(root, candidate)
  return { config, state }
}
const save = (root, state) => write(path.join(directory(root), 'state.json'), state)
export function initializeFlow({ root, packageDirectory, expectedPackageSha, expectedSkillSha, gateRoots = {}, writer = null, consumer = null, appIntake = null }) {
  root = fs.realpathSync(root); safeDirectory(root); safeDirectory(packageDirectory)
  requireValue(HASH.test(expectedPackageSha) && HASH.test(expectedSkillSha), 'PACKAGE_AND_SKILL_SHA_REQUIRED')
  const config = { schema: 'ep65-flow/1', root, packageDirectory: fs.realpathSync(packageDirectory), packageSha: expectedPackageSha, skillSha: expectedSkillSha, gateRoots, writer, ...(consumer ? { consumer } : {}), ...(appIntake ? { appIntake } : {}) }
  config.packageProof = verifyPackage(config, true)
  const base = directory(root)
  safeDirectory(base); fs.mkdirSync(base, { recursive: true, mode: 0o700 })
  // 初始設定一次寫入；不同package或重跑不能清空修訂/nonce歷史。
  const p = path.join(base, 'config.json')
  if (fs.existsSync(p)) { requireValue(canonical(json(p)) === canonical(config), 'FLOW_ALREADY_INITIALIZED_DIFFERENT_CONFIG', 409); return snapshot({ root }) }
  requireValue(!fs.existsSync(path.join(base, 'state.json')), 'FLOW_STATE_WITHOUT_CONFIG')
  fs.writeFileSync(p, canonical(config), { flag: 'wx', mode: 0o600 })
  write(path.join(base, 'state.json'), { schema: 'ep65-flow-state/1', packageSha: expectedPackageSha, candidates: {}, histories: { A: [], B: [] }, proposals: {}, replay: {}, selection: null })
  return snapshot({ root })
}
export function candidateSubject(m) {
  return digest(Object.fromEntries(['episode', 'candidate', 'revision', 'package_sha256', 'skill_zip_sha256', 'parent_subject_sha256', 'files', ...['focus', 'previews', 'context_parent_subject_sha256', 'author_version_sha256', 'author_receipt'].filter(k => Object.hasOwn(m, k))].map(k => [k, m[k]])))
}
function verifyCandidate(root, c) {
  const m = json(regular(directory(root), `${c.relative}/manifest.json`))
  requireValue(candidateSubject(m) === c.contentSha && m.subject_sha256 === c.contentSha, 'CANDIDATE_SUBJECT_CHANGED')
  for (const f of m.files) bytes(directory(root), `${c.relative}/${f.path}`, f)
  if (m.author_version_sha256) {
    requireValue(m.candidate === 'A' && /^author-receipts\/[a-f0-9]{64}\.json$/u.test(m.author_receipt?.path), 'AUTHOR_RECEIPT_REQUIRED')
    const a = JSON.parse(bytes(directory(root), m.author_receipt.path, m.author_receipt))
    requireValue(digest({ source_sha256: a.source_sha256, output: a.output }) === m.author_version_sha256 && a.schema_version === 'podcast-author/v1' && a.episode === 'ep65', 'AUTHOR_RECEIPT_VERSION_DRIFT')
  }
  requireValue(Array.isArray(m.previews ?? []) && (m.previews?.length ?? 0) <= 12, 'CARD_PREVIEW_LIST_INVALID')
  const cardIds = new Set()
  for (const preview of m.previews ?? []) {
    const id = previewId(preview), contract = PREVIEW_CARDS[id]
    requireValue(Object.hasOwn(PREVIEW_CARDS, id) && !cardIds.has(id), 'CARD_PREVIEW_SERIES_OR_DUPLICATE_INVALID')
    cardIds.add(id)
    requireValue(/^data\/ep65-flow\/previews\/[a-f0-9-]+$/u.test(preview.directory), 'CARD_PREVIEW_PATH_INVALID')
    const proof = json(regular(root, `${preview.directory}/projection.json`))
    requireValue(digest(proof) === preview.proofSha && proof.status === 'PREVIEW_UNREVIEWED' && proof.inputContentSha === preview.inputSubjectSha, 'CARD_PREVIEW_PROOF_DRIFT')
    requireValue(proof.schema === contract.schema && preview.inputSubjectSha === m.context_parent_subject_sha256, 'CARD_PREVIEW_SUBJECT_OR_PRODUCER_INVALID')
    requireValue(HASH.test(proof.codePins?.[contract.producer] ?? '') && proof.codePins[contract.producer] === sha(bytes(HERE, contract.producer)), 'CARD_PREVIEW_PRODUCER_PIN_MISMATCH')
    if (preview.cardId !== undefined) requireValue(proof.cardId === id, 'CARD_PREVIEW_SUBJECT_OR_PRODUCER_INVALID')
    for (const [file, ref] of [['original.png', preview.original], ['thumb.png', preview.thumb]]) bytes(root, `${preview.directory}/${file}`, ref, 6 * MiB)
  }
  if (m.candidate === 'B') requireValue(sha(bytes(directory(root), `${c.relative}/submission.json`)) === m.submission_sha256, 'APP_SUBMISSION_ORIGINAL_CHANGED')
  return m
}
function requireNoRetirement(root, arm) {
  const file = path.join(directory(root), 'review-producers', `${arm}-retirement.json`)
  safeDirectory(path.dirname(file))
  requireValue(!fs.lstatSync(file, { throwIfNoEntry: false }), 'WORKSPACE_RETIREMENT_ACTIVE', 409)
}
function candidateText(root, c, name) { return bytes(directory(root), `${c.relative}/${name}`).toString('utf8') }
function register(root, manifestPath, { author = false, registrationOwner = null } = {}) {
  protectedEpisode(root)
  const { config, state } = load(root)
  const source = path.dirname(path.resolve(manifestPath)); safeDirectory(source)
  const raw = bytes(source, path.basename(manifestPath)); const m = JSON.parse(raw)
  requireValue(m.episode === 'ep65' && ['A', 'B'].includes(m.candidate), 'CANDIDATE_EPISODE_OR_ARM_INVALID')
  requireNoRetirement(root, m.candidate)
  requireValue((author && m.candidate === 'A' && m.schema === 'ep65-flow-author/1') || (!author && m.candidate === 'B' && m.schema === 'jcv-ep65-app-intake/1'), 'AUTHOR_ONLY_CAPTURE_OR_APP_INTAKE_REQUIRED')
  requireValue(m.package_sha256 === config.packageSha && m.skill_zip_sha256 === config.skillSha, 'CANDIDATE_PACKAGE_OR_SKILL_MISMATCH')
  requireValue([0, 1].includes(m.revision), 'REVISION_LIMIT')
  requireValue(Array.isArray(m.files) && canonical(m.files.map(f => f.path).sort()) === canonical(FILES), 'CANDIDATE_FILES_NOT_EXACT')
  requireValue(m.files.every((f, i) => i === 0 || m.files[i - 1].path < f.path), 'CANDIDATE_FILES_NOT_SORTED')
  const subject = candidateSubject(m)
  requireValue(m.subject_sha256 === subject, 'CANDIDATE_SUBJECT_INVALID')
  let submission
  if (!author) {
    requireValue(m.status === 'RECEIVED_UNREVIEWED' && m.recording_ready === false && m.publication_allowed === false && HASH.test(m.submission_sha256), 'APP_INTAKE_RECEIPT_INVALID')
    submission = bytes(source, 'submission.json')
    const original = JSON.parse(submission)
    // B importer保留submission的原排序，subject則以排序後files計算；兩者分開驗。
    const submittedFiles = Array.isArray(original.files) ? [...original.files].sort((a, b) => a.path < b.path ? -1 : 1) : []
    requireValue(sha(submission) === m.submission_sha256 && candidateSubject({ ...original, files: submittedFiles }) === subject && original.author_platform === 'Claude app', 'APP_SUBMISSION_ORIGINAL_CHANGED')
  }
  const history = state.histories[m.candidate]
  if (history.includes(subject)) return { ok: true, status: 200, disposition: 'EXACT_NOOP', subjectSha: subject }
  const previous = state.candidates[m.candidate]
  requireValue(m.revision === history.length && (previous ? m.parent_subject_sha256 === previous.contentSha : m.parent_subject_sha256 === null), 'REVISION_PARENT_OR_LIMIT', 409)
  const contents = m.files.map(f => { const b = bytes(source, f.path, f); requireValue(b.length && !b.includes(0) && Buffer.from(b.toString('utf8')).equals(b), 'CANDIDATE_TEXT_INVALID'); return [f, b] })
  const relative = `candidates/${m.candidate}/r${m.revision}-${subject}`
  // Disk files may survive a crash before state commit. They are incomplete
  // registration, not authority for NOOP; preserve them and finish the same CAS.
  const expected = [...contents.map(([f, b]) => [f.path, b]), ...(submission ? [['submission.json', submission]] : []), ['manifest.json', raw]]
  const target = path.join(directory(root), relative); safeDirectory(target)
  // A temp is not authority. Only a durable, exact write intent may explain it;
  // preserve that temp and copy verified incoming bytes into a fresh write.
  const sourceStat = fs.statSync(source)
  const identity = { schema: 'ep65-registration-temp/1', root: fs.realpathSync(root), source,
    uid: process.getuid(), gid: process.getgid(), sourceUid: sourceStat.uid, sourceGid: sourceStat.gid,
    owner: registrationOwner ?? { channel: author ? 'author' : 'operator', manifestSha: sha(raw) },
    subject, relative, configSha: sha(bytes(directory(root), 'config.json')),
    stateSha: sha(bytes(directory(root), 'state.json')),
    files: expected.map(([file, b]) => ({ file, bytes: b.length, sha256: sha(b) })) }
  const intentRoot = path.join(directory(root), 'registration-temp-intents', subject)
  const identityPath = path.join(intentRoot, 'identity.json')
  safeDirectory(intentRoot)
  const identityStat = fs.lstatSync(identityPath, { throwIfNoEntry: false })
  if (identityStat) requireValue(identityStat.isFile() && identityStat.nlink === 1
    && identityStat.uid === identity.uid && identityStat.gid === identity.gid
    && bytes(intentRoot, 'identity.json').equals(Buffer.from(canonical(identity))), 'REGISTRATION_OWNER_OR_REQUEST_CHANGED', 409)
  const names = fs.existsSync(target) ? fs.readdirSync(target) : []
  requireValue(names.length <= 256, 'REGISTRATION_DISK_ORIGINAL_CHANGED', 409)
  for (const name of names) {
    if (expected.some(([file]) => file === name)) continue
    const match = expected.find(([file]) => name.startsWith(`${file}.`) && /^\d+\.[a-f0-9]{10}\.tmp$/u.test(name.slice(file.length + 1)))
    requireValue(match && identityStat, 'REGISTRATION_DISK_ORIGINAL_CHANGED', 409)
    const [file, b] = match
    try {
      safeDirectory(intentRoot)
      const tmp = path.join(target, name), intent = path.join(intentRoot, `${name}.json`)
      const ts = fs.lstatSync(tmp), is = fs.lstatSync(intent)
      requireValue([ts, is].every(st => st.isFile() && !st.isSymbolicLink() && st.nlink === 1 && st.uid === identity.uid && st.gid === identity.gid), 'REGISTRATION_TEMP_OWNER_CHANGED', 409)
      requireValue(bytes(intentRoot, `${name}.json`).equals(Buffer.from(canonical({ ...identity, file, temp: name }))), 'REGISTRATION_TEMP_INTENT_CHANGED', 409)
      const original = bytes(target, name)
      requireValue(original.length <= b.length && original.equals(b.subarray(0, original.length)), 'REGISTRATION_TEMP_BYTES_CHANGED', 409)
    } catch { throw Object.assign(Error('REGISTRATION_TEMP_INTENT_INVALID'), { status: 409 }) }
  }
  const present = new Set()
  for (const [file, b] of expected) {
    const stat = fs.lstatSync(path.join(target, file), { throwIfNoEntry: false })
    if (stat) {
      requireValue(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && bytes(directory(root), `${relative}/${file}`).equals(b), 'REGISTRATION_DISK_ORIGINAL_CHANGED', 409)
      present.add(file)
    }
  }
  if (!identityStat) write(identityPath, identity, true)
  for (const [file, b] of expected) if (!present.has(file)) {
    const name = `${file}.${process.pid}.${crypto.randomBytes(5).toString('hex')}.tmp`
    write(path.join(intentRoot, `${name}.json`), { ...identity, file, temp: name }, true)
    write(path.join(target, file), b, true, path.join(target, name))
  }
  const projection = recordingProjection(contents.find(([f]) => f.path === FILES[0])[1].toString(), contents.find(([f]) => f.path === FILES[2])[1].toString())
  requireValue(projection.episode === 'ep65', 'CANDIDATE_TITLE_EPISODE_MISMATCH')
  state.candidates[m.candidate] = { id: m.candidate, arm: m.candidate, revision: m.revision, contentSha: subject, packageSha: config.packageSha, title: projection.title, relative, provenance: m.provenance, checks: { status: 'NOT_RUN' } }
  history.push(subject); state.selection = null; state.proposals = {}
  save(root, state)
  return { ok: true, status: 200, subjectSha: subject, candidate: state.candidates[m.candidate] }
}
// Direct registration does not acquire a lock; operator CLI and HTTP callers hold .writer.
export function registerCandidate({ root, manifestPath, registrationOwner = null }) { return register(root, manifestPath, { registrationOwner }) }
export function captureAuthor({ root, revision = 0, inspect = inspectCoworkHandoff }) {
  protectedEpisode(root)
  requireNoRetirement(root, 'A')
  const { config, state } = load(root)
  requireValue([0, 1].includes(revision), 'REVISION_LIMIT')
  const output = path.join(directory(root), 'author-capture', `r${revision}`)
  // Reject a new out-of-order capture before immutable originals can block a later valid revision.
  if (!fs.existsSync(path.join(output, 'manifest.json'))) requireValue(revision === state.histories.A.length, 'REVISION_PARENT_OR_LIMIT', 409)
  const authorRaw = bytes(root, 'data/author-jobs/ep65/latest.json'); const author = JSON.parse(authorRaw)
  requireValue(author.schema_version === 'podcast-author/v1' && author.episode === 'ep65' && ['SELF_REVIEWED_DRAFT', 'NOOP_SELF_REVIEWED_DRAFT'].includes(author.status), 'AUTHOR_NOT_SELF_REVIEWED')
  requireValue(inspect({ podcastDir: root, episodeArg: 'ep65' }).state === 'SELF_REVIEWED_DRAFT', 'AUTHOR_CURRENT_STAGED_CHECK_NOT_READY')
  const p = verifyPackage(config)
  for (const [key, name] of [['research_brief', 'brief.research.json'], ['writing_brief', 'brief.writing.json']]) {
    const rel = `ep65/cowork/${name}`; const raw = bytes(root, rel)
    requireValue(author.source_sha256?.[key] === sha(raw), 'AUTHOR_BRIEF_DRIFT')
    requireValue(p.files.some(f => (p.schema_version === 'ep65-frozen-export/v1' ? f.path === rel : f.source?.path === rel || f.canonical_path === rel) && f.sha256 === sha(raw)), 'AUTHOR_BRIEF_NOT_IN_SAME_PACKAGE')
  }
  const staged = { 'broadcast-script.md': 'ep65/cowork/staged/broadcast-script.md', 'title-and-description.md': 'ep65/cowork/staged/title-and-description.md', 'candidate-review.md': 'ep65/cowork/review.md' }
  const files = Object.entries(staged).map(([name, rel]) => {
    const raw = bytes(root, rel)
    requireValue(sha(raw) === (name === 'candidate-review.md' ? author.output?.review_md : author.output?.staged?.[name]), 'AUTHOR_OUTPUT_DRIFT')
    return { path: name, bytes: raw.length, sha256: sha(raw) }
  }).sort((a, b) => a.path < b.path ? -1 : 1)
  const authorVersionSha = digest({ source_sha256: author.source_sha256, output: author.output })
  const authorReceipt = { path: `author-receipts/${sha(authorRaw)}.json`, bytes: authorRaw.length, sha256: sha(authorRaw) }
  requireValue(bytes(root, 'data/author-jobs/ep65/latest.json').equals(authorRaw), 'AUTHOR_CAPTURE_CHANGED')
  const receiptFile = path.join(directory(root), authorReceipt.path)
  if (fs.existsSync(receiptFile)) bytes(directory(root), authorReceipt.path, authorReceipt)
  else write(receiptFile, authorRaw)
  if (fs.existsSync(path.join(output, 'manifest.json'))) {
    const original = json(regular(output, 'manifest.json'))
    requireValue(original.package_sha256 === config.packageSha && original.skill_zip_sha256 === config.skillSha && canonical(original.files) === canonical(files) && original.author_version_sha256 === authorVersionSha, 'AUTHOR_CAPTURE_CHANGED')
    for (const f of original.files) bytes(output, f.path, f)
    const current = state.candidates.A
    if (current && state.histories.A[revision]) {
      const registered = verifyCandidate(root, { relative: `candidates/A/r${revision}-${original.subject_sha256}`, contentSha: original.subject_sha256 })
      requireValue(canonical(registered) === canonical(original), 'AUTHOR_CONTEXT_ORIGINAL_CHANGED', 409)
    }
    if (current && state.histories.A.length > revision && current.contentSha !== original.subject_sha256 && !state.histories.A.includes(original.subject_sha256)) {
      // Context changes replace the revision's history slot. Only the verified
      // original revision history slot anchors the immutable context lineage, even after r1.
      requireValue(current.arm === 'A' && current.packageSha === config.packageSha && current.revision >= revision && state.histories.A.length === current.revision + 1 && state.histories.A[current.revision] === current.contentSha && HASH.test(state.histories.A[revision]), 'AUTHOR_CONTEXT_REVISION_MISMATCH', 409)
      requireValue(original.schema === 'ep65-flow-author/1' && original.candidate === 'A' && original.episode === 'ep65' && original.revision === revision && original.subject_sha256 === candidateSubject(original), 'AUTHOR_CONTEXT_ORIGINAL_INVALID', 409)
      const stable = m => Object.fromEntries(Object.entries(m).filter(([key]) => !['subject_sha256', 'context_parent_subject_sha256', 'focus', 'previews'].includes(key)))
      const seen = new Set()
      let subject = state.histories.A[revision]
      while (subject !== original.subject_sha256) {
        requireValue(HASH.test(subject) && !seen.has(subject) && seen.size < 256, 'AUTHOR_CONTEXT_ANCESTRY_INVALID', 409)
        seen.add(subject)
        const relative = `candidates/A/r${revision}-${subject}`
        if (subject === current.contentSha) requireValue(current.relative === relative, 'AUTHOR_CONTEXT_PATH_MISMATCH', 409)
        const ancestor = verifyCandidate(root, { relative, contentSha: subject })
        requireValue(canonical(stable(ancestor)) === canonical(stable(original)), 'AUTHOR_CONTEXT_LINEAGE_MISMATCH', 409)
        subject = ancestor.context_parent_subject_sha256
      }
      return { ok: true, status: 200, disposition: 'VERIFIED_AUTHOR_CONTEXT_NOOP', subjectSha: current.contentSha, authorSubjectSha: subject }
    }
    return register(root, path.join(output, 'manifest.json'), { author: true })
  }
  const m = { schema: 'ep65-flow-author/1', episode: 'ep65', candidate: 'A', revision, package_sha256: config.packageSha, skill_zip_sha256: config.skillSha, parent_subject_sha256: state.candidates.A?.contentSha ?? null, files, author_version_sha256: authorVersionSha, author_receipt: authorReceipt, provenance: { platform: 'NORMAL_AUTHOR_LANE', author_state_sha256: sha(bytes(root, 'data/author-jobs/ep65/latest.json')) } }
  m.subject_sha256 = candidateSubject(m)
  for (const f of files) write(path.join(output, f.path), bytes(root, staged[f.path]))
  requireValue(sha(bytes(root, 'data/author-jobs/ep65/latest.json')) === m.provenance.author_state_sha256 && files.every(f => sha(bytes(root, staged[f.path])) === f.sha256), 'AUTHOR_CAPTURE_CHANGED')
  write(path.join(output, 'manifest.json'), m)
  return register(root, path.join(output, 'manifest.json'), { author: true })
}
function displayRevisionDiff(before, after) {
  if (before === after) return '無文字改動'
  const a = before.split('\n'), b = after.split('\n')
  let start = 0, endA = a.length, endB = b.length
  while (start < endA && start < endB && a[start] === b[start]) start++
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB-- }
  const prefix = a.slice(Math.max(0, start - 3), start).map(line => `  ${line}`)
  const changed = [...a.slice(start, endA).map(line => `- ${line}`), ...b.slice(start, endB).map(line => `+ ${line}`)]
  const suffix = b.slice(endB, Math.min(b.length, endB + 3)).map(line => `  ${line}`)
  const text = [`--- 前版`, `+++ 當版`, `@@ 前版第${start + 1}行／當版第${start + 1}行 @@`, ...prefix, ...changed, ...suffix].join('\n')
  if (Buffer.byteLength(text) <= 64 * 1024) return text
  const head = text.slice(0, 7900).replace(/[\uD800-\uDBFF]$/u, '')
  const tail = text.slice(-7900).replace(/^[\uDC00-\uDFFF]/u, '')
  return `${head}\n…中間差異較長，請對照完整前版與當版；全文未截斷…\n${tail}`
}
function revisionView(root, state, c) {
  const draft = candidateText(root, c, FILES[0])
  const previousSha = state.histories[c.arm].at(-2)
  const previous = previousSha ? { relative: `candidates/${c.arm}/r0-${previousSha}` } : null
  const previousDraft = previous ? candidateText(root, previous, FILES[0]) : null
  // Bounded linear display diff: full exact originals remain independently addressable.
  const diff = previousDraft === null ? '' : displayRevisionDiff(previousDraft, draft)
  const focus = frozenFocus(root, c, false)
  const weeklySource = frozenWeeklySource(root)
  const manifest = verifyCandidate(root, c)
  const cards = (manifest.previews ?? []).map(preview => {
    const id = previewId(preview), contract = PREVIEW_CARDS[id]
    return { id, title: contract.title, series: contract.series, status: 'PREVIEW_UNREVIEWED', reason: contract.renderable ? '圖卡預覽；還沒通過正式檢查' : '已綁候選預覽；此系列重繪producer尚未接線', renderable: contract.renderable, contentSha: c.contentSha }
  })
  for (const id of [...(focus.symbols.length ? ['sector-board'] : []), ...(weeklySource ? ['weekly-scorecard'] : [])]) {
    if (cards.some(card => card.id === id)) continue
    const contract = PREVIEW_CARDS[id]
    cards.push({ id, title: contract.title, series: contract.series, status: 'NOT_RENDERED', reason: '尚未製作這版預覽；還不是正式圖卡', renderable: contract.renderable, contentSha: c.contentSha })
  }
  return { draft, selfReview: candidateText(root, c, FILES[1]), previousDraft, diff, selection: c.focus?.symbols ?? focus.symbols, allowedSymbols: focus.symbols, cards, capabilities: {
    reviseDraft: c.revision === 0, editorialChoice: focus.symbols.length > 0, renderCard: focus.symbols.length > 0 || Boolean(weeklySource),
    reason: c.revision === 0 ? null : 'REVISION_LIMIT',
  } }
}
function selectedNotionUrl(root, state) {
  const c = state.candidates[state.selection?.candidateId]
  if (!c || state.selection.contentSha !== c.contentSha) return null
  try {
    const receipt = json(regular(directory(root), `notion/selected/${c.arm}-${c.contentSha}.json`))
    if (receipt.status !== 'DELIVERED' || receipt.subject_sha256 !== c.contentSha
      || receipt.package_sha256 !== c.packageSha || !/^[a-f0-9]{64}$/u.test(receipt.readback_sha256 ?? '')) return null
    const url = new URL(receipt.page_url)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && ['notion.so', 'www.notion.so', 'app.notion.com', 'www.notion.com'].includes(url.hostname) ? receipt.page_url : null
  } catch { return null }
}
export function snapshot({ root }) {
  const { config, state } = load(root)
  const candidates = Object.values(state.candidates).map(c => ({ ...c, checks: { ...c.checks, ...(['PASS', 'BLOCKED'].includes(c.checks.status) && !gateReceiptCurrent(root, c, config) ? { status: 'STALE' } : {}) }, ...revisionView(root, state, c) }))
  return { ok: true, status: 200, episode: 65, environment: 'candidate', recordingReady: false, candidates, selection: state.selection, notionReadonlyUrl: selectedNotionUrl(root, state),
    gaps: ['A', 'B'].filter(arm => !state.candidates[arm]).map(arm => `CANDIDATE_${arm}_MISSING`), appIntake: appIntakeCapability(config), publicationAllowed: false }
}
function frozenFocus(root, c, required = true) {
  const { config } = loadConfigOnly(root)
  const rawManifest = bytes(config.packageDirectory, 'manifest.json', null, LIMITS.manifestBytes)
  requireValue(sha(rawManifest) === config.packageSha, 'PACKAGE_SHA_CHANGED')
  const manifest = JSON.parse(rawManifest)
  const source = manifest.files.find(f => f.path === 'ep65/sector-board.json')
  if (!source) { requireValue(!required, 'FOCUS_FROZEN_SOURCE_MISSING', 503); return { symbols: [] } }
  const board = JSON.parse(bytes(config.packageDirectory, `sources/${source.path}`, source))
  const symbols = [...(board.board?.strong_row_ids ?? []), ...(board.board?.weak_row_ids ?? [])]
  requireValue(board.episode === 65 && symbols.length && new Set(symbols).size === symbols.length && symbols.every(code => /^[A-Za-z0-9.-]{1,20}$/u.test(code) && board.rows?.some(r => r.security?.stock_id === code && r.measures?.eligible && Number.isFinite(r.measures.published_return_pct))), 'FOCUS_FROZEN_ALLOWLIST_INVALID')
  return { symbols, sourceSha: source.sha256 }
}
function frozenWeeklySource(root, required = false) {
  const { config } = loadConfigOnly(root)
  const rawManifest = bytes(config.packageDirectory, 'manifest.json', null, LIMITS.manifestBytes)
  requireValue(sha(rawManifest) === config.packageSha, 'PACKAGE_SHA_CHANGED')
  const manifest = JSON.parse(rawManifest)
  const source = manifest.files.find(f => f.path === 'ep65/weekly-scorecard-2026-10-20-data.json')
  const correction = manifest.files.find(f => f.path === 'ep65/correction-display-decisions.json')
  requireValue(source || !required, 'WEEKLY_FROZEN_SOURCE_MISSING:凍結資料包缺少每週對帳單來源', 503)
  if (source) bytes(config.packageDirectory, `sources/${source.path}`, source)
  if (correction) bytes(config.packageDirectory, `sources/${correction.path}`, correction)
  return source ? { source, correction: correction ?? null } : null
}
function loadConfigOnly(root) { return { config: json(regular(directory(root), 'config.json')) } }
function candidateContext(root, state, c, extra) {
  requireNoRetirement(root, c.arm)
  const previous = verifyCandidate(root, c)
  const m = { ...previous, ...extra, context_parent_subject_sha256: c.contentSha }
  m.subject_sha256 = candidateSubject(m)
  const relative = `candidates/${c.arm}/r${c.revision}-${m.subject_sha256}`
  for (const f of m.files) write(path.join(directory(root), relative, f.path), bytes(directory(root), `${c.relative}/${f.path}`, f))
  if (c.arm === 'B') write(path.join(directory(root), relative, 'submission.json'), bytes(directory(root), `${c.relative}/submission.json`))
  write(path.join(directory(root), relative, 'manifest.json'), m)
  state.candidates[c.arm] = { ...c, relative, contentSha: m.subject_sha256, focus: m.focus, checks: { status: 'NOT_RUN' }, cards: [] }
  state.histories[c.arm][c.revision] = m.subject_sha256
  state.selection = null; state.proposals = {}
  return state.candidates[c.arm]
}
function revisedCandidate(root, config, state, c, input, actor) {
  requireNoRetirement(root, c.arm)
  requireValue(c.revision === 0 && state.histories[c.arm].length === 1, 'REVISION_LIMIT', 409)
  const draft = input.draft ?? candidateText(root, c, FILES[0])
  requireValue(typeof draft === 'string' && draft.trim() && !draft.includes('\0') && Buffer.byteLength(draft) <= 512 * 1024, 'DRAFT_INVALID_OR_TOO_LARGE', 413)
  requireValue(typeof input.title === 'string' && input.title.trim() && input.title.length <= 1000 && !/[\r\n\0]/u.test(input.title), 'TITLE_INVALID')
  requireValue(typeof input.selfReview === 'string' && input.selfReview.trim() && input.selfReview.length <= 8000 && !input.selfReview.includes('\0'), 'SELF_REVIEW_REQUIRED')
  const oldTitle = candidateText(root, c, FILES[2])
  const title = oldTitle.replace(/(## 推薦標題[^\n]*\n)[^\n]+/u, (_, heading) => `${heading}${input.title}`)
  requireValue(title !== oldTitle || input.title === c.title, 'TITLE_SECTION_NOT_FOUND')
  requireValue(recordingProjection(draft, title).episode === 'ep65', 'CANDIDATE_TITLE_EPISODE_MISMATCH')
  const values = { [FILES[0]]: draft, [FILES[1]]: input.selfReview, [FILES[2]]: title }
  const files = FILES.map(name => ({ path: name, bytes: Buffer.byteLength(values[name]), sha256: sha(values[name]) }))
  const prior = verifyCandidate(root, c)
  const m = { ...prior, schema: 'ep65-flow-revision/1', revision: 1, parent_subject_sha256: c.contentSha, files,
    provenance: { platform: 'OWNER_WEB_REVISION_NOT_MODEL_SELF_REVIEW', actor, parent_subject_sha256: c.contentSha, original_provenance: prior.provenance } }
  delete m.context_parent_subject_sha256; m.previews = []
  m.subject_sha256 = candidateSubject(m)
  const relative = `candidates/${c.arm}/r1-${m.subject_sha256}`
  for (const f of files) write(path.join(directory(root), relative, f.path), values[f.path])
  if (c.arm === 'B') write(path.join(directory(root), relative, 'submission.json'), bytes(directory(root), `${c.relative}/submission.json`))
  write(path.join(directory(root), relative, 'manifest.json'), m)
  state.candidates[c.arm] = { ...c, revision: 1, contentSha: m.subject_sha256, title: input.title, relative, provenance: m.provenance, checks: { status: 'NOT_RUN' }, cards: [] }
  state.histories[c.arm].push(m.subject_sha256); state.selection = null; state.proposals = {}
  return { ok: true, status: 200, subjectSha: m.subject_sha256, candidate: state.candidates[c.arm], recordingReady: false, publicationAllowed: false }
}
export function treeDigest(root, codeOnly = false) {
  const list = []; let total = 0; let entries = 0
  const maxBytes = codeOnly ? LIMITS.checkerBytes : LIMITS.sandboxBytes
  function walk(dir, rel = '', depth = 0) {
    requireValue(depth <= LIMITS.treeDepth, 'GATE_TREE_TOO_DEEP')
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (['node_modules', '.git', 'ep65-flow', '__pycache__'].includes(e.name)) continue
      requireValue(++entries <= LIMITS.treeEntries, 'GATE_TREE_TOO_MANY_ENTRIES')
      const name = rel ? `${rel}/${e.name}` : e.name
      requireValue(!e.isSymbolicLink(), 'GATE_TREE_SYMLINK')
      if (e.isDirectory()) walk(path.join(dir, e.name), name, depth + 1)
      else {
        if (codeOnly && !/\.(?:mjs|js|json|py|sh|md|html|txt)$/u.test(name)) continue
        requireValue(list.length < LIMITS.treeFiles, 'GATE_TREE_TOO_MANY_FILES')
        const source = regular(root, name); const size = fs.statSync(source).size
        requireValue(total + size <= maxBytes, 'GATE_TREE_TOO_LARGE')
        const raw = bytes(root, name)
        total += raw.length; requireValue(total <= maxBytes, 'GATE_TREE_TOO_LARGE')
        list.push([name, raw.length, sha(raw)])
      }
    }
  }
  walk(root); return digest(list)
}
function gateReceiptCurrent(root, c, config) {
  const g = c.checks
  if (!['PASS', 'BLOCKED'].includes(g.status) || g.subjectSha !== c.contentSha || g.packageSha !== config.packageSha) return false
  try {
    const receipt = json(regular(directory(root), g.receipt))
    return digest(receipt) === g.receiptSha && receipt.status === g.status && receipt.subjectSha === c.contentSha
      && receipt.sandboxSha === treeDigest(config.gateRoots[c.arm]) && receipt.checkerTreeSha === treeDigest(HERE, true)
      && receipt.runs.every(r => sha(bytes(directory(root), r.log)) === r.logSha)
      && receipt.status === (receipt.runs.every(r => r.exit === 0 && r.readyMarker) ? 'PASS' : 'BLOCKED')
  } catch { return false }
}
function gateCurrent(root, c, config) { return c.checks.status === 'PASS' && gateReceiptCurrent(root, c, config) }

// Completed projection retirement has one durable authority across all file commits.
function retirementFile(root, rel) {
  safeDirectory(root)
  const p = regular(root, rel)
  requireValue(fs.lstatSync(p).nlink === 1, 'WORKSPACE_RETIREMENT_LINKED', 409)
  return bytes(root, rel)
}
function retireUnlink(root, rel) {
  if (!fs.existsSync(path.join(root, rel))) return
  retirementFile(root, rel); fs.unlinkSync(regular(root, rel))
  const fd = fs.openSync(path.dirname(path.join(root, rel)), 'r')
  try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
}
function workspacePins(target, rel = '') {
  const out = {}
  function walk(dir) {
    safeDirectory(path.join(target, dir))
    for (const e of fs.readdirSync(path.join(target, dir), { withFileTypes: true })) {
      const p = dir ? `${dir}/${e.name}` : e.name
      requireValue(!e.isSymbolicLink(), 'WORKSPACE_RETIREMENT_LINKED', 409)
      if (e.isDirectory()) walk(p)
      else out[p] = sha(retirementFile(target, p))
      requireValue(Object.keys(out).length <= LIMITS.treeFiles, 'WORKSPACE_RETIREMENT_TOO_LARGE')
    }
  }
  walk(rel); return out
}
function retirementCandidates(root, arm, candidates) {
  const base = directory(root)
  for (const candidate of candidates) {
    const manifest = verifyCandidate(root, candidate)
    requireValue(manifest.candidate === arm, 'WORKSPACE_RETIREMENT_CANDIDATE_ARM_DRIFT', 409)
    retirementFile(base, `${candidate.relative}/manifest.json`)
    for (const f of manifest.files) retirementFile(base, `${candidate.relative}/${f.path}`)
    if (arm === 'B') retirementFile(base, `${candidate.relative}/submission.json`)
  }
}
function resumeRetirement(root, arm, config, c, values, activePath) {
  const base = directory(root), pointer = JSON.parse(retirementFile(base, activePath))
  requireValue(pointer.schema === 'ep65-workspace-retirement-pointer/1' && HASH.test(pointer.planSha), 'WORKSPACE_RETIREMENT_POINTER_DRIFT', 409)
  const planRaw = retirementFile(base, `review-producers/history/retirement-${pointer.planSha}.json`)
  requireValue(sha(planRaw) === pointer.planSha, 'WORKSPACE_RETIREMENT_PLAN_DRIFT', 409)
  const plan = JSON.parse(planRaw), target = config.gateRoots[arm]
  requireValue(plan.schema === 'ep65-workspace-retirement/1' && plan.ownerRoot === root && plan.arm === arm && plan.workspace === path.resolve(target) && plan.packageSha === config.packageSha && plan.newSubject === c.contentSha && plan.newRelative === c.relative, 'WORKSPACE_RETIREMENT_IDENTITY_DRIFT', 409)
  const old = verifyCandidate(root, { relative: plan.oldRelative, contentSha: plan.prior.subjectSha })
  requireValue(old.candidate === arm && old.package_sha256 === config.packageSha, 'WORKSPACE_RETIREMENT_OLD_DRIFT', 409)
  retirementCandidates(root, arm, [{ relative: plan.oldRelative, contentSha: plan.prior.subjectSha }, c])
  const oldValues = new Map(values)
  for (const [name, targets] of [[FILES[0], ['ep65/draft.md', 'ep65/cowork/staged/broadcast-script.md']], [FILES[2], ['ep65/title-and-description.md', 'ep65/cowork/staged/title-and-description.md']], [FILES[1], ['ep65/cowork/review.md']]]) {
    const b = retirementFile(base, `${plan.oldRelative}/${name}`)
    for (const rel of targets) oldValues.set(rel, b)
  }
  const oldHashes = Object.fromEntries([...oldValues].map(([rel, b]) => [rel, sha(b)]))
  const receipt = { subjectSha: c.contentSha, packageSha: config.packageSha, workspace: path.resolve(target), files: Object.fromEntries(values.map(([rel, b]) => [rel, sha(b)])), status: 'INPUTS_PREPARED_UNREVIEWED' }
  requireValue(canonical(plan.prior.files) === canonical(oldHashes) && plan.prior.packageSha === config.packageSha && plan.prior.workspace === path.resolve(target) && canonical(plan.next) === canonical(receipt), 'WORKSPACE_RETIREMENT_RECEIPT_DRIFT', 409)
  const history = `review-producers/history/${arm}-${plan.prior.subjectSha}`
  const projectionRaw = retirementFile(base, `${history}.json`), projection = JSON.parse(projectionRaw)
  const reviewRaw = retirementFile(base, `${history}-review.md`)
  requireValue(sha(projectionRaw) === plan.projectionSha && sha(reviewRaw) === plan.reviewSha && projection.reviewProjectionSha === plan.reviewSha && projection.schema === 'ep65-candidate-review-projection/1' && projection.ownerRoot === root && projection.arm === arm && projection.subjectSha === plan.prior.subjectSha && projection.packageSha === config.packageSha && projection.candidateRelative === plan.oldRelative && projection.originalReview.path === `${plan.oldRelative}/${FILES[1]}` && projection.originalReview.sha256 === oldHashes['ep65/cowork/review.md'], 'WORKSPACE_RETIREMENT_PROJECTION_DRIFT', 409)
  requireValue(Array.isArray(projection.generatedSupport) && new Set(projection.generatedSupport.map(f => f.path)).size === projection.generatedSupport.length && canonical(plan.paid) === canonical(workspacePins(target, 'data/delivery-jobs/ep65')), 'WORKSPACE_RETIREMENT_PAID_DRIFT', 409)
  const projectedOld = { ...oldHashes, 'ep65/cowork/review.md': plan.reviewSha }
  for (const [rel, h] of Object.entries(projectedOld)) requireValue(plan.oldTree[rel] === h, 'WORKSPACE_RETIREMENT_OLD_TREE_DRIFT', 409)
  const nextTree = { ...plan.oldTree, ...receipt.files }
  for (const item of projection.generatedSupport) {
    requireValue(plan.oldTree[item.path] === item.sha256, 'WORKSPACE_RETIREMENT_SUPPORT_TREE_DRIFT', 409)
    delete nextTree[item.path]
  }
  requireValue(canonical(nextTree) === canonical(plan.newTree) && digest(plan.oldTree) === plan.oldTreeSha && digest(nextTree) === plan.newTreeSha, 'WORKSPACE_RETIREMENT_TREE_PLAN_DRIFT', 409)
  const currentTree = workspacePins(target)
  for (const [rel, h] of Object.entries(currentTree)) requireValue(h === plan.oldTree[rel] || h === nextTree[rel], `WORKSPACE_RETIREMENT_UNKNOWN_EDIT:${rel}`, 409)
  for (const rel of Object.keys(nextTree)) requireValue(Object.hasOwn(currentTree, rel), `WORKSPACE_RETIREMENT_UNKNOWN_MISSING:${rel}`, 409)
  const currentReceipt = JSON.parse(retirementFile(base, `workspaces/${arm}.json`))
  requireValue([canonical(plan.prior), canonical(receipt)].includes(canonical(currentReceipt)), 'WORKSPACE_RETIREMENT_MANAGED_DRIFT', 409)
  // Complete validation before the next mutation; only planned missing support is legal.
  for (const item of projection.generatedSupport) {
    requireValue(SUPPORT.some(n => item.path === `ep65/${n}`) && HASH.test(item.sha256), 'WORKSPACE_RETIREMENT_SUPPORT_DRIFT', 409)
    if (fs.existsSync(path.join(target, item.path))) requireValue(sha(retirementFile(target, item.path)) === item.sha256, 'WORKSPACE_RETIREMENT_OWNER_EDIT', 409)
  }
  for (const [rel, b] of values) {
    const oldSha = rel === 'ep65/cowork/review.md' ? plan.reviewSha : oldHashes[rel]
    requireValue([oldSha, sha(b)].includes(sha(retirementFile(target, rel))), `WORKSPACE_RETIREMENT_OWNER_EDIT:${rel}`, 409)
  }
  for (const [rel, expected] of [[`review-producers/${arm}.json`, plan.projectionSha], [`review-producers/${arm}-self-review.json`, plan.selfIntentSha]]) {
    if (fs.existsSync(path.join(base, rel))) requireValue(expected && sha(retirementFile(base, rel)) === expected, 'WORKSPACE_RETIREMENT_PRODUCER_DRIFT', 409)
  }
  treeDigest(target)
  for (const item of projection.generatedSupport) retireUnlink(target, item.path)
  retireUnlink(base, `review-producers/${arm}.json`)
  for (const [rel, b] of values) if (!retirementFile(target, rel).equals(b)) write(path.join(target, rel), b, true)
  treeDigest(target)
  write(path.join(base, `workspaces/${arm}.json`), receipt, true)
  retireUnlink(base, `review-producers/${arm}-self-review.json`)
  retireUnlink(base, activePath)
  return { ok: true, status: 200, ...receipt, recordingReady: false }
}

export function prepareCandidateWorkspace({ root, arm }) {
  protectedEpisode(root)
  const { config, state } = load(root); const c = state.candidates[arm]
  requireValue(c, 'CANDIDATE_MISSING')
  const target = config.gateRoots[arm]
  requireValue(target && path.resolve(target).startsWith(`${directory(root)}/sandboxes/`), 'GATE_ROOT_NOT_ISOLATED', 503)
  safeDirectory(target)
  const manifest = verifyPackage(config)
  // This creates an input workspace, not a review or a PASS receipt.
  const managedPath = `workspaces/${arm}.json`
  const prior = fs.existsSync(path.join(directory(root), managedPath)) ? json(regular(directory(root), managedPath)) : null
  const originals = manifest.files.map(f => [f.path, bytes(config.packageDirectory, `sources/${f.path}`, f)])
  const values = [
    ...originals,
    [`ep65/draft.md`, bytes(directory(root), `${c.relative}/${FILES[0]}`)],
    [`ep65/title-and-description.md`, bytes(directory(root), `${c.relative}/${FILES[2]}`)],
    [`ep65/cowork/staged/broadcast-script.md`, bytes(directory(root), `${c.relative}/${FILES[0]}`)],
    [`ep65/cowork/staged/title-and-description.md`, bytes(directory(root), `${c.relative}/${FILES[2]}`)],
    [`ep65/cowork/review.md`, bytes(directory(root), `${c.relative}/${FILES[1]}`)],
  ]
  requireValue(new Set(values.map(([p]) => p)).size === values.length, 'WORKSPACE_PACKAGE_MANUSCRIPT_COLLISION')
  const retirementPath = `review-producers/${arm}-retirement.json`
  if (fs.existsSync(path.join(directory(root), retirementPath))) return resumeRetirement(root, arm, config, c, values, retirementPath)
  let projection = null
  const projectionPath = `review-producers/${arm}.json`
  const intentPath = `review-producers/${arm}-self-review.json`
  let selfReviewIntent = null
  if (prior) {
    requireValue(prior.packageSha === config.packageSha && prior.workspace === path.resolve(target) && HASH.test(prior.subjectSha), 'WORKSPACE_RECEIPT_DRIFT', 409)
    const relative = [0, 1].map(r => `candidates/${arm}/r${r}-${prior.subjectSha}`).find(rel => fs.existsSync(path.join(directory(root), rel, 'manifest.json')))
    requireValue(relative, 'WORKSPACE_ORIGINAL_MANIFEST_MISSING', 409)
    const old = verifyCandidate(root, { relative, contentSha: prior.subjectSha })
    requireValue(old.candidate === arm && old.package_sha256 === config.packageSha, 'WORKSPACE_ORIGINAL_MANIFEST_DRIFT', 409)
    const oldValues = new Map(values.map(([rel, b]) => [rel, b]))
    for (const [name, targets] of [[FILES[0], ['ep65/draft.md', 'ep65/cowork/staged/broadcast-script.md']], [FILES[2], ['ep65/title-and-description.md', 'ep65/cowork/staged/title-and-description.md']], [FILES[1], ['ep65/cowork/review.md']]]) {
      const ref = old.files.find(f => f.path === name)
      const original = bytes(directory(root), `${relative}/${name}`, ref)
      for (const rel of targets) oldValues.set(rel, original)
    }
    requireValue(canonical(prior.files) === canonical(Object.fromEntries([...oldValues].map(([rel, b]) => [rel, sha(b)]))), 'WORKSPACE_RECEIPT_FILES_DRIFT', 409)
    if (fs.existsSync(path.join(directory(root), intentPath))) {
      selfReviewIntent = json(regular(directory(root), intentPath))
      const raw = oldValues.get('ep65/cowork/review.md').toString()
      // Recompute permitted bytes from the verified immutable original, never from journal claims.
      requireValue(arm === 'B' && !raw.includes('```cowork-self-review') && JSON.parse(raw)?.schema_version === 'cowork-self-review/1', 'WORKSPACE_SELF_REVIEW_INTENT_ORIGINAL_DRIFT', 409)
      const expected = { schema: 'ep65-self-review-intent/1', ownerRoot: root, arm,
        subjectSha: prior.subjectSha, packageSha: config.packageSha, candidateRelative: relative,
        originalSha: sha(raw), fencedSha: sha(`\`\`\`cowork-self-review\n${raw}\n\`\`\``) }
      requireValue(canonical(selfReviewIntent) === canonical(expected), 'WORKSPACE_SELF_REVIEW_INTENT_DRIFT', 409)
    }
    if (fs.existsSync(path.join(directory(root), projectionPath))) {
      projection = json(regular(directory(root), projectionPath))
      requireValue(projection.schema === 'ep65-candidate-review-projection/1' && projection.ownerRoot === root && projection.arm === arm && projection.packageSha === config.packageSha && projection.subjectSha === prior.subjectSha && projection.candidateRelative === relative, 'WORKSPACE_PROJECTION_RECEIPT_DRIFT', 409)
      requireValue(projection.originalReview?.path === `${relative}/${FILES[1]}` && projection.originalReview.sha256 === sha(oldValues.get('ep65/cowork/review.md')) && HASH.test(projection.reviewProjectionSha), 'WORKSPACE_PROJECTION_ORIGINAL_DRIFT', 409)
      requireValue(Array.isArray(projection.generatedSupport) && new Set(projection.generatedSupport.map(f => f.path)).size === projection.generatedSupport.length, 'WORKSPACE_PROJECTION_SUPPORT_INVALID', 409)
      for (const item of projection.generatedSupport) requireValue(SUPPORT.some(name => item.path === `ep65/${name}`) && HASH.test(item.sha256) && sha(bytes(target, item.path)) === item.sha256, `WORKSPACE_OWNER_EDIT_PRESERVED:${item.path}`, 409)
    }
    // Validate the complete previous frozen/manuscript set before any write or removal.
    for (const [rel, b] of oldValues) {
      requireValue(fs.existsSync(path.join(target, rel)), `WORKSPACE_OWNER_EDIT_PRESERVED:${rel}`, 409)
      const current = bytes(target, rel)
      const allowed = rel === 'ep65/cowork/review.md' && projection ? [projection.reviewProjectionSha]
        : rel === 'ep65/cowork/review.md' && selfReviewIntent ? [sha(b), selfReviewIntent.fencedSha] : [sha(b)]
      requireValue(allowed.includes(sha(current)), `WORKSPACE_OWNER_EDIT_PRESERVED:${rel}`, 409)
    }
    treeDigest(target)
    if (prior.subjectSha === c.contentSha) return { ok: true, status: 200, ...prior, disposition: 'EXACT_NOOP', recordingReady: false }
  } else {
    for (const [rel, b] of values) if (fs.existsSync(path.join(target, rel))) requireValue(bytes(target, rel).equals(b), `WORKSPACE_OWNER_EDIT_PRESERVED:${rel}`, 409)
  }
  if (selfReviewIntent) {
    const history = `review-producers/history/${arm}-${prior.subjectSha}-self-review.json`, raw = bytes(directory(root), intentPath)
    if (fs.existsSync(path.join(directory(root), history))) requireValue(bytes(directory(root), history).equals(raw), 'WORKSPACE_SELF_REVIEW_INTENT_HISTORY_DRIFT', 409)
    else write(path.join(directory(root), history), raw)
    // Keep the exact interrupted projection as evidence even without a completed paid receipt.
    const reviewHistory = `review-producers/history/${arm}-${prior.subjectSha}-self-review.md`, reviewRaw = bytes(target, 'ep65/cowork/review.md')
    if (fs.existsSync(path.join(directory(root), reviewHistory))) {
      const historyRaw = bytes(directory(root), reviewHistory)
      // A retry after restoring the original may see the previously archived fence.
      requireValue(historyRaw.equals(reviewRaw) || (sha(historyRaw) === selfReviewIntent.fencedSha && sha(reviewRaw) === selfReviewIntent.originalSha), 'WORKSPACE_SELF_REVIEW_INTENT_HISTORY_DRIFT', 409)
    } else write(path.join(directory(root), reviewHistory), reviewRaw, true)
    if (!projection) {
      // Restore verified original bytes durably before removing their recovery authority.
      // Crashes before/after unlink leave a workspace valid under the old receipt.
      const original = bytes(directory(root), `${selfReviewIntent.candidateRelative}/${FILES[1]}`)
      write(path.join(target, 'ep65/cowork/review.md'), original, true)
      fs.unlinkSync(regular(directory(root), intentPath))
    }
  }
  if (projection) {
    // Retain exact prior projection/receipt alongside the untouched paid round originals.
    const history = `review-producers/history/${arm}-${prior.subjectSha}`
    for (const [rel, raw] of [[`${history}.json`, bytes(directory(root), projectionPath)], [`${history}-review.md`, bytes(target, 'ep65/cowork/review.md')]]) {
      if (fs.existsSync(path.join(directory(root), rel))) requireValue(bytes(directory(root), rel).equals(raw), 'WORKSPACE_PROJECTION_HISTORY_DRIFT', 409)
      else write(path.join(directory(root), rel), raw, true)
    }
    const oldRelative = projection.candidateRelative
    retirementCandidates(root, arm, [{ relative: oldRelative, contentSha: prior.subjectSha }, c])
    const oldTree = workspacePins(target), newTree = { ...oldTree, ...Object.fromEntries(values.map(([rel, b]) => [rel, sha(b)])) }
    for (const item of projection.generatedSupport) delete newTree[item.path]
    const plan = { oldTree, newTree, oldTreeSha: digest(oldTree), newTreeSha: digest(newTree), schema: 'ep65-workspace-retirement/1', ownerRoot: root, arm, workspace: path.resolve(target), packageSha: config.packageSha,
      oldRelative, newSubject: c.contentSha, newRelative: c.relative, prior,
      projectionSha: sha(retirementFile(directory(root), projectionPath)), reviewSha: sha(retirementFile(target, 'ep65/cowork/review.md')),
      selfIntentSha: selfReviewIntent ? sha(retirementFile(directory(root), intentPath)) : null,
      paid: workspacePins(target, 'data/delivery-jobs/ep65'), next: { subjectSha: c.contentSha, packageSha: config.packageSha, workspace: path.resolve(target), files: Object.fromEntries(values.map(([rel, b]) => [rel, sha(b)])), status: 'INPUTS_PREPARED_UNREVIEWED' } }
    const planRaw = canonical(plan), planSha = sha(planRaw), planPath = `review-producers/history/retirement-${planSha}.json`
    if (fs.existsSync(path.join(directory(root), planPath))) requireValue(retirementFile(directory(root), planPath).equals(Buffer.from(planRaw)), 'WORKSPACE_RETIREMENT_PLAN_DRIFT', 409)
    else write(path.join(directory(root), planPath), planRaw, true)
    write(path.join(directory(root), retirementPath), { schema: 'ep65-workspace-retirement-pointer/1', planSha }, true)
    return resumeRetirement(root, arm, config, c, values, retirementPath)
  }
  for (const [rel, b] of values) write(path.join(target, rel), b)
  treeDigest(target)
  const receipt = { subjectSha: c.contentSha, packageSha: config.packageSha, workspace: path.resolve(target), files: Object.fromEntries(values.map(([rel, b]) => [rel, sha(b)])), status: 'INPUTS_PREPARED_UNREVIEWED' }
  write(path.join(directory(root), managedPath), receipt)
  if (selfReviewIntent && projection) fs.unlinkSync(regular(directory(root), intentPath))
  return { ok: true, status: 200, ...receipt, recordingReady: false }
}
function selectedContext(root) {
  protectedEpisode(root)
  const { config, state } = load(root); eligible(root, state, config)
  const selected = state.selection
  requireValue(selected?.status === 'OWNER_SELECTED_NOT_SYNCED' && selected.contentSha === state.candidates[selected.candidateId]?.contentSha, 'OWNER_SELECTION_REQUIRED')
  const candidate = state.candidates[selected.candidateId]
  return { config, state, candidate, selectionSha: digest(selected), workspace: config.gateRoots[candidate.arm] }
}
function buildAdoptionPlan(root, config, candidate, selectionSha) {
  const workspace = config.gateRoots[candidate.arm]
  const files = []
  const fixed = ['research-claude.md', 'research-codex.md', 'editorial-debate.md', 'editorial-thesis.md', 'audience-brief.json', 'rundown.md', 'script-focus-contract.json', 'research.md', 'draft.md', 'title-and-description.md', 'cowork/review.md', 'cowork/staged/research-pack.md', 'cowork/staged/broadcast-script.md', 'cowork/staged/title-and-description.md']
  for (const name of fixed) { regular(workspace, `ep65/${name}`); files.push(`ep65/${name}`) }
  function walk(rel) {
    regularDirectory(rel)
    for (const e of fs.readdirSync(path.join(workspace, rel), { withFileTypes: true })) {
      const p = `${rel}/${e.name}`
      requireValue(!e.isSymbolicLink(), 'ADOPTION_EVIDENCE_SYMLINK')
      if (e.isDirectory()) walk(p)
      else { regular(workspace, p); files.push(p) }
      requireValue(files.length <= 1024, 'ADOPTION_FILES_TOO_MANY')
    }
  }
  function regularDirectory(rel) { safeDirectory(path.join(workspace, rel)); requireValue(fs.statSync(path.join(workspace, rel)).isDirectory(), 'ADOPTION_EVIDENCE_MISSING') }
  walk('data/delivery-jobs/ep65')
  const plan = planCandidateAdoption({ root, workspace, files, subjectSha: candidate.contentSha, packageSha: config.packageSha, selectionSha })
  return { ok: true, status: 200, plan, planSha: planSha(plan), applied: false }
}
export function candidateAdoptionPlan({ root }) {
  const { config, candidate, selectionSha } = selectedContext(root)
  return buildAdoptionPlan(root, config, candidate, selectionSha)
}
const adoptionInputSha = plan => digest(Object.fromEntries(['root', 'workspace', 'subjectSha', 'packageSha', 'registrySha', 'files'].map(k => [k, plan[k]])))
function consumerAuthorized(config, reference) {
  requireValue(config.consumer?.enabled === true && config.consumer.hostname === os.hostname() && typeof reference === 'string' && reference.trim(), 'CANONICAL_CONSUMER_NOT_AUTHORIZED', 503)
}
export async function adoptSelectedCandidate({ root, plan, expectedPlanSha, maintenanceReference }) {
  const current = selectedContext(root); consumerAuthorized(current.config, maintenanceReference)
  const verify = () => {
    const { config, state } = load(root); eligible(root, state, config)
    requireValue(digest(state.selection) === plan.selectionSha && plan.subjectSha === state.candidates[state.selection?.candidateId]?.contentSha && plan.packageSha === config.packageSha && plan.workspace === fs.realpathSync(config.gateRoots[state.selection.candidateId]), 'ADOPTION_OWNER_SELECTION_DRIFT', 409)
  }
  return locked(root, () => adoptCandidateTransaction({ root, plan, expectedPlanSha, authorize: verify }))
}
export async function runCandidateChecks({ root, arm, profile = 'recording' }) {
  protectedEpisode(root)
  requireNoRetirement(root, arm)
  const { config, state } = load(root); const c = state.candidates[arm]
  requireValue(c, 'CANDIDATE_MISSING')
  requireValue(profile === 'recording', 'PROFILE_BACKEND_NOT_CONNECTED', 503)
  const sandbox = config.gateRoots[arm]
  requireValue(sandbox && fs.existsSync(sandbox), 'GATE_BACKEND_NOT_CONFIGURED', 503)
  const real = fs.realpathSync(sandbox)
  requireValue(real.startsWith(`${directory(root)}${path.sep}sandboxes${path.sep}`), 'GATE_ROOT_NOT_ISOLATED', 503)
  safeDirectory(real)
  const packageManifest = verifyPackage(config)
  const native = packageManifest.schema_version === 'ep65-frozen-export/v1'
  const boundSources = packageManifest.files.filter(f => native || f.source?.path || f.canonical_path)
  requireValue(boundSources.length > 0, 'GATE_PACKAGE_SOURCE_MAPPING_MISSING', 503)
  for (const f of boundSources) bytes(real, native ? f.path : f.source?.path ?? f.canonical_path, f)
  for (const [name, target] of [[FILES[0], 'draft.md'], [FILES[2], 'title-and-description.md']]) {
    requireValue(bytes(real, `ep65/${target}`).equals(bytes(directory(root), `${c.relative}/${name}`)), 'GATE_CANDIDATE_BYTES_MISMATCH')
  }
  const sandboxSha = treeDigest(real); const checkerTreeSha = treeDigest(HERE, true)
  const commands = [
    ['style', path.join(HERE, 'check-cowork-style.mjs'), [path.join(real, 'ep65/draft.md'), path.join(real, 'ep65/title-and-description.md')]],
    ['recording_ready', path.join(HERE, 'check-recording-ready.mjs'), ['ep65', '--podcast-dir', real]],
  ]
  const runId = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`; const runs = []
  for (const [name, script, args] of commands) {
    const start = new Date().toISOString()
    const r = spawnSync(process.execPath, [script, ...args], { cwd: real, encoding: 'utf8', timeout: 120000, maxBuffer: 2 * 1024 ** 2, env: { ...process.env, NO_COLOR: '1' } })
    const output = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`
    const log = `gates/${arm}/${runId}/${name}.log`; write(path.join(directory(root), log), output)
    runs.push({ name, command: [process.execPath, script, ...args], checkerSha: sha(fs.readFileSync(script)), startedAt: start, completedAt: new Date().toISOString(), exit: r.status, signal: r.signal, log, logSha: sha(output), readyMarker: name !== 'recording_ready' || /^READY EP65(?:\s|$)/mu.test(output) })
  }
  const sandboxAfter = treeDigest(real); const checkerAfter = treeDigest(HERE, true)
  requireValue(sandboxAfter === sandboxSha && checkerAfter === checkerTreeSha, `GATE_INPUT_OR_CODE_DRIFT:sandbox=${sandboxAfter !== sandboxSha},checker=${checkerAfter !== checkerTreeSha}`)
  verifyCandidate(root, c); verifyPackage(config)
  const receipt = { schema: 'ep65-flow-gates/1', subjectSha: c.contentSha, packageSha: config.packageSha, profile, sandboxSha, checkerTreeSha, packageProof: config.packageProof, runs, status: runs.every(r => r.exit === 0 && r.readyMarker) ? 'PASS' : 'BLOCKED' }
  const relative = `gates/${arm}/${runId}/receipt.json`; write(path.join(directory(root), relative), receipt)
  c.checks = { status: receipt.status, subjectSha: c.contentSha, packageSha: config.packageSha, receipt: relative, receiptSha: digest(receipt) }
  state.selection = null; state.proposals = {}; save(root, state)
  return { ok: receipt.status === 'PASS', status: receipt.status === 'PASS' ? 200 : 422, checks: c.checks, error: receipt.status === 'PASS' ? undefined : 'REAL_RECORDING_GATE_BLOCKED' }
}
function fence(state, input) {
  const c = state.candidates[input.candidateId]
  requireValue(c && input.expectedRevision === c.revision && input.contentSha === c.contentSha && input.packageSha === c.packageSha, 'STALE_CANDIDATE_REVISION_OR_SHA', 409)
  requireValue(typeof input.idempotencyKey === 'string' && /^[A-Za-z0-9_-]{1,120}$/u.test(input.idempotencyKey), 'IDEMPOTENCY_KEY_REQUIRED')
  return c
}
function eligible(root, state, config) {
  requireValue(state.candidates.A && state.candidates.B, 'TWO_CANDIDATES_REQUIRED')
  requireValue(['A', 'B'].every(arm => gateCurrent(root, state.candidates[arm], config)), 'CURRENT_REAL_GATES_REQUIRED')
}
export function consumeSelectionProposal({ proposal, input, candidate, actor, now, expectedPurpose = 'selection' }) {
  const p = proposal
  requireValue(['selection', 'editorial_choice'].includes(expectedPurpose) && p?.subject?.purpose === expectedPurpose, 'NONCE_PURPOSE_INVALID', 409)
  requireValue(p && p.actor === actor && !p.used && now.getTime() < Date.parse(p.expiresAt) && input.confirmed === true && input.payloadSha === p.payloadSha && p.payloadSha === digest(p.subject) && p.subject.candidateId === candidate.id && p.subject.expectedRevision === candidate.revision && p.subject.packageSha === candidate.packageSha && p.subject.contentSha === candidate.contentSha && (p.subject.purpose === 'editorial_choice' || p.subject.gateReceiptSha === candidate.checks.receiptSha), 'SELECTION_NONCE_INVALID_OR_STALE', 409)
  p.used = true
  return { ...p.subject, actor, confirmedAt: now.toISOString(), nonceSha: sha(input.nonce), payloadSha: p.payloadSha, status: p.subject.purpose === 'editorial_choice' ? 'OWNER_FOCUS_CONFIRMED' : 'OWNER_SELECTED_NOT_SYNCED' }
}
export async function handleRequest({ root, request, trustedActor = null, now = () => new Date() }) {
  try {
    requireValue(request?.version === 1 && request.episode === 65 && typeof request.operation === 'string', 'FLOW_REQUEST_INVALID')
    if (request.operation === 'snapshot') return snapshot({ root })
    if (request.operation === 'card_artifact') {
      const { state } = load(root); const input = request.input ?? {}; const c = state.candidates[input.candidateId]
      requireValue(c && c.contentSha === input.contentSha, 'CARD_CANDIDATE_STALE', 409)
      requireValue(Object.hasOwn(PREVIEW_CARDS, input.cardId) && ['original', 'thumb'].includes(input.size), 'CARD_ARTIFACT_INVALID')
      const m = verifyCandidate(root, c); const preview = m.previews?.find(row => previewId(row) === input.cardId)
      requireValue(preview, 'CARD_ARTIFACT_NOT_AVAILABLE')
      const ref = input.size === 'original' ? preview.original : preview.thumb
      const b = bytes(root, `${preview.directory}/${input.size === 'original' ? 'original.png' : 'thumb.png'}`, ref, 6 * MiB)
      requireValue(b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'CARD_PNG_INVALID')
      return { ok: true, status: 200, mimeType: 'image/png', sha256: sha(b), dataBase64: b.toString('base64'), contentSha: c.contentSha }
    }
    return await locked(root, async () => {
      protectedEpisode(root)
      const { config, state } = load(root); const input = request.input ?? {}
      requireValue(trustedActor && trustedActor === request.actor, 'AUTHENTICATED_BRIDGE_REQUIRED', 503)
      const replayKey = `${trustedActor}:${input.idempotencyKey}`; const payloadSha = digest(request)
      if (state.replay[replayKey]) {
        requireValue(state.replay[replayKey].payloadSha === payloadSha, 'IDEMPOTENCY_CONFLICT', 409)
        if (['propose_selection', 'confirm_selection'].includes(request.operation)) { fence(state, input); eligible(root, state, config) }
        if (request.operation === 'run_checks' && state.replay[replayKey].result.checks?.status === 'PASS') requireValue(gateCurrent(root, fence(state, input), config), 'GATE_REPLAY_STALE', 409)
        if (['revise_draft', 'revise_metadata', 'confirm_editorial_choice', 'render_card'].includes(request.operation)) requireValue(state.candidates[input.candidateId]?.contentSha === state.replay[replayKey].result.subjectSha, 'REVISION_REPLAY_STALE', 409)
        if (request.operation === 'receive_app_candidate') requireValue(state.candidates.B?.contentSha === state.replay[replayKey].result.contentSha, 'APP_INTAKE_REPLAY_STALE', 409)

        return state.replay[replayKey].result
      }
      if (request.operation === 'receive_app_candidate') {
        requireNoRetirement(root, 'B')
        const prepared = appReceiveInput(config, input)
        const current = state.candidates.B
        const recovering = current?.contentSha === prepared.subjectSha && current.revision === input.revision
          && fs.existsSync(path.join(directory(root), 'app-intake/requests', `${payloadSha}.json`))
        requireValue(recovering || (input.revision === 0 ? !current && state.histories.B.length === 0
          : current?.revision === input.expectedRevision && current.contentSha === input.expectedContentSha && state.histories.B.length === 1), 'APP_INTAKE_CANDIDATE_STALE', 409)
        const received = receiveAppOriginals({ root, config, input, prepared, requestSha: payloadSha, actor: trustedActor })
        const registered = registerCandidate({ root, manifestPath: received.manifestPath, registrationOwner: { actor: trustedActor, requestSha: payloadSha } })
        requireValue(registered.subjectSha === prepared.subjectSha, 'APP_INTAKE_REGISTER_SUBJECT_DRIFT', 409)
        const latest = load(root).state
        latest.replay[replayKey] = { payloadSha, result: received.result }; save(root, latest)
        return received.result
      }
      const c = fence(state, input)
      let result
      if (request.operation === 'render_card') {
        requireValue(Object.hasOwn(PREVIEW_CARDS, input.cardId) && PREVIEW_CARDS[input.cardId].renderable, 'CARD_PRODUCER_NOT_CONNECTED_FOR_SERIES', 503)
        const manifest = verifyCandidate(root, c)
        const ids = [...new Set([...(manifest.previews ?? []).map(previewId), input.cardId])]
        // Every retained series needs a new real proof against this same parent.
        // Preflight sources before any renderer; never look in canonical for a missing frozen source.
        const allowed = ids.includes('sector-board') ? frozenFocus(root, c) : null
        const weeklyInputs = ids.includes('weekly-scorecard') ? frozenWeeklySource(root, true) : null
        prepareCandidateWorkspace({ root, arm: c.arm })
        const authorize = () => { protectedEpisode(root); verifyPackage(config); verifyCandidate(root, c) }
        const previews = []
        let blocked = null
        for (const id of ids) {
          const preview = id === 'weekly-scorecard'
            ? await renderCandidateWeeklyPreview({ root, workspace: config.gateRoots[c.arm], contentSha: c.contentSha, authorize, correctionSource: weeklyInputs.correction })
            : await renderCandidateSectorPreview({ root, workspace: config.gateRoots[c.arm], contentSha: c.contentSha, symbols: c.focus?.symbols ?? allowed.symbols, authorize })
          if (preview.status !== 'PREVIEW_UNREVIEWED') { blocked = preview; break }
          previews.push({ ...preview, inputSubjectSha: c.contentSha })
        }
        if (blocked) {
          c.checks = { status: 'NOT_RUN' }; state.selection = null; state.proposals = {}
          result = { ok: false, status: 422, error: blocked.reason, preview: blocked, recordingReady: false, publicationAllowed: false }
        } else {
          const next = candidateContext(root, state, c, { previews })
          next.cards = previews.map(preview => {
            const id = previewId(preview), contract = PREVIEW_CARDS[id]
            return { id, title: contract.title, series: contract.series, status: 'PREVIEW_UNREVIEWED', reason: '圖卡預覽；還沒通過正式檢查', renderable: contract.renderable, contentSha: next.contentSha }
          })
          result = { ok: true, status: 200, subjectSha: next.contentSha, cards: next.cards, recordingReady: false, publicationAllowed: false }
        }
        state.replay[replayKey] = { payloadSha, result }; save(root, state); return result
      }
      if (request.operation === 'propose_editorial_choice') {
        const allowed = frozenFocus(root, c)
        const before = c.focus?.symbols ?? allowed.symbols
        requireValue(canonical(input.beforeSymbols) === canonical(before), 'FOCUS_BEFORE_SYMBOLS_STALE', 409)
        requireValue(Array.isArray(input.afterSymbols) && input.afterSymbols.length > 0 && input.afterSymbols.length <= allowed.symbols.length && new Set(input.afterSymbols).size === input.afterSymbols.length && input.afterSymbols.every(x => allowed.symbols.includes(x)), 'FOCUS_SYMBOL_NOT_IN_FROZEN_ALLOWLIST')
        requireValue(['reason', 'ownerText'].every(k => typeof input[k] === 'string' && input[k].trim() && input[k].length <= 8000), 'FOCUS_OWNER_REASON_REQUIRED')
        const subject = { candidateId: c.id, expectedRevision: c.revision, contentSha: c.contentSha, packageSha: c.packageSha, purpose: 'editorial_choice', beforeSymbols: input.beforeSymbols, afterSymbols: input.afterSymbols, reason: input.reason, ownerText: input.ownerText }
        const nonce = crypto.randomBytes(24).toString('hex')
        const proposal = { nonce, payloadSha: digest(subject), subject, expiresAt: new Date(now().getTime() + 5 * 60 * 1000).toISOString() }
        state.proposals[nonce] = { ...proposal, actor: trustedActor, used: false }
        result = { ok: true, status: 200, proposal }; state.replay[replayKey] = { payloadSha, result }; save(root, state); return result
      }
      if (request.operation === 'confirm_editorial_choice') {
        const p = state.proposals[input.nonce]
        requireValue(p?.subject?.purpose === 'editorial_choice', 'FOCUS_NONCE_PURPOSE_INVALID', 409)
        const allowed = frozenFocus(root, c)
        const confirmed = consumeSelectionProposal({ proposal: p, input, candidate: c, actor: trustedActor, now: now(), expectedPurpose: 'editorial_choice' })
        requireValue(p.subject.afterSymbols.every(x => allowed.symbols.includes(x)), 'FOCUS_SYMBOL_NOT_IN_FROZEN_ALLOWLIST')
        const next = candidateContext(root, state, c, { focus: { symbols: p.subject.afterSymbols, sourceSha: allowed.sourceSha, decision: confirmed, purpose: 'OWNER_FOCUS_ORIGINAL_RANKS_UNCHANGED' }, previews: [] })
        result = { ok: true, status: 200, subjectSha: next.contentSha, candidate: next, recordingReady: false, publicationAllowed: false }
        state.replay[replayKey] = { payloadSha, result }; save(root, state); return result
      }
      if (['revise_draft', 'revise_metadata'].includes(request.operation)) {
        result = revisedCandidate(root, config, state, c, input, trustedActor)
        state.replay[replayKey] = { payloadSha, result }; save(root, state); return result
      }
      if (request.operation === 'run_checks') {
        prepareCandidateWorkspace({ root, arm: c.arm })
        result = await runCandidateChecks({ root, arm: c.arm, profile: input.profile })
        const current = load(root).state
        current.replay[replayKey] = { payloadSha, result }; save(root, current)
        return result
      }
      requireValue(['propose_selection', 'confirm_selection'].includes(request.operation), 'OPERATION_UNSUPPORTED', 503)
      requireValue(input.profile === 'recording', 'PROFILE_BACKEND_NOT_CONNECTED', 503)
      eligible(root, state, config)
      if (request.operation === 'propose_selection') {
        const subject = { candidateId: c.id, expectedRevision: c.revision, contentSha: c.contentSha, packageSha: c.packageSha, profile: input.profile, purpose: 'selection', gateReceiptSha: c.checks.receiptSha, peerSubjectSha: state.candidates[c.arm === 'A' ? 'B' : 'A'].contentSha }
        if (config.consumer?.autoAdopt === true) {
          consumerAuthorized(config, config.consumer.maintenanceReference)
          subject.adoptionPlanSha = adoptionInputSha(buildAdoptionPlan(root, config, c, digest(subject)).plan)
        }
        const nonce = crypto.randomBytes(24).toString('hex')
        const proposal = { nonce, payloadSha: digest(subject), subject, expiresAt: new Date(now().getTime() + 5 * 60 * 1000).toISOString() }
        state.proposals[nonce] = { ...proposal, actor: trustedActor, used: false }; result = { ok: true, status: 200, proposal }
      } else {
        const p = state.proposals[input.nonce]
        state.selection = consumeSelectionProposal({ proposal: p, input, candidate: c, actor: trustedActor, now: now() })
        result = { ok: true, status: 200, selection: state.selection, adoption: { status: 'NOT_ADOPTED', reason: 'CANONICAL_CONSUMER_NOT_CONFIGURED' }, recordingReady: false, publicationAllowed: false }
        // Persist the single-use owner confirmation before any guarded consumer mutation.
        save(root, state)
        if (config.consumer?.autoAdopt === true) {
          consumerAuthorized(config, config.consumer.maintenanceReference)
          const planned = buildAdoptionPlan(root, config, c, digest(state.selection))
          requireValue(p.subject.adoptionPlanSha === adoptionInputSha(planned.plan), 'ADOPTION_PROPOSED_PREIMAGE_DRIFT', 409)
          const authorize = () => {
            const live = load(root); eligible(root, live.state, live.config)
            requireValue(digest(live.state.selection) === planned.plan.selectionSha && c.contentSha === live.state.candidates[c.arm]?.contentSha, 'ADOPTION_OWNER_SELECTION_DRIFT', 409)
          }
          result.adoption = await adoptCandidateTransaction({ root, plan: planned.plan, expectedPlanSha: planned.planSha, authorize })
          result.ok = result.adoption.status === 'ADOPTED'; result.status = result.ok ? 200 : 422
        }
      }
      state.replay[replayKey] = { payloadSha, result }; save(root, state); return result
    }, request.operation === 'receive_app_candidate' && trustedActor && trustedActor === request.actor ? { channel: 'http', trustedActor, request } : null)
  } catch (e) { return { ok: false, status: e.status ?? 422, error: e.message, recordingReady: false, publicationAllowed: false } }
}
export function notionPlan({ root, target = 'selected' }) {
  const { config, state } = load(root); protectedEpisode(root)
  requireValue(['selected', 'candidates'].includes(target), 'NOTION_TARGET_INVALID')
  if (target === 'selected') { eligible(root, state, config); requireValue(state.selection && state.selection.contentSha === state.candidates[state.selection.candidateId]?.contentSha, 'OWNER_SELECTION_REQUIRED') }
  const list = target === 'selected' ? [state.candidates[state.selection.candidateId]] : Object.values(state.candidates)
  requireValue(list.length > 0, 'CANDIDATES_MISSING')
  requireValue(target !== 'candidates' || (config.writer?.candidateDatabaseId && config.writer.candidateDatabaseId.replaceAll('-', '') !== FORMAL_DB.replaceAll('-', '')), 'CANDIDATE_NOTION_DATABASE_NOT_CONFIGURED', 503)
  return { ok: true, status: 200, action: 'EXISTING_P3_SYNC_RECORDING_NOTION', applied: false, target, subjects: list.map(c => ({ arm: c.arm, subjectSha: c.contentSha, packageSha: c.packageSha })), writerConfigured: config.writer?.enabled === true, prerequisites: target === 'selected' ? ['EXISTING_CONTROLLED_CANONICAL_ADOPTION', 'REAL_ROOT_RECORDING_READY'] : ['OWNER_CANDIDATE_DATABASE'] }
}
// 僅供未來受控operator：必須明配writer、正式host與維護窗；目前不呼叫。
export async function syncNotion({ root, target, maintenanceReference, clientFactory, expectedSubjectSha = null }) {
  return locked(root, async () => {
    const { config, state } = load(root)
    if (expectedSubjectSha !== null) requireValue(target === 'selected' && /^[a-f0-9]{64}$/u.test(expectedSubjectSha) && state.selection?.contentSha === expectedSubjectSha, 'NOTION_SELECTED_SUBJECT_DRIFT', 409)
    const plan = notionPlan({ root, target })
    requireValue(config.writer?.enabled === true && config.writer.hostname === os.hostname() && typeof maintenanceReference === 'string' && maintenanceReference.trim(), 'NOTION_WRITER_NOT_AUTHORIZED', 503)
    const outcome = await withProductionLock(root, async () => {
      protectedEpisode(root); notionPlan({ root, target })
      if (target === 'selected') {
        if (config.consumer?.enabled === true) {
          const adopted = json(regular(directory(root), 'adoption-current.json'))
          requireValue(adopted.status === 'ADOPTED' && adopted.subjectSha === state.selection.contentSha && adopted.selectionSha === digest(state.selection), 'CANONICAL_ADOPTION_RECEIPT_REQUIRED')
        }
        const chosen = state.candidates[state.selection.candidateId]
        for (const [name, canonicalName] of [[FILES[0], 'draft.md'], [FILES[2], 'title-and-description.md']]) requireValue(bytes(root, `ep65/${canonicalName}`).equals(bytes(directory(root), `${chosen.relative}/${name}`)), 'FORMAL_CANONICAL_ADOPTION_REQUIRED')
        // sandbox PASS不能冒充正式root已採用；只讀重跑既有錄前gate，不自行升格B。
        const result = checkRecordingReady({ podcastDir: root, episodeArg: 'ep65' })
        write(path.join(directory(root), 'notion/formal-recording-gate.json'), { at: new Date().toISOString(), subjectSha: chosen.contentSha, maintenanceReference, result })
        requireValue(result.status === 'READY' && result.exitCode === 0, 'FORMAL_ROOT_RECORDING_GATE_BLOCKED')
      }
      const client = await clientFactory()
      try {
        const list = target === 'selected' ? [state.candidates[state.selection.candidateId]] : Object.values(state.candidates)
        const receipts = []
        for (const c of list) {
          const projection = recordingProjection(candidateText(root, c, FILES[0]), candidateText(root, c, FILES[2]))
          const databaseId = target === 'selected' ? FORMAL_DB : config.writer.candidateDatabaseId
          if (target === 'candidates') projection.title = `候選稿${c.arm}｜EP65 r${c.revision} 草稿｜${projection.title}`
          if (target === 'candidates') projection.sha256 = digest({ title: projection.title, blocks: projection.blocks })
          const receiptPath = path.join(directory(root), 'notion', target, `${c.arm}-${c.contentSha}.json`)
          // 既有writer的搜尋改為候選區exact title；正式頁沿原規則禁止覆寫。
          const scoped = target === 'selected' ? client : { call: async (method, args) => {
            const r = await client.call(method, args)
            if (method !== 'API_post_search') return r
            return { ...r, results: r.results.filter(p => Object.values(p.properties ?? {}).some(v => v.type === 'title' && v.title.map(x => x.plain_text ?? x.text?.content ?? '').join('') === projection.title)) }
          } }
          const result = await syncRecordingNotion({ client: scoped, episode: 'ep65', projection, databaseId, prior: fs.existsSync(receiptPath) ? json(receiptPath) : null, save: async value => write(receiptPath, { ...value, subject_sha256: c.contentSha, package_sha256: c.packageSha, package_proof: config.packageProof, scope: target === 'candidates' ? 'CANDIDATE_DRAFT_NOT_RECORDING_READY' : 'SELECTED_FORMAL_ROOT_GATE_AND_NOTION_READBACK', maintenance_reference: maintenanceReference }) })
          receipts.push({ arm: c.arm, subjectSha: c.contentSha, url: result.page_url, readbackAt: result.readback_at, readbackSha: result.readback_sha256 })
        }
        verifyPackage(config); for (const c of list) verifyCandidate(root, c); protectedEpisode(root)
        return { ...plan, applied: true, receipts }
      } finally { client.close() }
    })
    requireValue(!outcome.busy, 'PRODUCTION_LOCK_BUSY', 409); return outcome.value
  })
}

export async function main(argv) {
  const [command, ...rest] = argv; const opts = {}
  for (let i = 0; i < rest.length; i += 2) { requireValue(/^--[a-z-]+$/u.test(rest[i]) && rest[i + 1] && !Object.hasOwn(opts, rest[i]), 'ARGUMENTS_INVALID'); opts[rest[i]] = rest[i + 1] }
  const root = opts['--root']; requireValue(root && fs.existsSync(root), 'PODCAST_ROOT_REQUIRED')
  if (command === 'prearm') return armEp65Comparison({ root, ownerReference: opts['--owner-reference'], writerHostname: opts['--writer-hostname'] })
  if (command === 'prearm-status') return { ok: true, status: 200, intent: inspectEp65ComparisonIntent({ podcastDir: root, episode: 'ep65' }) }
  if (command === 'init') {
    const extra = opts['--operator-config'] ? json(opts['--operator-config']) : {}
    requireValue(Object.keys(extra).every(k => ['gateRoots', 'writer', 'consumer', 'appIntake'].includes(k)), 'OPERATOR_CONFIG_UNKNOWN_FIELD')
    return initializeFlow({ root, packageDirectory: opts['--package-directory'], expectedPackageSha: opts['--package-sha'], expectedSkillSha: opts['--skill-sha'], ...extra })
  }
  if (command === 'status') { if (!fs.existsSync(path.join(directory(root), 'config.json'))) return { ok: false, status: 422, episode: 65, candidates: [], gaps: ['FROZEN_PACKAGE_NOT_INITIALIZED', 'CANDIDATE_A_MISSING', 'CANDIDATE_B_MISSING'], recordingReady: false }; return snapshot({ root }) }
  if (command === 'register') return locked(root, () => registerCandidate({ root, manifestPath: opts['--candidate'] }), { channel: 'cli', command, opts })
  if (command === 'capture-author') return locked(root, () => captureAuthor({ root, revision: Number(opts['--revision'] ?? 0) }), { channel: 'cli', command, opts })
  if (command === 'prepare-workspace') return locked(root, () => prepareCandidateWorkspace({ root, arm: opts['--arm'] }))
  if (command === 'adoption-plan') return candidateAdoptionPlan({ root })
  if (command === 'adopt-selection') return adoptSelectedCandidate({ root, plan: json(opts['--plan']), expectedPlanSha: opts['--plan-sha'], maintenanceReference: opts['--maintenance-reference'] })
  if (command === 'rollback-adoption') { const { config } = load(root); consumerAuthorized(config, opts['--maintenance-reference']); return locked(root, async () => ({ ok: true, status: 200, ...await rollbackCandidateAdoption({ root, receiptDirectory: opts['--receipt-directory'], expectedReceiptSha: opts['--receipt-sha'] }) })) }
  if (command === 'gate') return locked(root, () => runCandidateChecks({ root, arm: opts['--arm'], profile: opts['--profile'] ?? 'recording' }))
  if (command === 'notion-plan') return notionPlan({ root, target: opts['--target'] ?? 'selected' })
  if (command === 'notion-sync') { const { openNotionClient } = await import('./lib/notion-stdio-client.mjs'); return syncNotion({ root, target: opts['--target'], maintenanceReference: opts['--maintenance-reference'], clientFactory: openNotionClient }) }
  throw Error('Usage: ep65-flow.mjs init|status|register|capture-author|gate|notion-plan|notion-sync --root PODCAST_ROOT ...')
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { const result = await main(process.argv.slice(2)); console.log(JSON.stringify(result)); if (!result.ok) process.exitCode = 2 }
  catch (error) { console.log(JSON.stringify({ ok: false, status: error.status ?? 422, error: error.message })); process.exitCode = 2 }
}
