import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import os from 'node:os'
import fs, { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import {
  CANONICAL_RESEARCH_MAINLINE_INDEX,
  RESEARCH_MAINLINE_ISSUANCE_BASENAME,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V3,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
  RESEARCH_MAINLINE_SETTLEMENT_CONTRACT,
  RESEARCH_MAINLINE_STRATEGY_ID,
  isResearchMainlineTradingDay,
  parseResearchMainlineTradingCalendar,
  researchMainlineCalendarName,
  resolveResearchMainlineExecutionWindow,
  validateResearchMainlineIssuance,
  validateResearchMainlineSettlement,
} from './lib/research-mainline-strategy.mjs'
import { loadResearchMainlinePolicyLineage, expectedResearchMainlinePolicyEntry } from './lib/research-mainline-lineage.mjs'
import { researchMainlineSettlementProfileProblems } from './lib/research-mainline-settlement-profile.mjs'
import { cardWindowClosure, confirmedDualMarketClosure, requiredClosureRecheck } from './lib/market-closure.mjs'
import { runWeekly } from './run-research-mainline-weekly.mjs'
import { deriveAdjustmentFromVerifiedScanRow } from './settle-research-mainline.mjs'
import { spawnSync } from 'node:child_process'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const raw = rel => readFileSync(join(root, rel))
const hash = data => createHash('sha256').update(data).digest('hex')
const calendarRaw = readFileSync(join(root, 'tools/fixtures/research-mainline/twse-holiday-schedule-2026.json'))
const calendar = parseResearchMainlineTradingCalendar(calendarRaw)
const policy = JSON.parse(raw('data/strategy-evaluation/research-mainline-shadow-policy-v3.json'))
const index = JSON.parse(raw('data/strategy-evaluation/research-mainline-shadow-index.json'))
const policyRef = index.active_policy_ref

function issuance(selectionDate = '2026-10-02') {
  const episode = 'ep60'
  const refs = ['MAINLINE', 'UNIVERSE', 'CODEX_MEMO', 'CLAUDE_MEMO', 'MUTUAL_REVIEW'].map(role => ({
    role,
    path: `${episode}/${role === 'MAINLINE' ? `research-mainline-thesis-${selectionDate}.md`
      : role === 'UNIVERSE' ? `research-mainline-candidate-universe-${selectionDate}.json`
        : role === 'CODEX_MEMO' ? `research-mainline-codex-${selectionDate}.md`
          : role === 'CLAUDE_MEMO' ? `research-mainline-claude-${selectionDate}.md`
            : `research-mainline-mutual-review-${selectionDate}.md`}`,
    sha256: hash(role),
  }))
  refs.push({ role: 'CALENDAR', path: `${episode}/research-mainline-trading-calendar-${selectionDate}.json`, sha256: hash(calendarRaw) })
  return {
    contract_version: RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V3,
    strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
    episode,
    cohort_kind: 'WEEKLY',
    sequence: 5,
    status: 'FROZEN',
    selection_date: selectionDate,
    issued_at: `${selectionDate}T20:00:00+08:00`,
    evidence_as_of: selectionDate,
    policy_ref: policyRef,
    execution: {
      entry_date: '2026-10-05', entry_timing: 'FIRST_TRADING_DAY_OPEN',
      exit_date: '2026-10-08', skipped_closed_dates: ['2026-10-09'],
      friday_close_entry_allowed: false,
    },
    calls: [{ kind: 'CASH', reason: '本測試只驗證結算時計，不代選股票', reentry_checkpoint: '下次核對' }],
    source_refs: refs,
  }
}

test('v3 lineage 向後生效，v1/v2 舊週仍走當時 policy', () => {
  const lineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: policyRef })
  assert.deepEqual(lineage.map(row => row.policy.policy_version), [
    'research-mainline-shadow-v3', 'research-mainline-shadow-v2', 'research-mainline-shadow-v1',
  ])
  assert.equal(expectedResearchMainlinePolicyEntry(lineage, { episode: 'ep58', selection_date: '2026-09-25' }).policy.policy_version, 'research-mainline-shadow-v2')
  assert.equal(expectedResearchMainlinePolicyEntry(lineage, { episode: 'ep60', selection_date: '2026-10-02' }).policy.policy_version, 'research-mainline-shadow-v3')
})

