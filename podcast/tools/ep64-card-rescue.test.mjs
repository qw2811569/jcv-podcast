import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { runCardJob } from './run-podcast-card-job.mjs'

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep64-card-rescue-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}

test('ordinary card entry rejects a forged rescue boolean or object before reading inputs', async () => {
  for (const rescueAuthority of [true, {}, { episode: 'ep64', authorized: true }]) {
    await assert.rejects(runCardJob({ podcastDir: '/nonexistent', workspaceRoot: '/nonexistent', rescueAuthority }), /EP64_RESCUE_CAPABILITY/)
  }
})

test('release audit stops before a second subprocess after a forbidden first-child write', async t => {
  let runAuditedSlot
  try { ({ runAuditedSlot } = await import('./ep64-card-rescue.mjs')) }
  catch (error) { if (error.code === 'ERR_MODULE_NOT_FOUND') assert.fail('缺少 release child audit'); throw error }
  const root = fixture(t)
  const draft = path.join(root, 'draft.md')
  const later = path.join(root, 'second-child')
  fs.writeFileSync(draft, 'original')
  assert.throws(() => runAuditedSlot(root, () => false, () => {
    spawnSync(process.execPath, ['-e', 'require("node:fs").writeFileSync(process.argv[1],"changed")', draft])
    spawnSync(process.execPath, ['-e', 'require("node:fs").writeFileSync(process.argv[1],"ran")', later])
  }), /EP64_RESCUE_PROTECTED_DRIFT.*draft.md/)
  assert.equal(fs.existsSync(later), false)
  assert.equal(spawnSync(process.execPath, ['-e', 'process.stdout.write("restored")'], { encoding: 'utf8' }).stdout, 'restored')
})

test('normal CLI card path retains the author marker and weekend cutoff', async t => {
  const root = fixture(t)
  fs.mkdirSync(path.join(root, 'tools'))
  fs.copyFileSync(path.join(import.meta.dirname, 'episode-types.json'), path.join(root, 'tools/episode-types.json'))
  fs.mkdirSync(path.join(root, 'ep64/cowork'), { recursive: true })
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ schema_version: 1, active_episode: 'ep64', episodes: {
    ep64: { episode: 64, status: 'in_production', air_date: '2026-10-16', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep63', exception: null },
  } }))
  const marker = path.join(root, 'ep64/cowork/author-transaction.json')
  fs.writeFileSync(marker, 'original transaction')
  const ordinary = await runCardJob({ podcastDir: root, workspaceRoot: root, episodeArg: 'ep64', now: new Date('2026-10-16T21:00:00+08:00') })
  assert.equal(ordinary.status, 'AUTHOR_TRANSACTION_BLOCKED')
  const weekend = await runCardJob({ podcastDir: root, workspaceRoot: root, episodeArg: 'ep64', now: new Date('2026-10-18T12:00:00+08:00') })
  assert.equal(weekend.reason, 'card_deadline_passed_unverified')
  assert.equal(fs.readFileSync(marker, 'utf8'), 'original transaction')
  assert.equal(fs.existsSync(path.join(root, 'data/card-jobs')), false)
})

test('missing market packs can use the original release producer without permitting manuscript writes', async t => {
  const { releaseWriteAllowed, verifyReleaseRaw } = await import('./ep64-card-rescue.mjs')
  for (const rel of ['ep64/market-pack.draft.json', 'ep64/market-pack.json', 'ep64/recording-market-pack.draft.json', 'ep64/recording-market-pack.json', '.cache/official/t86_20261016.json']) assert.equal(releaseWriteAllowed(rel), true)
  for (const rel of ['ep64/draft.md', 'ep64/cowork/staged/broadcast-script.md', 'ep62/market-pack.json', '.cache/official/t86_20261019.json']) assert.equal(releaseWriteAllowed(rel), false)
  const root = fixture(t)
  fs.mkdirSync(path.join(root, 'data/raw'), { recursive: true })
  const crypto = await import('node:crypto')
  const bytes = '{"synthetic":true}'
  const digest = crypto.createHash('sha256').update(bytes).digest('hex')
  const rel = `data/raw/${digest}.json`
  fs.writeFileSync(path.join(root, rel), bytes)
  assert.doesNotThrow(() => verifyReleaseRaw(root, {}, { [rel]: 'file' }))
  assert.throws(() => verifyReleaseRaw(root, { [rel]: 'old' }, { [rel]: 'changed' }), /existing raw/)
  fs.writeFileSync(path.join(root, rel), 'corrupt')
  assert.throws(() => verifyReleaseRaw(root, {}, { [rel]: 'file' }), /raw SHA/)
})

