import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const TOOLS_DIR = import.meta.dirname
const LEGACY_PROFILE_SHA = '6481deae70d08c5a5dfda2a9ad2190b2126d9a47050938bee7de8a5778a782ec'
const GAPS = [-10.1, -10, -9.9, -2.1, -2, -1.9, 0, 1.9, 2, 2.1, 9.9, 10, 10.1]
const FOUR_DECIMAL_GAPS = [-10.0001, -9.9999, -2.0001, -1.9999, 1.9999, 2.0001, 9.9999, 10.0001]

const FAKE_CALLS_4 = [
  { code: '9991', name: '甲股', order: 1, quadrant: 1 },
  { code: '9992', name: '乙股', order: 2, quadrant: 2 },
  { code: '9993', name: '丙股', order: 3, quadrant: 3 },
  { code: '9994', name: '丁股', order: 4, quadrant: 4 },
]
const FAKE_CALLS_Q234 = [
  { code: '9992', name: '乙股', order: 1, quadrant: 2 },
  { code: '9993', name: '丙股', order: 2, quadrant: 3 },
  { code: '9994', name: '丁股', order: 3, quadrant: 4 },
]

const EP84_EXPECTED = {
  1: { '-10.1': '失準', '-10': '失準', '-9.9': '失準', '-2.1': '失準', '-2': '平手', '-1.9': '平手', '0': '平手', '1.9': '平手', '2': '平手', '2.1': '中', '9.9': '中', '10': '大中', '10.1': '大中' },
  2: { '-10.1': '大中', '-10': '大中', '-9.9': '中', '-2.1': '中', '-2': '平手', '-1.9': '平手', '0': '平手', '1.9': '平手', '2': '平手', '2.1': '失準', '9.9': '失準', '10': '失準', '10.1': '失準' },
  3: { '-10.1': '大中', '-10': '大中', '-9.9': '中', '-2.1': '中', '-2': '平手', '-1.9': '平手', '0': '平手', '1.9': '平手', '2': '平手', '2.1': '失準', '9.9': '失準', '10': '失準', '10.1': '失準' },
  4: { '-10.1': '大中', '-10': '大中', '-9.9': '中', '-2.1': '中', '-2': '平手', '-1.9': '平手', '0': '平手', '1.9': '平手', '2': '平手', '2.1': '失準', '9.9': '失準', '10': '失準', '10.1': '失準' },
}

const EP84_FOUR_DECIMAL_EXPECTED = {
  1: { '-10.0001': '失準', '-9.9999': '失準', '-2.0001': '失準', '-1.9999': '平手', '1.9999': '平手', '2.0001': '中', '9.9999': '中', '10.0001': '大中' },
  2: { '-10.0001': '大中', '-9.9999': '中', '-2.0001': '中', '-1.9999': '平手', '1.9999': '平手', '2.0001': '失準', '9.9999': '失準', '10.0001': '失準' },
  3: { '-10.0001': '大中', '-9.9999': '中', '-2.0001': '中', '-1.9999': '平手', '1.9999': '平手', '2.0001': '失準', '9.9999': '失準', '10.0001': '失準' },
  4: { '-10.0001': '大中', '-9.9999': '中', '-2.0001': '中', '-1.9999': '平手', '1.9999': '平手', '2.0001': '失準', '9.9999': '失準', '10.0001': '失準' },
}

const EP83_EXPECTED = {
  2: { '-10.1': '大中', '-10': '大中', '-9.9': '中', '-2.1': '中', '-2': '中', '-1.9': '中', '0': '中', '1.9': '失準', '2': '失準', '2.1': '失準', '9.9': '失準', '10': '失準', '10.1': '失準' },
  3: { '-10.1': '大中', '-10': '大中', '-9.9': '中', '-2.1': '中', '-2': '平手', '-1.9': '平手', '0': '平手', '1.9': '平手', '2': '平手', '2.1': '失準', '9.9': '失準', '10': '失準', '10.1': '失準' },
  4: { '-10.1': '中', '-10': '中', '-9.9': '中', '-2.1': '中', '-2': '中', '-1.9': '中', '0': '中', '1.9': '中', '2': '中', '2.1': '中', '9.9': '平手', '10': '平手', '10.1': '失準' },
}

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const encode = (value) => `${JSON.stringify(value, null, 2)}\n`