test('週五休市不阻止選股：官方日曆推 10/5 開盤至 10/8 收盤；v2 仍 BLOCK', () => {
  assert.equal(confirmedDualMarketClosure('2026-10-09')?.last_complete_session, '2026-10-08')
  assert.match(requiredClosureRecheck('2026-10-09'), /2026-10-08/u)
  assert.doesNotMatch(requiredClosureRecheck('2026-10-09'), /2026-09-24/u)
  assert.deepEqual(resolveResearchMainlineExecutionWindow({
    selectionDate: '2026-10-02', entryTiming: 'FIRST_TRADING_DAY_OPEN',
    exitRule: policy.calendar_contract.exit_rule, calendar,
  }), { entry_date: '2026-10-05', exit_date: '2026-10-08', skipped_closed_dates: ['2026-10-09'] })
  assert.throws(() => resolveResearchMainlineExecutionWindow({
    selectionDate: '2026-10-02', entryTiming: 'FIRST_TRADING_DAY_OPEN', calendar,
  }), /週五休市的結算規則/u)
})

test('2026-10-23 雙市場颱風休市，基期回到 2026-10-22', () => {
  assert.equal(confirmedDualMarketClosure('2026-10-23')?.last_complete_session, '2026-10-22')
  assert.match(requiredClosureRecheck('2026-10-23'), /2026-10-22/u)
})

test('臨時休市必有公告與審閱來源；未知日期不能由缺行情推定休市', () => {
  assert.deepEqual(confirmedDualMarketClosure('2026-10-23'), {
    last_complete_session: '2026-10-22',
    reason: '薔琵颱風',
    announcement_url: 'https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf',
    acquired_at: '2026-10-30T20:28:26+08:00',
    reviewed_by: 'Claude',
    review_receipt: '/home/chenkuichen/app/test/.tmp/session-coordination.md:3893',
  })
  assert.equal(cardWindowClosure('2026-10-23')?.last_complete_session, '2026-10-22')
  assert.equal(confirmedDualMarketClosure('2026-07-10')?.last_complete_session, '2026-07-09')
  assert.equal(confirmedDualMarketClosure('2026-07-10')?.reason, '巴威颱風')
  assert.equal(cardWindowClosure('2026-07-10'), null)
  assert.equal(confirmedDualMarketClosure('2026-10-30'), null)
})

test('共用臨時停市登記自動併入真實年度表：07/10 與 10/23 皆休市且 sha256 保持原始檔雜湊；10/16 選股出場日是 10/22', () => {
  assert.equal(calendar.sha256, hash(calendarRaw))
  assert.ok(calendar.closed_dates.includes('2026-07-10'))
  assert.ok(calendar.closed_dates.includes('2026-10-23'))
  assert.equal(isResearchMainlineTradingDay(calendar, '2026-07-10'), false)
  assert.equal(isResearchMainlineTradingDay(calendar, '2026-10-23'), false)
  assert.equal(researchMainlineCalendarName(calendar, '2026-07-10'), '巴威颱風')
  assert.equal(researchMainlineCalendarName(calendar, '2026-10-23'), '薔琵颱風')
  assert.deepEqual(resolveResearchMainlineExecutionWindow({
    selectionDate: '2026-10-16', entryTiming: 'FIRST_TRADING_DAY_OPEN',
    exitRule: 'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE', calendar,
  }), { entry_date: '2026-10-19', exit_date: '2026-10-22', skipped_closed_dates: ['2026-10-23'] })
  const rows = JSON.parse(calendarRaw)
  assert.throws(() => parseResearchMainlineTradingCalendar(JSON.stringify([...rows, rows.at(-1)])), /重複/u)
  assert.throws(() => parseResearchMainlineTradingCalendar(JSON.stringify([
    ...rows, { Name: '開始交易', Date: '1151023', Weekday: '五', Description: '' },
  ])), /同時被標成交易與/u)
})

