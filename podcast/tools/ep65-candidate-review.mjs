// Trusted normal delivery tick producer. No HTTP/CLI model dispatch or remote writer port.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { validateCoworkSelfReview } from './lib/cowork-editorial-review.mjs'
import { SUPPORT } from './lib/delivery-proposal-files.mjs'
import { processGroupAlive } from './run-podcast-card-job.mjs'
import { sha, safeFile, deliveryInputs, digest } from './lib/delivery-evidence-read.mjs'
const HERE = import.meta.dirname
const EP = 'ep65'
const FIELDS = ['arm', 'ownerRoot', 'packageSha', 'subjectSha']
const HASH = /^[a-f0-9]{64}$/u
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'))
const need = (ok, why) => { if (!ok) throw Error(`CANDIDATE_REVIEW_${why}`) }
const base = ownerRoot => path.join(ownerRoot, 'data/ep65-flow')
function physical(p) {
  need(typeof p === 'string' && path.isAbsolute(p) && path.resolve(p) === p, 'PHYSICAL_ROOT_REQUIRED')
  let current = path.parse(p).root
  for (const part of p.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part)
    need(!fs.lstatSync(current).isSymbolicLink(), 'SYMLINK')
  }
  need(fs.realpathSync(p) === p, 'PHYSICAL_ROOT_REQUIRED')
  return p
}
function regular(root, rel) {
  const file = safeFile(root, rel), stat = fs.lstatSync(file)
  need(stat.isFile() && stat.nlink === 1 && stat.size <= 16 * 1024 ** 2, 'REGULAR_FILE_REQUIRED')
  return file
}
function ensureTree(root) {
  let count = 0, bytes = 0
  function walk(dir, depth) {
    need(depth <= 32, 'TREE_DEPTH')
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      need(++count <= 8192 && !e.isSymbolicLink(), 'TREE_UNSAFE')
      const p = path.join(dir, e.name), stat = fs.lstatSync(p)
      if (e.isDirectory()) walk(p, depth + 1)
      else { need(stat.isFile() && stat.nlink === 1, 'TREE_UNSAFE'); bytes += stat.size; need(bytes <= 512 * 1024 ** 2, 'TREE_SIZE') }
    }
  }
  walk(root, 0)
}
export async function validateCandidateReview({ podcastDir, candidateReview }) {
  need(candidateReview && JSON.stringify(Object.keys(candidateReview).sort()) === JSON.stringify(FIELDS), 'CONTEXT_INVALID')
  const { ownerRoot, arm, subjectSha, packageSha } = candidateReview
  need(['A', 'B'].includes(arm) && HASH.test(subjectSha) && HASH.test(packageSha), 'CONTEXT_INVALID')
  physical(ownerRoot); physical(podcastDir)
  for (const marker of ['ep65/recording-binding.json', 'ep65/cowork/recording-completed.json', 'ep65/cowork/.session-lock', 'ep65/cowork/author-transaction.json']) {
    need(!fs.existsSync(safeFile(ownerRoot, marker)), 'OWNER_RECORDED_OR_BUSY')
  }
  const sandbox = path.join(base(ownerRoot), 'sandboxes', arm)
  need(podcastDir === sandbox, 'SANDBOX_EXACT_REQUIRED')
  ensureTree(sandbox)
  installRuntime(sandbox, false)
  const flow = await import('./ep65-flow.mjs')
  const status = flow.snapshot({ root: ownerRoot }) // Original package proof and candidate verifier, never external PASS JSON.
  const candidate = status.candidates.find(c => c.arm === arm)
  need(candidate?.contentSha === subjectSha && candidate.packageSha === packageSha, 'CURRENT_SUBJECT_DRIFT')
  const config = read(regular(base(ownerRoot), 'config.json'))
  need(config.gateRoots[arm] === sandbox && config.packageSha === packageSha, 'CONFIG_DRIFT')
  const prepared = read(regular(base(ownerRoot), `workspaces/${arm}.json`))
  need(prepared.workspace === sandbox && prepared.subjectSha === subjectSha && prepared.packageSha === packageSha, 'WORKSPACE_NOT_CURRENT')
  const manifest = read(regular(config.packageDirectory, 'manifest.json'))
  const registry = manifest.files.find(f => f.path === 'episode-registry.json')
  need(registry && sha(fs.readFileSync(regular(ownerRoot, 'episode-registry.json'))) === registry.sha256, 'OWNER_REGISTRY_DRIFT')
  for (const f of manifest.files) {
    const raw = fs.readFileSync(regular(sandbox, f.path))
    need(raw.length === f.bytes && sha(raw) === f.sha256, `SOURCE_DRIFT:${f.path}`)
  }
  const cm = read(regular(base(ownerRoot), `${candidate.relative}/manifest.json`))
  need(cm.episode === EP && cm.candidate === arm, 'EPISODE_INVALID')
  for (const [name, target] of [['broadcast-script.md', 'staged/broadcast-script.md'], ['title-and-description.md', 'staged/title-and-description.md']]) {
    const original = fs.readFileSync(regular(base(ownerRoot), `${candidate.relative}/${name}`))
    need(original.equals(fs.readFileSync(regular(sandbox, `${EP}/cowork/${target}`))), 'MANUSCRIPT_DRIFT')
  }
  const originalReview = fs.readFileSync(regular(base(ownerRoot), `${candidate.relative}/candidate-review.md`), 'utf8')
  const currentReview = fs.readFileSync(regular(sandbox, `${EP}/cowork/review.md`), 'utf8')
  // Delivery may append quoted feedback, but may never replace the supplied self-review.
  need(currentReview.startsWith(originalReview) || (arm === 'B' && currentReview.startsWith(`\`\`\`cowork-self-review\n${originalReview}\n\`\`\``)), 'SELF_REVIEW_ORIGINAL_DRIFT')
  return { ...candidateReview, sandbox, candidate, originalReview }
}
function atomicReviewWrite(file, bytes) {
  const temp = `${file}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`
  fs.writeFileSync(temp, bytes, { mode: 0o600, flag: 'wx' })
  const fd = fs.openSync(temp, 'r')
  try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  fs.renameSync(temp, file)
  const dir = fs.openSync(path.dirname(file), 'r')
  try { fs.fsyncSync(dir) } finally { fs.closeSync(dir) }
}
export function inspectCandidateSelfReview({ root, context, now }) {
  const sources = Object.fromEntries([['research', 'research-pack.md'], ['script', 'broadcast-script.md'], ['title', 'title-and-description.md']].map(([k, p]) => [k, fs.readFileSync(regular(root, `${EP}/cowork/staged/${p}`), 'utf8')]))
  const raw = context.originalReview
  // An app may supply exact canonical JSON without the legacy Markdown fence.
  // Fencing is transport only: no answers, times, source hashes or signatures are manufactured.
  let reviewText = raw
  if (context.arm === 'B' && !raw.includes('```cowork-self-review')) {
    try { const value = JSON.parse(raw); need(value?.schema_version === 'cowork-self-review/1', 'SELF_REVIEW_SCHEMA_REQUIRED') }
    catch { return { state: 'CANDIDATE_SELF_REVIEW_BLOCKED', errors: ['app 原件須含完整 cowork-self-review/1 JSON／fence；請 app／本人以 r1 補齊，Code 不代簽。'] } }
    reviewText = `\`\`\`cowork-self-review\n${raw}\n\`\`\``
  }
  const checked = validateCoworkSelfReview({ reviewText, episode: EP, sources, now })
  if (!checked.ok) return { state: 'CANDIDATE_SELF_REVIEW_BLOCKED', errors: checked.errors }
  const file = regular(root, `${EP}/cowork/review.md`), current = fs.readFileSync(file, 'utf8')
  if (!current.startsWith(reviewText)) {
    need(current === raw, 'SELF_REVIEW_OWNER_EDIT_PRESERVED')
    // Commit the exact transport-only transformation before touching review.md.
    // A crash on either side of the write is recoverable without trusting a new hash.
    const intent = { schema: 'ep65-self-review-intent/1', ownerRoot: context.ownerRoot,
      arm: context.arm, subjectSha: context.subjectSha, packageSha: context.packageSha,
      candidateRelative: context.candidate.relative, originalSha: sha(raw), fencedSha: sha(reviewText) }
    const journal = safeFile(base(context.ownerRoot), `review-producers/${context.arm}-self-review.json`)
    const bytes = JSON.stringify(intent)
    fs.mkdirSync(path.dirname(journal), { recursive: true })
    if (fs.existsSync(journal)) need(fs.readFileSync(regular(base(context.ownerRoot), `review-producers/${context.arm}-self-review.json`), 'utf8') === bytes, 'SELF_REVIEW_INTENT_DRIFT')
    else {
      const temp = `${journal}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`, fd = fs.openSync(temp, 'wx', 0o600)
      try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
      fs.renameSync(temp, journal)
      const dir = fs.openSync(path.dirname(journal), 'r')
      try { fs.fsyncSync(dir) } finally { fs.closeSync(dir) }
    }
    atomicReviewWrite(file, reviewText)
  }
  const currentChecked = validateCoworkSelfReview({ reviewText: fs.readFileSync(file, 'utf8'), episode: EP, sources, now })
  if (!currentChecked.ok) return { state: 'CANDIDATE_SELF_REVIEW_BLOCKED', errors: currentChecked.errors }
  return { state: 'CANDIDATE_SELF_REVIEW_SUPPLIED', source: context.arm === 'B' ? 'VERIFIED_IMPORT_BYTES_PLATFORM_DECLARED_SELF_REVIEW_NOT_LOCAL_AUTHOR_SIGNATURE' : 'NORMAL_AUTHOR_CAPTURE_ORIGINAL' }
}
function installRuntime(sandbox, install = true) {
  // Original CLI --subject and all checker children resolve from sandbox/tools.
  // Materialize the exact existing runtime, never symlink it to the owner checkout.
  const values = []
  function walk(dir, rel = '') {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      need(!e.isSymbolicLink(), 'RUNTIME_SYMLINK')
      const next = path.join(rel, e.name)
      if (e.isDirectory()) { if (!['__pycache__', 'node_modules'].includes(e.name)) walk(path.join(dir, e.name), next) }
      else if (/\.(?:mjs|js|json|py|sh)$/u.test(e.name) && !/\.test\.|-fixture\./u.test(e.name)) values.push([`tools/${next}`, fs.readFileSync(path.join(dir, e.name))])
    }
  }
  walk(HERE)
  need(values.length <= 2048 && values.reduce((n, [, b]) => n + b.length, 0) <= 64 * 1024 ** 2, 'RUNTIME_SIZE')
  for (const [rel, bytes] of values) {
    const file = safeFile(sandbox, rel)
    need(install || fs.existsSync(file), `RUNTIME_MISSING:${rel}`)
    if (fs.existsSync(file)) need(fs.readFileSync(regular(sandbox, rel)).equals(bytes), `RUNTIME_DRIFT:${rel}`)
  }
  if (!install) return
  for (const [rel, bytes] of values) { const file = safeFile(sandbox, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); if (!fs.existsSync(file)) fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 }) }
}
function rememberProjection(ownerRoot, sandbox, context, review) {
  const receipt = { schema: 'ep65-candidate-review-projection/1', ...context,
    originalReview: { path: `${context.candidateRelative}/candidate-review.md`, sha256: sha(fs.readFileSync(regular(base(ownerRoot), `${context.candidateRelative}/candidate-review.md`))) },
    reviewProjectionSha: sha(fs.readFileSync(regular(sandbox, 'ep65/cowork/review.md'))), generatedSupport: [] }
  for (const name of SUPPORT) {
    const item = review.accepted?.proposal?.[name]
    const relative = `ep65/${name}`
    if (item?.before === null && fs.existsSync(safeFile(sandbox, relative)) && sha(fs.readFileSync(regular(sandbox, relative))) === item.after) receipt.generatedSupport.push({ path: relative, sha256: item.after })
  }
  const file = safeFile(base(ownerRoot), `review-producers/${context.arm}.json`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`; fs.writeFileSync(temp, JSON.stringify(receipt), { mode: 0o600 }); fs.renameSync(temp, file)
}
// Delivery persists these states only after adoptDelivery has checked/written the full set.
const adoptionRecorded = review => review?.accepted && ['CHECKING_RECORDING', 'RECORDING_REPAIR_REQUIRED', 'CANDIDATE_REVIEWED'].includes(review.status)
export async function runEp65CandidateReviewTick({ ownerRoot, workspaceRoot, now, deliveryOptions = {} }) {
  physical(ownerRoot)
  const contract = loadEpisodeContract({ podcastDir: ownerRoot, episodeArg: 'auto' })
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(now)
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', hourCycle: 'h23' }).format(now))
  if (contract.episode !== 65 || contract.registry.air_date !== today || !['planned', 'in_production'].includes(contract.registry.status) || hour < 15 || hour >= 23) return { status: 'NOT_DUE', scope: 'candidate_only', model_calls: 0 }
  const flow = await import('./ep65-flow.mjs')
  if (!fs.existsSync(path.join(base(ownerRoot), 'config.json'))) return { status: 'WAITING_EP65_COMPARISON', reason: 'FROZEN_PACKAGE_NOT_INITIALIZED', scope: 'candidate_only', model_calls: 0, read_only: true }
  const status = flow.snapshot({ root: ownerRoot })
  const blocked = []
  for (const arm of ['A', 'B']) {
    const candidate = status.candidates.find(c => c.arm === arm)
    if (!candidate) continue
    const sandbox = path.join(base(ownerRoot), 'sandboxes', arm)
    const config = read(regular(base(ownerRoot), 'config.json'))
    need(config.gateRoots[arm] === sandbox, 'SANDBOX_EXACT_REQUIRED')
    safeFile(ownerRoot, path.relative(ownerRoot, sandbox))
    if (fs.existsSync(sandbox)) { physical(sandbox); ensureTree(sandbox) }
    const latest = safeFile(ownerRoot, path.relative(ownerRoot, path.join(sandbox, 'data/delivery-jobs/ep65/latest.json')))
    const previous = fs.existsSync(latest) ? read(latest) : null
    const context = { ownerRoot, arm, subjectSha: candidate.contentSha, packageSha: candidate.packageSha }
    // Do not overwrite a previous round's inputs while its reviewer process still lives.
    if (previous?.active_child && (deliveryOptions.groupAlive ?? processGroupAlive)(previous.active_child.pgid)) return { status: 'REVIEW_PROCESS_WAITING', scope: 'candidate_only', arm, active_child: previous.active_child }
    if (previous?.candidate_review?.subjectSha === candidate.contentSha && (previous.accepted || previous.awaiting_revision || previous.attempts >= 2)) {
      if (previous.accepted && (!adoptionRecorded(previous) || !['PASS', 'BLOCKED'].includes(candidate.checks?.status))) {
        let review = null
        try {
          if (!adoptionRecorded(previous)) {
            // Validate the complete original projection before adoption can update it.
            // Missing crash-window evidence stays fail-closed; never infer its hash.
            regular(base(ownerRoot), `review-producers/${arm}.json`)
            await validateCandidateReview({ podcastDir: sandbox, candidateReview: context })
            const preflight = await flow.main(['prepare-workspace', '--root', ownerRoot, '--arm', arm])
            need(preflight.disposition === 'EXACT_NOOP' && preflight.subjectSha === candidate.contentSha, 'ACCEPTED_PREFLIGHT_NOT_NOOP')
            const inputs = deliveryInputs(sandbox, EP); delete inputs[`${EP}/cowork/review.md`]
            need(digest(inputs) === previous.input_sha256, 'ACCEPTED_INPUT_DRIFT')
            const { runDeliveryJob } = await import('./run-podcast-delivery-job.mjs')
            review = await runDeliveryJob({ ...deliveryOptions, podcastDir: sandbox, workspaceRoot, now, check: false, repair: false, candidateReview: context })
            if (!adoptionRecorded(review)) return { status: 'EP65_CANDIDATE_REVIEW_PROGRESS', scope: 'candidate_only', arm, subjectSha: candidate.contentSha, review, model_calls: 0, recordingReady: false, publicationAllowed: false }
            rememberProjection(ownerRoot, sandbox, { ...context, candidateRelative: candidate.relative }, review)
          }
          // Same-subject prepare is an exact NOOP and validates the managed
          // projection/support receipt before a pure gate may consume it.
          await flow.main(['prepare-workspace', '--root', ownerRoot, '--arm', arm])
          await validateCandidateReview({ podcastDir: sandbox, candidateReview: context })
          const gate = await flow.main(['gate', '--root', ownerRoot, '--arm', arm])
          return { status: 'EP65_CANDIDATE_REVIEW_PROGRESS', scope: 'candidate_only', arm, subjectSha: candidate.contentSha, ...(review ? { review } : {}), gate, model_calls: 0, recordingReady: false, publicationAllowed: false }
        } catch (error) {
          return { status: 'EP65_CANDIDATE_REVIEW_PROGRESS', scope: 'candidate_only', arm, subjectSha: candidate.contentSha, blocked: [{ arm, state: 'CANDIDATE_REVIEW_BLOCKED', error: error.message }], model_calls: 0, recordingReady: false, publicationAllowed: false }
        }
      }
      continue
    }
    let dispatched = false, review = null
    try {
      const managed = safeFile(base(ownerRoot), `workspaces/${arm}.json`)
      const prepared = fs.existsSync(managed) ? read(regular(base(ownerRoot), `workspaces/${arm}.json`)) : null
      if (prepared?.subjectSha !== candidate.contentSha) {
        await flow.main(['prepare-workspace', '--root', ownerRoot, '--arm', arm])
      }
      physical(sandbox); ensureTree(sandbox); installRuntime(sandbox)
      const validated = await validateCandidateReview({ podcastDir: sandbox, candidateReview: context })
      const supplied = inspectCandidateSelfReview({ root: sandbox, context: validated, now })
      if (supplied.state !== 'CANDIDATE_SELF_REVIEW_SUPPLIED') { blocked.push({ arm, ...supplied }); continue }
      const { runDeliveryJob } = await import('./run-podcast-delivery-job.mjs')
      dispatched = true
      review = await runDeliveryJob({ ...deliveryOptions, podcastDir: sandbox, workspaceRoot, now, check: false, repair: false, candidateReview: context })
      rememberProjection(ownerRoot, sandbox, { ...context, candidateRelative: candidate.relative }, review)
      // Acceptance may precede a BUSY post-review guard. Let the next tick adopt
      // the same signed proposal before a checker can bind an unadopted tree.
      if (review.status === 'WAITING_COWORK' || (review.accepted && !adoptionRecorded(review))) return { status: 'EP65_CANDIDATE_REVIEW_PROGRESS', scope: 'candidate_only', arm, subjectSha: candidate.contentSha, review, recordingReady: false, publicationAllowed: false }
      // The exact original pure checker owns gate receipts; models cannot submit PASS.
      await validateCandidateReview({ podcastDir: sandbox, candidateReview: context })
      const gate = await flow.main(['gate', '--root', ownerRoot, '--arm', arm])
      return { status: 'EP65_CANDIDATE_REVIEW_PROGRESS', scope: 'candidate_only', arm, subjectSha: candidate.contentSha, review, gate, recordingReady: false, publicationAllowed: false }
    } catch (error) {
      blocked.push({ arm, state: 'CANDIDATE_REVIEW_BLOCKED', error: error.message })
      // Once the original review job was dispatched, its failure still consumes this tick's arm.
      if (dispatched) return { status: 'EP65_CANDIDATE_REVIEW_PROGRESS', scope: 'candidate_only', arm, subjectSha: candidate.contentSha, review, blocked, recordingReady: false, publicationAllowed: false }
    }
  }
  return { status: 'WAITING_EP65_COMPARISON', scope: 'candidate_only', reason: 'NO_PENDING_REVIEWABLE_CANDIDATE', blocked, model_calls: 0, recordingReady: false }
}