function setupRoot(t, { ep, airDate, revealAirDate, calls, clockIso }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reveal-ruler-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const revealEp = `ep${Number(ep.slice(2)) + 2}`
  fs.mkdirSync(path.join(root, 'tools'))
  fs.cpSync(path.join(TOOLS_DIR, 'lib'), path.join(root, 'tools/lib'), { recursive: true })
  fs.mkdirSync(path.join(root, 'data'), { recursive: true })
  fs.copyFileSync(path.resolve(TOOLS_DIR, '../data/official-empty-means-zero-fields.json'), path.join(root, 'data/official-empty-means-zero-fields.json'))
  for (const file of [
    'freeze-published-calls.mjs', 'verify-published-calls.mjs', 'preflight-new-call.mjs',
    'check-forecast-contracts.mjs', 'check-scoring-population.mjs', 'compute-verdicts.mjs',
    'calls-stats.mjs', 'prepare-reveal-inputs.mjs', 'init-reveal-adjudication.mjs',
    'collect-reveal-scan.mjs', 'episode-types.json',
  ]) {
    fs.copyFileSync(path.join(TOOLS_DIR, file), path.join(root, 'tools', file))
  }
  fs.symlinkSync(path.resolve(TOOLS_DIR, '../../node_modules'), path.join(root, 'node_modules'))
  fs.mkdirSync(path.join(root, ep))
  fs.mkdirSync(path.join(root, revealEp))

  const json = (rel, value) => {
    const dest = path.join(root, rel)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, encode(value))
  }
  json('episode-registry.json', {
    schema_version: 1,
    active_episode: revealEp,
    episodes: {
      [ep]: { episode: Number(ep.slice(2)), slot_type: 'fri', weekday: 'fri', air_date: airDate, previous_published_episode: `ep${Number(ep.slice(2)) - 1}`, status: 'published', exception: null },
      [revealEp]: { episode: Number(revealEp.slice(2)), slot_type: 'fri', weekday: 'fri', air_date: revealAirDate, previous_published_episode: ep, status: 'in_production', exception: null },
    },
  })
  json('roster.json', { episode: ep.toUpperCase(), calls })

  const twseRows = calls.map((c) => ({ 公司代號: c.code, 公司簡稱: c.name }))
  const receipt = (url, rows) => {
    const raw = JSON.stringify({ status: 200, final_url: url, body_base64: Buffer.from(JSON.stringify(rows)).toString('base64') })
    return { fetch_receipt_base64: Buffer.from(raw).toString('base64'), fetch_receipt_sha256: sha(raw) }
  }
  const twseUrl = 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L'
  const tpexUrl = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O'
  json('official.json', {
    sources: [
      { market: 'twse', url: twseUrl, ...receipt(twseUrl, twseRows) },
      { market: 'tpex', url: tpexUrl, ...receipt(tpexUrl, [{ SecuritiesCompanyCode: '9999', CompanyName: '備用股' }]) },
    ],
  })

  const cardBody = calls.map((c) => `<article data-quadrant="${c.quadrant}"><div class="q-stock" data-stock-code="${c.code}">${c.name} ${c.code}</div></article>`).join('')
  const cardHtml = `<!doctype html><section data-role="quadrants">${cardBody}</section>`
  fs.writeFileSync(path.join(root, 'card.html'), cardHtml)

  const clock = path.join(root, 'test-clock.mjs')
  fs.writeFileSync(clock, `const ActualDate = Date; globalThis.Date = class extends ActualDate { constructor(...args) { super(...(args.length ? args : [${JSON.stringify(clockIso)}])) } static now() { return new ActualDate(${JSON.stringify(clockIso)}).valueOf() } }`)

  const runTool = (tool, args) => spawnSync(process.execPath, ['--import', clock, path.join(root, 'tools', tool), ...args], { cwd: root, encoding: 'utf8' })
  const baseArgs = [
    ep, '--source', 'owner-ruled-card', '--owner-ruling', 'R075',
    '--card', path.join(root, 'card.html'),
    '--card-sha256', sha(cardHtml),
    '--roster', path.join(root, 'roster.json'),
    '--official-list', path.join(root, 'official.json'),
  ]
  return { root, ep, revealEp, json, runTool, baseArgs }
}