function octoberIssuance(version) {
  const frozen = issuance('2026-10-16')
  Object.assign(frozen.execution, { entry_date: '2026-10-19', exit_date: '2026-10-23', skipped_closed_dates: [] })
  if (version === 'v3') return frozen
  return {
    ...frozen,
    contract_version: RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
    selection_provenance: {
      picker_channel: '寫稿對話', picker_model: 'test', owner_approved_at: frozen.issued_at,
      revision: 0, received_at: frozen.issued_at, issued_at_inferred: true, verifier_tool_sha256: null,
    },
    candidate_pool: ['下週有法說或公告', '同一條供應鏈'].map((discovery_source, i) => ({
      stock_id: String(9998 + i), name: `測試${i}`, market: 'TWSE', discovery_source,
      deep_dived: true, prior_week_return_pct: 0, decision_reason: '測試',
    })),
    calls: [{ kind: 'CASH', reason: '測試日曆' }],
    source_refs: [
      ...frozen.source_refs.filter(ref => ref.role === 'CALENDAR'),
      ...['CANDIDATE_REVIEW', 'BROADCAST_SCRIPT', 'DELIVERY_RECEIPT'].map(role => ({
        role, path: `${frozen.episode}/${role}.md`, sha256: hash(role),
      })),
    ],
  }
}

for (const version of ['v3', 'v4']) {
  const validate = frozen => validateResearchMainlineIssuance(frozen, {
    policy, calendar, allowCrossPolicyCorrection: version === 'v4',
  })
  test(`${version} 10/16 發行時尚未知 10/23 停市，保留原出場日與空休市清單`, () => {
    const frozen = octoberIssuance(version)
    assert.equal(validate(frozen), frozen)
    assert.ok(calendar.closed_dates.includes('2026-10-23'))
  })
  test(`${version} 10/16 名單也接受現行日曆的 10/22 出場並跳過 10/23`, () => {
    const frozen = octoberIssuance(version)
    frozen.execution.exit_date = '2026-10-22'
    frozen.execution.skipped_closed_dates = ['2026-10-23']
    assert.equal(validate(frozen), frozen)
  })
  test(`${version} 10/16 名單拒絕錯誤進出場日及混搭的休市清單`, () => {
    const frozen = octoberIssuance(version)
    const check = changes => validate({ ...frozen, execution: { ...frozen.execution, ...changes } })
    assert.throws(() => check({ exit_date: '2026-10-21' }), /execution\.exit_date/u)
    assert.throws(() => check({ entry_date: '2026-10-20' }), /execution\.entry_date/u)
    assert.throws(() => check({ skipped_closed_dates: ['2026-10-23'] }), /execution\.skipped_closed_dates/u)
  })
}

test('年度表也列為休市的日期，不能因發行時尚未知臨時停市就拿掉', () => {
  const raw = JSON.stringify([...JSON.parse(calendarRaw), {
    Name: '測試休市', Date: '1151023', Weekday: '五', Description: '休市一日',
  }])
  const cal = parseResearchMainlineTradingCalendar(raw)
  const frozen = octoberIssuance('v3')
  frozen.source_refs.find(ref => ref.role === 'CALENDAR').sha256 = hash(raw)
  assert.throws(() => validateResearchMainlineIssuance(frozen, { policy, calendar: cal }), /出場日：2026-10-22/u)
})

