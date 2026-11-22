#!/usr/bin/env node
// EP64-only operator entry. No delivery/Notion/author calls and no retry switch.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { runSlotShell } from './run-slot.mjs'
import { runCardJob } from './run-podcast-card-job.mjs'
import { runChild } from './lib/run-child.mjs'
import { hasFridayCopy } from './lib/friday-copy-amendment.mjs'
import { checkCoworkBrief } from './check-cowork-brief.mjs'
import { checkCoworkStaged } from './check-cowork-staged.mjs'
import { checkResearchMainlineStrategyState } from './check-research-mainline-strategy.mjs'
import { withEp64CardAuthority, requireEp64CardAuthority, treeSnapshot, assertAllowedChanges, auditedChild, RESCUE_DIR } from './lib/ep64-card-rescue-authority.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const SLOT = Object.freeze({ episodeArg: 'ep64', lane: 'release', week: '2026-10-12', baseline: '2026-10-08', end: '2026-10-16' })
const fail = reason => { throw Error(`EP64_RESCUE_STOP ${reason}`) }
const roleNames = ['friday_carousel', 'weekly_event_review', 'weekly_taiwan_watch']
const commonAllowed = rel => rel === `${RESCUE_DIR}/events.jsonl` || /^data\/ep64-card-rescue\/audit-\d+\.json$/u.test(rel)
  || rel === `${RESCUE_DIR}/children` || /^data\/ep64-card-rescue\/children\/[a-f0-9-]{36}\.json$/u.test(rel)
const CHILD_SUPERVISOR = path.join(import.meta.dirname, 'lib/ep64-producer-child.py')
export const releaseWriteAllowed = rel => commonAllowed(rel)
  || /^ep64\/(?:(?:recording-)?market-pack(?:\.draft)?\.json|biaotai-scan\.(?:json|md)|selection-(?:first-pass|preflight|finalization)\.json|production-run-receipt\.json)$/u.test(rel)
  || ['data/raw', '.cache', '.cache/official'].includes(rel)
  || /^data\/raw\/[a-f0-9]{64}\.json$/u.test(rel)
  || rel === `${RESCUE_DIR}/scanner-cache` || rel === `${RESCUE_DIR}/scanner-source-manifest.json`
  || /^data\/ep64-card-rescue\/scanner-cache\/[A-Za-z0-9_.-]+\.json$/u.test(rel)
  || rel === '.cache/official/tpex_master.json'
  || /^\.cache\/official\/(?:mi|fmtqik|bfi|t86|tpex_hl|tpex_q|tpex_index|tpex_insti|tpex_detail)_202610(?:08|09|12|13|14|15|16)\.json$/u.test(rel)
  || /^tools\/biaotai-(?:history\.json|policy-ledger\.jsonl)$/u.test(rel)
  || rel === 'data/strategy-evaluation/.loop.lock'
  || /^data\/strategy-evaluation\/(?:issuance-(?:cache|index)|a3-a2-issuance-(?:cache|index))\.json$/u.test(rel)
const releaseAllowed = releaseWriteAllowed

export function seedPinnedScannerCache(root, preview, sourceRoot) {
  if (!Array.isArray(preview.sources) || !preview.sources.length) fail('pinned source list missing')
  if (fs.realpathSync(sourceRoot) !== path.resolve(sourceRoot)) fail('pinned source cache alias')
  const files = new Map()
  for (const source of preview.sources) {
    const file = source.cache
    if (typeof file !== 'string' || path.dirname(file) !== path.resolve(sourceRoot)
      || !/^[A-Za-z0-9_.-]+\.json$/u.test(path.basename(file))
      || !/^[a-f0-9]{64}$/u.test(source.sha256 ?? '') || fs.lstatSync(file).isSymbolicLink()) fail('pinned source path')
    const bytes = fs.readFileSync(file)
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== source.sha256) fail(`pinned source SHA ${file}`)
    const prior = files.get(path.basename(file))
    if (prior && prior.sha256 !== source.sha256) fail('pinned source collision')
    files.set(path.basename(file), { file, bytes, sha256: source.sha256 })
  }
  const directory = path.join(root, RESCUE_DIR, 'scanner-cache')
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 })
  for (const [name, source] of files) {
    const target = path.join(directory, name)
    fs.writeFileSync(target, source.bytes, { flag: 'wx', mode: 0o600 })
    if (crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex') !== source.sha256) fail(`pinned source copy SHA ${target}`)
    if (crypto.createHash('sha256').update(fs.readFileSync(source.file)).digest('hex') !== source.sha256) fail(`pinned source drift ${source.file}`)
  }
  fs.writeFileSync(path.join(root, RESCUE_DIR, 'scanner-source-manifest.json'), JSON.stringify({
    copied_at: new Date().toISOString(), scope: 'exact original cache bytes; not a new fetch',
    sources: [...files].map(([name, value]) => ({ source: value.file, path: `${RESCUE_DIR}/scanner-cache/${name}`, sha256: value.sha256, bytes: value.bytes.length })),
  }, null, 2), { flag: 'wx', mode: 0o600 })
}

