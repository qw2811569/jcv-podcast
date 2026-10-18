#!/usr/bin/env node
// Import an already reviewed deterministic packet; retain every original gate.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { expectedFridayReleasePlan } from './prepare-friday-release.mjs'
import { isDeepStrictEqual } from 'node:util'
import { fileURLToPath } from 'node:url'
import { runCardJob, cardSubject, cardSourceSnapshot, draftProjectionDigest, repairReleaseRetryCandidate } from './run-podcast-card-job.mjs'
import { cardWriteAllowed } from './ep64-card-rescue.mjs'
import { runChild } from './lib/run-child.mjs'
import { hasFridayCopy } from './lib/friday-copy-amendment.mjs'
import { treeSnapshot, assertAllowedChanges } from './lib/ep64-card-rescue-authority.mjs'
import { REPAIR_DIR, REPAIR_ROLES, readRepairPlan, installRepairFiles, withEp64ReviewedRepairAuthority,
  requireEp64ReviewedRepairAuthority, repairFile, reviewedRepairConfirmDirectory, assertReviewedRepairRuntime } from './lib/ep64-reviewed-repair-authority.mjs'
import { REVISION_SCHEMA, readRepairRevision, archiveRepairRevision, repairRevisionMarker, readActiveRepairRevision, activeRepairReleaseRows } from './lib/ep64-repair-revision.mjs'
const ROOT = path.resolve(import.meta.dirname, '..')
const SUPERVISOR = path.join(import.meta.dirname, 'lib/ep64-producer-child.py')
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex')
const fail = reason => { throw Error(`EP64_REVIEWED_REPAIR_${reason}`) }
const read = (root, rel) => JSON.parse(fs.readFileSync(path.join(root, rel)))
const nonCards = manifest => ({ ...manifest, artifacts: Object.fromEntries(Object.entries(manifest.artifacts ?? {})
  .filter(([role]) => !REPAIR_ROLES.includes(role))) })
