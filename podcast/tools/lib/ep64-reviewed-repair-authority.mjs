// A sealed EP64-only card repair, separate from the consumed rescue reservation.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { spawnSync } from 'node:child_process'
import { withProductionLock, productionLockPath } from './production-lock.mjs'
import { acquireGuard, releaseGuard } from '../cowork-session-guard.mjs'
import { withProducerFlock, assertEp64Idle, treeSnapshot } from './ep64-card-rescue-authority.mjs'

import { REVISION_SCHEMA, REVISION_AUTHORIZATION_SHA, validateRepairRevisionPredecessor, repairRevisionPredecessorSha } from './ep64-repair-revision.mjs'

export const REPAIR_AUTHORIZATION_SHA = '7388b5264bcac2c96fdd966382107fe27a4a8003df1107f5b6bc1dd4435652b7'
export const REPAIR_DIR = 'data/ep64-reviewed-repair'
export const REPAIR_ROLES = ['friday_carousel', 'weekly_taiwan_watch', 'weekly_event_review']
const capabilities = new WeakMap()
const sealedPlans = new WeakMap()
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const fail = reason => { throw Error(`EP64_REVIEWED_REPAIR_${reason}`) }
const pins = Object.freeze({
  'data/author-jobs/ep64/latest.json': '0f30cfc040bc9725501dcda0183bb8b942e344ffe8d2eea51aaa2f5f237c4b8e',
  'ep64/cowork/author-transaction.json': '872d84ffb32aedeeab679a2fa265aa6bdfbd9dcb823a90184e29b336a90c4172',
  'ep64/cowork/staged/broadcast-script.md': '2f78bf2a84056c0a42b1c49cd5475abe232fa1e14af2c899c4097a2e9b9d690c',
  'data/ep64-card-rescue/reservation.json': 'cb25d2732f97d68310a17e7102e524823a2483ba67f785af684c772dd480a52f',
})
const relative = rel => typeof rel === 'string' && rel.length > 0 && !rel.includes('\\')
  && !path.posix.isAbsolute(rel) && rel.split('/').every(p => p && p !== '.' && p !== '..')