function scanRosterFor(ep, calls) {
  const keys = { 1: 'main_ranking', 2: 'expressed_ranking', 3: 'flow_out_ranking', 4: 'divergence_ranking' }
  const out = { episode: ep.toUpperCase(), main_ranking: [], expressed_ranking: [], flow_out_ranking: [], divergence_ranking: [] }
  for (const c of calls) out[keys[c.quadrant]].push({ stock_id: c.code, name: c.name })
  return out
}

function writeRevealArtifacts(f, calls, excessByCode) {
  const snapshot = readJson(path.join(f.root, f.ep, 'published-calls.json'))
  for (const [tool, argv] of [
    ['prepare-reveal-inputs.mjs', ['--episode', f.revealEp, '--source', f.ep, '--price-start', snapshot.selection_week_end, '--write']],
    ['init-reveal-adjudication.mjs', [f.revealEp]],
  ]) {
    const dest = path.join(f.root, f.revealEp, tool.startsWith('prepare') ? 'definition-lock.json' : 'reveal-adjudication.json')
    if (!fs.existsSync(dest)) {
      const r = f.runTool(tool, argv)
      assert.equal(r.status, 0, `${tool}: ${r.stderr || r.stdout}`)
    }
  }
  f.json(`${f.revealEp}/reveal-scan-contract.json`, {
    meta: {
      resolved_end: snapshot.window.end,
      price_window: { start: snapshot.selection_week_end, end: snapshot.window.end },
      _benchmark_source: 'TAIEX total return (synthetic)',
    },
    rows: calls.map((c) => ({
      id: c.code,
      return_status: 'ok',
      return_basis: 'total_return_adjusted',
      raw_pct: excessByCode[c.code],
      adj_pct: excessByCode[c.code],
      published_return_pct: Number(excessByCode[c.code].toFixed(4)),
      excess_pp_vs_taiex_total_return: excessByCode[c.code],
    })),
  })
}

function freezeContractFixture(t, { ep, airDate, revealAirDate, clockIso, calls, scanRoster = scanRosterFor(ep, calls) }) {
  const f = setupRoot(t, { ep, airDate, revealAirDate, calls, clockIso })
  f.json('scan-roster.json', scanRoster)
  const r = f.runTool('freeze-published-calls.mjs', [
    ...f.baseArgs, '--verdict-source', 'contract', '--scan-roster', path.join(f.root, 'scan-roster.json'),
  ])
  return { f, r }
}

function writeRecordedBundle(f, calls, verdicts, priceDates, pricesByDate) {
  const recordingText = `S12 ${calls.map((c, i) => `${c.name} ${verdicts[i]}`).join('、')}`
  fs.writeFileSync(path.join(f.root, 'recording.md'), recordingText)
  const rows = calls.map((c, i) => `<tr><td>${c.name} ${c.code}</td><td class="verdict">${verdicts[i]}</td></tr>`).join('')
  const cardHtml = `<section data-role="reveal"><table>${rows}</table></section>`
  fs.writeFileSync(path.join(f.root, 'recorded-card.html'), cardHtml)
  f.json('recorded.json', {
    episode: f.ep.toUpperCase(),
    reveal_episode: f.revealEp.toUpperCase(),
    section: 'S12',
    items: calls.map((c, i) => ({ code: c.code, verdict: verdicts[i] })),
    recording: { file: path.join(f.root, 'recording.md'), sha256: sha(recordingText) },
    reveal_card: { file: path.join(f.root, 'recorded-card.html'), sha256: sha(cardHtml) },
  })
  fs.writeFileSync(path.join(f.root, 'CARD.md'), 'reveal_card_grade: confirmed\n')
  f.json('prices.json', {
    quotes: priceDates.map((date, idx) => ({
      market: 'twse',
      url: `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date}&type=ALLBUT0999&response=json`,
      payload: {
        date,
        stat: 'OK',
        tables: [
          { fields: ['指數', '收盤指數'], data: [['發行量加權股價指數', idx ? '1,000' : '1,000']] },
          { fields: ['證券代號', '證券名稱', '收盤價'], data: calls.map((c) => [c.code, c.name, String(pricesByDate[idx][c.code])]) },
        ],
      },
    })),
  })
}

