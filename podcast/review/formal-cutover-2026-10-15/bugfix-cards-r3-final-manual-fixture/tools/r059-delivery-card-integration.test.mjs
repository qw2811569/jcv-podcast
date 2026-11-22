import crypto from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { runDeliveryJob, deliveryInputs, inspectDeliveryEvidence } from './run-podcast-delivery-job.mjs'
import { runCardJob, cardSubject, cardSourceSnapshot, inspectCardSets } from './run-podcast-card-job.mjs'
import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { r059JobFixture, digest, readJson, deliveryOriginals, assertDeliveryOriginals } from './testlib/r059-job-fixture.mjs'

// 不傳 marketProjection：所有 job 與 inspector 都走 production 的真 resolver。
// reviewer、guard、Notion 是本機 fixture；recording-ready 是真 gate（兩個旁域工具除外）。
async function acceptedWaitingForGuard(f) {
  f.hooks.beforeAdoption = () => { throw Error('BUSY fixture author guard') }
  const state = await runDeliveryJob(f.options)
  assert.equal(state.status, 'WAITING_COWORK', state.error)
  assert.ok(state.accepted)
  assert.equal(state.attempts, 1)
  assert.equal(f.activity.models, 3)
  assert.equal(f.activity.notionOpens, 0)
  assert.equal(fs.existsSync(path.join(f.root, f.ep, 'draft.md')), false)
  f.hooks.beforeAdoption = null
  return deliveryOriginals(f)
}

function noSuccessReceipt(f) {
  assert.equal(fs.existsSync(path.join(f.root, f.ep, 'cowork/delivery-receipt.json')), false)
  assert.equal(f.state().delivery_receipt_sha256, undefined)
  assert.equal(f.state().pending_receipt_sha256, undefined)
  assert.notEqual(f.state().status, 'DELIVERED')
}

function projectionBlocked(f) {
  const projection = f.resolve()
  assert.equal(projection.status, 'BLOCKED', projection.issues.join('\n'))
  assert.match(projection.issues.join('\n'), /R059/u)
  return projection
}

test('B4 READY EP62 dual briefs: reuse real accepted and deliver through recording READY without new review', async t => {
  const f = r059JobFixture(t), originals = await acceptedWaitingForGuard(f)
  assert.equal(f.resolve().status, 'READY')
  const delivered = await runDeliveryJob(f.options)
  assert.equal(delivered.status, 'DELIVERED', delivered.error)
  assert.deepEqual(f.activity.gates.map(gate => gate.status), ['READY'])
  assert.equal(f.activity.models, 3, 'accepted reuse cannot purchase another review')
  assert.equal(delivered.attempts, 1)
  assertDeliveryOriginals(f, originals)
  assert.equal(inspectDeliveryEvidence(f.root, f.ep).ok, true)
  const receipt = readJson(path.join(f.root, f.ep, 'cowork/delivery-receipt.json'))
  assert.ok(f.activity.remoteWrites > 0)
  const writes = f.activity.remoteWrites
  assert.equal((await runDeliveryJob(f.options)).status, 'DELIVERED')
  assert.equal(f.activity.remoteWrites, writes, 'same page is read back without rewriting')
  assert.equal(f.activity.models, 3)
  assertDeliveryOriginals(f, originals)
  const rechecked = readJson(path.join(f.root, f.ep, 'cowork/delivery-receipt.json'))
  for (const field of ['status', 'script_sha256', 'title_sha256', 'research_sha256']) assert.equal(rechecked[field], receipt[field])
  assert.equal(rechecked.recording_version.projection_sha256, receipt.recording_version.projection_sha256)
})

test('B4 late full pack changes recording mode: old accepted cannot adopt, sync or silently rebind', async t => {
  const f = r059JobFixture(t, { fallback: true }), originals = await acceptedWaitingForGuard(f)
  assert.equal(f.resolve().mode, 'recording_air_date')
  const inputs = deliveryInputs(f.root, f.ep)
  f.arriveFullPack()
  assert.deepEqual(deliveryInputs(f.root, f.ep), inputs, 'new full pack is outside the old required input set')
  const blocked = projectionBlocked(f)
  assert.match(blocked.issues.join('\n'), /受控修訂.*不得無聲刷新/u)
  const result = await runDeliveryJob(f.options)
  assert.equal(result.status, 'DELIVERY_REPAIR_REQUIRED', result.error)
  assert.match(result.error, /^DELIVERY_MARKET_PROJECTION_BLOCKED BLOCKED/u)
  assert.equal(f.activity.models, 3)
  assert.equal(f.activity.notionOpens, 0)
  assert.equal(f.activity.remoteWrites, 0)
  assert.equal(fs.existsSync(path.join(f.root, f.ep, 'draft.md')), false)
  noSuccessReceipt(f)
  assertDeliveryOriginals(f, originals)
  // 再跑只擋下；原 brief／accepted／reviews 不會被無聲換成 full 版本。
  assert.notEqual((await runDeliveryJob(f.options)).status, 'DELIVERED')
  assertDeliveryOriginals(f, originals)
  assert.equal(f.activity.models, 3)
})

