import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { prepareFutureFridayCardFixture } from './testlib/friday-future-authority-fixture.mjs'

const source = path.resolve(import.meta.dirname, '..')
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
function inventory(root, relative = '') {
  return Object.fromEntries(fs.readdirSync(path.join(root, relative), { withFileTypes: true }).flatMap(entry => {
    const rel = path.posix.join(relative, entry.name)
    if (entry.isDirectory()) return Object.entries(inventory(root, rel))
    return entry.isFile() ? [[rel, sha(fs.readFileSync(path.join(root, rel)))]] : []
  }))
}

test('future Friday authority: true research seal, real Chrome and unchanged authority gates', async t => {
  const f = await prepareFutureFridayCardFixture(t)
  const moduleAt = name => import(pathToFileURL(path.join(f.root, 'tools', name)).href)
  const json = rel => JSON.parse(fs.readFileSync(path.join(f.root, rel)))
  assert.equal(f.episode, 'ep60')
  // A process-only MISSED fixture cannot be authoritative before Friday's
  // deadline. This is the existing legal Saturday continuation, not a new gate.
  assert.equal(f.now.toISOString(), '2026-10-23T16:31:00.000Z')
  assert.equal(f.briefCheck.ok, true)
  assert.equal(f.stagedCheck.ok, true)
  const { verifyResearchCardCompletion } = await moduleAt('lib/research-card-completion.mjs')
  assert.ok(verifyResearchCardCompletion(f.root, f.episode).sha256)
  assert.equal(json('data/author-jobs/ep60/latest.json').status, 'AUTHOR_RUNNING')
  assert.equal(fs.existsSync(path.join(f.root, 'ep60/cowork/author-transaction.json')), true)

  const result = await f.prepareDraft()
  await t.test('positive: original projection validator and original prepare check/plan', async () => {
    assert.deepEqual(result.validation.hybrid.ranking_codes, ['1234', '5678'])
    assert.equal(result.check.status, 'READY')
    assert.equal(result.validation.hybrid.q1_authority, 'process_settlement')
    assert.deepEqual(result.plan.map(row => row.key), ['frozen', 'forecast', 'html', 'card'])
    assert.equal(result.render.receipt.status, 'DRAFT_VISUAL_QA_PASS')
    assert.equal(result.render.receipt.unproven.independent_review.status, 'NOT_PROVEN')
    const { profile_snapshots: profiles } = JSON.parse(fs.readFileSync(path.join(source, 'ep58/forecast-contracts.json')))
    for (const [id, value] of Object.entries(f.input.projection.draft_contracts.profile_snapshots)) assert.deepEqual(value, profiles[id])
    const { fridayFinalizationInputError } = await moduleAt('run-podcast-card-job.mjs')
    assert.equal(fridayFinalizationInputError(f.root, f.episode), null)
  })

  await t.test('positive: official next window skips 2026-10-26(Mon), calendar and policy bytes preserved', () => {
    assert.equal(f.execution.entry_date, '2026-10-27')
    assert.equal(f.execution.exit_date, '2026-10-30')
    assert.deepEqual(f.execution.skipped_closed_dates, ['2026-10-26'])
    assert.deepEqual(f.input.card.dates.prediction_sessions, ['2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30'])
    assert.deepEqual(fs.readFileSync(path.join(f.root, f.calendarRel)), fs.readFileSync(path.join(source, 'tools/fixtures/research-mainline/twse-holiday-schedule-2026.json')))
    assert.equal(f.input.options.closedDayNames['2026-10-26'], '臺灣光復暨金門古寧頭大捷紀念日')
    assert.deepEqual(Object.keys(f.input.options).sort(), ['schema_version', 'episode', 'revealWindows', 'closedDayNames', 'revealCorrection'].sort())
    for (const file of fs.readdirSync(path.join(source, 'data/strategy-evaluation')).filter(name => /^research-mainline-shadow-(?:policy-v\d|v[23]-amendment-authority)/u.test(name))) {
      assert.deepEqual(fs.readFileSync(path.join(f.root, 'data/strategy-evaluation', file)), fs.readFileSync(path.join(source, 'data/strategy-evaluation', file)))
    }
  })

  await t.test('positive: original same-root collector accepts real font copies and eight real PNGs', async () => {
    const { collectFridayCarouselResources, verifyFridayCarouselPng } = await moduleAt('lib/friday-mechanical-release.mjs')
    const resources = collectFridayCarouselResources({ root: f.root, html: result.html })
    assert.equal(resources.filter(name => name.startsWith('vendor/fonts/') && name.endsWith('.ttf')).length, 5)
    for (const rel of resources) {
      const file = path.join(f.root, rel), stat = fs.lstatSync(file)
      assert.equal(stat.isSymbolicLink(), false)
      assert.equal(stat.nlink, 1)
      assert.equal(fs.realpathSync(file), file)
      assert.equal(sha(fs.readFileSync(file)), f.sourceEpoch[rel])
    }
    const receipt = result.render.receipt
    assert.equal(Object.keys(receipt.outputs).length, 5)
    assert.equal(Object.keys(receipt.review_thumbnails_240.files).length, 4)
    for (const [rel, hash] of Object.entries(receipt.outputs).filter(([rel]) => rel.endsWith('.png'))) {
      const raw = fs.readFileSync(path.join(f.root, rel))
      assert.equal(verifyFridayCarouselPng(raw, 1080).sha256, hash)
    }
    for (const [name, hash] of Object.entries(receipt.review_thumbnails_240.files)) {
      const raw = fs.readFileSync(path.join(f.root, receipt.review_thumbnails_240.dir, name))
      assert.equal(verifyFridayCarouselPng(raw, 240).sha256, hash)
    }
    const { cardSourceSnapshot } = await moduleAt('run-podcast-card-job.mjs')
    const collected = cardSourceSnapshot(f.root, f.episode)
    assert.equal(collected[f.calendarRel], sha(fs.readFileSync(path.join(f.root, f.calendarRel))))
    assert.ok(collected['ep60/cowork/source-freeze.json'])
    assert.ok(collected['ep60/audience-brief.json'])
    verifyResearchCardCompletion(f.root, f.episode)
  })

  await t.test('negative: real validator rejects reordered roster and false calendar hash without writing', () => {
    const before = inventory(f.root, 'ep60')
    const reordered = structuredClone(f.input.projection)
    reordered.draft_roster.calls.reverse()
    assert.throws(() => result.validate(reordered), /名單／順序不是 hybrid authority exact ranking/u)
    const tampered = structuredClone(f.input.card)
    tampered.generated_from[path.basename(f.calendarRel)] = '0'.repeat(64)
    assert.throws(() => result.validate(f.input.projection, tampered), /官方日曆.*exact SHA/u)
    // Keep the real pre-cutoff RED reproducible after the positive fixture is
    // complete. No fake issuance or substitute authority is constructed.
    t.mock.timers.setTime(new Date('2026-10-23T18:31:00+08:00').getTime())
    try { assert.throws(() => result.validate(), /截止後真實登記/u) }
    finally { t.mock.timers.setTime(f.now.getTime()) }
    assert.deepEqual(inventory(f.root, 'ep60'), before)
  })

  for (const name of ['frozen-calls.json', 'forecast-contracts.json', 'published-calls.json', 'selection-validation-issuance.json', 'card-process-receipt.json', 'visual-signoff.json']) {
    assert.equal(fs.existsSync(path.join(f.root, f.episode, name)), false, `${name} must remain absent`)
  }
  t.diagnostic('Synthetic only; selection 2026-10-23(Fri), legal continuation 2026-10-24(Sat) 00:31 Asia/Taipei; next sessions 2026-10-27(Tue), 2026-10-28(Wed), 2026-10-29(Thu), 2026-10-30(Fri); closed 2026-10-26(Mon). No human/nonce ACCEPT or canonical publication.')
  if (process.env.FRIDAY_FUTURE_FIXTURE_EVIDENCE) {
    const evidence = path.resolve(process.env.FRIDAY_FUTURE_FIXTURE_EVIDENCE)
    assert.equal(fs.existsSync(evidence), false, 'evidence is append-only')
    fs.cpSync(f.root, evidence, { recursive: true, filter: file => file !== path.join(f.root, 'node_modules') })
    fs.writeFileSync(path.join(evidence, 'fixture-test-evidence.json'), `${JSON.stringify({ synthetic: true, check: result.check,
      plan: result.plan.map(({ key, rel, planned, draft }) => ({ key, rel, planned, draft })), source_epoch: f.sourceEpoch,
      input_hashes: inventory(f.root, 'ep60'), resources: 'Original same-physical-root collector; 5 physical TTF copies',
      negative_cases: ['ranking order', 'calendar hash', 'pre-cutoff MISSED_ISSUANCE'], canonical_written: false, human_acceptance: false }, null, 2)}\n`)
    t.diagnostic(`Preserved exact synthetic evidence: ${evidence}`)
  }
})