function snapshotTree(root) {
  const out = {}
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) visit(full)
      else if (entry.isFile()) out[path.relative(root, full)] = sha(fs.readFileSync(full))
    }
  }
  visit(root)
  return out
}

test('1. EP84 四格 × 13 個差距與四位小數邊界經 compute-verdicts 整支跑；判錯會擋並指名代號', (t) => {
  const { f, r } = freezeContractFixture(t, {
    ep: 'ep84', airDate: '2026-12-25', revealAirDate: '2027-01-01',
    clockIso: '2026-12-25T11:00:00Z', calls: FAKE_CALLS_4,
  })
  assert.equal(r.status, 0, r.stderr || r.stdout)

  const contracts = readJson(path.join(f.root, 'ep84/forecast-contracts.json'))
  assert.equal(contracts.profile_source.path, 'tools/lib/quadrant-contract-profiles-ep84.json')
  assert.equal(contracts.profile_source.sha256, sha(fs.readFileSync(path.join(f.root, 'tools/lib/quadrant-contract-profiles-ep84.json'))))
  assert.deepEqual(contracts.contracts.map((c) => c.contract_profile), [
    'quadrants-v2.q1-ambush@2',
    'quadrants-v2.q2-no-chase@3',
    'quadrants-v2.q3-flow-out@2',
    'quadrants-v2.q4-divergence-avoid@4',
  ])

  for (const gap of GAPS) {
    const excessByCode = Object.fromEntries(FAKE_CALLS_4.map((c) => [c.code, gap]))
    writeRevealArtifacts(f, FAKE_CALLS_4, excessByCode)
    const computed = f.runTool('compute-verdicts.mjs', ['ep86', '--write'])
    assert.equal(computed.status, 0, `gap=${gap}: ${computed.stderr || computed.stdout}`)
    const out = readJson(path.join(f.root, 'ep86/verdicts.computed.json'))
    for (const c of FAKE_CALLS_4) {
      const row = out.results.find((item) => item.code === c.code)
      assert.equal(row.verdict, EP84_EXPECTED[c.quadrant][String(gap)], `EP84 Q${c.quadrant} gap=${gap}`)
    }
  }

  for (const gap of FOUR_DECIMAL_GAPS) {
    const excessByCode = Object.fromEntries(FAKE_CALLS_4.map((c) => [c.code, gap]))
    writeRevealArtifacts(f, FAKE_CALLS_4, excessByCode)
    const computed = f.runTool('compute-verdicts.mjs', ['ep86', '--write'])
    assert.equal(computed.status, 0, `gap=${gap}: ${computed.stderr || computed.stdout}`)
    const out = readJson(path.join(f.root, 'ep86/verdicts.computed.json'))
    for (const c of FAKE_CALLS_4) {
      const row = out.results.find((item) => item.code === c.code)
      assert.equal(row.verdict, EP84_FOUR_DECIMAL_EXPECTED[c.quadrant][String(gap)], `EP84 Q${c.quadrant} 4dp gap=${gap}`)
    }
  }

  // Requirement 4: mismatch between computed verdict and card scoring-population blocks and names stock code
  writeRevealArtifacts(f, FAKE_CALLS_4, { '9991': 10, '9992': -10, '9993': 0, '9994': 5 })
  const popPath = path.join(f.root, 'ep86/scoring-population.json')
  if (fs.existsSync(popPath)) fs.unlinkSync(popPath)
  assert.equal(f.runTool('compute-verdicts.mjs', ['ep86', '--write']).status, 0)
  const pop = readJson(popPath)
  pop.items.find((item) => item.stock.startsWith('9991 ')).verdict = '中'
  f.json('ep86/scoring-population.json', pop)
  const mismatch = f.runTool('compute-verdicts.mjs', ['ep86', '--verify'])
  assert.equal(mismatch.status, 1)
  assert.match(mismatch.stderr, /9991.*verdict 現有「中」vs 機械「大中」/u)
})