export function repairFile(root, rel, missing = false) {
  if (!relative(rel)) fail(`PATH ${rel}`)
  let file = root
  for (const part of rel.split('/')) {
    file = path.join(file, part)
    try { if (fs.lstatSync(file).isSymbolicLink()) fail(`SYMLINK ${rel}`) }
    catch (error) { if (!missing || error.code !== 'ENOENT') throw error }
  }
  if (fs.existsSync(file)) {
    const stat = fs.statSync(file)
    if (!stat.isFile()) fail(`NOT_FILE ${rel}`)
    if (stat.nlink !== 1) fail(`HARDLINK ${rel}`)
  }
  return file
}
function mkdir(root, rel) {
  if (!relative(rel)) fail('DIRECTORY')
  let dir = root
  for (const part of rel.split('/')) {
    dir = path.join(dir, part)
    try { fs.mkdirSync(dir, { mode: 0o700 }) } catch (error) { if (error.code !== 'EEXIST') throw error }
    const stat = fs.lstatSync(dir)
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail(`DIRECTORY ${rel}`)
  }
  return dir
}
export function repairImportAllowed(rel) {
  if (!relative(rel) || /^ep64\/(?:下週族群風向|每週台股大小事|上週大小事開獎)\/render-qa\.json$/u.test(rel) || /^ep64\/[^/]+\/240\//u.test(rel) || /^ep64\/(?:下週族群風向|每週台股大小事|上週大小事開獎)\/.+\/[^/]+\.(?:html|png)$/u.test(rel)) return false
  return /^ep64\/(?:下週族群風向|每週台股大小事|上週大小事開獎)\/(?:[^/]+\/)*[^/]+\.(?:json|html|png)$/u.test(rel)
    || /^ep64\/(?:下週族群風向|每週台股大小事|上週大小事開獎)\/(?:source-map|caption)\.md$/u.test(rel)
    || /^ep64\/(?:下週族群風向|每週台股大小事|上週大小事開獎)\/raw\/(?:[^/]+\/)*[^/]+\.(?:raw|xml|csv|txt|pdf)$/u.test(rel)
    || /^ep64\/reviewed-qualitative\/(?:sources\/)?(?:original-card\.json|ep62-owner-confirm\.md|public-posts\.json|twse-attention-20261015\.raw|nstock-attention-20261016\.raw)$/u.test(rel)
    || /^ep64\/reviewed-qualitative\/sources\/(?:03|04)\.jpg$/u.test(rel)
    || /^ep64\/(?:deliverables|card-qa.config|card-process-receipt|card-render-receipt|visual-signoff)\.json$/u.test(rel)
    || /^data\/ep64-reviewed-repair\/previews\/(?:下週族群風向|每週台股大小事|上週大小事開獎)\/[a-f0-9]{64}\.png$/u.test(rel)
    || /^data\/card-jobs\/ep64\/reviewed-repair-[a-f0-9]{64}\/manual-(?:claude|codex)-review\.md$/u.test(rel)
}
export function validateRepairFiles(root, packet, files) {
  if (!Array.isArray(files) || !files.length) fail('FILES')
  const seen = new Set()
  return files.map(item => {
    if (!repairImportAllowed(item.path) || seen.has(item.path) || !/^[a-f0-9]{64}$/u.test(item.sha256 ?? '')
      || !(item.before_sha256 === null || /^[a-f0-9]{64}$/u.test(item.before_sha256 ?? ''))) fail(`IMPORT_PATH ${item.path}`)
    seen.add(item.path)
    const bytes = fs.readFileSync(repairFile(packet, item.source))
    if (hash(bytes) !== item.sha256) fail(`PACKET_SHA ${item.path}`)
    if (item.path.startsWith(`${REPAIR_DIR}/previews/`) && path.basename(item.path) !== `${item.sha256}.png`) fail(`PREVIEW_CONTENT_ADDRESS ${item.path}`)
    if (/^ep64\/[^/]+\/240\//u.test(item.path)) fail(`PUBLIC_PREVIEW_FORBIDDEN ${item.path}`)
    const target = repairFile(root, item.path, true)
    const before = fs.existsSync(target) ? hash(fs.readFileSync(target)) : null
    if (before !== item.before_sha256) fail(`TARGET_CHANGED ${item.path}`)
    if (item.path.startsWith('ep64/reviewed-qualitative/') && before !== null && before !== item.sha256) fail(`IMMUTABLE_QUALITATIVE_SOURCE ${item.path}`)
    // Never replace an old review original, even with a newly accepted version.
    if (item.path.includes('/manual-') && item.path.endsWith('-review.md') && before !== null && before !== item.sha256) fail(`EXISTING_REVIEW ${item.path}`)
    return { ...item, target, bytes }
  })
}
export function installRepairFiles(root, packet, files) {
  const checked = validateRepairFiles(root, packet, files)
  // Read and validate the complete packet before the first destination write.
  for (const item of checked) {
    if (item.before_sha256 === item.sha256) continue
    mkdir(root, path.posix.dirname(item.path))
    const target = repairFile(root, item.path, true)
    const flags = fs.constants.O_WRONLY | fs.constants.O_NOFOLLOW | (item.before_sha256 === null ? fs.constants.O_CREAT | fs.constants.O_EXCL : 0)
    const fd = fs.openSync(target, flags, 0o600)
    try {
      if (fs.fstatSync(fd).nlink !== 1) fail(`HARDLINK ${item.path}`)
      // Existing targets are checked again immediately before the first write.
      if (item.before_sha256 !== null && hash(fs.readFileSync(target)) !== item.before_sha256) fail(`TARGET_CHANGED ${item.path}`)
      fs.writeFileSync(fd, item.bytes)
      fs.ftruncateSync(fd, item.bytes.length)
      fs.fsyncSync(fd)
    } finally { fs.closeSync(fd) }
    if (hash(fs.readFileSync(item.target)) !== item.sha256) fail(`IMPORT_READBACK ${item.path}`)
  }
}
export function reserveReviewedRepair(root, id, value) {
  if (!/^[a-f0-9]{64}$/u.test(id)) fail('RESERVATION_ID')
  const dir = mkdir(root, `${REPAIR_DIR}/${id}`)
  const file = path.join(dir, 'reservation.json')
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
  return file
}
export function repairPacketDigest(files) {
  return hash(JSON.stringify(files.filter(f => !/^data\/card-jobs\/ep64\/reviewed-repair-[a-f0-9]{64}\/manual-(?:claude|codex)-review\.md$/u.test(f.path)).map(({ path, sha256, preview_of }) => ({ path, sha256, ...(preview_of ? { preview_of } : {}) }))
    .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)))
}
export function validateRepairInventory(packet, files) {
  for (const series of ['下週族群風向', '每週台股大小事', '上週大小事開獎']) {
    const prefix = `ep64/${series}/`
    const main = files.filter(f => f.path.startsWith(prefix) && !f.path.slice(prefix.length).includes('/') && f.path.endsWith('.png'))
    const previews = files.filter(f => f.path.startsWith(`${REPAIR_DIR}/previews/${series}/`) && f.path.endsWith('.png'))
    if (main.length !== 4 || previews.length !== 4 || files.filter(f => f.path.startsWith(prefix) && !f.path.slice(prefix.length).includes('/') && f.path.endsWith('.html')).length !== 1) fail(`INVENTORY ${series}`)
    if (new Set(previews.map(f => f.preview_of)).size !== 4 || main.some(f => !previews.some(p => p.preview_of === f.path))) fail(`PREVIEW_PAIRING ${series}`)
    for (const item of [...main, ...previews]) {
      const bytes = fs.readFileSync(repairFile(packet, item.source))
      const width = previews.includes(item) ? 240 : 1080
      if (bytes.length < 45 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
        || bytes.subarray(12, 16).toString() !== 'IHDR' || bytes.readUInt32BE(16) !== width
        || bytes.readUInt32BE(20) !== width || bytes.subarray(-8, -4).toString() !== 'IEND') fail(`PNG_DIMENSIONS ${item.path}`)
    }
  }
}
export function validateRepairDescriptor(root, packet, files) {
  const item = files.find(f => f.path === 'ep64/deliverables.json')
  if (!item) fail('DESCRIPTOR_MISSING')
  const before = JSON.parse(fs.readFileSync(repairFile(root, item.path)))
  const next = JSON.parse(fs.readFileSync(repairFile(packet, item.source)))
  const nonCards = manifest => ({ ...manifest, artifacts: Object.fromEntries(Object.entries(manifest.artifacts ?? {}).filter(([role]) => !REPAIR_ROLES.includes(role))) })
  if (!isDeepStrictEqual(nonCards(before), nonCards(next))) fail('MANUSCRIPT_DESCRIPTOR_CHANGED')
  const leaves = value => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(leaves) : []
  const declared = REPAIR_ROLES.flatMap(role => leaves(next.artifacts?.[role])).filter(rel => /\.(?:png|html)$/u.test(rel)).map(rel => `ep64/${rel}`).sort()
  const surfaces = files.filter(f => /^ep64\/(?:下週族群風向|每週台股大小事|上週大小事開獎)\/[^/]+\.(?:png|html)$/u.test(f.path)).map(f => f.path).sort()
  const friday = ['EP64-下週族群風向.html', ...['01-封面','02-上週開獎','03-籌碼矩陣','04-排行'].map(name=>`EP64-下週族群風向-${name}.png`)].map(name=>`ep64/下週族群風向/${name}`).sort()
  if(!isDeepStrictEqual(declared.filter(rel=>rel.startsWith('ep64/下週族群風向/')),friday)) fail('FRIDAY_FIXED_CONTRACT')
  if (declared.length !== 15 || !isDeepStrictEqual(declared, surfaces)) fail('DESCRIPTOR_SURFACE_SET')
}
export function assertRepairDeploymentCode(root) {
  const location = spawnSync('/usr/bin/git',['-C',root,'rev-parse','--show-toplevel'],{encoding:'utf8'})
  if(location.status!==0) fail('DEPLOYMENT_CODE_ROOT')
  const repo=location.stdout.trim(), manifest=path.join(repo,'deploy/vm-runtime-manifest.json')
  if(!fs.existsSync(manifest)) fail('DEPLOYMENT_MANIFEST_MISSING')
  const runtime = new Set(['asr-fixes.json','biaotai-history.json','biaotai-policy-ledger.jsonl'].map(name=>path.relative(repo,path.join(root,'tools',name))))
  const closure=JSON.parse(fs.readFileSync(manifest)).files
  if(!Array.isArray(closure) || closure.some(row=>!relative(row.path))) fail('DEPLOYMENT_MANIFEST_INVALID')
  // HEAD pins the reviewed deployment closure, including manifest/package,
  // policy, fonts and service files. Mutable runtime does not redefine code.
  const files=['deploy/vm-runtime-manifest.json',...closure.map(row=>row.path).filter(rel=>!runtime.has(rel))]
  const tracked=spawnSync('/usr/bin/git',['-C',repo,'ls-files','--error-unmatch','--',...files],{encoding:'utf8'})
  if(tracked.status!==0) fail('DEPLOYMENT_CLOSURE_UNTRACKED')
  const clean=spawnSync('/usr/bin/git',['-C',repo,'diff','--quiet','HEAD','--',...files],{encoding:'utf8'})
  if(clean.status!==0) fail('DEPLOYMENT_CODE_DIRTY')
  const toolsRel=path.relative(repo,path.join(root,'tools'))
  const toolsClean=spawnSync('/usr/bin/git',['-C',repo,'diff','--quiet','HEAD','--',toolsRel,...[...runtime].map(rel=>`:(exclude)${rel}`)],{encoding:'utf8'})
  if(toolsClean.status!==0) fail('DEPLOYMENT_CODE_DIRTY')
  const untracked=spawnSync('/usr/bin/git',['-C',repo,'ls-files','--others','--exclude-standard','-z','--',toolsRel],{encoding:'utf8'})
  if(untracked.status!==0 || untracked.stdout.split('\0').some(rel=>/\.(?:mjs|cjs|js|jsx|ts|tsx|mts|cts|py|sh|bash|json)$/u.test(rel))) fail('DEPLOYMENT_UNTRACKED_CODE')
}

const line = (text, name) => {
  const rows = text.split(/\r?\n/u).filter(row => row.startsWith(`${name}:`))
  return rows.length === 1 ? rows[0].slice(name.length + 1).trim() : null
}
export function readRepairPlan(root, planFile, expectedPlanSha) {
  const packet = path.dirname(fs.realpathSync(planFile))
  if (fs.realpathSync(planFile) !== path.resolve(planFile)) fail('PLAN_ALIAS')
  const bytes = fs.readFileSync(planFile)
  if (!/^[a-f0-9]{64}$/u.test(expectedPlanSha ?? '') || hash(bytes) !== expectedPlanSha) fail('PLAN_SHA')
  const plan = JSON.parse(bytes)
  const revision = plan.schema_version === REVISION_SCHEMA
  if ((!revision && plan.schema_version !== 'ep64-reviewed-repair/v1') || plan.episode !== 'ep64'
    || !/^[a-f0-9]{40}$/u.test(plan.deployment_head ?? '') || !/^[a-f0-9]{64}$/u.test(plan.latest_sha256 ?? '')
    || !['subject_sha256', 'source_sha256', 'projection_sha256'].every(k => /^[a-f0-9]{64}$/u.test(plan[k] ?? ''))) fail('PLAN_SCOPE')
  if (revision) validateRepairRevisionPredecessor(plan.predecessor)
  else if (Object.hasOwn(plan, 'predecessor')) fail('REVISION_SCHEMA_REQUIRED')
  const authorizationSha = revision ? REVISION_AUTHORIZATION_SHA : REPAIR_AUTHORIZATION_SHA
  const brief = fs.readFileSync(repairFile(packet, plan.authorization?.path))
  if (brief.length === 0 || hash(brief) !== authorizationSha || hash(brief) !== plan.authorization?.sha256) fail('AUTHORIZATION_SHA')
  validateRepairFiles(root, packet, plan.files)
  if (repairPacketDigest(plan.files) !== plan.packet_sha256) fail('PACKET_DIGEST')
  validateRepairInventory(packet, plan.files)
  validateRepairDescriptor(root, packet, plan.files)
  for (const who of ['claude', 'codex']) {
    const item = plan.reviews?.[who]
    const raw = fs.readFileSync(repairFile(packet, item?.path))
    const text = raw.toString('utf8')
    if (hash(raw) !== item?.sha256 || line(text, 'REVIEWER') !== (who === 'claude' ? 'Claude' : 'Codex')
      || line(text, 'CARD_REVIEW_VERDICT') !== 'ACCEPT' || line(text, 'EP64_REPAIR_PACKET_SHA256') !== plan.packet_sha256
      || line(text, 'CARD_SUBJECT_SHA256') !== plan.subject_sha256 || line(text, 'CARD_SOURCE_SHA256') !== plan.source_sha256
      || line(text, 'CARD_DRAFT_PROJECTION_SHA256') !== plan.projection_sha256) fail(`REVIEW_PROOF ${who}`)
    if (revision && line(text, 'EP64_REPAIR_PREDECESSOR_SHA256') !== repairRevisionPredecessorSha(plan.predecessor)) fail(`REVISION_REVIEW ${who}`)
    const manualTarget = `data/card-jobs/ep64/reviewed-repair-${plan.packet_sha256}/manual-${who}-review.md`
    const manual = plan.files.find(f => f.path === manualTarget)
    if (!manual || manual.sha256 !== item.sha256) fail(`REVIEW_IMPORT ${who}`)
  }
  const sealed = { plan, packet, bytes, id: expectedPlanSha }
  sealedPlans.set(sealed, { planFile: path.resolve(planFile), expectedPlanSha })
  return sealed
}
export function requireEp64ReviewedRepairAuthority(capability, root) {
  const value = capability && typeof capability === 'object' ? capabilities.get(capability) : null
  if (!value || value.root !== path.resolve(root)) fail('CAPABILITY')
  value.assertCurrent()
  return value
}
function validateRuntime(root, plan, { initial = false } = {}) {
  const now = Date.now()
  if (initial && (now < Date.parse('2026-10-17T00:00:00+08:00') || now > Date.parse('2026-10-18T23:59:59.999+08:00'))) fail('TIME_WINDOW')
  for (const [rel, expected] of Object.entries(pins)) if (hash(fs.readFileSync(repairFile(root, rel))) !== expected) fail(`PIN ${rel}`)
  const registry = JSON.parse(fs.readFileSync(repairFile(root, 'episode-registry.json')))
  const row = registry.episodes?.ep64
  if (registry.active_episode !== 'ep64' || row?.air_date !== '2026-10-16' || row?.slot_type !== 'fri'
    || !['planned', 'in_production'].includes(row?.status)) fail('REGISTRY')
  const head = spawnSync('/usr/bin/git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' })
  if (head.status !== 0 || head.stdout.trim() !== plan.deployment_head) fail('DEPLOYMENT_HEAD')
  assertRepairDeploymentCode(root)
  if (initial && hash(fs.readFileSync(repairFile(root, 'data/card-jobs/ep64/latest.json'))) !== plan.latest_sha256) fail('LATEST_SHA')
}
export function assertReviewedRepairRuntime(root,plan) {
  validateRuntime(path.resolve(root),plan,{initial:true})
}
export async function withEp64ReviewedRepairAuthority(root, sealed, fn) {
  const source = sealedPlans.get(sealed)
  if (!source) fail('SEALED_PLAN_REQUIRED')
  // Re-read the exact original plan; callers cannot mutate an in-memory seal into authority.
  sealed = readRepairPlan(path.resolve(root), source.planFile, source.expectedPlanSha)
  root = path.resolve(root)
  if (fs.realpathSync(root) !== root) fail('ROOT_ALIAS')
  validateRuntime(root, sealed.plan, { initial: true })
  treeSnapshot(root) // reject unsafe aliases before any lock mutation
  const locked = await withProductionLock(root, async () => {
    const guard = acquireGuard({ podcastDirArg: root, episodeArg: 'ep64', actor: 'code' })
    try {
      return await withProducerFlock(root, async (assertHeld, producerFd) => {
        assertEp64Idle(root)
        sealed = readRepairPlan(root, source.planFile, source.expectedPlanSha)
        validateRuntime(root, sealed.plan, { initial: true })
        const priorSnapshot = treeSnapshot(root)
        const file = reserveReviewedRepair(root, sealed.id, { schema_version: 'ep64-reviewed-repair-reservation/v1',
          plan_sha256: sealed.id, plan: sealed.plan, protected_sha256: pins, reserved_at: new Date().toISOString(), pid: process.pid })
        const reservationSha = hash(fs.readFileSync(file))
        const dir = path.dirname(file)
        fs.writeFileSync(path.join(dir, 'plan.json'), sealed.bytes, { flag: 'wx', mode: 0o600 })
        // Preserve exact before bytes, including the rejected two-round job and all old rescue evidence.
        const protectedRows = {}
        for (const [rel, stamp] of Object.entries(priorSnapshot)) {
          if (stamp === 'directory' || !(rel.startsWith('data/ep64-card-rescue/') || rel.startsWith('data/author-jobs/ep64/')
            || rel.startsWith('data/card-jobs/ep64/') || rel.startsWith('ep64/cowork/') || /^ep64\/(?:下週族群風向|每週台股大小事|上週大小事開獎)\/render-qa\.json$/u.test(rel) || Object.hasOwn(sealed.plan.predecessor?.outputs ?? {}, rel) || sealed.plan.files.some(item => item.path === rel))) continue
          const bytes = fs.readFileSync(repairFile(root, rel)), digest = hash(bytes)
          const backup = path.join(dir, digest)
          if (!fs.existsSync(backup)) fs.writeFileSync(backup, bytes, { flag: 'wx', mode: 0o600 })
          if (hash(fs.readFileSync(repairFile(root, `${REPAIR_DIR}/${sealed.id}/${digest}`))) !== digest) fail(`BACKUP_SHA ${rel}`)
          protectedRows[rel] = { sha256: digest, snapshot: stamp }
        }
        fs.writeFileSync(path.join(dir, 'before.json'), JSON.stringify(protectedRows, null, 2), { flag: 'wx', mode: 0o600 })
        const capability = Object.freeze({})
        const context = { root, id: sealed.id, producerFd, plan: sealed.plan, assertCurrent: () => {
          assertHeld(); validateRuntime(root, sealed.plan)
          if (hash(fs.readFileSync(file)) !== reservationSha || fs.readFileSync(productionLockPath(root), 'utf8') !== `${process.pid}\n`
            || fs.readFileSync(path.join(guard.lockDir, 'owner'), 'utf8') !== guard.token) fail('LEASE_CHANGED')
        } }
        capabilities.set(capability, context)
        try { return await fn(capability, { dir, priorSnapshot }) }
        finally {
          capabilities.delete(capability)
          // The subreaper retains inherited flock; do not release markers while a worker is live.
          for (;;) {
            try { assertEp64Idle(root); break }
            catch (error) { process.stderr.write(`${error.message}; HOLDING_LOCKS\n`); await new Promise(resolve => setTimeout(resolve, 1000)) }
          }
        }
      })
    } finally { releaseGuard({ podcastDirArg: root, episodeArg: 'ep64', token: guard.token }) }
  })
  if (locked.busy) fail('PRODUCTION_BUSY')
  return locked.value
}

