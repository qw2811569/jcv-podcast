#!/usr/bin/env node
// EP65 候選控制面。只寫自己的 data/ep65-flow；不啟動 author、不改 canonical。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { recordingProjection, syncRecordingNotion } from './lib/notion-recording-delivery.mjs'
import { withProductionLock } from './lib/production-lock.mjs'
import { inspectCoworkHandoff } from './run-cowork-handoff.mjs'
import { checkRecordingReady } from './check-recording-ready.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const MiB = 1024 ** 2
const LIMITS = Object.freeze({ fileBytes: 16 * MiB, manifestBytes: 4 * MiB, sourceFiles: 256, sourceBytes: 128 * MiB, sandboxBytes: 512 * MiB, checkerBytes: 128 * MiB, treeFiles: 4096, treeEntries: 8192, treeDepth: 32 })
const HASH = /^[a-f0-9]{64}$/u
const FILES = ['broadcast-script.md', 'candidate-review.md', 'title-and-description.md']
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
function write(p, value) {
  safeDirectory(path.dirname(p)); fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 })
  const temp = `${p}.${process.pid}.${crypto.randomBytes(5).toString('hex')}.tmp`
  fs.writeFileSync(temp, typeof value === 'string' || Buffer.isBuffer(value) ? value : canonical(value), { mode: 0o600, flag: 'wx' })
  fs.renameSync(temp, p)
}
async function locked(root, fn) {
  const base = directory(root); safeDirectory(base); fs.mkdirSync(base, { recursive: true, mode: 0o700 })
  const lock = path.join(base, '.writer')
  try { fs.mkdirSync(lock) } catch (e) { if (e.code === 'EEXIST') throw Object.assign(Error('FLOW_BUSY_NO_LOCK_STEAL'), { status: 409 }); throw e }
  try { return await fn() } finally { fs.rmdirSync(lock) }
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
export function initializeFlow({ root, packageDirectory, expectedPackageSha, expectedSkillSha, gateRoots = {}, writer = null }) {
  root = fs.realpathSync(root); safeDirectory(root); safeDirectory(packageDirectory)
  requireValue(HASH.test(expectedPackageSha) && HASH.test(expectedSkillSha), 'PACKAGE_AND_SKILL_SHA_REQUIRED')
  const config = { schema: 'ep65-flow/1', root, packageDirectory: fs.realpathSync(packageDirectory), packageSha: expectedPackageSha, skillSha: expectedSkillSha, gateRoots, writer }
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
  return digest(Object.fromEntries(['episode', 'candidate', 'revision', 'package_sha256', 'skill_zip_sha256', 'parent_subject_sha256', 'files'].map(k => [k, m[k]])))
}
function verifyCandidate(root, c) {
  const m = json(regular(directory(root), `${c.relative}/manifest.json`))
  requireValue(candidateSubject(m) === c.contentSha && m.subject_sha256 === c.contentSha, 'CANDIDATE_SUBJECT_CHANGED')
  for (const f of m.files) bytes(directory(root), `${c.relative}/${f.path}`, f)
  if (m.candidate === 'B') requireValue(sha(bytes(directory(root), `${c.relative}/submission.json`)) === m.submission_sha256, 'APP_SUBMISSION_ORIGINAL_CHANGED')
  return m
}
function candidateText(root, c, name) { return bytes(directory(root), `${c.relative}/${name}`).toString('utf8') }
function register(root, manifestPath, { author = false } = {}) {
  protectedEpisode(root)
  const { config, state } = load(root)
  const source = path.dirname(path.resolve(manifestPath)); safeDirectory(source)
  const raw = bytes(source, path.basename(manifestPath)); const m = JSON.parse(raw)
  requireValue(m.episode === 'ep65' && ['A', 'B'].includes(m.candidate), 'CANDIDATE_EPISODE_OR_ARM_INVALID')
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
  for (const [f, b] of contents) write(path.join(directory(root), relative, f.path), b)
  if (submission) write(path.join(directory(root), relative, 'submission.json'), submission)
  write(path.join(directory(root), relative, 'manifest.json'), raw)
  const projection = recordingProjection(contents.find(([f]) => f.path === FILES[0])[1].toString(), contents.find(([f]) => f.path === FILES[2])[1].toString())
  requireValue(projection.episode === 'ep65', 'CANDIDATE_TITLE_EPISODE_MISMATCH')
  state.candidates[m.candidate] = { id: m.candidate, arm: m.candidate, revision: m.revision, contentSha: subject, packageSha: config.packageSha, title: projection.title, relative, provenance: m.provenance, checks: { status: 'NOT_RUN' } }
  history.push(subject); state.selection = null; state.proposals = {}
  save(root, state)
  return { ok: true, status: 200, subjectSha: subject, candidate: state.candidates[m.candidate] }
}
// Operator CLI registration is synchronous; HTTP adapter and other mutators hold .writer.
export function registerCandidate({ root, manifestPath }) { return register(root, manifestPath) }
export function captureAuthor({ root, revision = 0 }) {
  protectedEpisode(root)
  const { config, state } = load(root)
  const author = json(regular(root, 'data/author-jobs/ep65/latest.json'))
  requireValue(author.schema_version === 'podcast-author/v1' && author.episode === 'ep65' && author.status === 'SELF_REVIEWED_DRAFT', 'AUTHOR_NOT_SELF_REVIEWED')
  requireValue(inspectCoworkHandoff({ podcastDir: root, episodeArg: 'ep65' }).state === 'SELF_REVIEWED_DRAFT', 'AUTHOR_CURRENT_STAGED_CHECK_NOT_READY')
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
  const output = path.join(directory(root), 'author-capture', `r${revision}`)
  const m = { schema: 'ep65-flow-author/1', episode: 'ep65', candidate: 'A', revision, package_sha256: config.packageSha, skill_zip_sha256: config.skillSha, parent_subject_sha256: state.candidates.A?.contentSha ?? null, files, provenance: { platform: 'NORMAL_AUTHOR_LANE', author_state_sha256: sha(bytes(root, 'data/author-jobs/ep65/latest.json')) } }
  m.subject_sha256 = candidateSubject(m)
  for (const f of files) write(path.join(output, f.path), bytes(root, staged[f.path]))
  requireValue(sha(bytes(root, 'data/author-jobs/ep65/latest.json')) === m.provenance.author_state_sha256 && files.every(f => sha(bytes(root, staged[f.path])) === f.sha256), 'AUTHOR_CAPTURE_CHANGED')
  write(path.join(output, 'manifest.json'), m)
  return register(root, path.join(output, 'manifest.json'), { author: true })
}
export function snapshot({ root }) {
  const { config, state } = load(root)
  const candidates = Object.values(state.candidates).map(c => ({ ...c, checks: { ...c.checks, ...(c.checks.status === 'PASS' && !gateCurrent(root, c, config) ? { status: 'STALE' } : {}) }, draft: candidateText(root, c, FILES[0]) }))
  return { ok: true, status: 200, episode: 65, environment: 'candidate', recordingReady: false, candidates, selection: state.selection,
    gaps: ['A', 'B'].filter(arm => !state.candidates[arm]).map(arm => `CANDIDATE_${arm}_MISSING`), publicationAllowed: false }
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
function gateCurrent(root, c, config) {
  const g = c.checks
  if (g.status !== 'PASS' || g.subjectSha !== c.contentSha || g.packageSha !== config.packageSha) return false
  try {
    const receipt = json(regular(directory(root), g.receipt))
    return digest(receipt) === g.receiptSha && receipt.status === 'PASS' && receipt.subjectSha === c.contentSha
      && receipt.sandboxSha === treeDigest(config.gateRoots[c.arm]) && receipt.checkerTreeSha === treeDigest(HERE, true)
      && receipt.runs.every(r => sha(bytes(directory(root), r.log)) === r.logSha && r.exit === 0)
  } catch { return false }
}
export async function runCandidateChecks({ root, arm, profile = 'recording' }) {
  protectedEpisode(root)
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
export function consumeSelectionProposal({ proposal, input, candidate, actor, now }) {
  const p = proposal
  requireValue(p && p.actor === actor && !p.used && now.getTime() < Date.parse(p.expiresAt) && input.confirmed === true && input.payloadSha === p.payloadSha && p.payloadSha === digest(p.subject) && p.subject.candidateId === candidate.id && p.subject.expectedRevision === candidate.revision && p.subject.packageSha === candidate.packageSha && p.subject.contentSha === candidate.contentSha && p.subject.gateReceiptSha === candidate.checks.receiptSha, 'SELECTION_NONCE_INVALID_OR_STALE', 409)
  p.used = true
  return { ...p.subject, actor, confirmedAt: now.toISOString(), nonceSha: sha(input.nonce), payloadSha: p.payloadSha, status: 'OWNER_SELECTED_NOT_SYNCED' }
}
export async function handleRequest({ root, request, trustedActor = null, now = () => new Date() }) {
  try {
    requireValue(request?.version === 1 && request.episode === 65 && typeof request.operation === 'string', 'FLOW_REQUEST_INVALID')
    if (request.operation === 'snapshot') return snapshot({ root })
    return await locked(root, async () => {
      protectedEpisode(root)
      const { config, state } = load(root); const input = request.input ?? {}
      if (['render_card', 'propose_editorial_choice', 'confirm_editorial_choice'].includes(request.operation)) throw Object.assign(Error('BACKEND_NOT_CONNECTED_NO_CANONICAL_WRITE'), { status: 503 })
      requireValue(trustedActor && trustedActor === request.actor, 'AUTHENTICATED_BRIDGE_REQUIRED', 503)
      const c = fence(state, input)
      if (['propose_selection', 'confirm_selection'].includes(request.operation)) eligible(root, state, config)
      const replayKey = `${trustedActor}:${input.idempotencyKey}`; const payloadSha = digest(request)
      if (state.replay[replayKey]) {
        requireValue(state.replay[replayKey].payloadSha === payloadSha, 'IDEMPOTENCY_CONFLICT', 409)
        if (request.operation === 'run_checks' && state.replay[replayKey].result.checks?.status === 'PASS') requireValue(gateCurrent(root, c, config), 'GATE_REPLAY_STALE', 409)
        return state.replay[replayKey].result
      }
      let result
      if (request.operation === 'run_checks') {
        result = await runCandidateChecks({ root, arm: c.arm, profile: input.profile })
        const current = load(root).state
        current.replay[replayKey] = { payloadSha, result }; save(root, current)
        return result
      }
      if (request.operation === 'revise_metadata') throw Object.assign(Error('AUTHOR_REVISION_INTAKE_REQUIRED_NO_UNREVIEWED_TITLE_PATCH'), { status: 503 })
      requireValue(['propose_selection', 'confirm_selection'].includes(request.operation), 'OPERATION_UNSUPPORTED', 503)
      requireValue(input.profile === 'recording', 'PROFILE_BACKEND_NOT_CONNECTED', 503)
      eligible(root, state, config)
      if (request.operation === 'propose_selection') {
        const subject = { candidateId: c.id, expectedRevision: c.revision, contentSha: c.contentSha, packageSha: c.packageSha, profile: input.profile, purpose: 'selection', gateReceiptSha: c.checks.receiptSha, peerSubjectSha: state.candidates[c.arm === 'A' ? 'B' : 'A'].contentSha }
        const nonce = crypto.randomBytes(24).toString('hex')
        const proposal = { nonce, payloadSha: digest(subject), subject, expiresAt: new Date(now().getTime() + 5 * 60 * 1000).toISOString() }
        state.proposals[nonce] = { ...proposal, actor: trustedActor, used: false }; result = { ok: true, status: 200, proposal }
      } else {
        const p = state.proposals[input.nonce]
        state.selection = consumeSelectionProposal({ proposal: p, input, candidate: c, actor: trustedActor, now: now() })
        result = { ok: true, status: 200, selection: state.selection, recordingReady: false, publicationAllowed: false }
      }
      state.replay[replayKey] = { payloadSha, result }; save(root, state); return result
    })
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
export async function syncNotion({ root, target, maintenanceReference, clientFactory }) {
  return locked(root, async () => {
    const plan = notionPlan({ root, target }); const { config, state } = load(root)
    requireValue(config.writer?.enabled === true && config.writer.hostname === os.hostname() && typeof maintenanceReference === 'string' && maintenanceReference.trim(), 'NOTION_WRITER_NOT_AUTHORIZED', 503)
    const outcome = await withProductionLock(root, async () => {
      protectedEpisode(root); notionPlan({ root, target })
      if (target === 'selected') {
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
  if (command === 'init') {
    const extra = opts['--operator-config'] ? json(opts['--operator-config']) : {}
    requireValue(Object.keys(extra).every(k => ['gateRoots', 'writer'].includes(k)), 'OPERATOR_CONFIG_UNKNOWN_FIELD')
    return initializeFlow({ root, packageDirectory: opts['--package-directory'], expectedPackageSha: opts['--package-sha'], expectedSkillSha: opts['--skill-sha'], ...extra })
  }
  if (command === 'status') { if (!fs.existsSync(path.join(directory(root), 'config.json'))) return { ok: false, status: 422, episode: 65, candidates: [], gaps: ['FROZEN_PACKAGE_NOT_INITIALIZED', 'CANDIDATE_A_MISSING', 'CANDIDATE_B_MISSING'], recordingReady: false }; return snapshot({ root }) }
  if (command === 'register') return locked(root, () => registerCandidate({ root, manifestPath: opts['--candidate'] }))
  if (command === 'capture-author') return locked(root, () => captureAuthor({ root, revision: Number(opts['--revision'] ?? 0) }))
  if (command === 'gate') return locked(root, () => runCandidateChecks({ root, arm: opts['--arm'], profile: opts['--profile'] ?? 'recording' }))
  if (command === 'notion-plan') return notionPlan({ root, target: opts['--target'] ?? 'selected' })
  if (command === 'notion-sync') { const { openNotionClient } = await import('./lib/notion-stdio-client.mjs'); return syncNotion({ root, target: opts['--target'], maintenanceReference: opts['--maintenance-reference'], clientFactory: openNotionClient }) }
  throw Error('Usage: ep65-flow.mjs init|status|register|capture-author|gate|notion-plan|notion-sync --root PODCAST_ROOT ...')
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { const result = await main(process.argv.slice(2)); console.log(JSON.stringify(result)); if (!result.ok) process.exitCode = 2 }
  catch (error) { console.log(JSON.stringify({ ok: false, status: error.status ?? 422, error: error.message })); process.exitCode = 2 }
}