test('B4 source changes after signed acceptance but before adoption: real resolver stops canonical writes', async t => {
  const f = r059JobFixture(t, { fallback: true })
  let originals, beforeInputs
  f.hooks.beforeAdoption = () => {
    originals = deliveryOriginals(f)
    beforeInputs = deliveryInputs(f.root, f.ep)
    f.arriveFullPack()
  }
  const result = await runDeliveryJob(f.options)
  assert.ok(originals, 'must reach the actual accepted-to-adoption seam')
  assert.deepEqual(deliveryInputs(f.root, f.ep).$cowork_self_review, beforeInputs.$cowork_self_review)
  assert.equal(result.status, 'DELIVERY_REPAIR_REQUIRED', result.error)
  assert.match(result.error, /^DELIVERY_MARKET_PROJECTION_BLOCKED BLOCKED/u)
  assert.equal(f.activity.gates.length, 0)
  assert.equal(fs.existsSync(path.join(f.root, f.ep, 'draft.md')), false)
  assert.equal(f.activity.notionOpens, 0)
  assert.equal(f.activity.remoteWrites, 0)
  noSuccessReceipt(f)
  assertDeliveryOriginals(f, originals)
  projectionBlocked(f)
})

test('B4 source changes after recording READY but before Notion: zero client opens and no success receipt', async t => {
  const f = r059JobFixture(t, { fallback: true })
  let originals
  f.hooks.afterRecordingGate = () => { originals = deliveryOriginals(f); f.arriveFullPack() }
  const result = await runDeliveryJob(f.options)
  assert.ok(originals, 'must reach real recording READY before changing the source inventory')
  assert.deepEqual(f.activity.gates.map(gate => gate.status), ['READY'])
  assert.equal(result.status, 'DELIVERY_REPAIR_REQUIRED', result.error)
  assert.match(result.error, /^DELIVERY_MARKET_PROJECTION_BLOCKED BLOCKED/u)
  assert.equal(f.activity.notionOpens, 0)
  assert.equal(f.activity.remoteWrites, 0)
  assert.equal(fs.readFileSync(path.join(f.root, f.ep, 'draft.md'), 'utf8'), f.script)
  noSuccessReceipt(f)
  assertDeliveryOriginals(f, originals)
  projectionBlocked(f)
})

test('B4 source changes during Notion: preserve acceptance and refuse the final success receipt', async t => {
  const f = r059JobFixture(t, { fallback: true })
  let originals
  f.hooks.duringNotion = () => {
    if (originals) return
    originals = deliveryOriginals(f)
    f.arriveFullPack()
  }
  const result = await runDeliveryJob(f.options)
  assert.ok(originals, 'must enter actual syncRecordingNotion')
  assert.equal(result.status, 'DELIVERY_REPAIR_REQUIRED', result.error)
  assert.match(result.error, /^DELIVERY_MARKET_PROJECTION_BLOCKED BLOCKED/u)
  assert.ok(f.activity.remoteWrites > 0, 'remote writes before detection cannot be described as rolled back')
  assert.ok(result.notion.readback_at)
  noSuccessReceipt(f)
  assertDeliveryOriginals(f, originals)
  projectionBlocked(f)
})

for (const seam of ['adoption', 'Notion']) {
  test(`B4 ${seam} source bytes drift: changed sector-board preserves both briefs, accepted and reviews`, async t => {
    const f = r059JobFixture(t)
    let originals
    const drift = () => { originals = deliveryOriginals(f); fs.appendFileSync(f.boardFile, '\n') }
    if (seam === 'adoption') f.hooks.beforeAdoption = drift
    else f.hooks.afterRecordingGate = drift
    const result = await runDeliveryJob(f.options)
    assert.ok(originals, `must reach ${seam} seam`)
    assert.equal(result.status, 'DELIVERY_REPAIR_REQUIRED', result.error)
    assert.match(result.error, seam === 'adoption' ? /^DELIVERY_MARKET_PROJECTION_BLOCKED BLOCKED/u : /^DELIVERY_INPUT_CHANGED_AFTER_GATE$/u)
    if (seam === 'adoption') assert.equal(fs.existsSync(path.join(f.root, f.ep, 'draft.md')), false)
    else assert.deepEqual(f.activity.gates.map(gate => gate.status), ['READY'])
    assert.equal(f.activity.notionOpens, 0)
    assert.equal(f.activity.remoteWrites, 0)
    assert.equal(f.activity.models, 3)
    noSuccessReceipt(f)
    assertDeliveryOriginals(f, originals)
    projectionBlocked(f)
  })
}