export function assertRepairHistory(before, after) {
  if (after.attempts !== before.attempts || !Array.isArray(before.model_usage_history)
    || !Array.isArray(after.model_usage_history)
    || !isDeepStrictEqual(after.model_usage_history.slice(0, before.model_usage_history.length), before.model_usage_history)) fail('ATTEMPTS_OR_USAGE_CHANGED')
}
export function assertRepairSubject(root, plan) {
  if (cardSubject(root, 'ep64', REPAIR_ROLES) !== plan.subject_sha256
    || digest(cardSourceSnapshot(root, 'ep64')) !== plan.source_sha256
    || draftProjectionDigest(root, 'ep64') !== plan.projection_sha256) fail('SUBJECT_SOURCE_PROJECTION_CHANGED')
}
export async function renderReviewedPacket({ root, dir, plan, runner, afterChild = () => {} }) {
  const log = path.join(dir, 'deterministic-render.log')
  const run = async args => {
    const result = await runner(process.execPath, args, { cwd: root, env: process.env, log, timeoutMs: 1200000 })
    await afterChild()
    if (result.code !== 0) fail(`DETERMINISTIC_RENDER_FAILED ${path.basename(args[0])}`)
  }
  const check = (item, file) => {
    if (!fs.existsSync(file) || hash(fs.readFileSync(file)) !== item.sha256) fail(`RENDER_PACKET_MISMATCH ${item.path}`)
  }
  const fridayStage = path.join(dir, 'deterministic-friday')
  await run([path.join(root, 'tools/render-friday-carousel-draft.mjs'), '--episode', 'ep64', '--root', root, '--review-dir', fridayStage])
  for (const item of plan.files.filter(f => /^ep64\/下週族群風向\/[^/]+\.(?:html|png)$/u.test(f.path))) check(item, path.join(root, item.path))
  const qa = read(root, 'ep64/下週族群風向/render-qa.json')
  const thumbDir = path.resolve(root, qa.review_thumbnails_240?.dir ?? '')
  if (!thumbDir.startsWith(`${fridayStage}${path.sep}`)) fail('FRIDAY_THUMBNAIL_NAMESPACE')
  for (const item of plan.files.filter(f => f.preview_of?.startsWith('ep64/下週族群風向/'))) {
    check(item, path.join(thumbDir, path.basename(item.preview_of).replace(/\.png$/u, '-240.png')))
  }
  for (const series of ['每週台股大小事', '上週大小事開獎']) {
    const stage = path.join(dir, 'deterministic-events', series)
    await run([path.join(root, 'tools/render-weekly-taiwan-watch.mjs'), '--episode', 'ep64', '--stage', 'release',
      '--series-dir', path.join(root, 'ep64', series), '--out-dir', stage])
    for (const item of plan.files.filter(f => f.path.startsWith(`ep64/${series}/`) && /^([^/]+)\.(?:html|png)$/u.test(f.path.slice(`ep64/${series}/`.length)))) {
      check(item, path.join(stage, path.basename(item.path)))
    }
    for (const item of plan.files.filter(f => f.preview_of?.startsWith(`ep64/${series}/`))) check(item, path.join(stage, '240', path.basename(item.preview_of)))
  }
  return { status: 'EXACT_SIGNED_SURFACES_RENDERED', model_render_calls: 0, log: path.relative(root, log) }
}
export function readPriorRenderProof(root, state) {
  const id = state.reviewed_repair_id
  if (!/^[a-f0-9]{64}$/u.test(id ?? '') || !/^[a-f0-9]{64}$/u.test(state.reviewed_repair_render_proof_sha256 ?? '')) fail('PRIOR_RENDER_PROOF_MISSING')
  const originalPlan = fs.readFileSync(repairFile(root, `${REPAIR_DIR}/${id}/plan.json`))
  if (hash(originalPlan) !== id) fail('PRIOR_RENDER_PLAN_SHA')
  const plan = JSON.parse(originalPlan)
  const proofBytes = fs.readFileSync(repairFile(root, `${REPAIR_DIR}/${id}/deterministic-render.json`))
  if (hash(proofBytes) !== state.reviewed_repair_render_proof_sha256) fail('PRIOR_RENDER_PROOF_SHA')
  const proof = JSON.parse(proofBytes)
  if (proof.status !== 'EXACT_SIGNED_SURFACES_RENDERED' || proof.plan_sha256 !== id
    || proof.packet_sha256 !== plan.packet_sha256) fail('PRIOR_RENDER_PROOF_BINDING')
  return { id, sha256: hash(proofBytes), proof }
}
export function assertRepairResume(root, state, current) {
  const prior = readPriorRenderProof(root, state)
  const original = JSON.parse(fs.readFileSync(repairFile(root, `${REPAIR_DIR}/${prior.id}/plan.json`)))
  if (['packet_sha256','subject_sha256','source_sha256','projection_sha256'].some(key=>original[key] !== current[key])) fail('RESUME_PACKET_CHANGED')
  if (current.files.some(item=>item.before_sha256 !== item.sha256)) fail('RESUME_REQUIRES_NOOP')
  return prior
}
const RESUME_PRODUCED = new Set(['ep64/frozen-calls.json','ep64/forecast-contracts.json','ep64/published-calls.json',
  'ep64/selection-validation-issuance.json','ep64/reviewed-evaluation-disposition.json',
  'ep64/下週族群風向/card-data.json','ep64/下週族群風向/EP64-下週族群風向.html'])