// Preserve each completed independent confirmation only for its hashed origin
// packet. The other provider may still be missing; acceptance is not required.
export function reviewedRepairConfirmDirectory(root, context, prior, binding) {
  const fresh = path.join(root, 'data/card-jobs/ep64', `reviewed-repair-${context.id}`)
  if (prior?.manual_draft_confirm_binding !== binding) return fresh
  const proofs = prior.manual_draft_confirm_provenance ?? {}
  if (!prior.draft_acceptance && !Object.keys(proofs).length) return fresh
  const stop = () => fail('CONFIRM_ORIGIN')
  if (Object.keys(proofs).some(who => !['claude', 'codex'].includes(who))) stop()
  const origin = prior.manual_draft_confirm_origin_repair_id ?? prior.reviewed_repair_id
  if (!/^[a-f0-9]{64}$/u.test(origin ?? '')) stop()
  const bytes = fs.readFileSync(repairFile(root, `${REPAIR_DIR}/${origin}/plan.json`))
  if (hash(bytes) !== origin) stop()
  const original = JSON.parse(bytes)
  if (!['ep64-reviewed-repair/v1', REVISION_SCHEMA].includes(original.schema_version) || original.episode !== 'ep64'
    || ['packet_sha256', 'subject_sha256', 'source_sha256', 'projection_sha256'].some(key => original[key] !== context.plan[key])
    || binding !== hash(JSON.stringify([original.subject_sha256, original.source_sha256, original.projection_sha256]))) stop()
  const dir = path.join(root, 'data/card-jobs/ep64', `reviewed-repair-${origin}`)
  const expectedReviews = ['claude', 'codex'].map(who => {
    const proof = proofs[who]
    const legacy = path.relative(root, path.join(dir, `manual-${who}-attested-${binding.slice(0, 16)}.md`))
    if (!proof) { if (prior.draft_acceptance) stop(); return legacy }
    const file = proof.review_path ?? legacy
    const exact = path.relative(root, path.join(dir, `manual-${who}-attested-${binding.slice(0, 16)}-${proof.nonce}.md`))
    if (proof.review_path && file !== exact) stop()
    const raw = fs.readFileSync(repairFile(root, file)), text = raw.toString('utf8')
    if (proof.launcher_code !== 0 || !/^[a-f0-9]{32}$/u.test(proof.nonce ?? '') || hash(raw) !== proof.review_sha256
      || line(text, 'CARD_REVIEW_RUN_NONCE') !== proof.nonce || line(text, 'CARD_REVIEW_VERDICT') !== 'ACCEPT'
      || line(text, 'REVIEWER') !== (who === 'claude' ? 'Claude' : 'Codex') || line(text, 'CARD_SUBJECT_SHA256') !== original.subject_sha256
      || line(text, 'CARD_SOURCE_SHA256') !== original.source_sha256 || line(text, 'CARD_DRAFT_PROJECTION_SHA256') !== original.projection_sha256) stop()
    return file
  })
  if (prior.draft_acceptance) {
    const acceptance = `data/card-jobs/ep64/draft-acceptance-manual-${binding.slice(0, 16)}.json`
    if (prior.draft_acceptance !== acceptance) stop()
    const accepted = JSON.parse(fs.readFileSync(repairFile(root, acceptance)))
    if (accepted.episode !== 'ep64' || accepted.subject !== original.subject_sha256 || accepted.source_digest !== original.source_sha256
      || accepted.draft_projection_digest !== original.projection_sha256 || JSON.stringify(accepted.reviews) !== JSON.stringify(expectedReviews)) stop()
  }
  return dir
}