test('2. EP83 同一組 13 個差距經 compute-verdicts 整支跑，維持改版前答案且不收 Q1', (t) => {
  const { f, r } = freezeContractFixture(t, {
    ep: 'ep83', airDate: '2026-12-18', revealAirDate: '2026-12-25',
    clockIso: '2026-12-18T11:00:00Z', calls: FAKE_CALLS_Q234,
    scanRoster: {
      episode: 'EP83',
      expressed_ranking: [{ stock_id: '9992', name: '乙股' }],
      flow_out_ranking: [{ stock_id: '9993', name: '丙股' }],
      divergence_ranking: [{ stock_id: '9994', name: '丁股' }],
    },
  })
  assert.equal(r.status, 0, r.stderr || r.stdout)

  const contracts = readJson(path.join(f.root, 'ep83/forecast-contracts.json'))
  assert.equal(contracts.profile_source.path, 'tools/lib/quadrant-contract-profiles.json')
  assert.equal(contracts.profile_source.sha256, LEGACY_PROFILE_SHA)

  for (const gap of GAPS) {
    const excessByCode = Object.fromEntries(FAKE_CALLS_Q234.map((c) => [c.code, gap]))
    writeRevealArtifacts(f, FAKE_CALLS_Q234, excessByCode)
    const computed = f.runTool('compute-verdicts.mjs', ['ep85', '--write'])
    assert.equal(computed.status, 0, `gap=${gap}: ${computed.stderr || computed.stdout}`)
    const out = readJson(path.join(f.root, 'ep85/verdicts.computed.json'))
    for (const c of FAKE_CALLS_Q234) {
      const row = out.results.find((item) => item.code === c.code)
      assert.equal(row.verdict, EP83_EXPECTED[c.quadrant][String(gap)], `EP83 Q${c.quadrant} gap=${gap}`)
    }
  }

  // Legacy profile file has no Q1 entry, so EP83 with Q1 fails closed.
  const q1Attempt = freezeContractFixture(t, {
    ep: 'ep83', airDate: '2026-12-18', revealAirDate: '2026-12-25',
    clockIso: '2026-12-18T11:00:00Z', calls: FAKE_CALLS_4,
  })
  assert.notEqual(q1Attempt.r.status, 0)
  assert.match(q1Attempt.r.stderr, /scan-roster 與原卡 roster 象限／順序不符/u)
  assert.doesNotMatch(q1Attempt.r.stderr, /缺 main_ranking/u)
})