test('issued Friday authority: timely producer issuance and original checker/render/prepare', async t => {
  const f = await prepareFutureFridayCardFixture(t, { q1: 'issued' })
  assert.equal(f.now.toISOString(), '2026-10-23T10:31:00.000Z')
  const moduleAt = name => import(pathToFileURL(path.join(f.root, 'tools', name)).href)
  const json = rel => JSON.parse(fs.readFileSync(path.join(f.root, rel)))
  const { inspectResearchMainlinePreflight } = await moduleAt('lib/research-mainline-preflight.mjs')
  assert.equal(inspectResearchMainlinePreflight({ podcastDir: f.root, now: f.now }).status, 'ISSUED_VERIFIED')
  const { verifyResearchCardCompletion } = await moduleAt('lib/research-card-completion.mjs')
  assert.ok(verifyResearchCardCompletion(f.root, f.episode).sha256)
  const issuance = json('ep60/research-mainline-shadow-issuance.json')
  assert.equal(issuance.issued_at, '2026-10-23T18:31:00+08:00')
  assert.equal(issuance.selection_date, '2026-10-23')
  assert.deepEqual(issuance.calls.map(call => call.kind), ['CASH'])
  assert.match(issuance.calls[0].reason, /SYNTHETIC/u)
  assert.equal(json('data/mainline-jobs/ep60/commit-journal.json').phase, 'COMMITTED')
  assert.equal(fs.existsSync(path.join(f.root, 'ep60/research-mainline-shadow-settlement.json')), false)
  const result = await f.prepareDraft()
  assert.equal(result.render.receipt.status, 'DRAFT_VISUAL_QA_PASS')
  assert.equal(result.check.status, 'READY')
  assert.equal(result.validation.hybrid.q1_authority, 'issuance')
  assert.deepEqual(result.validation.hybrid.ranking_codes, ['1234', '5678'])
  for (const name of ['frozen-calls.json', 'forecast-contracts.json', 'published-calls.json', 'selection-validation-issuance.json', 'card-process-receipt.json', 'visual-signoff.json']) {
    assert.equal(fs.existsSync(path.join(f.root, f.episode, name)), false, name)
  }
  const { checkResearchMainlineStrategyState } = await moduleAt('check-research-mainline-strategy.mjs')
  const issuanceRel = 'ep60/research-mainline-shadow-issuance.json'
  const indexRel = 'data/strategy-evaluation/research-mainline-shadow-index.json'
  const originalIssuance = fs.readFileSync(path.join(f.root, issuanceRel))
  const originalIndex = fs.readFileSync(path.join(f.root, indexRel))
  const before = inventory(f.root)
  // Re-pin the outer index in these tests: failure must come from the original
  // issuance/date/raw-source validator, not merely a stale outer index hash.
  for (const [name, mutate, expected] of [
    ['issuance timestamp', value => { value.issued_at = '2026-10-24T00:31:00+08:00' }, /issued_at|選股日|截止/u],
    ['issuance source SHA', value => { value.source_refs.find(ref => ref.role === 'MAINLINE').sha256 = '0'.repeat(64) }, /sha256|SHA|bytes/u],
    ['issuance date', value => { value.selection_date = '2026-10-22' }, /週五|Friday|selection_date/u],
  ]) {
    await t.test(`negative: original checker rejects ${name} without writes`, () => {
      const changed = structuredClone(issuance)
      mutate(changed)
      f.write(issuanceRel, changed)
      const changedIndex = JSON.parse(originalIndex)
      changedIndex.entries[0].issuance_ref.sha256 = sha(fs.readFileSync(path.join(f.root, issuanceRel)))
      f.write(indexRel, changedIndex)
      const mutated = inventory(f.root)
      try {
        assert.throws(() => checkResearchMainlineStrategyState(f.root, f.episode), expected)
        assert.equal(inspectResearchMainlinePreflight({ podcastDir: f.root, now: f.now }).status, 'INPUT_BLOCKED')
        assert.deepEqual(inventory(f.root), mutated, 'checker must be read-only even on refusal')
      } finally {
        fs.writeFileSync(path.join(f.root, issuanceRel), originalIssuance)
        fs.writeFileSync(path.join(f.root, indexRel), originalIndex)
      }
      assert.deepEqual(inventory(f.root), before, 'restore exact original tree bytes')
    })
  }
  await t.test('negative: original projection checker rejects roster order without writes', () => {
    const changed = structuredClone(f.input.projection)
    changed.draft_roster.calls.reverse()
    assert.throws(() => result.validate(changed), /名單／順序不是 hybrid authority exact ranking/u)
    assert.deepEqual(inventory(f.root), before)
  })
  assert.equal(inspectResearchMainlinePreflight({ podcastDir: f.root, now: f.now }).status, 'ISSUED_VERIFIED')
  verifyResearchCardCompletion(f.root, f.episode)
  if (process.env.FRIDAY_ISSUED_FIXTURE_EVIDENCE) {
    const evidence = path.resolve(process.env.FRIDAY_ISSUED_FIXTURE_EVIDENCE)
    assert.equal(fs.existsSync(evidence), false, 'evidence is append-only')
    fs.cpSync(f.root, evidence, { recursive: true, filter: file => file !== path.join(f.root, 'node_modules') })
    fs.writeFileSync(path.join(evidence, 'fixture-test-evidence.json'), `${JSON.stringify({ synthetic: true,
      date: '2026-10-23(Fri)18:31:00+08:00', preflight: 'ISSUED_VERIFIED', journal: 'COMMITTED',
      producer_seam: ['loadDecisionInputs', 'buildIssuance', 'commitIssuance'],
      check: result.check, projection: result.validation.hybrid, source_epoch: f.sourceEpoch, input_hashes: before,
      negative_cases: ['issuance timestamp', 'issuance source SHA', 'issuance date', 'roster order'],
      canonical_card_written: false, actual_provider_or_human_acceptance: false }, null, 2)}\n`)
    t.diagnostic(`Preserved exact SYNTHETIC issued evidence: ${evidence}`)
  }
  t.diagnostic('SYNTHETIC only; selection/issuance 2026-10-23(Fri)18:31+08:00. Original producer/validators/render; no actual model or owner acceptance.')
})