export function verifyReleaseRaw(root, before, after) {
  for (const rel of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!rel.startsWith('data/raw/') || before[rel] === after[rel]) continue
    if (Object.hasOwn(before, rel)) fail(`existing raw changed: ${rel}`)
    const match = /^data\/raw\/([a-f0-9]{64})\.json$/u.exec(rel)
    const file = path.join(root, rel)
    if (!match || !fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink()
      || crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== match[1]) fail(`raw SHA: ${rel}`)
  }
}

// Q1 keeps its separately verified issuance. Never substitute the scanner Q1.
export function verifyPinnedPreviewProjection(preview, scan) {
  if (!/^[a-f0-9]{64}$/u.test(preview.selection_snapshot_sha256 ?? '')
    || scan.selection_snapshot_sha256 !== preview.selection_snapshot_sha256) fail('preview selection snapshot changed')
  const fields = ['stock_id', 'name', 'market', 'foreign_lots', 'trust_lots', 'adjusted_return_pct']
  for (const name of ['expressed_ranking', 'flow_out_ranking', 'divergence_ranking']) {
    const projection = value => {
      if (!Array.isArray(value[name])) fail(`preview missing ${name}`)
      return value[name].map(row => Object.fromEntries(fields.map(key => {
        if (!Object.hasOwn(row, key)) fail(`preview ${name} missing ${key}`)
        if (key.endsWith('_lots') || key === 'adjusted_return_pct') {
          if (typeof row[key] !== 'number' || !Number.isFinite(row[key])) fail(`preview invalid ${key}`)
        }
        return [key, row[key]]
      })))
    }
    if (!isDeepStrictEqual(projection(preview), projection(scan))) fail(`preview ${name} roster or numbers changed`)
  }
}

// A second original draft round is allowed only after a completed first draft
// rejection. Every source, worker, release and budget guard still runs again.
export async function runRemainingCardRounds(run, readState) {
  const labels = ['claude-release-attestation', 'codex-release-attestation']
  let result
  // Two production rounds plus the original frozen-attestation retry. The
  // existing worker owns all counters and verifies the same source each time.
  for (let call = 0; call < 3; call++) {
    const prior = structuredClone(readState() ?? { attempts: 0 })
    const before = prior.attempts ?? 0
    result = await run()
    const after = readState()
    if (!after || after.active_child) break
    const draftRetry = result.status === 'REVIEW_REQUIRED' && result.reason === 'draft_review_rejected'
      && before === 0 && after.attempts === 1 && result.attempts === 1
      && !after.draft_acceptance && !after.last_verified_source_digest
    const pending = after.awaiting_attestation
    const count = (state, label) => state.release_attestation_launches?.[label] ?? 0
    const bounded = labels.every(label => Number.isInteger(count(after, label))
      && count(after, label) >= count(prior, label) && count(after, label) <= 2)
    const attestationRetry = result.status === 'RELEASE_FROZEN_AWAITING_ATTESTATION'
      && typeof after.draft_acceptance === 'string' && after.draft_acceptance.length > 0
      && Number.isInteger(after.attempts) && after.attempts >= before && after.attempts <= 2
      && Array.isArray(pending) && pending.length > 0 && pending.every(label => labels.includes(label))
      && bounded && pending.some(label => count(after, label) > count(prior, label) && count(after, label) < 2)
    if (!draftRetry && !attestationRetry) break
  }
  return result
}
export const cardWriteAllowed = rel => commonAllowed(rel)
  || rel === 'data/card-jobs' || rel === 'data/card-jobs/ep64' || rel.startsWith('data/card-jobs/ep64/')
  || /^ep64\/(?:下週族群風向|每週台股大小事|上週大小事開獎)(?:\/|$)/u.test(rel)
  || /^ep64\/(?:frozen-calls|forecast-contracts|published-calls|card-render-receipt|card-process-receipt|visual-signoff|deliverables)\.json$/u.test(rel)
  || rel === 'ep64/card-qa.config.json'
  || /^ep64\/(?:selection-validation-issuance|biaotai-legacy-comparison-(?:population|issuance))\.json$/u.test(rel)
  || rel === 'ep64/biaotai-legacy-comparison-errors.jsonl'
  || rel === 'data/strategy-evaluation/biaotai-legacy-comparison-index.jsonl'
  || ['.tmp/friday-carousel-review', '.tmp/friday-carousel-review/ep64'].includes(rel)
  || /^\.tmp\/friday-carousel-review\/ep64\/(?:rendered|failed-attempt)-\d{8}T\d{9}Z-[a-f0-9]{8}(?:\/[^/]+\.(?:png|html|json))?$/u.test(rel)
  || rel === 'ep64/reviews' || /^ep64\/reviews\/(?:claude|codex)-release-attest-[12]\.md$/u.test(rel)