test('3. EP84 照錄音入帳收「大中」，凍結、開獎、驗證與 calls-stats 全程通過並計入命中率', (t) => {
  const f = setupRoot(t, {
    ep: 'ep84', airDate: '2026-12-25', revealAirDate: '2027-01-01',
    clockIso: '2027-01-02T11:00:00Z', calls: FAKE_CALLS_4,
  })
  // Synthetic prices intentionally do not match the card verdict for 9991 (0% excess),
  // confirming Requirement 4: recorded path copies card verdicts without recomputing.
  writeRecordedBundle(
    f, FAKE_CALLS_4, ['大中', '中', '失準', '平手'],
    ['20261224', '20261231'],
    [{ '9991': 100, '9992': 100, '9993': 100, '9994': 100 }, { '9991': 100, '9992': 95, '9993': 105, '9994': 100 }],
  )

  const frozen = f.runTool('freeze-published-calls.mjs', [
    ...f.baseArgs, '--verdict-source', 'recorded', '--recorded-verdicts', path.join(f.root, 'recorded.json'),
  ])
  assert.equal(frozen.status, 0, frozen.stderr || frozen.stdout)

  const settled = f.runTool('freeze-published-calls.mjs', [
    'ep84', '--source', 'owner-ruled-card', '--settle',
    '--official-prices', path.join(f.root, 'prices.json'),
    '--card-grade-declaration', path.join(f.root, 'CARD.md'),
  ])
  assert.equal(settled.status, 0, settled.stderr || settled.stdout)

  const verified = f.runTool('verify-published-calls.mjs', ['ep84', '--source', 'owner-ruled-card'])
  assert.equal(verified.status, 0, verified.stderr || verified.stdout)

  const scoring = readJson(path.join(f.root, 'ep86/scoring-population.json'))
  assert.deepEqual(scoring.expected_strip, { 大中: 1, 中: 1, 失準: 1, 平手: 1 })
  assert.equal(scoring.hit_rate_pct, 66.7)

  const checked = f.runTool('check-scoring-population.mjs', [path.join(f.root, 'ep86/scoring-population.json')])
  assert.equal(checked.status, 0, checked.stderr || checked.stdout)

  const stats = f.runTool('calls-stats.mjs', ['--md', '--as-of', '2027-01-02'])
  assert.equal(stats.status, 0, stats.stderr || stats.stdout)
  assert.match(stats.stdout, /\|\s*EP86\s*\|\s*2027-01-01\s*\|\s*EP84\s*\|\s*4\s*\|\s*1\s*\|\s*1\s*\|\s*1\s*\|\s*1\s*\|\s*66\.7%\s*\|/u)
  assert.match(stats.stdout, /\*\*累計\*\*.*\*\*66\.7%\*\*\s*\|\s*33\.3%/u)
})

test('4. 同一份「大中」換成 EP82 或 EP83 照舊被擋且訊息不變', (t) => {
  for (const ep of ['ep82', 'ep83']) {
    const f = setupRoot(t, {
      ep, airDate: '2026-12-18', revealAirDate: '2026-12-25',
      clockIso: '2026-12-26T11:00:00Z', calls: FAKE_CALLS_4,
    })
    writeRecordedBundle(
      f, FAKE_CALLS_4, ['大中', '中', '失準', '平手'],
      ['20261218', '20261224'],
      [{ '9991': 100, '9992': 100, '9993': 100, '9994': 100 }, { '9991': 112, '9992': 95, '9993': 105, '9994': 100 }],
    )
    const frozen = f.runTool('freeze-published-calls.mjs', [
      ...f.baseArgs, '--verdict-source', 'recorded', '--recorded-verdicts', path.join(f.root, 'recorded.json'),
    ])
    assert.equal(frozen.status, 2, `${ep}: expected exit 2, got ${frozen.status}`)
    assert.match(frozen.stderr, /recorded verdict 非公開四詞/u)
    assert.equal(fs.existsSync(path.join(f.root, ep, 'published-calls.json')), false)
  }
})

test('5. EP82 用新版凍結與驗證，仍封存舊尺且驗證不改任何檔案', (t) => {
  const { f, r } = freezeContractFixture(t, {
    ep: 'ep82', airDate: '2026-12-18', revealAirDate: '2026-12-25',
    clockIso: '2026-12-18T11:00:00Z', calls: FAKE_CALLS_Q234,
    scanRoster: {
      episode: 'EP82',
      expressed_ranking: [{ stock_id: '9992', name: '乙股' }],
      flow_out_ranking: [{ stock_id: '9993', name: '丙股' }],
      divergence_ranking: [{ stock_id: '9994', name: '丁股' }],
    },
  })
  assert.equal(r.status, 0, r.stderr || r.stdout)

  const contracts = readJson(path.join(f.root, 'ep82/forecast-contracts.json'))
  assert.equal(contracts.profile_source.path, 'tools/lib/quadrant-contract-profiles.json')
  assert.equal(contracts.profile_source.sha256, LEGACY_PROFILE_SHA)
  assert.equal(contracts.benchmark, 'profile_specific: Q2-Q3 excess return vs TAIEX total return; Q4 individual adjusted total return')

  const before = snapshotTree(f.root)
  const verified = f.runTool('verify-published-calls.mjs', ['ep82', '--source', 'owner-ruled-card'])
  assert.equal(verified.status, 0, verified.stderr || verified.stdout)
  assert.deepEqual(snapshotTree(f.root), before)
})