test('B4 delivered EP62 source raw drift: read-only delivery and evidence inspector refuse stale READY', async t => {
  const f = r059JobFixture(t)
  assert.equal((await runDeliveryJob(f.options)).status, 'DELIVERED')
  const originals = deliveryOriginals(f), stateBytes = fs.readFileSync(path.join(f.root, f.job, 'latest.json'))
  const receipt = fs.readFileSync(path.join(f.root, f.ep, 'cowork/delivery-receipt.json'))
  fs.appendFileSync(path.join(f.root, f.projection.raw_sources[0].path), '\n')
  projectionBlocked(f)
  const result = await runDeliveryJob({ ...f.options, check: true })
  assert.equal(result.status, 'REPAIR_REQUIRED')
  assert.match(result.error, /DELIVERY_MARKET_PROJECTION_BLOCKED/u)
  assert.equal(inspectDeliveryEvidence(f.root, f.ep).ok, false)
  assert.deepEqual(fs.readFileSync(path.join(f.root, f.job, 'latest.json')), stateBytes)
  assert.deepEqual(fs.readFileSync(path.join(f.root, f.ep, 'cowork/delivery-receipt.json')), receipt)
  assertDeliveryOriginals(f, originals)
})

async function verifiedCards(f) {
  assert.equal((await runDeliveryJob(f.options)).status, 'DELIVERED')
  const roles = ['weekly_scorecard', 'sector_board'], cardJob = `data/card-jobs/${f.ep}`
  f.write(`${f.ep}/weekly-scorecard-2026-10-13-data.json`, { window: { end: '2026-10-13' } })
  const artifacts = { weekly_scorecard: '每週對帳單/EP62-每週對帳單-2026-10-13.jpg', sector_board: '本週族群榜/EP62-本週族群榜-2026-10-14.jpg' }
  for (const rel of Object.values(artifacts)) f.write(`${f.ep}/${rel}`, 'synthetic fixture pixels; not an image QA claim')
  // R061: a formal sector card carries the episode verdict the producer wrote from the adopted draft.
  f.write(`${f.ep}/${artifacts.sector_board.replace(/\.jpg$/u, '.html')}`, '<div class="card" id="card" data-role="sector_board" data-verdict-mode="episode-verdict" data-episode="EP62"></div>')
  const fileSha = rel => crypto.createHash('sha256').update(fs.readFileSync(path.join(f.root, rel))).digest('hex')
  f.write(`${f.ep}/card-verdict.json`, { schema_version: 'sector-card-verdict/v1', episode: 'EP62', verdict_char: '料', verdict_line: 'Synthetic verdict fixture.',
    sources: { canonical_ranking: { path: `${f.ep}/sector-board.json`, sha256: fileSha(`${f.ep}/sector-board.json`) },
      script: { path: `${f.ep}/draft.md`, sha256: fileSha(`${f.ep}/draft.md`) } } })
  f.write(`${f.ep}/deliverables.json`, { artifacts })
  f.write(`${cardJob}/latest.json`, { status: 'REPAIR_REQUIRED', attempts: 2, model_usage_history: [] })
  const subject = cardSubject(f.root, f.ep, roles), sources = digest(cardSourceSnapshot(f.root, f.ep))
  for (const who of ['claude', 'codex']) f.write(`${cardJob}/manual-${who}-review.md`,
    `Synthetic card review fixture only\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${subject}\nCARD_SOURCE_SHA256: ${sources}\n`)
  const calls = []
  const options = { podcastDir: f.root, workspaceRoot: f.root, now: f.options.now,
    diskSpace: () => ({ ok: true, checks: [] }), runner: async (file, args) => {
      assert.notEqual(file, '/bin/bash', 'cards must consume existing signatures without calling any model')
      calls.push(path.basename(args[0]))
      return { code: 0 }
    } }
  assert.ok(inspectCardSets(f.root, loadEpisodeContract({ podcastDir: f.root, episodeArg: f.ep })).every(set => set.status === 'PRESENT_UNVERIFIED'))
  const result = await runCardJob(options)
  assert.equal(result.status, 'ALREADY_VERIFIED', JSON.stringify(result))
  assert.ok(calls.includes('check-card-qa.mjs'), 'must reach actual card verification flow')
  return { options, cardJob, calls }
}