const cardAllowed = cardWriteAllowed

// runSlotShell's existing synchronous runner has no per-child hook. Temporarily
// audit its actual spawnSync binding, restore in finally, and never cross await
// while patched. The existing DAG/finalization/registration remain authoritative.
export function runAuditedSlot(root, allowed, run = () => runSlotShell({ podcastDir: root, ...SLOT }),
  beforeChild = () => {}, record = () => {}, producerFd = null) {
  const original = childProcess.spawnSync
  childProcess.spawnSync = (...args) => {
    beforeChild()
    const before = treeSnapshot(root)
    try {
      if (producerFd === null) return original(...args)
      const [file, commandArgs, options = {}] = args
      let actualArgs = commandArgs
      if (path.basename(file) === 'python3' && path.basename(commandArgs[0] ?? '') === 'scan_biaotai.py') {
        if (commandArgs.includes('--cache-dir')) fail('unexpected scanner cache override')
        actualArgs = [...commandArgs, '--cache-dir', path.join(root, RESCUE_DIR, 'scanner-cache')]
      }
      return original('python3', [CHILD_SUPERVISOR, root, '1200', file, ...actualArgs], {
        ...options, detached: true, stdio: ['pipe', 'pipe', 'pipe', producerFd],
      })
    }
    finally {
      const after = treeSnapshot(root)
      record(before, after, { file: args[0], args: args[1] })
      assertAllowedChanges(before, after, allowed)
      beforeChild()
    }
  }
  syncBuiltinESMExports()
  try { return run() }
  finally { childProcess.spawnSync = original; syncBuiltinESMExports() }
}