function toolsWithEmergencyClosures(t, dates) {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'emergency-closure-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const tools = join(tmp, 'tools')
  fs.mkdirSync(join(tools, 'lib'), { recursive: true })
  for (const rel of [
    'lib/market-closure.mjs',
    'lib/emergency-closures.mjs',
    'lib/research-mainline-strategy.mjs',
    'lib/calendar-date.mjs',
    'lib/sha256.mjs',
    'lib/twse-holiday-calendar.mjs',
    'lib/editorial-intake.mjs',
    'resolve-market-baseline.mjs',
    'blocked-data-calendar.mjs',
  ]) {
    fs.copyFileSync(join(root, 'tools', rel), join(tools, rel))
  }
  const emergency = JSON.parse(readFileSync(join(root, 'tools/lib/emergency-closures.json'), 'utf8'))
  for (const [date, previous] of Object.entries(dates)) {
    emergency.closures[date] = {
      last_complete_session: previous,
      reason: '測試假颱風',
      announcement_url: null,
      evidence: '測試用假臨時停市',
      market_data_only: false,
    }
  }
  fs.writeFileSync(join(tools, 'lib/emergency-closures.json'), `${JSON.stringify(emergency, null, 2)}\n`)
  return tools
}

test('週三臨時停市只改休市清單，發行時的空清單仍有效', async t => {
  const tools = toolsWithEmergencyClosures(t, { '2026-11-18': '2026-11-17' })
  const strategy = await import(join(tools, 'lib/research-mainline-strategy.mjs'))
  const cal = strategy.parseResearchMainlineTradingCalendar(calendarRaw)
  assert.ok(cal.closed_dates.includes('2026-11-18'))
  const frozen = issuance('2026-11-13')
  Object.assign(frozen.execution, { entry_date: '2026-11-16', exit_date: '2026-11-20', skipped_closed_dates: [] })
  assert.equal(strategy.validateResearchMainlineIssuance(frozen, { policy, calendar: cal }), frozen)
})

test('v4 補登以台北發行日為準，保留前一天與當天的臨時停市', async t => {
  const tools = toolsWithEmergencyClosures(t, { '2026-10-19': '2026-10-16', '2026-10-20': '2026-10-16' })
  const strategy = await import(join(tools, 'lib/research-mainline-strategy.mjs'))
  const cal = strategy.parseResearchMainlineTradingCalendar(calendarRaw)
  const frozen = octoberIssuance('v4')
  frozen.issued_at = '2026-10-19T16:30:00Z'
  frozen.selection_provenance.received_at = frozen.issued_at
  frozen.execution.entry_date = '2026-10-21'
  frozen.execution.skipped_closed_dates = ['2026-10-19', '2026-10-20']
  const validate = () => strategy.validateResearchMainlineIssuance(frozen, { policy, calendar: cal, allowCrossPolicyCorrection: true })
  assert.equal(validate(), frozen)
  frozen.execution.skipped_closed_dates.shift()
  assert.throws(validate, /execution\.skipped_closed_dates/u)
})