function updatePinnedSha(loaderPath, fileName, newSha) {
  const src = fs.readFileSync(loaderPath, 'utf8')
  const constName = fileName === 'quadrant-contract-profiles-ep84.json' ? 'EP84_PROFILE_SHA256' : 'LEGACY_PROFILE_SHA256'
  const updated = src.replace(new RegExp(`const ${constName} = '[0-9a-f]{64}'`), `const ${constName} = '${newSha}'`)
  assert.notEqual(updated, src, `failed to update ${constName}`)
  fs.writeFileSync(loaderPath, updated)
}

test('6. 突變防護：對調新舊檔、把 2 改 3、把 Q1 方向改反，SHA 檢查與行為測試都會抓', (t) => {
  const makeMutated = (label, mutate) => {
    const f = setupRoot(t, {
      ep: 'ep84', airDate: '2026-12-25', revealAirDate: '2027-01-01',
      clockIso: '2026-12-25T11:00:00Z', calls: FAKE_CALLS_4,
    })
    f.json('scan-roster.json', scanRosterFor('ep84', FAKE_CALLS_4))
    const libDir = path.join(f.root, 'tools/lib')
    const loaderPath = path.join(libDir, 'quadrant-contract-profiles.mjs')
    const legacyPath = path.join(libDir, 'quadrant-contract-profiles.json')
    const ep84Path = path.join(libDir, 'quadrant-contract-profiles-ep84.json')
    mutate({ libDir, loaderPath, legacyPath, ep84Path })
    return f
  }
  const freeze = (f) => f.runTool('freeze-published-calls.mjs', [
    ...f.baseArgs, '--verdict-source', 'contract', '--scan-roster', path.join(f.root, 'scan-roster.json'),
  ])

  // (a) Swap old and new profile files: SHA check catches it immediately; even if re-pinned, Q1 is missing / EP84 rejects.
  const swapped = makeMutated('swap', ({ legacyPath, ep84Path }) => {
    const a = fs.readFileSync(legacyPath)
    const b = fs.readFileSync(ep84Path)
    fs.writeFileSync(legacyPath, b)
    fs.writeFileSync(ep84Path, a)
  })
  const swapBlocked = freeze(swapped)
  assert.notEqual(swapBlocked.status, 0)
  assert.match(swapBlocked.stderr, /SHA 不符/u)

  const swappedRepinned = makeMutated('swap-repinned', ({ loaderPath, legacyPath, ep84Path }) => {
    const a = fs.readFileSync(legacyPath)
    const b = fs.readFileSync(ep84Path)
    fs.writeFileSync(legacyPath, b)
    fs.writeFileSync(ep84Path, a)
    updatePinnedSha(loaderPath, 'quadrant-contract-profiles.json', sha(b))
    updatePinnedSha(loaderPath, 'quadrant-contract-profiles-ep84.json', sha(a))
  })
  const swapRepinnedRes = freeze(swappedRepinned)
  assert.notEqual(swapRepinnedRes.status, 0)

  // (b) Change threshold 2 -> 3 in EP84 file: SHA catches it; even if re-pinned, compute-verdicts at 2.1 gives 平手 instead of 中/失準.
  const twoToThree = makeMutated('2to3', ({ ep84Path }) => {
    const doc = readJson(ep84Path)
    for (const p of Object.values(doc.profile_snapshots)) {
      p.threshold.hit = p.threshold.hit.replaceAll('2', '3')
      p.threshold.partial = p.threshold.partial.replaceAll('2', '3')
      p.threshold.miss = p.threshold.miss.replaceAll('2', '3')
    }
    fs.writeFileSync(ep84Path, encode(doc))
  })
  assert.match(freeze(twoToThree).stderr, /SHA 不符/u)

  const twoToThreeRepinned = makeMutated('2to3-repinned', ({ loaderPath, ep84Path }) => {
    const doc = readJson(ep84Path)
    for (const p of Object.values(doc.profile_snapshots)) {
      p.threshold.hit = p.threshold.hit.replaceAll('2', '3')
      p.threshold.partial = p.threshold.partial.replaceAll('2', '3')
      p.threshold.miss = p.threshold.miss.replaceAll('2', '3')
    }
    const bytes = encode(doc)
    fs.writeFileSync(ep84Path, bytes)
    updatePinnedSha(loaderPath, 'quadrant-contract-profiles-ep84.json', sha(bytes))
  })
  assert.equal(freeze(twoToThreeRepinned).status, 0)
  writeRevealArtifacts(twoToThreeRepinned, FAKE_CALLS_4, { '9991': 2.1, '9992': 2.1, '9993': 2.1, '9994': 2.1 })
  assert.equal(twoToThreeRepinned.runTool('compute-verdicts.mjs', ['ep86', '--write']).status, 0)
  const out2to3 = readJson(path.join(twoToThreeRepinned.root, 'ep86/verdicts.computed.json'))
  assert.notEqual(out2to3.results.find((r) => r.code === '9991').verdict, EP84_EXPECTED[1]['2.1'])

  // (c) Flip Q1 direction: SHA catches it; even if re-pinned, excess=+10 becomes 失準 instead of 大中.
  const q1Flip = makeMutated('q1flip', ({ ep84Path }) => {
    const doc = readJson(ep84Path)
    Object.assign(doc.profile_snapshots['quadrants-v2.q1-ambush@2'], {
      direction: 'underperform',
      threshold: { metric: 'excess_return_vs_taiex_total_return_pp', hit: 'excess < -2', partial: '-2 <= excess <= +2', miss: 'excess > +2' },
    })
    fs.writeFileSync(ep84Path, encode(doc))
  })
  assert.match(freeze(q1Flip).stderr, /SHA 不符/u)

  const q1FlipRepinned = makeMutated('q1flip-repinned', ({ loaderPath, ep84Path }) => {
    const doc = readJson(ep84Path)
    Object.assign(doc.profile_snapshots['quadrants-v2.q1-ambush@2'], {
      direction: 'underperform',
      threshold: { metric: 'excess_return_vs_taiex_total_return_pp', hit: 'excess < -2', partial: '-2 <= excess <= +2', miss: 'excess > +2' },
    })
    const bytes = encode(doc)
    fs.writeFileSync(ep84Path, bytes)
    updatePinnedSha(loaderPath, 'quadrant-contract-profiles-ep84.json', sha(bytes))
  })
  assert.equal(freeze(q1FlipRepinned).status, 0)
  writeRevealArtifacts(q1FlipRepinned, FAKE_CALLS_4, { '9991': 10, '9992': 10, '9993': 10, '9994': 10 })
  assert.equal(q1FlipRepinned.runTool('compute-verdicts.mjs', ['ep86', '--write']).status, 0)
  const outFlip = readJson(path.join(q1FlipRepinned.root, 'ep86/verdicts.computed.json'))
  assert.notEqual(outFlip.results.find((r) => r.code === '9991').verdict, EP84_EXPECTED[1]['10'])
})

test('7. EP84 名單有第 1 格但 scan-roster 缺 main_ranking 時明確報錯', (t) => {
  const missingQ1 = freezeContractFixture(t, {
    ep: 'ep84', airDate: '2026-12-25', revealAirDate: '2027-01-01',
    clockIso: '2026-12-25T11:00:00Z', calls: FAKE_CALLS_4,
    scanRoster: {
      episode: 'EP84',
      expressed_ranking: [{ stock_id: '9992', name: '乙股' }],
      flow_out_ranking: [{ stock_id: '9993', name: '丙股' }],
      divergence_ranking: [{ stock_id: '9994', name: '丁股' }],
    },
  })
  assert.notEqual(missingQ1.r.status, 0)
  assert.match(missingQ1.r.stderr, /scan-roster 缺 main_ranking（名單有第 1 格）/u)
})