for (const fastPath of ['check', 'post-deadline']) for (const damage of ['raw', 'checker']) {
  test(`B4 card ${fastPath} ALREADY_VERIFIED: valid EP62 remains green, ${damage} projection failure must block`, async t => {
    const f = r059JobFixture(t), { options, cardJob, calls } = await verifiedCards(f)
    const fastOptions = fastPath === 'check' ? { ...options, check: true }
      : { ...options, now: new Date('2026-10-14T23:30:00+08:00') }
    assert.equal((await runCardJob(fastOptions)).status, 'ALREADY_VERIFIED')
    const originals = deliveryOriginals(f), cardBytes = fs.readFileSync(path.join(f.root, cardJob, 'latest.json'))
    const reviewBytes = ['claude', 'codex'].map(who => fs.readFileSync(path.join(f.root, cardJob, `manual-${who}-review.md`)))
    const beforeCalls = calls.length
    if (damage === 'raw') fs.appendFileSync(path.join(f.root, f.projection.raw_sources[0].path), '\n')
    else {
      const beforeSources = cardSourceSnapshot(f.root, f.ep)
      // 投影 checker 故障時，已簽 source／output hashes 完全不變；只靠快路徑 hash 仍會綠。
      fs.writeFileSync(path.join(f.root, 'tools/check-market-pack.mjs'), 'process.exit(9)\n')
      assert.deepEqual(cardSourceSnapshot(f.root, f.ep), beforeSources)
    }
    projectionBlocked(f)
    const result = await runCardJob(fastOptions)
    assert.equal(result.status, 'INPUT_BLOCKED', JSON.stringify(result))
    assert.equal(result.model_calls, 0)
    assert.match(result.input_errors.join('\n'), /R059/u)
    assert.equal(calls.length, beforeCalls, 'blocked projection precedes every card gate and model')
    assert.deepEqual(fs.readFileSync(path.join(f.root, cardJob, 'latest.json')), cardBytes)
    for (const [i, who] of ['claude', 'codex'].entries()) assert.deepEqual(fs.readFileSync(path.join(f.root, cardJob, `manual-${who}-review.md`)), reviewBytes[i])
    assertDeliveryOriginals(f, originals)
  })
}

// R061: the Wednesday producer writes the sector verdict from the adopted draft; Codex checks it against the script.
test('R061 EP62 週三出卡與審卡指示都帶族群榜定調要求', async t => {
  const f = r059JobFixture(t)
  assert.equal((await runDeliveryJob(f.options)).status, 'DELIVERED')
  const briefs = {}
  const result = await runCardJob({ podcastDir: f.root, workspaceRoot: f.root, now: f.options.now, diskSpace: () => ({ ok: true, checks: [] }),
    runner: async (file, args) => {
      if (file === '/bin/bash') briefs[path.basename(args.at(-1))] = fs.readFileSync(args.at(-1), 'utf8')
      return { code: 0 }
    } })
  assert.ok(briefs['producer-1.md'], JSON.stringify(result).slice(0, 400))
  assert.match(briefs['producer-1.md'], /ep62\/card-verdict\.json.*ep62\/draft\.md|ep62\/draft\.md.*ep62\/card-verdict\.json/su)
  assert.match(briefs['reviewer-1.md'], /card-verdict\.json.*忠於.*draft\.md/su)
})

// Codex／Pi R061 review: a draft adopted while the gates run must not leave a verified receipt for a stale verdict.
test('R061 EP62 驗收 gate 跑到一半換稿：不得寫出已驗收回執', async t => {
  const f = r059JobFixture(t), { options, cardJob } = await verifiedCards(f)
  fs.rmSync(path.join(f.root, cardJob, 'latest.json'))
  f.write(`${cardJob}/latest.json`, { status: 'REPAIR_REQUIRED', attempts: 2, model_usage_history: [] })
  let swapped = false
  const result = await runCardJob({ ...options, runner: async (file, args) => {
    if (!swapped && path.basename(args[0]) === 'check-card-qa.mjs') {
      swapped = true
      fs.appendFileSync(path.join(f.root, f.ep, 'draft.md'), '\n採用後的新版稿。\n')
    }
    return { code: 0 }
  } })
  assert.ok(swapped, 'gate ran')
  assert.ok(!['ALREADY_VERIFIED', 'CARDS_VERIFIED'].includes(result.status), result.status)
  assert.notEqual(JSON.parse(fs.readFileSync(path.join(f.root, cardJob, 'latest.json'), 'utf8')).status, 'CARDS_VERIFIED')
})

test('R061 EP62 已驗卡換稿後再把 HTML 改標 editorial，不能沿用舊簽', async t => {
  const f = r059JobFixture(t), { options } = await verifiedCards(f)
  fs.appendFileSync(path.join(f.root, f.ep, 'draft.md'), '\n採用後的新版稿。\n')
  const html = path.join(f.root, f.ep, '本週族群榜/EP62-本週族群榜-2026-10-14.html')
  fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('episode-verdict', 'editorial'))
  assert.notEqual((await runCardJob({ ...options, check: true })).status, 'ALREADY_VERIFIED')
})