test('只改 emergency-closures.json 加入假臨時停市日，所有 JS 交易日入口同步跟著變', (t) => {
  const fakeDate = '2026-11-18'
  const tools = toolsWithEmergencyClosures(t, { [fakeDate]: '2026-11-17' })
  const calPath = join(root, 'tools/fixtures/research-mainline/twse-holiday-schedule-2026.json')
  const probe = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import fs from 'node:fs'
    import { confirmedDualMarketClosure, cardWindowClosure } from './lib/market-closure.mjs'
    import { parseResearchMainlineTradingCalendar, isResearchMainlineTradingDay, researchMainlineCalendarName } from './lib/research-mainline-strategy.mjs'
    const cal = parseResearchMainlineTradingCalendar(fs.readFileSync(${JSON.stringify(calPath)}))
    console.log(JSON.stringify({
      confirmed: confirmedDualMarketClosure(${JSON.stringify(fakeDate)}),
      cardWindow: cardWindowClosure(${JSON.stringify(fakeDate)}),
      inClosed: cal.closed_dates.includes(${JSON.stringify(fakeDate)}),
      isTrading: isResearchMainlineTradingDay(cal, ${JSON.stringify(fakeDate)}),
      name: researchMainlineCalendarName(cal, ${JSON.stringify(fakeDate)}),
    }))
  `], { cwd: tools, encoding: 'utf8' })
  assert.equal(probe.status, 0, probe.stderr)
  const out = JSON.parse(probe.stdout)
  assert.equal(out.confirmed.last_complete_session, '2026-11-17')
  assert.equal(out.cardWindow.last_complete_session, '2026-11-17')
  assert.equal(out.inClosed, true)
  assert.equal(out.isTrading, false)
  assert.equal(out.name, '測試假颱風')

  const baseline = spawnSync(process.execPath, [join(tools, 'resolve-market-baseline.mjs'), fakeDate], { cwd: tools, encoding: 'utf8' })
  assert.equal(baseline.status, 0, baseline.stderr)
  assert.equal(baseline.stdout.trim(), '2026-11-17')

  const blocked = spawnSync(process.execPath, [join(tools, 'blocked-data-calendar.mjs'), 'calendar', calPath, fakeDate], { cwd: tools, encoding: 'utf8' })
  assert.equal(blocked.status, 0, blocked.stderr)
  assert.equal(JSON.parse(blocked.stdout).is_trading_day, false)
})

test('共用臨時停市 loader：缺任一欄位時 market-closure 與 research-mainline-strategy 都要停', (t) => {
  const calPath = join(root, 'tools/fixtures/research-mainline/twse-holiday-schedule-2026.json')
  for (const missingField of ['last_complete_session', 'reason', 'market_data_only', 'evidence', 'announcement_url']) {
    const tmp = fs.mkdtempSync(join(os.tmpdir(), 'emergency-invalid-'))
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
    const tools = join(tmp, 'tools')
    fs.mkdirSync(join(tools, 'lib'), { recursive: true })
    for (const rel of [
      'lib/market-closure.mjs',
      'lib/emergency-closures.mjs',
      'lib/research-mainline-strategy.mjs',
      'lib/calendar-date.mjs',
      'lib/sha256.mjs',
    ]) {
      fs.copyFileSync(join(root, 'tools', rel), join(tools, rel))
    }
    const emergency = JSON.parse(readFileSync(join(root, 'tools/lib/emergency-closures.json'), 'utf8'))
    emergency.closures['2026-11-18'] = {
      last_complete_session: '2026-11-17',
      reason: '測試缺欄',
      announcement_url: null,
      evidence: '測試用證據',
      market_data_only: false,
    }
    delete emergency.closures['2026-11-18'][missingField]
    fs.writeFileSync(join(tools, 'lib/emergency-closures.json'), `${JSON.stringify(emergency, null, 2)}\n`)
    const mc = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(join(tools, 'lib/market-closure.mjs'))})`], { encoding: 'utf8' })
    assert.notEqual(mc.status, 0, `${missingField} market-closure 應失敗`)
    assert.match(mc.stderr, /EMERGENCY_CLOSURE_ENTRY_INVALID/u)
    const rm = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import fs from 'node:fs'
      const { parseResearchMainlineTradingCalendar } = await import(${JSON.stringify(join(tools, 'lib/research-mainline-strategy.mjs'))})
      parseResearchMainlineTradingCalendar(fs.readFileSync(${JSON.stringify(calPath)}))
    `], { encoding: 'utf8' })
    assert.notEqual(rm.status, 0, `${missingField} research-mainline-strategy 應失敗`)
    assert.match(rm.stderr, /EMERGENCY_CLOSURE_ENTRY_INVALID/u)
  }
})

test('日曆邊界：僅週五開市用當日開收盤；整週休市歸規則缺口，不誤報日曆證據壞掉', () => {
  const rows = JSON.parse(calendarRaw)
  for (const [date, weekday] of [['1151005', '一'], ['1151006', '二'], ['1151007', '三'], ['1151008', '四']]) {
    rows.push({ Name: '測試休市', Date: date, Weekday: weekday, Description: '依規定放假1日。' })
  }
  const closed = parseResearchMainlineTradingCalendar(JSON.stringify(rows))
  assert.throws(() => resolveResearchMainlineExecutionWindow({
    selectionDate: '2026-10-02', entryTiming: 'FIRST_TRADING_DAY_OPEN',
    exitRule: 'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE', calendar: closed,
  }), error => error.code === 'CALENDAR_RULING_REQUIRED')
  const fridayOnly = parseResearchMainlineTradingCalendar(JSON.stringify(rows.filter(row => row.Date !== '1151009')))
  assert.deepEqual(resolveResearchMainlineExecutionWindow({
    selectionDate: '2026-10-02', entryTiming: 'FIRST_TRADING_DAY_OPEN',
    exitRule: 'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE', calendar: fridayOnly,
  }), { entry_date: '2026-10-09', exit_date: '2026-10-09', skipped_closed_dates: [
    '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08',
  ] })
})

test('v3 issuance 與結算必須釘住最後交易日，不准偷填休市週五', () => {
  const valid = issuance()
  assert.equal(validateResearchMainlineIssuance(valid, { policy, calendar }), valid)
  const wrong = structuredClone(valid)
  wrong.execution.exit_date = '2026-10-09'
  assert.throws(() => validateResearchMainlineIssuance(wrong, { policy, calendar }), /日曆推導的出場日/u)
  const settlement = {
    contract_version: RESEARCH_MAINLINE_SETTLEMENT_CONTRACT,
    strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
    episode: 'ep60', cohort_kind: 'WEEKLY', sequence: 5,
    settled_at: '2026-10-08T18:00:00+08:00',
    issuance_ref: { path: 'ep60/research-mainline-shadow-issuance.json', sha256: hash('issuance') },
    price_evidence_ref: null,
    status: 'CLOSED_CASH',
    window: { entry_date: '2026-10-05', exit_date: '2026-10-08', entry_price_basis: 'OPEN', exit_price_basis: 'CLOSE' },
    results: [], reason: '事前正式發行 CASH', source_refs: [],
  }
  assert.equal(validateResearchMainlineSettlement(settlement, { issuance: valid, calendar }), settlement)
  settlement.window.exit_date = '2026-10-09'
  assert.throws(() => validateResearchMainlineSettlement(settlement, { issuance: valid, calendar }), /政策出場日不一致/u)
})

test('v3 開獎 profile 只接受最後交易日 metric，不能沿用 v2 週五時計', () => {
  const threshold = { ...policy.verdict_contract }
  const profile = {
    direction: 'research_mainline_settlement', metric: threshold.metric,
    tie_policy: 'research_mainline_policy', large_hit_policy: 'none', threshold,
    policy_ref: policyRef,
    issuance_ref: { path: 'ep60/research-mainline-shadow-issuance.json', sha256: hash('issuance') },
  }
  assert.deepEqual(researchMainlineSettlementProfileProblems(profile), [])
  profile.threshold.metric = 'first_trading_day_open_to_friday_close_return_pct'
  assert.ok(researchMainlineSettlementProfileProblems(profile).some(problem => /門檻/u.test(problem)))
})

test('v3 settlement 證據不把 10/08(Thu) 錯標成 Friday', () => {
  const adjustment = deriveAdjustmentFromVerifiedScanRow({ id: '3189', corporate_action_flag: false }, {
    entryDate: '2026-10-05', exitDate: '2026-10-08',
    scanPath: 'ep62/reveal-scan-contract.json', scanSha256: hash('verified scan'),
  })
  assert.match(adjustment.evidence, /2026-10-08\(Thu\)/u)
  assert.doesNotMatch(adjustment.evidence, /2026-10-08\(Fri\)/u)
})

function weeklyFixture(t) {
  const podcastDir = fs.mkdtempSync(join(os.tmpdir(), 'weekly-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  const put = (file, value) => {
    fs.mkdirSync(dirname(join(podcastDir, file)), { recursive: true })
    const raw = Buffer.isBuffer(value) ? value : JSON.stringify(value)
    fs.writeFileSync(join(podcastDir, file), raw)
    return { path: file, sha256: hash(raw) }
  }
  const frozen = issuance()
  frozen.sequence = 1
  const { episode, selection_date, sequence, cohort_kind } = frozen
  put(frozen.source_refs.find(ref => ref.role === 'CALENDAR').path, calendarRaw)
  const entry = { episode, selection_date, sequence, cohort_kind, settlement_ref: null,
    issuance_ref: put(`${episode}/${RESEARCH_MAINLINE_ISSUANCE_BASENAME}`, frozen) }
  const save = () => put(CANONICAL_RESEARCH_MAINLINE_INDEX, { ...index, entries: [entry], reviews: [] })
  save()
  const row = { episode: 63, slot_type: 'fri', air_date: '2026-10-09' }
  put('episode-registry.json', { episodes: { ep63: row } })
  const lock = 'ep63/definition-lock.json'
  put(lock, { episode: 'EP63', scoring_population: { source_episode: 'EP60' } })
  const calls = []
  const invoke = (time, failAt) => {
    calls.length = 0
    return runWeekly({ podcastDir, now: new Date(time), updateLedger: () => {}, run(root, ...command) {
      calls.push(command)
      if (calls.length === failAt) throw Error('test failure')
    } })
  }
  return { podcastDir, invoke, calls, entry, save, put, row, lock }
}

const due = '2026-10-08T06:00:00Z'
const commands = [
  ['settle-research-mainline.mjs', 'ep63', '--write'],
  ['check-research-mainline-strategy.mjs', '--reveal', 'ep63'],
  ['prepare-research-mainline-calendar.mjs', '--write'],
  ['run-research-mainline-writer-picks.mjs', '--scheduled'],
  ['run-research-mainline-preflight.mjs'],
]

test('mainline-weekly uses the actual Thursday exit at Taipei 14:00 and the registered Friday reveal', t => {
  const f = weeklyFixture(t)
  assert.equal(f.invoke('2026-10-08T05:59:59Z').status, 'COMMAND_COMPLETED')
  assert.deepEqual(f.calls, commands.slice(2))
  assert.equal(f.invoke(due).status, 'COMMAND_COMPLETED')
  assert.deepEqual(f.calls, commands)
  f.entry.settlement_ref = { path: 'ep60/settled.json', sha256: hash('done') }
  f.save()
  assert.equal(f.invoke(due).status, 'COMMAND_COMPLETED')
  assert.deepEqual(f.calls, commands.slice(2))
  f.entry.issuance_ref = null
  f.save()
  assert.equal(f.invoke(due).status, 'COMMAND_COMPLETED')
  assert.deepEqual(f.calls, commands.slice(2))
})

test('mainline-weekly blocks missing or mismatched locks and ambiguous reveals before writing', t => {
  const f = weeklyFixture(t)
  const file = join(f.podcastDir, f.lock)
  fs.unlinkSync(file)
  assert.equal(f.invoke(due).reason, 'MISSING_DEFINITION_LOCK')
  assert.equal(f.invoke(due).status, 'BLOCKED')
  assert.deepEqual(f.calls, [])
  assert.equal(fs.existsSync(file), false)
  f.put(f.lock, { episode: 'EP63', scoring_population: { source_episode: 'EP59' } })
  assert.equal(f.invoke(due).status, 'BLOCKED')
  assert.deepEqual(f.calls, [])
  f.put('episode-registry.json', { episodes: { ep63: f.row, ep64: { ...f.row, episode: 64 } } })
  assert.equal(f.invoke(due).step, 'reveal')
  assert.deepEqual(f.calls, [])
})

test('mainline-weekly stops at the first failed command including the reveal check', t => {
  const f = weeklyFixture(t)
  for (const [i, [step]] of commands.entries()) {
    const result = f.invoke(due, i + 1)
    assert.equal(result.status, 'COMMAND_FAILED')
    assert.equal(result.step, step)
    assert.deepEqual(f.calls, commands.slice(0, i + 1))
  }
})