test('final selection must preserve pinned preview Q2-Q4 order and every displayed number', async () => {
  const { verifyPinnedPreviewProjection } = await import('./ep64-card-rescue.mjs')
  const row = { stock_id: '9991', name: '合成甲', market: '上市', foreign_lots: 12.34, trust_lots: -3, adjusted_return_pct: 1.2 }
  const preview = { selection_snapshot_sha256: 'a'.repeat(64), expressed_ranking: [row], flow_out_ranking: [], divergence_ranking: [] }
  const same = structuredClone(preview)
  assert.doesNotThrow(() => verifyPinnedPreviewProjection(preview, same))
  for (const key of ['name', 'foreign_lots', 'trust_lots', 'adjusted_return_pct']) {
    const changed = structuredClone(same); changed.expressed_ranking[0][key] = key === 'name' ? '別名' : 999
    assert.throws(() => verifyPinnedPreviewProjection(preview, changed), /preview/)
  }
  const changed = structuredClone(same); changed.selection_snapshot_sha256 = 'b'.repeat(64)
  assert.throws(() => verifyPinnedPreviewProjection(preview, changed), /preview/)
})

test('one rescue may use the existing second draft round, while source errors and exhausted budget stop', async () => {
  const { runRemainingCardRounds } = await import('./ep64-card-rescue.mjs')
  let calls = 0, state = { attempts: 0, model_usage_history: ['original'] }
  const result = await runRemainingCardRounds(async () => {
    calls++; state = { ...state, attempts: calls, model_usage_history: [...state.model_usage_history, `round-${calls}`] }
    return { status: calls === 1 ? 'REVIEW_REQUIRED' : 'CARDS_VERIFIED', reason: calls === 1 ? 'draft_review_rejected' : undefined, attempts: calls }
  }, () => state)
  assert.equal(result.status, 'CARDS_VERIFIED'); assert.equal(calls, 2)
  assert.deepEqual(state.model_usage_history, ['original', 'round-1', 'round-2'])
  for (const initial of [0, 2]) {
    let invoked = 0
    const stopped = await runRemainingCardRounds(async () => { invoked++; return { status: 'INPUT_CHANGED_REVIEW_REQUIRED', attempts: initial } }, () => ({ attempts: initial }))
    assert.equal(stopped.status, 'INPUT_CHANGED_REVIEW_REQUIRED'); assert.equal(invoked, 1)
  }
  let invoked = 0
  await runRemainingCardRounds(async () => { invoked++; return { status: 'REVIEW_REQUIRED', reason: 'draft_review_rejected', attempts: 1 } }, () => ({ attempts: 1 }))
  assert.equal(invoked, 1, 'no attempt progress must not launch another round')
})

