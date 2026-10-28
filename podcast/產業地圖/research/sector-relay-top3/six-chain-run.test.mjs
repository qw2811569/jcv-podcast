import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { buildArtefacts, buildReceipt, loadStudy, loadTeachingBaskets, renderReport, rowsToJsonl, runStudy, sha256, verifySampledBatch, writeResults } from './six-chain-run.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const tmpdir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'six-chain-'))

let cached = null
function study() {
  if (!cached) cached = { study: loadStudy(), get results() { return (this._r ??= runStudy(this.study)) } }
  return cached
}

test('importing the module runs nothing: no file is read, computed or written', () => {
  const outDir = path.join(HERE, 'results')
  const before = fs.existsSync(outDir)
    ? Object.fromEntries(fs.readdirSync(outDir).map(file => [file, fs.statSync(path.join(outDir, file)).mtimeMs]))
    : {}
  const probe = tmpdir()
  execFileSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(path.join(HERE, 'six-chain-run.mjs'))})`], { cwd: probe })
  assert.deepEqual(fs.readdirSync(probe), [], 'a bare import must not write into the working directory')
  const after = fs.existsSync(outDir)
    ? Object.fromEntries(fs.readdirSync(outDir).map(file => [file, fs.statSync(path.join(outDir, file)).mtimeMs]))
    : {}
  assert.deepEqual(after, before, 'a bare import must not rewrite the results directory')
})

test('the frozen sha is the sha of the spec file that will actually be executed', () => {
  const frozen = fs.readFileSync(path.join(HERE, 'six-chain-spec.sha256'), 'utf8').trim().split(/\s+/)[0]
  assert.equal(frozen, sha256(fs.readFileSync(path.join(HERE, 'six-chain-spec.json'))))
  assert.equal(frozen, study().study.spec_sha256)
})

test('a spec edited after the freeze stops the study instead of running the old rules', () => {
  const dir = tmpdir()
  const spec = JSON.parse(fs.readFileSync(path.join(HERE, 'six-chain-spec.json')))
  spec.comparator_taxonomy.min_eligible_members = 3
  fs.writeFileSync(path.join(dir, 'six-chain-spec.json'), JSON.stringify(spec, null, 2) + '\n')
  fs.copyFileSync(path.join(HERE, 'six-chain-spec.sha256'), path.join(dir, 'six-chain-spec.sha256'))
  assert.throws(() => loadStudy({ dir }), /SPEC_SHA_MISMATCH/)

  // Even with the hash re-frozen, the engine rejects the changed rule instead of hashing it.
  const bytes = fs.readFileSync(path.join(dir, 'six-chain-spec.json'))
  fs.writeFileSync(path.join(dir, 'six-chain-spec.sha256'), `${sha256(bytes)}  six-chain-spec.json\n`)
  assert.throws(() => loadStudy({ dir }), /SPEC_ENGINE_MISMATCH comparator_taxonomy.min_eligible_members/)
})

test('teaching members come from competition.members and drift is fatal', () => {
  const { spec } = study().study
  const baskets = loadTeachingBaskets(spec)
  assert.deepEqual(baskets.map(basket => basket.basket_id), ['ai-server', 'advanced-packaging', 'pcb-ccl', 'heavy-electrical'])
  assert.deepEqual(baskets.find(basket => basket.basket_id === 'ai-server').members, ['2317', '2382', '6669'])
  assert.deepEqual(baskets.find(basket => basket.basket_id === 'advanced-packaging').members, ['2330', '3711'])
  assert.deepEqual(baskets.find(basket => basket.basket_id === 'pcb-ccl').members, ['2383', '6274', '6213'])
  assert.deepEqual(baskets.find(basket => basket.basket_id === 'heavy-electrical').members, ['1519', '1513', '1503'])
  // 3231 and 3302 appear elsewhere in these documents; a whole-file regex would have pulled them in.
  const raw = fs.readFileSync(path.join(HERE, '../../data/chains/ai-server.json'), 'utf8')
  assert.ok(raw.includes('3231'), 'the fixture still contains the code a regex would wrongly capture')
  assert.ok(!baskets.some(basket => basket.members.includes('3231')))

  const dir = tmpdir()
  for (const basket of spec.teaching_baskets.included) {
    const chain = JSON.parse(fs.readFileSync(path.join(HERE, '../../data/chains', `${basket.basket_id}.json`)))
    if (basket.basket_id === 'ai-server') chain.competition.members.push({ ticker: '3231', name: '緯創' })
    fs.writeFileSync(path.join(dir, `${basket.basket_id}.json`), JSON.stringify(chain))
  }
  assert.throws(() => loadTeachingBaskets(spec, dir), /CHAIN_MEMBER_DRIFT ai-server/)
})

test('the calendar, the checkpoints and the 93 packets agree with no orphan and no gap', () => {
  const { study: loaded, results } = study()
  assert.equal(loaded.checkpoints.length, 45)
  assert.equal(loaded.checkpoints[0].decision_date, '2023-01-03')
  assert.equal(loaded.checkpoints.at(-1).decision_date, '2026-08-27')
  assert.ok(!loaded.checkpoints.some(checkpoint => checkpoint.decision_date === '2026-09-08'), 'the cutoff is a snapshot, not a decision')
  assert.equal(Object.keys(loaded.prices).length, 93)
  const known = new Set(Object.keys(loaded.prices))
  for (const row of results.basket_rows) {
    for (const date of [row.signal_start_date, row.signal_date, row.entry_date, row.end_date]) {
      if (date) assert.ok(known.has(date), `row date outside the frozen snapshot set: ${date}`)
    }
  }
})

test('a packet the study cannot reach is an orphan and stops the run', () => {
  // Both sides of the reachability check need a witness. The missing side is covered by the
  // real manifest (93 required == 93 present); the orphan side needs a 94th packet.
  const dataDir = tmpdir()
  const realData = path.join(HERE, 'data')
  for (const entry of fs.readdirSync(realData)) {
    if (entry === 'stock-snapshots-manifest.json') continue
    fs.symlinkSync(path.join(realData, entry), path.join(dataDir, entry))
  }
  const snapshots = JSON.parse(fs.readFileSync(path.join(realData, 'stock-snapshots-manifest.json')))
  // 2021-11-01 is a real calendar session but no checkpoint window can reach it.
  snapshots.records.push({ ...snapshots.records[0], date: '2021-11-01', date_label: '2021-11-01(Mon)' })
  fs.writeFileSync(path.join(dataDir, 'stock-snapshots-manifest.json'), JSON.stringify(snapshots))

  const specDir = tmpdir()
  const spec = JSON.parse(fs.readFileSync(path.join(HERE, 'six-chain-spec.json')))
  spec.price_source.snapshot_dates = 94
  const bytes = Buffer.from(JSON.stringify(spec, null, 2) + '\n')
  fs.writeFileSync(path.join(specDir, 'six-chain-spec.json'), bytes)
  fs.writeFileSync(path.join(specDir, 'six-chain-spec.sha256'), `${sha256(bytes)}  six-chain-spec.json\n`)

  assert.throws(() => loadStudy({ dir: specDir, dataDir }), /SNAPSHOT_DATES_ORPHAN 2021-11-01/)
})

test('the study returns the documented shape and the promised row count', () => {
  const { study: loaded, results } = study()
  for (const key of ['spec', 'spec_sha256', 'calendar', 'checkpoints', 'baskets', 'teaching', 'prices', 'universe', 'regimeByDate', 'sources']) {
    assert.ok(Object.hasOwn(loaded, key), `loadStudy() must expose ${key}`)
  }
  assert.equal(results.basket_rows.length, 4 * 45 * 2)
  assert.equal(results.basket_rows.length, results.meta.expected_basket_rows)
  assert.equal(results.selection_rows.length, 2 * 45)
  assert.equal(results.meta.pit_claimed, false)
  assert.equal(results.meta.user_target_validated, false)
  for (const row of results.basket_rows) {
    assert.ok(['ineligible', 'pending', 'unresolved', 'confirmed_hit', 'confirmed_miss', 'ambiguous'].includes(row.status), row.status)
    assert.ok(['up', 'down'].includes(row.technical_regime.trend))
    assert.ok(['high', 'low'].includes(row.technical_regime.volatility))
    if (row.status === 'confirmed_hit') assert.ok(row.rank_upper <= 3)
    if (row.status === 'confirmed_miss') assert.ok(row.rank_lower > 3)
    if (row.rank_lower != null) assert.ok(row.rank_upper >= row.rank_lower)
    if (row.status !== 'confirmed_hit' && row.status !== 'confirmed_miss' && row.status !== 'ambiguous') assert.equal(row.mean_return_pct, null)
  }
})

test('the regime grid is the baseline grid, and the cutoff regime is not borrowed for it', () => {
  const { study: loaded, results } = study()
  const baselineContext = JSON.parse(fs.readFileSync(path.join(HERE, 'results/current-context.json')))
  const last = loaded.checkpoints.at(-1).decision_date
  // The baseline publishes two different time points on purpose. Agreeing on the checkpoint grid
  // is the cross-module check; borrowing the cutoff regime for the last checkpoint is the bug.
  assert.equal(baselineContext.last_scheduled_decision, '2026-08-27(Thu)')
  assert.equal(baselineContext.as_of, '2026-09-08')
  assert.equal(loaded.regimeByDate['2026-09-08'], undefined, 'the cutoff has no checkpoint and therefore no regime row')
  assert.deepEqual(loaded.regimeByDate[last], { trend: 'up', volatility: 'high' })
  assert.notDeepEqual(loaded.regimeByDate[last], { trend: baselineContext.regime.trend, volatility: baselineContext.regime.vol },
    'the 2026-08-27 checkpoint and the 2026-09-08 cutoff sit in different volatility regimes; conflating them would go unnoticed if they matched')
  assert.equal(Object.keys(loaded.regimeByDate).length, 45)
  const row = results.basket_rows.find(candidate => candidate.signal_date === last)
  assert.deepEqual(row.technical_regime, loaded.regimeByDate[last])
})

test('rerunning writes byte-identical artefacts on a clean tree', () => {
  const { study: loaded, results } = study()
  const first = tmpdir()
  const second = tmpdir()
  writeResults(loaded, results, first)
  writeResults(loaded, runStudy(loaded), second)
  const files = fs.readdirSync(first).sort()
  assert.deepEqual(files, ['six-chain-receipt.json', 'six-chain-report.md', 'six-chain-rows.jsonl.gz', 'six-chain-summary.json'])
  for (const file of files) {
    const left = fs.readFileSync(path.join(first, file))
    const right = fs.readFileSync(path.join(second, file))
    if (file === 'six-chain-receipt.json') {
      const strip = bytes => { const value = JSON.parse(bytes); delete value.generated_at; return JSON.stringify(value) }
      assert.equal(strip(left), strip(right), 'the receipt may only differ in generated_at')
      assert.notEqual(JSON.parse(left).generated_at, undefined)
    } else {
      assert.equal(sha256(left), sha256(right), `${file} is not deterministic`)
    }
  }
  const rows = zlib.gunzipSync(fs.readFileSync(path.join(first, 'six-chain-rows.jsonl.gz'))).toString().trim().split('\n')
  assert.equal(rows.length, results.basket_rows.length)
  assert.equal(sha256(rowsToJsonl(results.basket_rows)), JSON.parse(fs.readFileSync(path.join(first, 'six-chain-receipt.json'))).outputs['results/six-chain-rows.jsonl'].sha256)
})

test('the receipt binds every source that could change the numbers', () => {
  const { study: loaded, results } = study()
  const receipt = buildReceipt(loaded, results, buildArtefacts(loaded, results))
  assert.equal(receipt.sources.prices.snapshots, 93)
  assert.equal(receipt.sources.prices.rows, 239603)
  assert.equal(receipt.sources.prices.provider_vintage_id, null)
  assert.equal(receipt.sources.prices.files.length, 93)
  for (const file of receipt.sources.prices.files) assert.match(file.sha256_raw, /^[0-9a-f]{64}$/)
  for (const key of ['six-chain-engine.mjs', 'six-chain-run.mjs', 'six-chain-spec.json', 'engine.mjs', 'input.mjs']) {
    assert.match(receipt.sources.code[key], /^[0-9a-f]{64}$/, `code sha missing for ${key}`)
  }
  assert.match(receipt.sources.stock_info.sha256, /^[0-9a-f]{64}$/)
  assert.match(receipt.sources.industry_chain.sha256, /^[0-9a-f]{64}$/)
  assert.equal(receipt.sources.chains.length, 4)
  assert.equal(receipt.pit_claimed, false)
  assert.equal(receipt.spec_frozen_before_outcomes, true)
})

test('the report states the limits it is required to state and claims nothing it may not claim', () => {
  const { study: loaded, results } = study()
  const report = renderReport(loaded, results)
  for (const required of ['未驗證', '重述', 'proxy-only', '保守', '不等於統計獨立', 'vintage', '規模與粒度差', 'null']) {
    assert.ok(report.includes(required), `report is missing the required disclosure: ${required}`)
  }
  // Substring bans are useless against a disclaimer: '不是 PIT 母體' contains '是 PIT 母體'
  // and '沒有做任何顯著性檢定' contains '顯著'. Ban only strings that cannot occur inside a denial.
  for (const forbidden of ['已驗證', '統計上顯著', '獲利勝率為', '確認六鏈', '就是全市場前三']) {
    assert.ok(!report.includes(forbidden), `report makes a forbidden claim: ${forbidden}`)
  }
  assert.ok(report.includes('不是 PIT 母體'), 'the population honesty line must be a denial, not a claim')
  assert.ok(report.includes('不是獲利勝率'))
  assert.ok(report.includes('沒有做任何顯著性檢定'))
  assert.ok(report.includes('user_target_validated: false'))
})

// ---------- sampled batch-check gate ----------

const manifestBytes = () => fs.readFileSync(path.join(HERE, 'data/stock-snapshots-manifest.json'))

function dataDirWithWritableBatchCheck() {
  const dataDir = tmpdir()
  const real = path.join(HERE, 'data')
  for (const entry of fs.readdirSync(real)) {
    if (entry === 'batch-check') continue
    fs.symlinkSync(path.join(real, entry), path.join(dataDir, entry))
  }
  const batch = path.join(dataDir, 'batch-check')
  fs.mkdirSync(batch)
  for (const entry of fs.readdirSync(path.join(real, 'batch-check'))) {
    fs.copyFileSync(path.join(real, 'batch-check', entry), path.join(batch, entry))
  }
  return dataDir
}

test('the sampled batch check re-reads the endpoints instead of quoting the old receipt', () => {
  const { study: loaded } = study()
  const verified = verifySampledBatch(path.join(HERE, 'data'), manifestBytes(), loaded.prices)
  assert.equal(verified.checked_endpoints_total, 279)
  assert.deepEqual(verified.stocks.map(stock => stock.stock_id), ['2330', '2383', '1519'])
  for (const stock of verified.stocks) assert.equal(stock.checked_endpoints, 93)
  assert.equal(verified.gate, 'integrity')
  assert.equal(verified.provider_vintage_id, null)
  assert.match(verified.scope, /不是 PIT 證明/)
  assert.equal(loaded.sources.sampled_batch_check.checked_endpoints_total, 279, 'loadStudy runs the gate before any outcome')

  // A packet that disagrees with the sampled range pull stops the study on both fields.
  const date = Object.keys(loaded.prices).sort()[10]
  const bentClose = { ...loaded.prices, [date]: { ...loaded.prices[date], 2330: { ...loaded.prices[date]['2330'], close: loaded.prices[date]['2330'].close + 1 } } }
  assert.throws(() => verifySampledBatch(path.join(HERE, 'data'), manifestBytes(), bentClose), /BATCH_CHECK_CLOSE_MISMATCH 2330/)
  const bentVolume = { ...loaded.prices, [date]: { ...loaded.prices[date], 1519: { ...loaded.prices[date]['1519'], volume: loaded.prices[date]['1519'].volume + 1 } } }
  assert.throws(() => verifySampledBatch(path.join(HERE, 'data'), manifestBytes(), bentVolume), /BATCH_CHECK_VOLUME_MISMATCH 1519/)

  // A manifest that is not the one the receipt was written against is refused.
  assert.throws(() => verifySampledBatch(path.join(HERE, 'data'), Buffer.concat([manifestBytes(), Buffer.from(' ')]), loaded.prices), /BATCH_CHECK_MANIFEST_DRIFT/)
})

test('a tampered sampled original is caught by its own meta and by the batch receipt', () => {
  const { study: loaded } = study()
  const dataDir = dataDirWithWritableBatchCheck()
  assert.equal(verifySampledBatch(dataDir, manifestBytes(), loaded.prices).checked_endpoints_total, 279, 'the copy verifies before it is tampered with')

  const metaFile = path.join(dataDir, 'batch-check', '2383.meta.json')
  const meta = JSON.parse(fs.readFileSync(metaFile))
  fs.writeFileSync(metaFile, JSON.stringify({ ...meta, sha256_raw: '0'.repeat(64) }, null, 2))
  assert.throws(() => verifySampledBatch(dataDir, manifestBytes(), loaded.prices), /BATCH_CHECK_META_DRIFT 2383/)

  // Re-point the meta at a rewritten payload: the batch receipt still holds the original hash.
  const payloadFile = path.join(dataDir, 'batch-check', '2383.json.gz')
  const payload = JSON.parse(zlib.gunzipSync(fs.readFileSync(payloadFile)))
  payload.data[0].close = payload.data[0].close + 1
  const rewritten = Buffer.from(JSON.stringify(payload))
  fs.writeFileSync(payloadFile, zlib.gzipSync(rewritten, { level: 9, mtime: 0 }))
  fs.writeFileSync(metaFile, JSON.stringify({ ...meta, sha256_raw: sha256(rewritten) }, null, 2))
  assert.throws(() => verifySampledBatch(dataDir, manifestBytes(), loaded.prices), /BATCH_CHECK_META_DRIFT 2383/)
})

// ---------- receipt drift ----------

test('the receipt hashes the bytes it vouches for and refuses spec, code, date or rule drift', () => {
  const { study: loaded, results } = study()
  const artefacts = buildArtefacts(loaded, results)
  const receipt = buildReceipt(loaded, results, artefacts)
  for (const name of ['results/six-chain-rows.jsonl', 'results/six-chain-summary.json', 'results/six-chain-report.md']) {
    assert.equal(receipt.outputs[name].sha256, sha256(artefacts[name]), `${name} must be hashed from the bytes handed in`)
    assert.equal(receipt.outputs[name].bytes, Buffer.byteLength(artefacts[name]))
  }
  // Hashing the argument, not re-rendering: a changed artefact changes the receipt.
  const edited = { ...artefacts, 'results/six-chain-report.md': `${artefacts['results/six-chain-report.md']}x` }
  assert.notEqual(buildReceipt(loaded, results, edited).outputs['results/six-chain-report.md'].sha256, receipt.outputs['results/six-chain-report.md'].sha256)
  assert.throws(() => buildReceipt(loaded, results, { ...artefacts, 'results/six-chain-report.md': undefined }), /RECEIPT_ARTEFACT_MISSING/)

  const bent = (patch, pattern) => assert.throws(() => buildReceipt({ ...loaded, ...patch }, results, artefacts), pattern)
  bent({ spec_sha256: '0'.repeat(64) }, /RECEIPT_SPEC_DRIFT/)
  bent({ sources: { ...loaded.sources, code: { ...loaded.sources.code, 'engine.mjs': '0'.repeat(64) } } }, /RECEIPT_CODE_DRIFT engine.mjs/)

  const withMeta = patch => ({ ...results, meta: { ...results.meta, ...patch } })
  assert.throws(() => buildReceipt(loaded, withMeta({ cutoff_label: '2026-09-07(Mon)' }), artefacts), /RECEIPT_DATE_DRIFT cutoff/)
  assert.throws(() => buildReceipt(loaded, withMeta({ last_decision_label: '2026-08-26(Wed)' }), artefacts), /RECEIPT_DATE_DRIFT last_decision/)
  assert.throws(() => buildReceipt(loaded, withMeta({ min_bucket_members: 3 }), artefacts), /RECEIPT_RULE_DRIFT min_bucket_members/)
  assert.throws(() => buildReceipt(loaded, withMeta({ weighting: 'cap_weight' }), artefacts), /RECEIPT_RULE_DRIFT weighting/)
  assert.throws(() => buildReceipt(loaded, withMeta({ conclusion_class: 'VALIDATED' }), artefacts), /RECEIPT_RULE_DRIFT conclusion_class/)
})

test('the rule digest moves when a rule is reworded', () => {
  const { study: loaded, results } = study()
  const artefacts = buildArtefacts(loaded, results)
  const base = buildReceipt(loaded, results, artefacts).rule_digest_sha256
  const reworded = { ...results, meta: { ...results.meta, rules: { ...results.meta.rules, cash: 'cash 報酬記 0' } } }
  assert.notEqual(buildReceipt(loaded, reworded, artefacts).rule_digest_sha256, base)
})

// ---------- population honesty and selection views ----------

test('the population is described as a latest valid observation, not as a delisting-free set', () => {
  const { study: loaded, results } = study()
  const report = renderReport(loaded, results)
  assert.ok(!report.includes('下市股不在其中'), 'the last observed date does not prove a delisting status')
  assert.ok(report.includes('最新有效觀察列'))
  assert.ok(report.includes('不證明個股仍存續，也不證明下市覆蓋完整'))
  assert.ok(report.includes('完整性 gate'))
  assert.equal(results.meta.universe_stock_count, loaded.universe.size)
  assert.ok(results.meta.universe_stale_observation_count > 0, 'the population really does keep stocks last seen before the fetch day')
  assert.ok(report.includes(String(results.meta.universe_stale_observation_count)))

  // The dispersion claim the earlier draft made is not supported and must not come back.
  assert.ok(!report.includes('離散度天然較大'))
  assert.ok(report.includes('集中度可能往任一方向影響名次'))
})

test('the report prints all three selection views for both horizons, hits and denominators included', () => {
  const { study: loaded, results } = study()
  const views = results.summary.selection_views
  assert.equal(views.length, 12, 'two strategies x two horizons x three views')
  assert.deepEqual([...new Set(views.map(view => view.view))].sort(), ['all', 'new_or_switch', 'nonoverlap_anchors'])
  assert.deepEqual([...new Set(views.map(view => view.horizon_sessions))].sort((a, b) => a - b), [20, 60])
  for (const view of views) {
    for (const field of ['confirmed_hit', 'confirmed_miss', 'ambiguous', 'unresolved', 'pending', 'cash', 'eligible_denominator', 'return_n']) {
      assert.equal(typeof view[field], 'number', `${view.strategy}/${view.horizon_sessions}/${view.view} is missing ${field}`)
    }
    assert.equal(view.eligible_denominator, view.confirmed_hit + view.confirmed_miss + view.ambiguous + view.unresolved + view.ineligible,
      'the denominator is exactly the mature held rows, with nothing dropped')
    assert.equal(view.n, view.eligible_denominator + view.pending + view.cash)
    assert.equal(view.return_n, view.n - view.cash - view.pending - view.unresolved)
  }
  // The full sticky run and its slices must agree on the rows they share.
  const stickyRows = results.selection_rows.filter(row => row.strategy === 'sticky')
  const slice = views.find(view => view.strategy === 'sticky' && view.horizon_sessions === 60 && view.view === 'new_or_switch')
  assert.equal(slice.n, stickyRows.filter(row => row.action === 'start' || row.action === 'switch').length)
  assert.equal(slice.continues, 0)

  const report = renderReport(loaded, results)
  for (const label of ['全部更新', '建立／換棒', '非重疊窗', 'eligible 分母']) assert.ok(report.includes(label), `report is missing the ${label} view`)
  assert.ok(report.includes('不會用切片重跑續抱狀態機'))
})