export async function runEp64CardRescue({ podcastDir = ROOT, expectedStagedScriptSha } = {}) {
  const root = path.resolve(podcastDir)
  return withEp64CardAuthority(root, expectedStagedScriptSha, async capability => {
    let protectedBefore = null
    let allowedChanges = () => false
    let assertManifest = () => {}
    const current = () => {
      const context = requireEp64CardAuthority(capability, root)
      if (protectedBefore) assertAllowedChanges(protectedBefore, treeSnapshot(root), allowedChanges)
      assertManifest()
      return context
    }
    let sequence = 0
    const event = value => fs.appendFileSync(path.join(root, RESCUE_DIR, 'events.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), ...value })}\n`)
    const record = (before, after, child) => {
      const file = `audit-${++sequence}.json`
      fs.writeFileSync(path.join(root, RESCUE_DIR, file), JSON.stringify({ child, before, after }, null, 2), { flag: 'wx', mode: 0o600 })
      event({ child, snapshot: file })
      verifyReleaseRaw(root, before, after)
    }
    const audit = async (label, allowed, fn) => {
      current()
      try { return await auditedChild(root, allowed, fn, (before, after) => record(before, after, { label })) }
      finally { current() }
    }
    try {
      protectedBefore = treeSnapshot(root)
      allowedChanges = commonAllowed
      // Do this before any producer or paid call. A stale brief/staged research
      // is a STOP, never a reason to rebuild it or repair the manuscript here.
      await audit('research-input-check', commonAllowed, () => runAuditedSlot(root, commonAllowed, () => {
        if (hasFridayCopy(root, 'ep64')) fail('已有 copy amendment，不能混入本次 card-only rescue')
        const brief = checkCoworkBrief({ podcastDir: root, episodeArg: 'ep64', phase: 'research' })
        const staged = checkCoworkStaged({ podcastDir: root, episodeArg: 'ep64', phase: 'research' })
        if (!brief.ok || !staged.ok) fail(`既有 research gate 未過，禁止改稿／重綁 brief：${[...brief.errors, ...staged.errors].join('; ')}`)
        const index = JSON.parse(fs.readFileSync(path.join(root, 'data/strategy-evaluation/research-mainline-shadow-index.json')))
        if (!index.entries?.find(entry => entry.episode === 'ep64')?.issuance_ref) fail('缺原有 Q1 issuance，不建立替代名單')
        checkResearchMainlineStrategyState(root, 'ep64')
      }, current, record, current().producerFd))
      const status = runSlotShell({ podcastDir: root, ...SLOT, status: true })
      if (!isDeepStrictEqual([...status.requiredArtifactIds].sort(), ['biaotaiScan', 'marketPack', 'recordingMarketPack'])) fail('release producer contract changed')
      // Keep all manuscript descriptors and all pre-existing review originals.
      const manifestFile = path.join(root, 'ep64/deliverables.json')
      const oldManifest = JSON.parse(fs.readFileSync(manifestFile))
      const manuscript = value => ({ ...value, artifacts: Object.fromEntries(Object.entries(value.artifacts ?? {}).filter(([role]) => !roleNames.includes(role))) })
      assertManifest = () => {
        if (!isDeepStrictEqual(manuscript(oldManifest), manuscript(JSON.parse(fs.readFileSync(manifestFile))))) fail('deliverables 非圖卡 descriptor 改變')
      }
      const originalReviews = treeSnapshot(root)
      const allowedCardChange = rel => cardAllowed(rel) && !(rel.startsWith('ep64/reviews/') && Object.hasOwn(originalReviews, rel))
      allowedChanges = releaseAllowed
      const preview = JSON.parse(fs.readFileSync(path.join(root, 'ep64/biaotai-preview/generations/g1792148664384-896380-defec415/biaotai-scan.json')))
      await audit('freeze-scanner-cache', releaseAllowed, () => seedPinnedScannerCache(root, preview,
        path.resolve(root, '../../../.tmp/biaotai-cache')))
      const release = await audit('release', releaseAllowed, () => runAuditedSlot(root, releaseAllowed, undefined, current, record, current().producerFd))
      event({ phase: 'release', status: release.release_data_status, failures: release.failures })
      if (release.release_data_status !== 'READY' || release.failures.length) fail('release 原檢查未通過；保留一次性現場，不重跑')
      verifyPinnedPreviewProjection(preview, JSON.parse(fs.readFileSync(path.join(root, 'ep64/biaotai-scan.json'))))
      event({ phase: 'preview-projection', status: 'EXACT_Q234_MATCH', selection_snapshot_sha256: preview.selection_snapshot_sha256 })
      allowedChanges = rel => releaseAllowed(rel) || allowedCardChange(rel)
      let postChildError = null
      const runner = async (file, args, options) => {
        current()
        const before = treeSnapshot(root)
        const seconds = (options.timeoutMs ?? 20 * 60_000) / 1000
        const response = await runChild('python3', [CHILD_SUPERVISOR, root, String(seconds), file, ...args],
          { ...options, timeoutMs: null, inheritedFd: current().producerFd })
        try {
          const after = treeSnapshot(root)
          record(before, after, { file, args })
          assertAllowedChanges(before, after, allowedCardChange)
          current()
        } catch (error) { postChildError = error }
        return response
      }
      const afterChild = () => {
        if (postChildError) throw postChildError
        current()
      }
      const readCardState = () => {
        try { return JSON.parse(fs.readFileSync(path.join(root, 'data/card-jobs/ep64/latest.json'))) }
        catch (error) { if (error.code === 'ENOENT') return null; throw error }
      }
      const cards = await runRemainingCardRounds(() => audit('cards', allowedCardChange, () => runCardJob({ podcastDir: root,
        episodeArg: 'ep64', now: new Date(), rescueAuthority: capability, runner, afterChild })), readCardState)
      const nextManifest = JSON.parse(fs.readFileSync(manifestFile))
      if (!isDeepStrictEqual(manuscript(oldManifest), manuscript(nextManifest))) fail('deliverables 非圖卡 descriptor 改變')
      event({ phase: 'cards', result: cards })
      if (!['CARDS_VERIFIED', 'ALREADY_VERIFIED'].includes(cards.status)) fail(`cards=${cards.status}；原檢查／語意 gate 保留，不改稿，不重跑`)
      if (!isDeepStrictEqual([...cards.expected_roles].sort(), [...roleNames].sort())) fail('週五三組 inventory 不完整')
      return { status: cards.status, scope: 'EP64 card-only; no manuscript adoption, recording, Notion or delivery', cards }
    } catch (error) {
      event({ status: 'STOP', error: error.message })
      throw error
    }
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2)
    if (args.length !== 2 || args[0] !== '--expected-staged-script-sha' || !/^[a-f0-9]{64}$/u.test(args[1])) {
      fail('Usage: node tools/ep64-card-rescue.mjs --expected-staged-script-sha <SHA256>')
    }
    process.stdout.write(`${JSON.stringify(await runEp64CardRescue({ expectedStagedScriptSha: args[1] }), null, 2)}\n`)
  } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1 }
}