test('a killed rescue parent cannot release the producer lease while a detached descendant still writes', { timeout: 10000 }, async t => {
  const { spawn } = await import('node:child_process')
  const root = fixture(t)
  const started = path.join(root, 'started'), late = path.join(root, 'late')
  const authority = new URL('./lib/ep64-card-rescue-authority.mjs', import.meta.url).href
  const entry = new URL('./ep64-card-rescue.mjs', import.meta.url).href
  const background = 'setTimeout(()=>require("node:fs").writeFileSync(process.argv[1],"done"),900)'
  const writer = `const fs=require("node:fs"),cp=require("node:child_process");cp.spawn(process.execPath,["-e",${JSON.stringify(background)},process.argv[2]],{detached:true,stdio:"ignore"}).unref();fs.writeFileSync(process.argv[1],"started")`
  const source = `const [a,e,r,w,s,l]=process.argv.slice(1);process.argv=[process.argv[0],process.execPath];const {withProducerFlock}=await import(a);const {runAuditedSlot}=await import(e);const cp=await import('node:child_process');await withProducerFlock(r,async(held,fd)=>runAuditedSlot(r,()=>true,()=>cp.spawnSync(process.execPath,['-e',w,s,l]),held,()=>{},fd))`
  const parent = spawn(process.execPath, ['--input-type=module', '-e', source, authority, entry, root, writer, started, late], { stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostics = ''
  parent.stderr.on('data', bytes => { diagnostics += bytes })
  t.after(() => { try { parent.kill('SIGKILL') } catch {} })
  const until = async predicate => {
    const deadline = Date.now() + 5000
    while (!predicate()) { if (Date.now() > deadline || parent.exitCode !== null && !fs.existsSync(started)) assert.fail(`fixture drain timed out: ${diagnostics}`); await new Promise(resolve => setTimeout(resolve, 10)) }
  }
  await until(() => fs.existsSync(started))
  parent.kill('SIGKILL')
  await new Promise(resolve => parent.once('close', resolve))
  const lock = path.join(root, '.tmp/post-close/producer.lock')
  const probe = () => spawnSync('/usr/bin/flock', ['-n', '-E', '75', lock, '/usr/bin/true']).status
  assert.equal(probe(), 75, 'supervisor must retain the real original flock')
  await until(() => fs.existsSync(late))
  await until(() => probe() === 0)
  assert.equal(fs.readFileSync(late, 'utf8'), 'done')
  const dir = path.join(root, 'data/ep64-card-rescue/children')
  const receipts = fs.readdirSync(dir).map(name => JSON.parse(fs.readFileSync(path.join(dir, name))))
  assert.equal(receipts.length, 1)
  assert.equal(receipts[0].status, 'DRAINED')
})

test('scanner cache is an exact private copy of pinned generation sources and never overwrites originals', async t => {
  const { seedPinnedScannerCache } = await import('./ep64-card-rescue.mjs')
  const crypto = await import('node:crypto')
  const root = fixture(t), source = path.join(root, 'original-cache')
  fs.mkdirSync(source)
  const bytes = '{"date":"20261016","synthetic":true}'
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex')
  const file = path.join(source, 't86_20261016.json')
  fs.writeFileSync(file, bytes)
  const preview = { sources: [{ cache: file, sha256 }] }
  seedPinnedScannerCache(root, preview, source)
  assert.equal(fs.readFileSync(path.join(root, 'data/ep64-card-rescue/scanner-cache/t86_20261016.json'), 'utf8'), bytes)
  assert.equal(fs.readFileSync(file, 'utf8'), bytes)
  const other = fixture(t)
  assert.throws(() => seedPinnedScannerCache(other, { sources: [{ cache: file, sha256: 'a'.repeat(64) }] }, source), /pinned source/)
  assert.equal(fs.existsSync(path.join(other, 'data/ep64-card-rescue/scanner-cache')), false)
})

test('supervisor deadline drains its own detached descendants and records timeout with the lease held', { timeout: 10000 }, async t => {
  const { withProducerFlock } = await import('./lib/ep64-card-rescue-authority.mjs')
  const { runChild } = await import('./lib/run-child.mjs')
  const root = fixture(t), late = path.join(root, 'must-not-write')
  const background = 'setTimeout(()=>require("node:fs").writeFileSync(process.argv[1],"bad"),1200)'
  const writer = `require("node:child_process").spawn(process.execPath,["-e",${JSON.stringify(background)},process.argv[1]],{detached:true,stdio:"ignore"}).unref()`
  await withProducerFlock(root, async (_, fd) => {
    const result = await runChild('python3', [path.join(import.meta.dirname, 'lib/ep64-producer-child.py'), root, '0.15', process.execPath, '-e', writer, late],
      { cwd: root, log: path.join(root, 'child.log'), inheritedFd: fd, timeoutMs: null })
    assert.equal(result.code, 124); assert.equal(result.group_gone, true)
    assert.equal(spawnSync('/usr/bin/flock', ['-n', '-E', '75', path.join(root, '.tmp/post-close/producer.lock'), '/usr/bin/true']).status, 75)
  })
  assert.equal(fs.existsSync(late), false)
  const directory = path.join(root, 'data/ep64-card-rescue/children')
  const receipt = JSON.parse(fs.readFileSync(path.join(directory, fs.readdirSync(directory)[0])))
  assert.equal(receipt.status, 'DRAINED'); assert.equal(receipt.timed_out, true)
})

test('renderer may save EP64 240px thumbnails and failure evidence without opening other tmp scopes', async () => {
  const { cardWriteAllowed } = await import('./ep64-card-rescue.mjs')
  for (const rel of ['.tmp/friday-carousel-review', '.tmp/friday-carousel-review/ep64', '.tmp/friday-carousel-review/ep64/rendered-20261016T123456789Z-deadbeef', '.tmp/friday-carousel-review/ep64/rendered-20261016T123456789Z-deadbeef/EP64-01-240.png', '.tmp/friday-carousel-review/ep64/failed-attempt-20261016T123456789Z-deadbeef/failure.json']) assert.equal(cardWriteAllowed(rel), true, rel)
  for (const rel of ['.tmp/anything', '.tmp/friday-carousel-review/ep65/a.png', '.tmp/friday-carousel-review/ep64/arbitrary/a.png', '.tmp/friday-carousel-review/ep64/rendered-20261016T123456789Z-deadbeef/program.mjs', 'ep64/cowork/staged/broadcast-script.md']) assert.equal(cardWriteAllowed(rel), false, rel)
})

test('a remaining frozen attestation can resume without buying a third production round', async () => {
  const { runRemainingCardRounds } = await import('./ep64-card-rescue.mjs')
  let calls = 0, state = { attempts: 0 }
  const result = await runRemainingCardRounds(async () => {
    calls++
    if (calls === 1) state = { attempts: 1, status: 'REVIEW_REQUIRED', reason: 'draft_review_rejected' }
    else if (calls === 2) state = { attempts: 2, status: 'RELEASE_FROZEN_AWAITING_ATTESTATION', draft_acceptance: 'accepted.json', awaiting_attestation: ['claude-release-attestation'], release_attestation_launches: { 'claude-release-attestation': 1 } }
    else state = { ...state, status: 'CARDS_VERIFIED', release_attestation_launches: { 'claude-release-attestation': 2 } }
    return state
  }, () => state)
  assert.equal(result.status, 'CARDS_VERIFIED'); assert.equal(state.attempts, 2); assert.equal(calls, 3)
  let invoked = 0
  state = { attempts: 2, draft_acceptance: 'accepted.json', awaiting_attestation: ['claude-release-attestation'], release_attestation_launches: { 'claude-release-attestation': 2 } }
  await runRemainingCardRounds(async () => { invoked++; return { ...state, status: 'RELEASE_FROZEN_AWAITING_ATTESTATION' } }, () => state)
  assert.equal(invoked, 1, 'no third attestation or new production budget')
})
