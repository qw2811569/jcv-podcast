// Phone originals enter only the existing fixed app-intake CLI. No model, gate,
// adoption or remote writer is called here; the caller holds the flow writer lock.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const HASH = /^[a-f0-9]{64}$/u
const FIELDS = ['revision', 'expectedRevision', 'expectedContentSha', 'packageSha', 'idempotencyKey', 'appSessionUrl', 'visibleModel', 'exportedAt', 'draftBase64', 'titleBase64', 'selfReviewBase64']
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v
const raw = v => `${JSON.stringify(sort(v))}\n`
const need = (ok, code, status = 422) => { if (!ok) throw Object.assign(Error(code), { status }) }
function safePath(p) {
  need(typeof p === 'string' && path.isAbsolute(p) && !p.split(path.sep).includes('..'), 'APP_INTAKE_PATH_INVALID', 503)
  let current = path.parse(p).root
  for (const part of p.slice(current.length).split(path.sep)) {
    current = path.join(current, part)
    need(!fs.existsSync(current) || !fs.lstatSync(current).isSymbolicLink(), 'APP_INTAKE_SYMLINK_FORBIDDEN', 503)
  }
}
export function appIntakeCapability(config) {
  try {
    const settings = config.appIntake
    need(settings?.enabled === true && settings.hostname === os.hostname()
      && Object.keys(settings).every(k => ['enabled', 'hostname', 'skillZip'].includes(k)), 'APP_INTAKE_NOT_CONFIGURED', 503)
    safePath(settings.skillZip)
    const stat = fs.statSync(settings.skillZip)
    need(stat.isFile() && stat.size <= 16 * 1024 ** 2 && HASH.test(config.skillSha)
      && sha(fs.readFileSync(settings.skillZip)) === config.skillSha, 'APP_INTAKE_SKILL_PIN_UNAVAILABLE', 503)
    return { enabled: true, packageSha: config.packageSha }
  } catch (error) { return { enabled: false, packageSha: config.packageSha, reason: error.code === 'ENOENT' ? 'APP_INTAKE_SKILL_PIN_UNAVAILABLE' : error.message } }
}
export function appReceiveInput(config, input) {
  need(input && !Array.isArray(input) && Object.keys(input).length === FIELDS.length && FIELDS.every(k => Object.hasOwn(input, k)), 'APP_INTAKE_FIELDS_INVALID')
  need(input.packageSha === config.packageSha, 'APP_INTAKE_PACKAGE_STALE', 409)
  need(Number.isInteger(input.revision) && [0, 1].includes(input.revision), 'REVISION_LIMIT', 409)
  need(input.revision === 0 ? input.expectedRevision === null && input.expectedContentSha === null
    : input.expectedRevision === 0 && HASH.test(input.expectedContentSha), 'APP_INTAKE_CAS_INVALID', 409)
  need(typeof input.idempotencyKey === 'string' && /^[A-Za-z0-9_-]{1,120}$/u.test(input.idempotencyKey), 'IDEMPOTENCY_KEY_REQUIRED')
  need(typeof input.appSessionUrl === 'string' && /^https:\/\/claude\.ai\/chat\/[A-Za-z0-9-]{8,100}$/u.test(input.appSessionUrl), 'APP_PROVENANCE_REQUIRED')
  need(typeof input.visibleModel === 'string' && input.visibleModel.trim() && input.visibleModel.length <= 200 && !input.visibleModel.includes('\0'), 'APP_PROVENANCE_REQUIRED')
  need(typeof input.exportedAt === 'string' && input.exportedAt.length <= 80
    && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,6})?)?(?:Z|[+-]\d\d:\d\d)$/u.test(input.exportedAt)
    && Number.isFinite(Date.parse(input.exportedAt)) && Date.parse(input.exportedAt) <= Date.now(), 'SUBMISSION_TIME_INVALID')
  const contents = {}
  for (const [key, name, limit, characters] of [['draftBase64', 'broadcast-script.md', 512 * 1024, Infinity], ['titleBase64', 'title-and-description.md', 4000, 1000], ['selfReviewBase64', 'candidate-review.md', 32000, 8000]]) {
    const encoded = input[key]
    need(typeof encoded === 'string' && encoded.length <= 4 * Math.ceil(limit / 3), 'APP_ORIGINAL_TOO_LARGE', 413)
    need(encoded.length > 0 && encoded.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/u.test(encoded), 'APP_ORIGINAL_BASE64_INVALID')
    const value = Buffer.from(encoded, 'base64'); const text = value.toString('utf8')
    need(value.length <= limit, 'APP_ORIGINAL_TOO_LARGE', 413)
    need(value.toString('base64') === encoded && Buffer.from(text).equals(value) && !value.includes(0) && text.trim() && text.length <= characters, 'APP_ORIGINAL_UTF8_OR_TEXT_INVALID')
    contents[name] = value
  }
  const files = Object.entries(contents).map(([name, value]) => ({ path: name, bytes: value.length, sha256: sha(value) })).sort((a, b) => a.path < b.path ? -1 : 1)
  const identity = { episode: 'ep65', candidate: 'B', revision: input.revision, package_sha256: config.packageSha, skill_zip_sha256: config.skillSha,
    parent_subject_sha256: input.expectedContentSha, files }
  return { contents, files, subjectSha: sha(raw(identity)), identity }
}
function immutable(p, value) {
  safePath(p)
  if (fs.existsSync(p)) { need(fs.statSync(p).isFile() && fs.readFileSync(p).equals(Buffer.from(value)), 'APP_INTAKE_ORIGINAL_DRIFT', 409); return }
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 })
  const fd = fs.openSync(p, 'wx', 0o600)
  try { fs.writeFileSync(fd, value); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
}
function cli(args) {
  const result = spawnSync('python3', [path.join(HERE, 'ep65-app-intake.py'), ...args], { shell: false, encoding: 'utf8', timeout: 60000, maxBuffer: 1024 ** 2, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  need(!result.error && !result.signal, 'APP_INTAKE_CLI_UNAVAILABLE', 503)
  if (result.status !== 0) {
    // argparse exits with its stable validator code on stderr. Do not return
    // arbitrary stderr, local paths or transport configuration to the phone.
    const code = /^([A-Z][A-Z0-9_]+)(?::[^\r\n]*)?$/u.exec(result.stderr.trim())?.[1]
    throw Object.assign(Error(`APP_INTAKE_REJECTED:${code ?? 'CLI_FAILED'}`), { status: code?.startsWith('LINEAGE_') ? 409 : 422 })
  }
  let value
  try { value = JSON.parse(result.stdout) } catch { throw Object.assign(Error('APP_INTAKE_CLI_RESPONSE_INVALID'), { status: 503 }) }
  return value
}
export function receiveAppOriginals({ root, config, input, prepared, requestSha, actor }) {
  root = fs.realpathSync(root)
  const capability = appIntakeCapability(config)
  need(capability.enabled, capability.reason, 503)
  need(HASH.test(requestSha), 'APP_INTAKE_REQUEST_SHA_INVALID')
  const base = path.join(root, 'data/ep65-flow/app-intake'); safePath(base)
  const submission = path.join(base, 'submissions', requestSha)
  const received = path.join(base, 'received')
  const args = ['--package-dir', config.packageDirectory, '--package-sha', config.packageSha, '--skill-zip', config.appIntake.skillZip, '--skill-sha', config.skillSha, '--submission-dir', submission, '--validator-root', path.resolve(HERE, '..')]
  // Intent and originals are immutable and content addressed. A retry keeps the
  // prepared submission and the existing intake lineage; it never clears budget.
  immutable(path.join(base, 'requests', `${requestSha}.json`), raw({ schema: 'ep65-phone-app-originals/1', actor, requestSha, revision: input.revision, packageSha: config.packageSha, files: prepared.files }))
  for (const [name, value] of Object.entries(prepared.contents)) immutable(path.join(submission, name), value)
  const metadata = path.join(submission, 'submission.json')
  const expected = { ...prepared.identity, schema: 'jcv-ep65-app-submission/1', author_platform: 'Claude app', app_session_url: input.appSessionUrl, visible_model: input.visibleModel, exported_at: input.exportedAt }
  if (fs.existsSync(metadata)) {
    safePath(metadata)
    need(raw(JSON.parse(fs.readFileSync(metadata))) === raw(expected), 'APP_INTAKE_SUBMISSION_DRIFT', 409)
  } else {
    cli(['prepare', ...args, '--revision', String(input.revision), '--app-session-url', input.appSessionUrl, '--visible-model', input.visibleModel, '--exported-at', input.exportedAt,
      ...(input.revision === 1 ? ['--parent-subject-sha', input.expectedContentSha] : [])])
  }
  const receipt = cli(['receive', ...args, '--output-root', received])
  const manifestPath = path.join(received, `r${input.revision}`, 'manifest.json'); safePath(manifestPath)
  const manifest = JSON.parse(fs.readFileSync(manifestPath))
  need(receipt.directory === path.dirname(manifestPath) && manifest.subject_sha256 === prepared.subjectSha
    && receipt.subject_sha256 === prepared.subjectSha && manifest.status === 'RECEIVED_UNREVIEWED'
    && raw(manifest.files) === raw(prepared.files) && manifest.package_sha256 === config.packageSha
    && manifest.skill_zip_sha256 === config.skillSha, 'APP_INTAKE_RECEIPT_INVALID')
  return { manifestPath, result: { ok: true, status: 200, candidateId: 'B', revision: input.revision, contentSha: prepared.subjectSha, packageSha: config.packageSha,
    files: Object.fromEntries(prepared.files.map(f => [f.path, { bytes: f.bytes, sha256: f.sha256 }])),
    receipt: { status: 'RECEIVED_UNREVIEWED', subjectSha: prepared.subjectSha, submissionSha: manifest.submission_sha256,
      provenance: 'CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED', appSessionUrl: manifest.provenance.app_session_url },
    recordingReady: false, publicationAllowed: false } }
}