const RELEASE_RECEIPT_PATH='data/card-jobs/ep64/friday-release.jsonl'
export function assertRepairResumeFiles(root, plan, outputs, derived={}) {
  for(const key of Object.keys(outputs)) if(!RESUME_PRODUCED.has(key)) fail(`RESUME_OUTPUT_SCOPE ${key}`)
  for(const item of plan.files) {
    const current=hash(fs.readFileSync(repairFile(root,item.path)))
    if(current!==item.sha256 && current!==outputs[item.path] && current!==derived[item.path]) fail(`RESUME_FILE ${item.path}`)
  }
  for(const [rel,expected] of Object.entries(outputs)) {
    const file=repairFile(root,rel,true)
    if(!fs.existsSync(file)) continue // original producer validates interrupted PREPARING
    const current=hash(fs.readFileSync(file)),signed=plan.files.find(item=>item.path===rel)?.sha256
    if(current!==expected && current!==signed) fail(`RESUME_CANONICAL ${rel}`)
  }
}
export function assertRepairResumeSources(before, after, outputs, receiptSha=null) {
  for(const key of new Set([...Object.keys(before),...Object.keys(after)])) {
    if(before[key]===after[key] && Object.hasOwn(before,key) && Object.hasOwn(after,key)) continue
    if(RESUME_PRODUCED.has(key) && outputs[key]===after[key]) continue
    if(key===RELEASE_RECEIPT_PATH && receiptSha===after[key]) continue
    fail(`RESUME_SOURCE ${key}`)
  }
}
export function assertRepairProducerResume(root,state,plan,packet) {
  const prior=readPriorRenderProof(root,state)
  const original=JSON.parse(fs.readFileSync(repairFile(root,`${REPAIR_DIR}/${prior.id}/plan.json`)))
  if(prior.proof.subject_sha256!==original.subject_sha256 || prior.proof.source_sha256!==original.source_sha256) fail('RESUME_RENDER_PROOF_IDENTITY')
  if(['packet_sha256','subject_sha256','source_sha256','projection_sha256'].some(key=>original[key]!==plan[key])) fail('RESUME_PACKET_CHANGED')
  const binding=digest([plan.subject_sha256,plan.source_sha256,plan.projection_sha256])
  if(state.manual_draft_confirm_binding!==binding) fail('RESUME_CONFIRM_BINDING')
  reviewedRepairConfirmDirectory(root,{id:prior.id,plan},state,binding)
  const receiptBytes=fs.readFileSync(repairFile(root,RELEASE_RECEIPT_PATH))
  const receipts=receiptBytes.toString('utf8').split('\n').filter(Boolean).map(row=>JSON.parse(row))
  const activeReceipts=activeRepairReleaseRows(receipts)
  const preparing=activeReceipts.find(row=>row.stage==='PREPARING'),last=activeReceipts.at(-1)
  if(!preparing || !['PREPARING','PROMOTED','FREEZE_FAILED','FROZEN'].includes(last?.stage) || activeReceipts.filter(row=>row.stage==='PREPARING').length!==1) fail('RESUME_RELEASE_CHAIN')
  const acceptanceBytes=fs.readFileSync(repairFile(root,state.draft_acceptance))
  if(preparing.acceptance?.path!==state.draft_acceptance || preparing.acceptance?.sha256!==hash(acceptanceBytes)) fail('RESUME_ACCEPTANCE_SHA')
  const acceptance=JSON.parse(acceptanceBytes)
  for(const [map,key] of [['output_sha256','subject'],['source_sha256','source_digest'],['draft_projection','draft_projection_digest']]) {
    if(digest(acceptance[map])!==acceptance[key]) fail('RESUME_ACCEPTANCE_DIGEST')
  }
  if(acceptance.subject!==plan.subject_sha256 || acceptance.source_digest!==plan.source_sha256 || acceptance.draft_projection_digest!==plan.projection_sha256) fail('RESUME_ACCEPTANCE_IDENTITY')
  for(const ref of acceptance.reviews) if(preparing.reviews?.[ref]!==hash(fs.readFileSync(repairFile(root,ref)))) fail('RESUME_REVIEW_SHA')
  const packetBytes=rel=>{const item=plan.files.find(item=>item.path===rel);if(!item) fail(`RESUME_PACKET_MISSING ${rel}`);return fs.readFileSync(repairFile(packet,item.source))}
  const card='ep64/下週族群風向/card-data.json',html='ep64/下週族群風向/EP64-下週族群風向.html',projection='ep64/下週族群風向/draft-roster-projection.json'
  if(acceptance.draft_projection?.[card]!==hash(packetBytes(card)) || acceptance.draft_projection?.[projection]!==hash(packetBytes(projection))) fail('RESUME_DRAFT_BYTES')
  if(preparing.draft?.[card]!==hash(packetBytes(card)) || preparing.draft?.[html]!==hash(packetBytes(html))) fail('RESUME_PREPARING_DRAFT')
  const expected=expectedFridayReleasePlan({root,episodeArg:'ep64',draftCard:JSON.parse(packetBytes(card)),draftHtml:packetBytes(html).toString('utf8'),projection:JSON.parse(packetBytes(projection)),issuedAt:preparing.issued_at})
  const outputs=Object.fromEntries(expected.map(item=>[item.rel,item.planned]))
  if(!isDeepStrictEqual(preparing.outputs,outputs)) fail('RESUME_PLANNED_OUTPUTS')
  const revision=original.schema_version===REVISION_SCHEMA ? readActiveRepairRevision(root) : null
  if(revision && (revision.predecessor_sha256!==digest(original.predecessor) || revision.packet_sha256!==plan.packet_sha256)) fail('RESUME_REVISION_BINDING')
  const retired={}
  // The revision producer retires only these verified archived preimages after
  // promotion. Neither an old preimage nor its absence proves a new freeze.
  for(const rel of ['ep64/published-calls.json','ep64/selection-validation-issuance.json']) {
    const current=fs.existsSync(path.join(root,rel)) ? hash(fs.readFileSync(repairFile(root,rel))) : null
    const old=revision?.predecessor.outputs[rel]
    if(last.stage!=='FROZEN' && old && acceptance.source_sha256[rel]===old
      && (current===old || current===null && ['PROMOTED','FREEZE_FAILED'].includes(last.stage))) {
      retired[rel]=current
      continue
    }
    if(current!==null) {
      if(last.stage!=='FROZEN' || last.outputs?.[rel]!==current) fail(`RESUME_UNPROVEN_FREEZE ${rel}`)
      outputs[rel]=last.outputs[rel]
    }
  }
  for(const row of activeReceipts) {
    if(row.episode!=='ep64' || !isDeepStrictEqual(row.calls,preparing.calls) || row.q1!=='CASH') fail('RESUME_RECEIPT_IDENTITY')
    for(const [rel,value]of Object.entries(row.outputs??{})) if(outputs[rel]!==value) fail('RESUME_RECEIPT_OUTPUTS')
  }
  const derived={}
  const processPath='ep64/card-process-receipt.json',processItem=plan.files.find(item=>item.path===processPath)
  if(processItem && hash(fs.readFileSync(repairFile(root,processPath)))!==processItem.sha256) {
    if(last.stage!=='FROZEN') fail('RESUME_PROCESS_BEFORE_FROZEN')
    const before=JSON.parse(packetBytes(processPath)),next=structuredClone(before),scope='下週族群風向'
    const evidence=['claude','codex'].map(who=>`reviews/${who}-release-attest-2-repair-${prior.id}.md`)
    const review=next.reviews?.find(row=>row.scope===scope)
    if(!review || review.cards?.length!==1 || review.cards[0].sha256!==preparing.draft?.[html]) fail('RESUME_PROCESS_ORIGIN')
    review.cards=[{rel:html.slice(5),sha256:outputs[html]}]
    review.release_transition={schema:'friday-release-rebind/v1',release_receipt:RELEASE_RECEIPT_PATH,from_sha256:preparing.draft[html],to_sha256:outputs[html],review_evidence:evidence}
    const bytes=Buffer.from(`${JSON.stringify(next,null,2)}\n`)
    if(!fs.readFileSync(repairFile(root,processPath)).equals(bytes)) fail('RESUME_PROCESS_CHANGED')
    derived[processPath]=hash(bytes)
  }
  const renderPath='ep64/card-render-receipt.json',renderItem=plan.files.find(item=>item.path===renderPath)
  if(renderItem && hash(fs.readFileSync(repairFile(root,renderPath)))!==renderItem.sha256) {
    // The original read-only verifier proves the two-attestation scope
    // transition; an incomplete or edited transition is never imported over.
    const check=spawnSync(process.execPath,[path.join(root,'tools/check-card-source-alignment.mjs'),'ep64'],{cwd:root,encoding:'utf8'})
    if(check.status!==0) fail('RESUME_SOURCE_TRANSITION_UNVERIFIED')
    derived[renderPath]=hash(fs.readFileSync(repairFile(root,renderPath)))
  }
  assertRepairResumeFiles(root,plan,outputs,derived)
  assertRepairResumeSources({...acceptance.source_sha256,...retired},cardSourceSnapshot(root,'ep64'),outputs,hash(receiptBytes))
  return {...prior,outputs,derived}
}
export function assertRepairImportEvidence(files, frozenOld) {
  if (files.some(item => frozenOld(item.path) && item.before_sha256 !== item.sha256)) fail('ORIGINAL_EVIDENCE_IMPORT')
}
export function repairEvidencePolicy(root, priorSnapshot, state, dir, resume = false) {
  const retry = resume && state.status === 'RELEASE_FROZEN_AWAITING_ATTESTATION'
    ? repairReleaseRetryCandidate(root, state) : null
  const mutable = new Set(), archivePins = new Map()
  const originalLatest = retry ? fs.readFileSync(repairFile(root, 'data/card-jobs/ep64/latest.json')) : null
  const namespace = path.relative(root, dir)
  if (!/^data\/ep64-reviewed-repair\/[a-f0-9]{64}$/u.test(namespace)) fail('RETRY_NAMESPACE')
  const archiveDir = `${namespace}/failed-release-originals`
  const frozenOriginal = rel => Object.hasOwn(priorSnapshot, rel) && (rel.startsWith('data/ep64-card-rescue/')
    || rel.startsWith('ep64/reviews/') || rel.startsWith('data/card-jobs/ep64/')
      && !['data/card-jobs/ep64/latest.json', RELEASE_RECEIPT_PATH].includes(rel)
)
  const assertArchives = () => {
    for (const [rel, expected] of archivePins) if (hash(fs.readFileSync(repairFile(root, rel))) !== expected) fail('RETRY_ARCHIVE_CHANGED')
  }
  const frozenOld = rel => rel === archiveDir || rel.startsWith(`${archiveDir}/`)
    || resume && /^ep64\/.*\.(?:png|html)$/u.test(rel)
    || frozenOriginal(rel) && !mutable.has(rel)
  const authorize = (label, relative, bindings) => {
    assertArchives()
    if (!retry || label !== retry.label || relative !== retry.relative || mutable.size
      || !/^[a-f0-9]{32}$/u.test(bindings.nonce ?? '') || bindings.nonce === retry.nonce
      || ['subject','sourceDigest','processDigest','scopeSubject'].some(key => bindings[key] !== retry[key])) fail('RETRY_AUTHORITY')
    if (hash(fs.readFileSync(repairFile(root, relative))) !== retry.before_sha256
      || hash(fs.readFileSync(repairFile(root, retry.brief_path))) !== retry.brief_sha256) fail('RETRY_ORIGINAL_CHANGED')
    // O_EXCL copies, never moves: the failed original remains at its named
    // evidence path until the new legal model invocation writes that path.
    fs.mkdirSync(path.join(root, archiveDir), { mode: 0o700 })
    const originals = [relative, retry.brief_path, 'data/card-jobs/ep64/latest.json']
    const mapping = originals.map((rel, index) => {
      const bytes = rel === 'data/card-jobs/ep64/latest.json' ? originalLatest : fs.readFileSync(repairFile(root, rel)), sha256 = hash(bytes)
      const archive = `${archiveDir}/${index}-${sha256}`
      fs.writeFileSync(path.join(root, archive), bytes, {flag:'wx', mode:0o600})
      archivePins.set(archive, sha256)
      return {path:rel, sha256, archive}
    })
    const receipt = `${archiveDir}/receipt.json`
    const bytes = Buffer.from(`${JSON.stringify({schema:'ep64-failed-release-archive/v1', ...retry, replacement_nonce:bindings.nonce, originals:mapping}, null, 2)}\n`)
    fs.writeFileSync(path.join(root, receipt), bytes, {flag:'wx',mode:0o600}); archivePins.set(receipt, hash(bytes))
    assertArchives()
    mutable.add(relative)
  }
  return {frozenOld, importFrozenOld: frozenOriginal, assertArchives, authorize, retry, archiveDir}
}
export async function runEp64ReviewedRepair({ podcastDir = ROOT, planFile, expectedPlanSha } = {}) {
  const root = path.resolve(podcastDir)
  const sealed = readRepairPlan(root, path.resolve(planFile), expectedPlanSha)
  if (hasFridayCopy(root, 'ep64')) fail('COPY_AMENDMENT_PRESENT')
  const beforeState = read(root, 'data/card-jobs/ep64/latest.json')
  if (beforeState.attempts !== 2 || beforeState.active_child) fail('ORIGINAL_TWO_ROUND_STATE')
  const confirmBinding = digest([sealed.plan.subject_sha256, sealed.plan.source_sha256, sealed.plan.projection_sha256])
  // Partial successes are immutable evidence even before dual acceptance exists.
  reviewedRepairConfirmDirectory(root, sealed, beforeState, confirmBinding)
  const beforeManifest = read(root, 'ep64/deliverables.json')
  // A read-only transition verifier must itself come from the pinned code.
  assertReviewedRepairRuntime(root, sealed.plan)
  // Validate before any lock, reservation or packet write. Resumes are read-only imports.
  const revisionProof = sealed.plan.schema_version === REVISION_SCHEMA ? readRepairRevision(root, sealed.plan) : null
  const resumeProof = (!revisionProof || revisionProof.alreadyActivated) && beforeState.draft_acceptance && fs.existsSync(path.join(root, 'data/card-jobs/ep64/friday-release.jsonl'))
    && (!revisionProof || revisionProof.rows.length > 0)
    ? assertRepairProducerResume(root, beforeState, sealed.plan, sealed.packet) : null
  return withEp64ReviewedRepairAuthority(root, sealed, async (capability, { dir, priorSnapshot }) => {
    const event = value => fs.appendFileSync(path.join(dir, 'events.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), ...value })}\n`, { mode: 0o600 })
    let baseline = null
    let importComplete = false
    let deterministicRendering = false
    const releaseReceipt = 'data/card-jobs/ep64/friday-release.jsonl'
    const oldReleaseBytes = fs.existsSync(path.join(root, releaseReceipt)) ? fs.readFileSync(path.join(root, releaseReceipt)) : null
    const evidencePolicy = repairEvidencePolicy(root, priorSnapshot, beforeState, dir, Boolean(resumeProof))
    const frozenOld = evidencePolicy.frozenOld
    requireEp64ReviewedRepairAuthority(capability, root).authorizeReleaseRetry = (...args) => {
      assertCurrent()
      evidencePolicy.authorize(...args)
      // Admit only freshly created, verified archive entries into the baseline;
      // their bytes remain frozen even under this repair directory's allowlist.
      const current = treeSnapshot(root)
      for (const [rel, stamp] of Object.entries(current)) if (rel === evidencePolicy.archiveDir || rel.startsWith(`${evidencePolicy.archiveDir}/`)) {
        if (Object.hasOwn(baseline, rel)) fail('RETRY_ARCHIVE_EXISTS')
        baseline[rel] = stamp
      }
      assertCurrent()
    }
    const producerMutable = new Set(['ep64/card-process-receipt.json', 'ep64/card-render-receipt.json',
      'ep64/下週族群風向/card-data.json', 'ep64/下週族群風向/EP64-下週族群風向.html'])
    const renderMutable = rel => deterministicRendering && /^ep64\/下週族群風向\/[^/]+\.(?:html|png)$/u.test(rel)
    const importedFixed = rel => importComplete && !producerMutable.has(rel) && !(deterministicRendering && rel === 'ep64/下週族群風向/render-qa.json') && !renderMutable(rel) && sealed.plan.files.some(item => item.path === rel)
    const allowed = rel => !frozenOld(rel) && !importedFixed(rel) && (cardWriteAllowed(rel) || rel === 'ep64/reviewed-evaluation-disposition.json'
      || /^ep64\/reviews\/(?:claude|codex)-release-attest-[12]-repair-[a-f0-9]{64}\.md$/u.test(rel)
      || (rel.startsWith(`${REPAIR_DIR}/previews/`) && sealed.plan.files.some(item => item.path === rel || item.path.startsWith(`${rel}/`)))
      || rel === `${REPAIR_DIR}/previews`
      || (rel.startsWith('ep64/reviewed-qualitative') && sealed.plan.files.some(item => item.path === rel || item.path.startsWith(`${rel}/`)))
      || (revisionProof && !importComplete && (rel === `${REPAIR_DIR}/revisions` || rel.startsWith(`${REPAIR_DIR}/revisions/${revisionProof.predecessor_sha256}`)))
      || rel === REPAIR_DIR || rel === `${REPAIR_DIR}/${sealed.id}` || rel.startsWith(`${REPAIR_DIR}/${sealed.id}/`))
    const assertCurrent = () => {
      const context = requireEp64ReviewedRepairAuthority(capability, root)
      evidencePolicy.assertArchives()
      if (baseline) assertAllowedChanges(baseline, treeSnapshot(root), allowed)
      if (!isDeepStrictEqual(nonCards(beforeManifest), nonCards(read(root, 'ep64/deliverables.json')))) fail('MANUSCRIPT_DESCRIPTOR_CHANGED')
      assertRepairHistory(beforeState, read(root, 'data/card-jobs/ep64/latest.json'))
      if (oldReleaseBytes && !fs.readFileSync(path.join(root, releaseReceipt)).subarray(0, oldReleaseBytes.length).equals(oldReleaseBytes)) fail('PRODUCER_RECEIPT_NOT_APPEND_ONLY')
      return context
    }
    try {
      baseline = treeSnapshot(root)
      // Already existing originals cannot be replaced by the import allowlist.
      assertRepairImportEvidence(sealed.plan.files, evidencePolicy.importFrozenOld)
      if (resumeProof) assertRepairProducerResume(root, beforeState, sealed.plan, sealed.packet)
      else {
        if (revisionProof && !revisionProof.alreadyActivated) {
          const checked = readRepairRevision(root, sealed.plan)
          archiveRepairRevision(root, sealed.plan, checked)
          const marker = repairRevisionMarker(sealed.plan)
          fs.appendFileSync(repairFile(root, releaseReceipt), `${JSON.stringify(marker)}\n`, { mode: 0o600 })
          readActiveRepairRevision(root)
          event({ phase: 'REVISION_ACTIVATED', predecessor_sha256: checked.predecessor_sha256 })
        }
        reviewedRepairConfirmDirectory(root, sealed, beforeState, confirmBinding)
        installRepairFiles(root, sealed.packet, sealed.plan.files)
        assertRepairSubject(root, sealed.plan)
      }
      assertCurrent()
      importComplete = true
      // Imported reviewer originals become immutable evidence after the import audit.
      baseline = treeSnapshot(root)
      event({ phase: resumeProof ? 'RESUME_ZERO_IMPORT' : 'IMPORTED', packet_sha256: sealed.plan.packet_sha256 })
      let auditError = null
      const runner = async (file, args, options) => {
        assertCurrent()
        const before = treeSnapshot(root)
        const response = await runChild('python3', [SUPERVISOR, root, String(Math.min(1200, (options.timeoutMs ?? 1200000) / 1000)), file, ...args],
          { ...options, timeoutMs: null, inheritedFd: assertCurrent().producerFd })
        try {
          const after = treeSnapshot(root)
          const audit = `audit-${crypto.randomUUID()}.json`
          fs.writeFileSync(path.join(dir, audit), JSON.stringify({ command: [file, ...args], before, after }, null, 2), { flag: 'wx', mode: 0o600 })
          // Subreaper child receipts are new append-only records in the old namespace.
          const childAllowed = rel => allowed(rel) || !Object.hasOwn(before, rel)
            && (rel === 'data/ep64-card-rescue/children' || /^data\/ep64-card-rescue\/children\/[a-f0-9-]{36}\.json$/u.test(rel))
          assertAllowedChanges(before, after, childAllowed)
          assertCurrent()
        } catch (error) { auditError = error }
        return response
      }
      const afterChild = () => { if (auditError) throw auditError; assertCurrent() }
      if (resumeProof) {
        const priorProof = resumeProof
        requireEp64ReviewedRepairAuthority(capability, root).renderProofSha = priorProof.sha256
        requireEp64ReviewedRepairAuthority(capability, root).renderProofRepairId = priorProof.id
        event({ phase: 'DETERMINISTIC_RENDER_ALREADY_PROVEN', origin_plan_sha256: priorProof.id, proof_sha256: priorProof.sha256 })
      } else {
        deterministicRendering = true
        const rendered = await renderReviewedPacket({ root, dir, plan: sealed.plan, runner, afterChild })
        assertRepairSubject(root, sealed.plan)
        assertCurrent()
        // The renderer's timestamped QA receipt is fresh provenance; all signed surfaces stayed exact.
        baseline = treeSnapshot(root)
        deterministicRendering = false
        const proofBytes = Buffer.from(`${JSON.stringify({ ...rendered, plan_sha256: sealed.id, packet_sha256: sealed.plan.packet_sha256,
          subject_sha256: sealed.plan.subject_sha256, source_sha256: sealed.plan.source_sha256 }, null, 2)}\n`)
        fs.writeFileSync(path.join(dir, 'deterministic-render.json'), proofBytes, { flag: 'wx', mode: 0o600 })
        requireEp64ReviewedRepairAuthority(capability, root).renderProofSha = hash(proofBytes)
        requireEp64ReviewedRepairAuthority(capability, root).renderProofRepairId = sealed.id
        event({ phase: 'DETERMINISTIC_RENDER_VERIFIED', ...rendered, proof_sha256: hash(proofBytes) })
      }
      const result = await runCardJob({ podcastDir: root, episodeArg: 'ep64', verifyReviewedOnly: true,
        reviewedRepairAuthority: capability, runner, afterChild })
      assertCurrent()
      event({ phase: 'PRODUCER_RESULT', result })
      const value = { status: result.status, plan_sha256: sealed.id,
        scope: 'EP64 reviewed cards only; recording/Notion/IG/publication are outside this receipt', cards: result }
      fs.writeFileSync(path.join(dir, 'result.json'), `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
      return value
    } catch (error) {
      event({ status: 'STOP', error: error.message })
      throw error
    }
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2)
    if (args.length !== 4 || args[0] !== '--plan' || args[2] !== '--expected-plan-sha') fail('Usage: node tools/ep64-reviewed-repair.mjs --plan /absolute/plan.json --expected-plan-sha <SHA256>')
    const value = await runEp64ReviewedRepair({ planFile: args[1], expectedPlanSha: args[3] })
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
    if (!['CARDS_VERIFIED', 'ALREADY_VERIFIED'].includes(value.status)) process.exitCode = 1
  } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1 }
}
