import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  CANONICAL_RESEARCH_MAINLINE_INDEX,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
  RESEARCH_MAINLINE_POLICY_CONTRACT_V3,
  RESEARCH_MAINLINE_POLICY_CONTRACT_V4,
  RESEARCH_MAINLINE_STRATEGY_ID,
  parseResearchMainlineTradingCalendar,
  validateResearchMainlineIssuance,
} from './lib/research-mainline-strategy.mjs'
import {
  AMBUSH_RESULTS_DIR_REL,
  DEFAULT_AMBUSH_CHECKER_REL,
  DEFAULT_AMBUSH_DATA_BUILDER_REL,
  resolveWriterCloseDates,
  runWriterPicks,
  writerPicksScheduleAction,
} from './lib/research-mainline-writer-picks.mjs'
import { inspectResearchMainlinePreflight } from './lib/research-mainline-preflight.mjs'
import { runResearchMainlineJob } from './lib/research-mainline-job.mjs'
// run-podcast-release-job.mjs transitively imports parse5 (installed in CI via npm ci).
let planRelease = null
try {
  ;({ planRelease } = await import('./run-podcast-release-job.mjs'))
} catch (error) {
  if (error?.code !== 'ERR_MODULE_NOT_FOUND' || !String(error.message).includes('parse5')) throw error
}
import { runWeekly } from './run-research-mainline-weekly.mjs'
import { main as writerPicksMain } from './run-research-mainline-writer-picks.mjs'
import { switchResearchMainlinePolicy } from './switch-research-mainline-policy.mjs'
import { recordMainlineCorrectionAsync } from './record-research-mainline-correction.mjs'
import { checkResearchMainlineStrategyState } from './check-research-mainline-strategy.mjs'
import { prepareMainlineEvidence, settleResearchMainline } from './settle-research-mainline.mjs'
import { classifyLaneResult } from './lib/production-notify.mjs'

const REPO_PODCAST = path.resolve(import.meta.dirname, '..')
const POLICY_V1_REL = 'data/strategy-evaluation/research-mainline-shadow-policy-v1.json'
const POLICY_V2_REL = 'data/strategy-evaluation/research-mainline-shadow-policy-v2.json'
const POLICY_V3_REL = 'data/strategy-evaluation/research-mainline-shadow-policy-v3.json'
const POLICY_V4_REL = 'data/strategy-evaluation/research-mainline-shadow-policy-v4.json'
const AUTH_V2_REL = 'data/strategy-evaluation/research-mainline-shadow-v2-amendment-authority-2026-09-25.json'
const AUTH_V3_REL = 'data/strategy-evaluation/research-mainline-shadow-v3-amendment-authority-2026-09-26.json'
const AUTH_V4_REL = 'data/strategy-evaluation/research-mainline-shadow-v4-amendment-authority-2026-12-24.json'

const sha = raw => createHash('sha256').update(raw).digest('hex')
const jsonBuf = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8')

// Isolate existing tests from any real host ~/.local/state/jcv-podcast/drive-feed/runs.
if (!process.env.PODCAST_DRIVE_FEED_RUNS) {
  process.env.PODCAST_DRIVE_FEED_RUNS = path.join(os.tmpdir(), `jp101-empty-runs-${process.pid}`)
}

async function withMockDateNow(nowOrFn, run) {
  const realDateNow = Date.now
  Date.now = typeof nowOrFn === 'function' ? nowOrFn : () => nowOrFn
  try {
    return await run()
  } finally {
    Date.now = realDateNow
  }
}

function copyStrategyPolicies(root) {
  for (const rel of [POLICY_V1_REL, POLICY_V2_REL, POLICY_V3_REL, POLICY_V4_REL, AUTH_V2_REL, AUTH_V3_REL, AUTH_V4_REL]) {
    const src = path.join(REPO_PODCAST, rel)
    const dst = path.join(root, rel)
    fs.mkdirSync(path.dirname(dst), { recursive: true })
    fs.copyFileSync(src, dst)
  }
}

function writeFile(root, rel, content) {
  const full = path.join(root, rel)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  const raw = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8')
  fs.writeFileSync(full, raw)
  return { path: rel, sha256: sha(raw), bytes: raw.length, raw }
}

function makeHolidayCalendar(year, rows = []) {
  return jsonBuf({
    stat: 'ok',
    queryYear: year,
    date: `${year}0101`,
    title: `${year - 1911} 年市場開休市日期`,
    fields: ['日期', '名稱', '說明'],
    data: rows,
    total: rows.length,
  })
}

function makeTempPodcast(t, {
  episode = 'ep86',
  airDate = '2027-01-01',
  policyVersion = 'v4',
  revealEpisode = 'ep87',
  revealAirDate = '2027-01-08',
  priorEntries = [],
  calendar2027Rows = [['2027-01-01', '中華民國開國紀念日', '放假一日']],
  calendar2026Rows = [['2026-12-25', '行憲紀念日', '放假一日']],
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jp89-wp-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  copyStrategyPolicies(root)
  const policyRel = policyVersion === 'v4' ? POLICY_V4_REL : POLICY_V3_REL
  const policyRaw = fs.readFileSync(path.join(root, policyRel))
  const policy = JSON.parse(policyRaw.toString('utf8'))
  const index = {
    contract_version: 'research-mainline-shadow-index-v1',
    strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
    active_policy_ref: { path: policyRel, version: policy.policy_version, sha256: sha(policyRaw) },
    entries: priorEntries,
    reviews: [],
  }
  writeFile(root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(index))

  const epNum = Number(episode.slice(2))
  const revNum = Number(revealEpisode.slice(2))
  const registry = {
    schema_version: 1,
    active_episode: episode,
    episodes: {
      [episode]: { episode: epNum, air_date: airDate, weekday: 'fri', slot_type: 'fri', status: 'in_production', exception: null },
      [revealEpisode]: { episode: revNum, air_date: revealAirDate, weekday: 'fri', slot_type: 'fri', status: 'planned', exception: null },
    },
  }
  writeFile(root, 'episode-registry.json', jsonBuf(registry))

  const calYear = Number(airDate.slice(0, 4))
  let calRaw
  if (calYear === 2026) {
    const raw2026 = makeHolidayCalendar(2026, calendar2026Rows)
    const raw2027 = makeHolidayCalendar(2027, calendar2027Rows)
    calRaw = jsonBuf({
      schema: 'twse-holiday-schedule-years/v1',
      originals: [
        { year: 2026, source: `https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json&date=20260101`, sha256: sha(raw2026), raw: raw2026.toString('utf8') },
        { year: 2027, source: `https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json&date=20270101`, sha256: sha(raw2027), raw: raw2027.toString('utf8') },
      ],
    })
  } else {
    calRaw = makeHolidayCalendar(calYear, calendar2027Rows)
  }
  const calRef = writeFile(root, `${episode}/research-mainline-trading-calendar-${airDate}.json`, calRaw)
  const priorCal = parseResearchMainlineTradingCalendar(makeHolidayCalendar(2026, calendar2026Rows))
  return { root, episode, airDate, revealEpisode, policy, policyRef: index.active_policy_ref, calRef, priorCal, calendar: parseResearchMainlineTradingCalendar(calRaw) }
}

function writeFakePythonTools(root, { counterFile = null } = {}) {
  const builderScript = `#!/usr/bin/env node
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
const argv = process.argv.slice(2)
const arg = (k, d = '') => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d }
const airDate = arg('--air-date')
const out = arg('--out')
const lastClose = airDate === '2027-01-01' ? '2026-12-31' : airDate
const counter = process.env.FAKE_BUILDER_COUNTER || ${JSON.stringify(counterFile ?? '')}
if (counter) {
  const n = fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0
  fs.writeFileSync(counter, String(n + 1))
}
if (process.env.FAKE_BUILDER_FAIL === '1') {
  process.stderr.write('upstream timeout\\n')
  process.exit(1)
}
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, '6-選股料-0-先看說明.md'), \`# ambush data \${lastClose}\\n\`, 'utf8')
const filesMeta = {}
for (const [key, name] of [['market', '6-選股料-1-全市場.csv'], ['events', '6-選股料-2-下週事件.csv'], ['financials', '6-選股料-3-財報.csv'], ['news', '6-選股料-4-重大公告.csv']]) {
  const raw = Buffer.from('code,name\\n9901,測試甲\\n9902,測試乙\\n', 'utf8')
  fs.writeFileSync(path.join(out, name), raw)
  filesMeta[key] = { name, sha256: createHash('sha256').update(raw).digest('hex'), rows: 2 }
}
const manifest = {
  schema: 'ambush-data/v1',
  prev_close_date: '2026-12-24',
  last_close_date: lastClose,
  week_days: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
  window_days: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
  files: filesMeta,
}
fs.writeFileSync(path.join(out, '6-選股料-0-資料說明.json'), JSON.stringify(manifest, null, 2), 'utf8')
`
  const checkerScript = `#!/usr/bin/env python3
import argparse, json, os, pathlib, sys
argv = sys.argv[1:]
if not argv or argv[0] != '檢查':
    sys.stderr.write('expected subcommand 檢查\\n')
    sys.exit(2)
p = argparse.ArgumentParser()
p.add_argument('--data', required=True)
p.add_argument('--review', required=True)
p.add_argument('--script', required=True)
p.add_argument('--json', action='store_true')
p.add_argument('--全套', '--full', dest='full', action='store_true')
args = p.parse_args(argv[1:])
mode = os.environ.get('FAKE_CHECKER_MODE', 'stock-ok')
if mode == 'exit2':
    sys.stderr.write('data unreadable\\n')
    sys.exit(2)
if mode.startswith('error:'):
    code = mode.split(':', 1)[1]
    print(json.dumps({
        'ok': False,
        'errors': [{'code': code, 'field': f'測試欄位-{code}', 'got': '錯值', 'expected': '正確值'}],
        'unverified': ['測試未核對項'] if code == 'CATALYST' else [],
        'record': None,
    }, ensure_ascii=False))
    sys.exit(1)
if not pathlib.Path(args.data).is_dir() or not pathlib.Path(args.review).is_file() or not pathlib.Path(args.script).is_file():
    sys.exit(2)
review_text = pathlib.Path(args.review).read_text(encoding='utf-8')
result_kind = '空手' if '空手' in mode or '空手測試' in review_text else '選股'
owner_ok = None if mode == 'pending-owner' else '2027-01-01 17:30'
pool = [
    {'code': '9901', 'name': '測試甲', 'market': '上市', 'route': '下週有法說或公告', 'fully_researched': '是', 'week_change_pct': -1.0, 'reason': '假測試理由一'},
    {'code': '9902', 'name': '測試乙', 'market': '上櫃', 'route': '同一條供應鏈', 'fully_researched': '是', 'week_change_pct': -3.5, 'reason': '假測試理由二'},
]
picks = [] if result_kind == '空手' else [
    {
        'code': '9901', 'name': '測試甲', 'market': '上市',
        'prev_close_date': '2026-12-24', 'prev_close': 100.0,
        'last_close_date': '2026-12-31', 'last_close': 99.0,
        'week_change_pct': -1.0, 'price_lane': '安靜',
        'reason': '假入選理由',
        'latest_quarter': '營收 +10%',
        'same_quarter_last_year': '營收 +2%',
        'catalyst': '法說會',
        'catalyst_date': '2027-01-06',
        'catalyst_url': 'https://example.com/mops/9901',
        'peer_comparison': '優於 9902 測試乙',
        'invalidation': '跌破季線',
    }
]
if 'r1' in review_text and picks:
    picks[0]['code'] = '9902'
    picks[0]['name'] = '測試乙'
    picks[0]['market'] = '上櫃'
    picks[0]['prev_close'] = 200.0
    picks[0]['last_close'] = 193.0
    picks[0]['week_change_pct'] = -3.5
    picks[0]['price_lane'] = '反轉'
unverified = ['催化網址無法自動連線'] if mode == 'unverified' else []
print(json.dumps({
    'ok': True,
    'errors': [],
    'unverified': unverified,
    'record': {
        'result': result_kind,
        'picked_by': '寫稿對話',
        'model': 'claude-test-model',
        'owner_ok_at': owner_ok,
        'cash_reason': '本週無符合條件標的' if result_kind == '空手' else '無',
        'pool': pool,
        'picks': picks,
    }
}, ensure_ascii=False))
sys.exit(0)
`
  const builderRef = writeFile(root, DEFAULT_AMBUSH_DATA_BUILDER_REL, builderScript)
  const checkerRef = writeFile(root, DEFAULT_AMBUSH_CHECKER_REL, checkerScript)
  return { builderRef, checkerRef }
}

function writeRound(root, episode, revision, {
  review = '# 稿件審核\n\n## 偷偷埋伏\n- r0\n',
  script = '本週提到測試甲與測試乙。',
  title = '# 標題\n',
  complete = true,
  at = '2027-01-01T09:45:12.529187+00:00',
  dropFile = null,
} = {}) {
  const dirRel = `data/drive-received/${episode}/r${revision}`
  const f1 = writeFile(root, `${dirRel}/broadcast-script.md`, script)
  const f2 = writeFile(root, `${dirRel}/title-and-description.md`, title)
  const f3 = writeFile(root, `${dirRel}/candidate-review.md`, review)
  const files = [f1, f2, f3]
    .filter(f => path.basename(f.path) !== dropFile)
    .map(f => ({ name: path.basename(f.path), sha256: f.sha256, bytes: f.bytes }))
  if (dropFile) fs.unlinkSync(path.join(root, dirRel, dropFile))
  const receipt = { episode, revision, complete: dropFile ? false : complete, at, files }
  return writeFile(root, `${dirRel}/receipt.json`, jsonBuf(receipt))
}

function writeCardData(root, episode, revision, { scriptRound, ambushCodes }) {
  const dirRel = `data/drive-received/${episode}/cards/r${revision}`
  const card = {
    scriptRound,
    series: [{
      key: 'whofirst',
      data: {
        next: ambushCodes.map(code => ({ pos: '偷偷埋伏', code })),
      },
    }],
  }
  const f = writeFile(root, `${dirRel}/card-data.json`, jsonBuf(card))
  writeFile(root, `${dirRel}/receipt.json`, jsonBuf({
    episode, revision, complete: true, at: '2027-01-01T10:00:40.529187+00:00',
    files: [{ name: 'card-data.json', sha256: f.sha256, bytes: f.bytes }],
  }))
}

function makeFakeNotify() {
  const sent = []
  const seen = new Set()
  const notify = async ({ title, body, once }) => {
    const key = sha(Buffer.from(`${title}\n${body}`))
    if (once && seen.has(key)) return { action: 'deduped', key }
    seen.add(key)
    sent.push({ title, body, key })
    return { action: 'notified', key }
  }
  return { sent, notify }
}

function makeV4IssuanceObj({
  episode = 'ep84',
  sequence = 1,
  selectionDate = '2026-12-25',
  entryDate = '2026-12-28',
  exitDate = '2026-12-31',
  skippedClosedDates = ['2027-01-01'],
  policyRef,
  calRef,
  reviewRef,
  scriptRef,
  receiptRef,
  publishedRef = null,
  receivedAt = '2026-12-25T10:00:40.529Z',
  issuedAt = '2026-12-25T10:00:40.529Z',
  issuedAtInferred = true,
  verifierToolSha256 = null,
  toolRef = null,
  dataRefs = [],
  picks = [],
  cashReason = '本週無符合條件標的',
}) {
  const isCash = picks.length === 0
  return {
    contract_version: RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
    strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
    episode,
    cohort_kind: 'WEEKLY',
    sequence,
    status: 'FROZEN',
    selection_date: selectionDate,
    issued_at: issuedAt,
    evidence_as_of: selectionDate,
    policy_ref: policyRef,
    selection_provenance: {
      picker_channel: '寫稿對話',
      picker_model: 'claude-test-model',
      owner_approved_at: '2026-12-25 17:30',
      revision: 0,
      received_at: receivedAt,
      issued_at_inferred: issuedAtInferred,
      verifier_tool_sha256: verifierToolSha256,
    },
    candidate_pool: [
      { stock_id: '9901', name: '測試甲', market: 'TWSE', discovery_source: '下週有法說或公告', deep_dived: true, prior_week_return_pct: -1, decision_reason: '測試一' },
      { stock_id: '9902', name: '測試乙', market: 'TPEx', discovery_source: '同一條供應鏈', deep_dived: true, prior_week_return_pct: -3.5, decision_reason: '測試二' },
    ],
    execution: {
      entry_date: entryDate,
      entry_timing: 'FIRST_TRADING_DAY_OPEN',
      exit_date: exitDate,
      skipped_closed_dates: skippedClosedDates,
      friday_close_entry_allowed: false,
    },
    calls: isCash ? [{ kind: 'CASH', reason: cashReason }] : picks,
    source_refs: [
      { role: 'CANDIDATE_REVIEW', path: reviewRef.path, sha256: reviewRef.sha256 },
      { role: 'BROADCAST_SCRIPT', path: scriptRef.path, sha256: scriptRef.sha256 },
      { role: 'DELIVERY_RECEIPT', path: receiptRef.path, sha256: receiptRef.sha256 },
      { role: 'CALENDAR', path: calRef.path, sha256: calRef.sha256 },
      ...(toolRef ? [{ role: 'VERIFIER_TOOL', path: toolRef.path, sha256: toolRef.sha256 }] : []),
      ...dataRefs,
      ...(publishedRef ? [{ role: 'PUBLISHED_PICKS', path: publishedRef.path, sha256: publishedRef.sha256 }] : []),
    ],
  }
}

// ---------------------------------------------------------------------------
// 1. Zero model calls (PATH trap + import graph + v4 guard in old job)
// ---------------------------------------------------------------------------
test('1. 排程路徑叫不到任何模型、不引用舊 job、舊 job 遇 v4 立即停', async t => {
  const f = makeTempPodcast(t)
  writeFakePythonTools(f.root)
  writeRound(f.root, 'ep86', 0)

  const trapDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp89-trap-'))
  t.after(() => fs.rmSync(trapDir, { recursive: true, force: true }))
  const marker = path.join(trapDir, 'model-called.log')
  for (const bin of ['codex', 'claude', 'agy', 'launch-codex.sh']) {
    const p = path.join(trapDir, bin)
    fs.writeFileSync(p, `#!/bin/sh\necho ${bin} >> ${JSON.stringify(marker)}\nexit 99\n`, { mode: 0o755 })
  }
  const trapEnv = { ...process.env, PATH: `${trapDir}:${process.env.PATH}` }

  for (const mode of ['stock-ok', 'error:PRICE', 'cash-ok']) {
    const { notify } = makeFakeNotify()
    const res = await runWriterPicks({
      podcastDir: f.root,
      mode: 'verify',
      episode: 'ep86',
      now: new Date('2027-01-01T18:30:00+08:00'),
      priorYearCalendar: f.priorCal,
      env: { ...trapEnv, FAKE_CHECKER_MODE: mode },
      notify,
    })
    assert.equal(res.model_calls, 0)
  }
  {
    const fIssue = makeTempPodcast(t)
    writeFakePythonTools(fIssue.root)
    writeRound(fIssue.root, 'ep86', 0)
    const { notify } = makeFakeNotify()
    const issuedTrap = await runWriterPicks({
      podcastDir: fIssue.root,
      mode: 'scheduled',
      episode: 'ep86',
      now: new Date('2027-01-01T21:10:00+08:00'),
      priorYearCalendar: fIssue.priorCal,
      env: trapEnv,
      notify,
    })
    assert.equal(issuedTrap.status, 'ISSUED')
    assert.equal(issuedTrap.model_calls, 0)
  }
  // Spawn the real CLI subprocess with poisoned PATH & launcher
  const fCli = makeTempPodcast(t)
  writeFakePythonTools(fCli.root)
  writeRound(fCli.root, 'ep86', 0)
  const cli = spawnSync(process.execPath, [
    path.join(REPO_PODCAST, 'tools/run-research-mainline-writer-picks.mjs'),
    '--verify',
    '--podcast-dir', fCli.root,
    '--now', '2027-01-01T21:10:00+08:00',
  ], {
    env: { ...trapEnv, PODCAST_DISABLE_TELEGRAM_ALERT: '1', PODCAST_DISABLE_DESKTOP_ALERT: '1' },
    encoding: 'utf8',
  })
  assert.equal(cli.status, 0, cli.stderr || cli.stdout)
  assert.equal(JSON.parse(cli.stdout).model_calls, 0)
  assert.equal(JSON.parse(cli.stdout).status, 'VERIFIED_OK')
  // Missing draft case
  const f2 = makeTempPodcast(t)
  writeFakePythonTools(f2.root)
  const { notify } = makeFakeNotify()
  const missing = await runWriterPicks({
    podcastDir: f2.root,
    mode: 'verify',
    episode: 'ep86',
    now: new Date('2027-01-01T18:30:00+08:00'),
    priorYearCalendar: f2.priorCal,
    env: trapEnv,
    notify,
  })
  assert.equal(missing.status, 'NO_DRAFT_RECEIVED')
  assert.equal(fs.existsSync(marker), false, 'fake codex/claude/agy must never be invoked')

  // Static import graph: weekly / writer-picks / preflight must not reference research-mainline-job
  for (const file of [
    'tools/run-research-mainline-weekly.mjs',
    'tools/run-research-mainline-writer-picks.mjs',
    'tools/lib/research-mainline-writer-picks.mjs',
    'tools/lib/research-mainline-preflight.mjs',
  ]) {
    const text = fs.readFileSync(path.join(REPO_PODCAST, file), 'utf8')
    assert.doesNotMatch(text, /['"]\.\/research-mainline-job\.mjs['"]|['"]run-research-mainline-job\.mjs['"]/, `${file} must not import/call legacy job`)
  }

  // Legacy runResearchMainlineJob must refuse v4 before invoking modelRunner
  let calledModel = false
  const blocked = await runResearchMainlineJob({
    podcastDir: f.root,
    episode: 'ep86',
    now: new Date('2027-01-01T18:30:00+08:00'),
    modelRunner: async () => { calledModel = true; throw new Error('must not call') },
  })
  assert.equal(calledModel, false)
  assert.equal(blocked.status, 'WRITER_PICKS_POLICY_ACTIVE')
  assert.match(blocked.next_action ?? blocked.error ?? '', /寫稿端/)
})

// ---------------------------------------------------------------------------
// 2. All 7 error codes propagate through Python tool -> result report + Telegram
//    plus boundary validation & card reminder (non-blocking)
// ---------------------------------------------------------------------------
test('2. Python 工具 7 種錯誤碼一路傳到結果檔和通知，圖卡不一致只提醒不擋', async t => {
  const f = makeTempPodcast(t)
  writeFakePythonTools(f.root)
  writeRound(f.root, 'ep86', 0)
  // Card mismatch with matching scriptRound must ONLY remind, not block!
  writeCardData(f.root, 'ep86', 0, { scriptRound: 0, ambushCodes: ['9902'] })

  for (const code of ['COUNT', 'POOL', 'IDENTITY', 'PRICE', 'CATALYST', 'CONSISTENCY', 'FORMAT']) {
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({
      podcastDir: f.root,
      mode: 'verify',
      episode: 'ep86',
      now: new Date('2027-01-01T18:30:00+08:00'),
      priorYearCalendar: f.priorCal,
      env: { ...process.env, FAKE_CHECKER_MODE: `error:${code}` },
      notify,
    })
    assert.equal(res.status, 'VERIFY_FAILED')
    assert.equal(res.errors[0].code, code)
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, new RegExp(`\\[${code}\\]`))
    const report = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(report, new RegExp(`\\[${code}\\]`))
    assert.match(report, /寫了「錯值」／應該「正確值」/)
  }

  // Pass with card mismatch -> STILL passes, reminder present, Telegram silent!
  const { sent, notify } = makeFakeNotify()
  const ok = await runWriterPicks({
    podcastDir: f.root,
    mode: 'issue',
    episode: 'ep86',
    now: new Date('2027-01-01T21:10:00+08:00'),
    priorYearCalendar: f.priorCal,
    env: { ...process.env, FAKE_CHECKER_MODE: 'stock-ok' },
    notify,
  })
  assert.equal(ok.status, 'ISSUED')
  assert.equal(sent.length, 0)
  assert.ok(ok.reminders.some(r => r.includes('只提醒不擋')))
  const report = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
  assert.match(report, /已發行入帳/)
  assert.match(report, /只提醒不擋/)

  // Boundary checks on v4 issuance validator: +3.00% ok, +3.01% fail, -3.00% QUIET, -3.01% REVERSAL
  const baseDir = path.join(f.root, 'data/drive-received/ep86/r0')
  const toolSha = sha(fs.readFileSync(path.join(f.root, DEFAULT_AMBUSH_CHECKER_REL)))
  const baseArgs = {
    episode: 'ep86',
    selectionDate: '2027-01-01',
    entryDate: '2027-01-04',
    exitDate: '2027-01-08',
    skippedClosedDates: [],
    policyRef: f.policyRef,
    calRef: f.calRef,
    reviewRef: { path: 'data/drive-received/ep86/r0/candidate-review.md', sha256: sha(fs.readFileSync(path.join(baseDir, 'candidate-review.md'))) },
    scriptRef: { path: 'data/drive-received/ep86/r0/broadcast-script.md', sha256: sha(fs.readFileSync(path.join(baseDir, 'broadcast-script.md'))) },
    receiptRef: { path: 'data/drive-received/ep86/r0/receipt.json', sha256: sha(fs.readFileSync(path.join(baseDir, 'receipt.json'))) },
    issuedAt: '2027-01-01T21:10:00+08:00',
    receivedAt: '2027-01-01T09:45:12.529Z',
    issuedAtInferred: false,
    verifierToolSha256: toolSha,
    toolRef: { path: 'ep86/research-mainline-verifier-tool-2027-01-01.py', sha256: toolSha },
    dataRefs: [{ role: 'AMBUSH_DATA', path: 'data/ambush-data/2026-12-31/6-選股料-0-資料說明.json', sha256: '1'.repeat(64) }],
  }
  const mkPick = (close, pct, lane) => ({
    kind: 'STOCK', stock_id: '9901', name: '測試甲', market: 'TWSE', editorial_label: 'AMBUSH',
    prior_close_date: '2026-12-24', prior_close: 100, current_close_date: '2026-12-31', current_close: close,
    prior_week_return_pct: pct, price_lane: lane, selection_reason: '測試', current_period_metrics: '測試',
    prior_period_metrics: '測試', next_week_catalyst: '法說', catalyst_date: '2027-01-06',
    catalyst_source_url: 'https://example.com/1', peer_comparison: '優於 9902', invalidation: '破線',
  })
  assert.doesNotThrow(() => validateResearchMainlineIssuance(makeV4IssuanceObj({ ...baseArgs, picks: [mkPick(103, 3, 'QUIET')] }), { policy: f.policy, calendar: f.calendar }))
  assert.throws(() => validateResearchMainlineIssuance(makeV4IssuanceObj({ ...baseArgs, picks: [mkPick(103.01, 3.01, 'QUIET')] }), { policy: f.policy, calendar: f.calendar }), /超過 3%/)
  assert.doesNotThrow(() => validateResearchMainlineIssuance(makeV4IssuanceObj({ ...baseArgs, picks: [mkPick(97, -3, 'QUIET')] }), { policy: f.policy, calendar: f.calendar }))
  assert.doesNotThrow(() => validateResearchMainlineIssuance(makeV4IssuanceObj({ ...baseArgs, picks: [mkPick(96.99, -3.01, 'REVERSAL')] }), { policy: f.policy, calendar: f.calendar }))
})

// ---------------------------------------------------------------------------
// 3. Time windows + preflight / release NOT_DUE before 21:10
// ---------------------------------------------------------------------------
test('3. 時間窗：18:30／20:10 只核對不發行，21:10 發行、重跑已發行，21:09 前不喊未發行', async t => {
  const f = makeTempPodcast(t)
  writeFakePythonTools(f.root)
  writeRound(f.root, 'ep86', 0)

  assert.equal(writerPicksScheduleAction(new Date('2026-12-31T18:30:00+08:00')).action, 'NOT_DUE')
  assert.equal(writerPicksScheduleAction(new Date('2027-01-02T18:30:00+08:00')).action, 'NOT_DUE')
  assert.equal(writerPicksScheduleAction(new Date('2027-01-01T18:30:00+08:00')).action, 'VERIFY')
  assert.equal(writerPicksScheduleAction(new Date('2027-01-01T20:10:00+08:00')).action, 'VERIFY')
  assert.equal(writerPicksScheduleAction(new Date('2027-01-01T21:04:59+08:00')).action, 'VERIFY')
  assert.equal(writerPicksScheduleAction(new Date('2027-01-01T21:05:00+08:00')).action, 'ISSUE')

  const { sent, notify } = makeFakeNotify()
  for (const ts of ['2027-01-01T18:30:00+08:00', '2027-01-01T20:10:00+08:00']) {
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date(ts), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'VERIFIED_OK')
    assert.equal(fs.existsSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json')), false)
  }

  // At 21:09 preflight & release must say NOT_DUE (no 研究主線未發行!)
  const pre2109 = inspectResearchMainlinePreflight({ podcastDir: f.root, now: new Date('2027-01-01T21:09:00+08:00') })
  assert.equal(pre2109.status, 'NOT_DUE')
  assert.equal(pre2109.writer_picks, true)
  if (planRelease) {
    const rel2109 = planRelease({
      registry: JSON.parse(fs.readFileSync(path.join(f.root, 'episode-registry.json'), 'utf8')),
      now: new Date('2027-01-01T21:09:00+08:00'),
      mainline: pre2109,
    })
    assert.equal(rel2109.status, 'NOT_DUE')
  } else {
    t.diagnostic('parse5 not installed in this worktree; planRelease NOT_DUE check will run in CI (run-podcast-release-job.mjs verified directly in diff)')
  }

  // At 21:10 preflight says ISSUANCE_REQUIRED with v4 wording & notify uses 寫稿端（claude.ai）
  const pre2110 = inspectResearchMainlinePreflight({
    podcastDir: f.root,
    now: new Date('2027-01-01T21:10:00+08:00'),
    inspectCalendar: () => ({ blockers: [] }),
  })
  assert.equal(pre2110.status, 'ISSUANCE_REQUIRED')
  assert.doesNotMatch(pre2110.next_action, /Codex/)
  assert.equal(classifyLaneResult('mainline', pre2110).owner, '寫稿端（claude.ai）')

  // 21:10 issues, rerun returns ALREADY_ISSUED
  const issued = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify })
  assert.equal(issued.status, 'ISSUED')
  const rerun = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T21:15:00+08:00'), priorYearCalendar: f.priorCal, notify })
  assert.equal(rerun.status, 'ALREADY_ISSUED')
  assert.equal(sent.length, 0)
})

// ---------------------------------------------------------------------------
// 4. Highest revision wins; incomplete latest round never falls back
// ---------------------------------------------------------------------------
test('4. r0 過、r1 換名單發行 r1；r1 沒收齊不退回 r0', async t => {
  const f = makeTempPodcast(t)
  writeFakePythonTools(f.root)
  writeRound(f.root, 'ep86', 0, { review: '# r0\n' })
  writeRound(f.root, 'ep86', 1, { review: '# r1\n' })
  const { notify } = makeFakeNotify()
  const res = await runWriterPicks({ podcastDir: f.root, mode: 'issue', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify })
  assert.equal(res.status, 'ISSUED')
  assert.equal(res.revision, 1)
  const issuance = JSON.parse(fs.readFileSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json'), 'utf8'))
  assert.equal(issuance.calls[0].stock_id, '9902')

  const f2 = makeTempPodcast(t)
  writeFakePythonTools(f2.root)
  writeRound(f2.root, 'ep86', 0, { review: '# r0\n' })
  writeRound(f2.root, 'ep86', 1, { review: '# r1\n', dropFile: 'candidate-review.md' })
  const n2 = makeFakeNotify()
  const inc = await runWriterPicks({ podcastDir: f2.root, mode: 'issue', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f2.priorCal, notify: n2.notify })
  assert.equal(inc.status, 'ROUND_INCOMPLETE')
  assert.equal(inc.revision, 1)
  assert.equal(n2.sent.length, 1)
  assert.match(n2.sent[0].body, /不用舊輪代替/)
})

// ---------------------------------------------------------------------------
// 5. Data build failure / unreadable exit 2 / built at most once per day
// ---------------------------------------------------------------------------
test('5. 料抓不到或工具 exit 2 回「沒核對」不怪寫稿端；成功後同日只產一次', async t => {
  const f = makeTempPodcast(t)
  const counterFile = path.join(f.root, 'builder-count.txt')
  writeFakePythonTools(f.root, { counterFile })
  writeRound(f.root, 'ep86', 0)

  const n1 = makeFakeNotify()
  const failBuild = await runWriterPicks({
    podcastDir: f.root, mode: 'issue', now: new Date('2027-01-01T21:10:00+08:00'),
    priorYearCalendar: f.priorCal, env: { ...process.env, FAKE_BUILDER_FAIL: '1' }, notify: n1.notify,
  })
  assert.equal(failBuild.status, 'DATA_UNAVAILABLE')
  assert.match(n1.sent[0].title, /料抓不到（沒核對）/)
  assert.match(fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8'), /不是寫稿端寫錯/)

  // Now allow build to succeed, call twice -> builder count increases by 1 only
  const n2 = makeFakeNotify()
  await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify: n2.notify })
  await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T20:10:00+08:00'), priorYearCalendar: f.priorCal, notify: n2.notify })
  assert.equal(Number(fs.readFileSync(counterFile, 'utf8')), 2, '1 failed + 1 success (reused on 2nd verify)')

  // Checker exit 2 -> DATA_UNAVAILABLE
  const n3 = makeFakeNotify()
  const exit2 = await runWriterPicks({
    podcastDir: f.root, mode: 'issue', now: new Date('2027-01-01T21:10:00+08:00'),
    priorYearCalendar: f.priorCal, env: { ...process.env, FAKE_CHECKER_MODE: 'exit2' }, notify: n3.notify,
  })
  assert.equal(exit2.status, 'DATA_UNAVAILABLE')
  assert.equal(fs.existsSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json')), false)
})

// ---------------------------------------------------------------------------
// 6. 2027-01-01 holiday Friday cross-year close dates
// ---------------------------------------------------------------------------
test('6. 2027-01-01 休市週五：收盤 12/24 與 12/31，進場 01-04、出場 01-08', t => {
  const f = makeTempPodcast(t)
  const dates = resolveWriterCloseDates({ selectionDate: '2027-01-01', calendar: f.calendar, priorYearCalendar: f.priorCal })
  assert.equal(dates.prior_close_date, '2026-12-24')
  assert.equal(dates.current_close_date, '2026-12-31')
  assert.equal(dates.prior_close_label, '12/24 收盤')
  assert.equal(dates.current_close_label, '12/31 收盤')
})

// ---------------------------------------------------------------------------
// 7. Telegram dedup: same content once, changed content again
// ---------------------------------------------------------------------------
test('7. 通知同內容只送一次，內容變了再送', async t => {
  const f = makeTempPodcast(t)
  writeFakePythonTools(f.root)
  writeRound(f.root, 'ep86', 0)
  const { sent, notify } = makeFakeNotify()
  await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, env: { ...process.env, FAKE_CHECKER_MODE: 'error:PRICE' }, notify })
  await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T20:10:00+08:00'), priorYearCalendar: f.priorCal, env: { ...process.env, FAKE_CHECKER_MODE: 'error:PRICE' }, notify })
  assert.equal(sent.length, 1)
  await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T20:10:00+08:00'), priorYearCalendar: f.priorCal, env: { ...process.env, FAKE_CHECKER_MODE: 'error:POOL' }, notify })
  assert.equal(sent.length, 2)
})

// ---------------------------------------------------------------------------
// 8. Crash recovery: mid-write journal stops rerun without writing second copy
// ---------------------------------------------------------------------------
test('8. 發行寫到一半被砍：重跑偵測 RECOVERY_REQUIRED，不寫第二份', async t => {
  const f = makeTempPodcast(t)
  writeFakePythonTools(f.root)
  writeRound(f.root, 'ep86', 0)
  writeFile(f.root, 'data/mainline-writer-picks/ep86/commit-journal.json', jsonBuf({
    phase: 'ISSUANCE_WRITTEN',
    episode: 'ep86',
  }))
  const { sent, notify } = makeFakeNotify()
  const res = await runWriterPicks({ podcastDir: f.root, mode: 'issue', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify })
  assert.equal(res.status, 'RECOVERY_REQUIRED')
  assert.equal(fs.existsSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json')), false)
  assert.equal(sent.length, 1)
  const pre = inspectResearchMainlinePreflight({
    podcastDir: f.root,
    now: new Date('2027-01-01T21:15:00+08:00'),
    inspectCalendar: () => ({ blockers: [] }),
  })
  assert.equal(pre.status, 'INPUT_BLOCKED')
  assert.match(pre.error, /ISSUANCE_WRITTEN/)
})

// ---------------------------------------------------------------------------
// 9. Policy switcher: v3 -> v4 preserves old rows byte-for-byte & idempotent
// ---------------------------------------------------------------------------
test('9. B1/m8 switch-research-mainline-policy 留未來週五與 app 週五仍可切換、冪等與退回 v3', t => {
  // Past settled Friday (ep82), plus an app-delegated Friday (ep83) AND a future Friday (ep86).
  // B1: Neither ep83 nor ep86 is deleted from registry!
  const f = makeTempPodcast(t, { policyVersion: 'v3', episode: 'ep82', airDate: '2026-12-11', revealEpisode: 'ep83', revealAirDate: '2026-12-18' })
  const missedSettlement = {
    contract_version: 'research-mainline-shadow-settlement-v1',
    strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
    episode: 'ep82',
    cohort_kind: 'WEEKLY',
    sequence: 1,
    settled_at: '2026-12-12T00:05:00+08:00',
    issuance_ref: null,
    price_evidence_ref: null,
    status: 'MISSED_ISSUANCE',
    window: null,
    results: [],
    reason: '週五 23:59 前未發行',
    source_refs: [],
  }
  const missedRef = writeFile(f.root, 'ep82/research-mainline-shadow-settlement.json', jsonBuf(missedSettlement))
  const indexPath = path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)
  const seeded = JSON.parse(fs.readFileSync(indexPath, 'utf8'))
  seeded.entries.push({
    episode: 'ep82', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-11',
    issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 },
  })
  writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(seeded))
  const regPath = path.join(f.root, 'episode-registry.json')
  const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'))
  reg.episodes.ep86 = { episode: 86, air_date: '2027-01-01', weekday: 'fri', slot_type: 'fri', status: 'planned', exception: null }
  writeFile(f.root, 'episode-registry.json', jsonBuf(reg))
  writeFile(f.root, 'ep83/friday-release-route.json', jsonBuf({
    contract_version: 'friday-release-route-v1',
    episode: 'ep83',
    air_date: '2026-12-18',
    route: 'claude-app',
  }))

  const beforeBytes = fs.readFileSync(indexPath, 'utf8')
  const before = JSON.parse(beforeBytes)
  const dry = switchResearchMainlinePolicy({ podcastDir: f.root, to: 'v4', write: false })
  assert.equal(dry.status, 'PREVIEW')
  assert.equal(dry.direction, 'UPGRADE')
  const wrote = switchResearchMainlinePolicy({ podcastDir: f.root, to: 'v4', write: true })
  assert.equal(wrote.status, 'SWITCHED')
  const after = JSON.parse(fs.readFileSync(indexPath, 'utf8'))
  assert.equal(after.active_policy_ref.version, 'research-mainline-shadow-v4')
  assert.deepEqual(after.entries, before.entries)
  assert.deepEqual(after.reviews, before.reviews)
  const again = switchResearchMainlinePolicy({ podcastDir: f.root, to: 'v4', write: true })
  assert.equal(again.status, 'ALREADY_ACTIVE')
  // m8: rollback v4 -> v3 succeeds when no v4 issuance exists on ledger
  const rolled = switchResearchMainlinePolicy({ podcastDir: f.root, to: 'v3', write: true })
  assert.equal(rolled.status, 'ROLLED_BACK')
  assert.equal(JSON.parse(fs.readFileSync(indexPath, 'utf8')).active_policy_ref.version, 'research-mainline-shadow-v3')
  // m8: stale lock gives clear plain-Chinese recovery message
  const lockDir = path.join(f.root, 'data/strategy-evaluation/.process-settlement-lock')
  fs.mkdirSync(lockDir, { recursive: true })
  assert.throws(() => switchResearchMainlinePolicy({ podcastDir: f.root, to: 'v4', write: true }), /結算鎖被占用/)
  fs.rmdirSync(lockDir)
})

// Offline synthetic official-API fetcher ported from record-research-mainline-missed.test.mjs
function makeSimulationFetcher(root, { closedDates = new Set(['20261225', '20270101']) } = {}) {
  fs.mkdirSync(path.join(root, 'data/raw'), { recursive: true })
  return async (url, key, options) => {
    assert.equal(options.forceRefresh, true)
    const params = new URL(url).searchParams
    const date = params.get('date')?.replaceAll('/', '')
    const closed = date ? closedDates.has(date) : false
    const strDate = params.get('strDate') ?? params.get('startDate') ?? '20251231'
    const endDate = params.get('endDate') ?? '20261231'
    const base = { stat: 'OK', strDate, endDate, fields: ['恢復買賣日期', '股票代號'], data: [] }
    let json
    if (key.includes('benchmark')) {
      json = { date, stat: 'OK', tables: [{ title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', '100']] }] }
    } else if (key.includes('twse_actions')) {
      json = { ...base, strDate, endDate, fields: ['資料日期', '股票代號', '權值+息值', '權/息', '詳細資料'] }
    } else if (key.includes('exright')) {
      json = [{ SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '1150102', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }]
    } else if (key.includes('twseReduction')) {
      json = { ...base, title: '上市公司減資恢復買賣參考價格' }
    } else if (key.includes('twsePar')) {
      json = { ...base, title: '上市公司變更股票面額恢復買賣參考價格', params: { action: 'TWTB8U', startDate: base.strDate, endDate: base.endDate, response: 'json' } }
    } else if (key.includes('tpexSuspension')) {
      json = [{ SecuritiesCompanyCode: '9999', DateOfSuspendedTrading: '1150101', DateOfResumedTrading: '1150102' }]
    } else if (key.includes('twse_')) {
      json = closed
        ? { date, stat: '很抱歉，沒有符合條件的資料!' }
        : {
          date,
          stat: 'OK',
          tables: [{
            title: '每日收盤行情',
            fields: ['證券代號', '證券名稱', '開盤價', '收盤價'],
            data: [['9901', '測試甲', '100', date === '20261231' || date === '20270108' ? '106' : '99']],
          }],
        }
    } else if (key.includes('tpex_')) {
      json = {
        date,
        stat: 'ok',
        tables: [{
          title: '上櫃股票行情',
          fields: ['代號', '名稱', '開盤', '收盤'],
          data: closed ? [] : [['9902', '測試乙', '200', date === '20261231' || date === '20270108' ? '224' : '193']],
        }],
      }
    } else {
      assert.fail(`unexpected simulationFetcher key: ${key}`)
    }
    const raw = JSON.stringify(json)
    const raw_sha256 = sha(Buffer.from(raw, 'utf8'))
    const target = path.join(root, 'data/raw', `${raw_sha256}.json`)
    if (!fs.existsSync(target)) fs.writeFileSync(target, raw, { flag: 'wx' })
    return { json, raw_sha256 }
  }
}

// ---------------------------------------------------------------------------
// 10. EP84 backfill: CLOSED_CASH, 1-stock & 2-stock CLOSED_POSITIONS (with
//     --picks-file), late receipt rejected, cross-policy normal issuance blocked
// ---------------------------------------------------------------------------
test('10. EP84 補登：空手、一檔、兩檔（含另指名單檔），晚於開盤被擋，一般發行跨版被擋', async t => {
  // Simulate 2027-01-02 (the real EP84 backfill date) so recorded_at <= Date.now() passes cleanly.
  await withMockDateNow(Date.parse('2027-01-02T10:00:00+08:00'), async () => {
  const setupEp84 = (picksCount = 0) => {
    const f = makeTempPodcast(t, {
      episode: 'ep84',
      airDate: '2026-12-25',
      policyVersion: 'v3',
      revealEpisode: 'ep85',
      revealAirDate: '2026-12-31',
    })
    // Register prior MISSED_ISSUANCE for ep84
    const missedSettlement = {
      contract_version: 'research-mainline-shadow-settlement-v1',
      strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
      episode: 'ep84',
      cohort_kind: 'WEEKLY',
      sequence: 1,
      settled_at: '2026-12-26T00:05:00+08:00',
      issuance_ref: null,
      price_evidence_ref: null,
      status: 'MISSED_ISSUANCE',
      window: null,
      results: [],
      reason: '週五 23:59 前未發行',
      source_refs: [],
    }
    const missedRef = writeFile(f.root, 'ep84/research-mainline-shadow-settlement.json', jsonBuf(missedSettlement))
    const idx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    idx.entries.push({
      episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25',
      issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 },
    })
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
    const revRef = writeFile(f.root, 'data/drive-received/ep84/r0/candidate-review.md', '# review\n')
    const scrRef = writeFile(f.root, 'data/drive-received/ep84/r0/broadcast-script.md', 'script')
    const recRef = writeFile(f.root, 'data/drive-received/ep84/r0/receipt.json', jsonBuf({ episode: 'ep84', revision: 0, complete: true, at: '2026-12-25T10:00:40.529187+00:00', files: [] }))
    const rulingPath = path.join(f.root, 'ruling.json')
    fs.writeFileSync(rulingPath, jsonBuf({
      ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: '本人確認補登 EP84', relay_evidence: 'fixture-note' },
      issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
      issued_at_simulated: true,
    }))
    const mkPick = (id, name, market, prev, curr, pct, lane) => ({
      kind: 'STOCK', stock_id: id, name, market, editorial_label: 'AMBUSH',
      prior_close_date: '2026-12-18', prior_close: prev, current_close_date: '2026-12-24', current_close: curr,
      prior_week_return_pct: pct, price_lane: lane, selection_reason: '測試', current_period_metrics: '測試',
      prior_period_metrics: '測試', next_week_catalyst: '法說', catalyst_date: '2026-12-29',
      catalyst_source_url: 'https://example.com/1', peer_comparison: '優於同業', invalidation: '破線',
    })
    const picks = []
    if (picksCount >= 1) picks.push(mkPick('9901', '測試甲', 'TWSE', 100, 99, -1, 'QUIET'))
    if (picksCount >= 2) picks.push(mkPick('9902', '測試乙', 'TPEx', 200, 193, -3.5, 'REVERSAL'))
    return { f, revRef, scrRef, recRef, rulingPath, picks }
  }

  // Normal issuance pairing v4 with v3 policy MUST be rejected
  {
    const { f, revRef, scrRef, recRef } = setupEp84(0)
    const bad = makeV4IssuanceObj({
      episode: 'ep84', selectionDate: '2026-12-25', entryDate: '2026-12-28', exitDate: '2026-12-31',
      skippedClosedDates: ['2027-01-01'], policyRef: f.policyRef, calRef: f.calRef,
      reviewRef: revRef, scriptRef: scrRef, receiptRef: recRef,
      issuedAtInferred: false, verifierToolSha256: '2'.repeat(64),
      toolRef: { path: 'ep84/research-mainline-verifier-tool-2026-12-25.py', sha256: '2'.repeat(64) },
      dataRefs: [{ role: 'AMBUSH_DATA', path: 'data/ambush-data/2026-12-24/6-選股料-0-資料說明.json', sha256: '3'.repeat(64) }],
    })
    assert.throws(() => validateResearchMainlineIssuance(bad, { policy: f.policy, calendar: f.calendar }), /不准將 v4 發行檔配給/)
  }

  // Late receipt (>= entry_date 09:00+08:00) MUST be rejected
  {
    const { f, revRef, scrRef, recRef, rulingPath } = setupEp84(0)
    const lateIss = makeV4IssuanceObj({
      episode: 'ep84', selectionDate: '2026-12-25', entryDate: '2026-12-28', exitDate: '2026-12-31',
      skippedClosedDates: ['2027-01-01'], policyRef: f.policyRef, calRef: f.calRef,
      reviewRef: revRef, scriptRef: scrRef, receiptRef: recRef,
      receivedAt: '2026-12-28T09:00:00+08:00', issuedAt: '2026-12-28T09:00:00+08:00',
    })
    const issPath = path.join(f.root, 'ep84-late.json')
    fs.writeFileSync(issPath, jsonBuf(lateIss))
    await assert.rejects(
      () => recordMainlineCorrectionAsync(['--episode', 'ep84', '--status', 'CLOSED_CASH', '--issuance', issPath, '--ruling-file', rulingPath, '--dry-run'], f.root),
      /早於進場日開盤/,
    )
  }

  // CASH backfill dry-run + write + checker
  {
    const { f, revRef, scrRef, recRef, rulingPath } = setupEp84(0)
    const iss = makeV4IssuanceObj({
      episode: 'ep84', selectionDate: '2026-12-25', entryDate: '2026-12-28', exitDate: '2026-12-31',
      skippedClosedDates: ['2027-01-01'], policyRef: f.policyRef, calRef: f.calRef,
      reviewRef: revRef, scriptRef: scrRef, receiptRef: recRef,
    })
    const issPath = path.join(f.root, 'ep84-cash.json')
    fs.writeFileSync(issPath, jsonBuf(iss))
    const dry = await recordMainlineCorrectionAsync(['--episode', 'ep84', '--status', 'CLOSED_CASH', '--issuance', issPath, '--ruling-file', rulingPath, '--dry-run'], f.root)
    assert.equal(dry.status, 'CLOSED_CASH')
    const wrote = await recordMainlineCorrectionAsync(['--episode', 'ep84', '--status', 'CLOSED_CASH', '--issuance', issPath, '--ruling-file', rulingPath, '--write'], f.root)
    assert.equal(wrote.status, 'CLOSED_CASH')
    // M5: Rerunning identical correction MUST return ALREADY_CORRECTED without appending a second row!
    const rerun = await recordMainlineCorrectionAsync(['--episode', 'ep84', '--status', 'CLOSED_CASH', '--issuance', issPath, '--ruling-file', rulingPath, '--write'], f.root)
    assert.equal(rerun.status, 'ALREADY_CORRECTED')
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8')).owner_corrections.length, 1)
    const checked = checkResearchMainlineStrategyState(f.root, 'ep84')
    assert.equal(checked.target_terminal_status, 'CLOSED_CASH')
  }

  // M4: Forged issuance timestamp earlier than actual receipt.at MUST be rejected!
  {
    const { f, revRef, scrRef, rulingPath } = setupEp84(0)
    const lateRecRef = writeFile(f.root, 'data/drive-received/ep84/r0/receipt.json', jsonBuf({
      episode: 'ep84', revision: 0, complete: true, at: '2026-12-28T01:05:00.529187+00:00', files: [],
    }))
    const forgedIss = makeV4IssuanceObj({
      episode: 'ep84', selectionDate: '2026-12-25', entryDate: '2026-12-28', exitDate: '2026-12-31',
      skippedClosedDates: ['2027-01-01'], policyRef: f.policyRef, calRef: f.calRef,
      reviewRef: revRef, scriptRef: scrRef, receiptRef: lateRecRef,
      receivedAt: '2026-12-25T10:00:40.529Z', issuedAt: '2026-12-25T10:00:40.529Z',
    })
    const issPath = path.join(f.root, 'ep84-forged.json')
    fs.writeFileSync(issPath, jsonBuf(forgedIss))
    await assert.rejects(
      () => recordMainlineCorrectionAsync(['--episode', 'ep84', '--status', 'CLOSED_CASH', '--issuance', issPath, '--ruling-file', rulingPath, '--dry-run'], f.root),
      /收據時間.*不符|早於第一個進場日/,
    )
  }

  // 1-stock & 2-stock CLOSED_POSITIONS (end-to-end with real collectLockedScan + mainlineDailyFromScan)
  for (const count of [1, 2]) {
    const { f, revRef, scrRef, recRef, rulingPath, picks } = setupEp84(count)
    const pubPath = count === 2 ? path.join(f.root, 'published-picks.md') : null
    const pubRef = pubPath ? writeFile(f.root, 'published-picks.md', '# actual published picks\n') : null
    const iss = makeV4IssuanceObj({
      episode: 'ep84', selectionDate: '2026-12-25', entryDate: '2026-12-28', exitDate: '2026-12-31',
      skippedClosedDates: ['2027-01-01'], policyRef: f.policyRef, calRef: f.calRef,
      reviewRef: revRef, scriptRef: scrRef, receiptRef: recRef,
      publishedRef: pubRef ? { path: 'data/strategy-evaluation/research-mainline-owner-corrections/000001/published-picks.md', sha256: pubRef.sha256 } : null,
      picks,
    })
    const issPath = path.join(f.root, `ep84-${count}.json`)
    fs.writeFileSync(issPath, jsonBuf(iss))
    const args = ['--episode', 'ep84', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath]
    if (count === 2) args.push('--received-review', path.join(f.root, revRef.path), '--picks-file', pubPath)
    const fetcher = makeSimulationFetcher(f.root)
    await assert.rejects(
      () => recordMainlineCorrectionAsync([...args, '--dry-run'], f.root, { now: new Date('2026-12-31T13:59:00+08:00'), fetcher }),
      /14:00 Asia\/Taipei/,
    )
    const dry = await recordMainlineCorrectionAsync([...args, '--dry-run'], f.root, { now: new Date('2027-01-02T10:00:00+08:00'), fetcher })
    assert.equal(dry.status, 'CLOSED_POSITIONS')
    const wrote = await recordMainlineCorrectionAsync([...args, '--write'], f.root, { now: new Date('2027-01-02T10:00:00+08:00'), fetcher })
    assert.equal(wrote.status, 'CLOSED_POSITIONS')
    if (count === 2) {
      assert.equal(wrote.published_picks_ref.sha256, pubRef.sha256)
      assert.equal(wrote.received_review_ref.sha256, revRef.sha256)
    }
    const checked = checkResearchMainlineStrategyState(f.root, 'ep84')
    assert.equal(checked.target_terminal_status, 'CLOSED_POSITIONS')
  }
  })
})

// ---------------------------------------------------------------------------
// 11. Next-week settlement of v4 STOCK & CASH both pass full checker
// ---------------------------------------------------------------------------
test('11. v4 選股與空手發行後下一週結算整條走得通並通過 checker', async t => {
  // v4 CASH
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0, { review: '# 空手測試\n' })
    const { notify } = makeFakeNotify()
    const issued = await runWriterPicks({
      podcastDir: f.root,
      mode: 'issue',
      now: new Date('2027-01-01T21:10:00+08:00'),
      priorYearCalendar: f.priorCal,
      env: { ...process.env, FAKE_CHECKER_MODE: 'cash-ok' },
      notify,
    })
    assert.equal(issued.status, 'ISSUED')
    await prepareMainlineEvidence({
      podcastDir: f.root,
      revealEpisode: 'ep87',
      now: new Date('2027-01-08T14:30:00+08:00'),
    })
    const settled = settleResearchMainline({
      podcastDir: f.root,
      revealEpisode: 'ep87',
      now: new Date('2027-01-08T14:30:00+08:00'),
      write: true,
    })
    assert.equal(settled.settlement.status, 'CLOSED_CASH')
    const checked = checkResearchMainlineStrategyState(f.root, 'ep86')
    assert.equal(checked.entries, 1)
    assert.equal(checked.active_policy_version, 'research-mainline-shadow-v4')
  }

  // v4 STOCK (with fake official prices)
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0, { review: '# r0\n' })
    const { notify } = makeFakeNotify()
    const issued = await runWriterPicks({
      podcastDir: f.root,
      mode: 'issue',
      now: new Date('2027-01-01T21:10:00+08:00'),
      priorYearCalendar: f.priorCal,
      env: { ...process.env, FAKE_CHECKER_MODE: 'stock-ok' },
      notify,
    })
    assert.equal(issued.status, 'ISSUED')
    const fetcher = makeSimulationFetcher(f.root)
    const prep = await prepareMainlineEvidence({
      podcastDir: f.root,
      revealEpisode: 'ep87',
      now: new Date('2027-01-08T14:30:00+08:00'),
      fetcher,
    })
    assert.equal(prep, 'CREATED')
    const settled = settleResearchMainline({
      podcastDir: f.root,
      revealEpisode: 'ep87',
      now: new Date('2027-01-08T14:30:00+08:00'),
      write: true,
    })
    assert.equal(settled.settlement.status, 'CLOSED_POSITIONS')
    const checked = checkResearchMainlineStrategyState(f.root, 'ep86')
    assert.equal(checked.entries, 1)
    assert.equal(checked.active_policy_version, 'research-mainline-shadow-v4')
  }
})

// ---------------------------------------------------------------------------
// 12. Real ambush-picks-v1.0.0.py end-to-end with synthetic fake-ticker data
// ---------------------------------------------------------------------------
function writeSyntheticAmbushData(root, {
  prevCloseDate = '2026-12-24',
  lastCloseDate = '2026-12-31',
  weekDays = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
  windowDays = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
  eventDate = '2027-01-06',
} = {}) {
  const dirRel = `data/ambush-data/${lastCloseDate}`
  const bom = '\uFEFF'
  const marketCsv = [
    `代號,名稱,市場,產業,${prevCloseDate}收盤,${lastCloseDate}收盤,這週漲跌%,屬於,外資買賣超(張),投信買賣超(張),自營商買賣超(張),三大法人合計(張),外資每日(張),投信每日(張),備註`,
    '9901,測試甲,上市,測試業,100,99,-1.00%,安靜,10,5,0,15,1 2 3 4,1 1 1 2,',
    '9902,測試乙,上櫃,測試業,200,193,-3.50%,反轉,-5,0,0,-5,-1 -2 -1 -1,0 0 0 0,',
    '9903,測試丙,上市,測試業,100,103.01,3.01%,動能,2,0,0,2,0 1 0 1,0 0 0 0,',
    '9904,測試丁,上市,測試業,100,103,3.00%,安靜,2,0,0,2,0 1 0 1,0 0 0 0,',
    '9905,測試戊,上市,測試業,100,97,-3.00%,安靜,-2,0,0,-2,0 -1 0 -1,0 0 0 0,',
    '9906,測試己,上市,測試業,100,96.99,-3.01%,反轉,-2,0,0,-2,0 -1 0 -1,0 0 0 0,',
  ].join('\n') + '\n'
  const eventsCsv = [
    '日期,代號,名稱,市場,事件,時間,內容,出處,這週漲跌%,屬於',
    `${eventDate},9901,測試甲,上市,法說會,14:00,假測試法說,https://example.com/mops/9901,-1.00%,安靜`,
  ].join('\n') + '\n'
  const finCsv = [
    '代號,名稱,市場,2026年11月營收(千元),2025年11月營收(千元),11月營收年增%,2026第三季營收(千元),2026第三季毛利率%,2026第三季營益率%,2025第三季營收(千元),2025第三季毛利率%,2025第三季營益率%,第三季營收年增%',
    '9901,測試甲,上市,1100,1000,10,3300,30,15,3000,28,12,10',
    '9902,測試乙,上櫃,2200,2000,10,6600,25,10,6000,24,9,10',
    '9903,測試丙,上市,1000,1000,0,3000,20,10,3000,20,10,0',
    '9904,測試丁,上市,1000,1000,0,3000,20,10,3000,20,10,0',
    '9905,測試戊,上市,1000,1000,0,3000,20,10,3000,20,10,0',
    '9906,測試己,上市,1000,1000,0,3000,20,10,3000,20,10,0',
  ].join('\n') + '\n'
  const newsCsv = '發言日,代號,名稱,市場,主旨,符合條款,事實發生日,說明（前 300 字）,出處\n'
  const mRef = writeFile(root, `${dirRel}/6-選股料-1-全市場.csv`, bom + marketCsv)
  const eRef = writeFile(root, `${dirRel}/6-選股料-2-下週事件.csv`, bom + eventsCsv)
  const fRef = writeFile(root, `${dirRel}/6-選股料-3-財報.csv`, bom + finCsv)
  const nRef = writeFile(root, `${dirRel}/6-選股料-4-重大公告.csv`, bom + newsCsv)
  writeFile(root, `${dirRel}/6-選股料-0-先看說明.md`, `# Synthetic ambush data ${lastCloseDate}\n`)
  const manifest = {
    schema: 'ambush-data/v1',
    prev_close_date: prevCloseDate,
    last_close_date: lastCloseDate,
    week_days: weekDays,
    window_days: windowDays,
    generated_at: `${lastCloseDate}T18:00:00+08:00`,
    files: {
      market: { name: '6-選股料-1-全市場.csv', sha256: mRef.sha256, rows: 6 },
      events: { name: '6-選股料-2-下週事件.csv', sha256: eRef.sha256, rows: 1 },
      financials: { name: '6-選股料-3-財報.csv', sha256: fRef.sha256, rows: 6 },
      news: { name: '6-選股料-4-重大公告.csv', sha256: nRef.sha256, rows: 0 },
    },
  }
  writeFile(root, `${dirRel}/6-選股料-0-資料說明.json`, jsonBuf(manifest))
}

function buildReviewMd({
  result = '選股',
  who = '寫稿對話，claude-test-model',
  approved = '2027-01-01 17:30',
  cashReason = '無',
  prevCloseLabel = '12/24 收盤',
  lastCloseLabel = '12/31 收盤',
  poolRows = [
    '| 9901 | 測試甲 | 上市 | 下週有法說或公告 | 是 | -1.00% | 假測試理由一 |',
    '| 9902 | 測試乙 | 上櫃 | 同一條供應鏈 | 是 | -3.50% | 假測試理由二 |',
  ],
  picks = [{
    code: '9901', name: '測試甲', market: '上市',
    prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜',
    reason: '假入選理由',
    currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%',
    prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%',
    catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9901',
    peer: '優於 9902 測試乙', invalidation: '跌破季線',
  }],
} = {}) {
  const lines = [
    '# 審核',
    '',
    '## 偷偷埋伏',
    '',
    `- 結果：${result}`,
    `- 誰選的：${who}`,
    `- 本人說好：${approved}`,
    `- 空手原因：${cashReason}`,
    '',
    '### 候選池',
    '',
    '| 代號 | 名稱 | 市場 | 怎麼找到的 | 完整研究過 | 這週漲跌 | 選或不選的原因 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...poolRows,
  ]
  picks.forEach((p, idx) => {
    lines.push(
      '',
      `### 入選 ${idx + 1}`,
      '',
      `- 代號：${p.code}`,
      `- 名稱：${p.name}`,
      `- 市場：${p.market}`,
      `- ${prevCloseLabel}：${p.prevClose}`,
      `- ${lastCloseLabel}：${p.lastClose}`,
      `- 這週漲跌：${p.pct}`,
      `- 屬於：${p.lane}`,
      `- 入選理由：${p.reason}`,
      `- 這一期數字：${p.currFin}`,
      `- 去年同期數字：${p.prevFin}`,
      `- 下週催化：${p.catalyst}`,
      `- 催化日期：${p.catalystDate}`,
      `- 催化出處：${p.catalystUrl}`,
      `- 和同業比：${p.peer}`,
      `- 失效條件：${p.invalidation}`,
    )
  })
  return lines.join('\n') + '\n'
}

test('12. 真 ambush-picks-v1.0.0.py 端到端：通過、空手、沒說好、沒交段、誰選的空白/無效、6 錯誤碼、邊界', async t => {
  const realToolBytes = fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL))
  const realToolSha = sha(realToolBytes)
  const setupReal = (rev, { review, script = '本週講到測試甲、測試乙、測試丙、測試丁、測試戊、測試己。' }) => {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, realToolBytes)
    writeSyntheticAmbushData(f.root)
    writeRound(f.root, 'ep86', rev, { review, script })
    return f
  }

  // 1) Clean STOCK pass -> 18:30 VERIFIED_OK, 21:10 ISSUED + tool SHA pinned + checker passes
  {
    const f = setupReal(0, { review: buildReviewMd() })
    const { sent, notify } = makeFakeNotify()
    const v = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(v.status, 'VERIFIED_OK', JSON.stringify(v.errors))
    assert.equal(sent.length, 0, JSON.stringify(sent))
    const i = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(i.status, 'ISSUED', i.message)
    assert.equal(sent.length, 0)
    const issuance = JSON.parse(fs.readFileSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json'), 'utf8'))
    assert.equal(issuance.selection_provenance.verifier_tool_sha256, realToolSha)
    assert.equal(checkResearchMainlineStrategyState(f.root, 'ep86').active_policy_version, 'research-mainline-shadow-v4')
  }

  // 2) Clean CASH pass -> ISSUED
  {
    const f = setupReal(0, { review: buildReviewMd({ result: '空手', cashReason: '本週無符合條件標的', picks: [] }) })
    const { notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'ISSUED', res.message)
  }

  // 3) Owner approval still 還沒 -> 18:30 silent pass, 21:10 blocked with clear alert & report
  {
    const f = setupReal(0, { review: buildReviewMd({ approved: '還沒' }) })
    const { sent, notify } = makeFakeNotify()
    const v = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(v.status, 'VERIFIED_OK')
    assert.equal(v.owner_approved, false)
    assert.equal(sent.length, 0)
    const p = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(p.status, 'OWNER_APPROVAL_PENDING')
    assert.equal(fs.existsSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json')), false)
    assert.equal(sent.length, 1)
    assert.match(sent[0].title, /核對過了，但還沒說好（未入帳）/)
    assert.match(fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8'), /不會自動入帳/)
  }

  // 4) Missing ## 偷偷埋伏 section -> clear report & Telegram title
  {
    const f = setupReal(0, { review: '# 只有別的段落\n\n沒有那一段。\n' })
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'VERIFY_FAILED')
    assert.match(sent[0].title, /沒交「偷偷埋伏」這一段/)
    assert.match(fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8'), /沒交「偷偷埋伏」這一段/)
  }

  // 5) Blank or invalid 誰選的 -> blocked by formal side with FORMAT error naming 寫稿對話 / 排程任務
  for (const who of ['', '寫稿對話', 'Codex，gpt-5']) {
    const f = setupReal(0, { review: buildReviewMd({ who }) })
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'VERIFY_FAILED', `expected who="${who}" to be blocked`)
    assert.equal(res.errors[0].code, 'FORMAT')
    assert.equal(res.errors[0].field, '誰選的')
    assert.match(sent[0].body, /寫稿對話/)
    assert.match(sent[0].body, /排程任務/)
    assert.match(fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8'), /欄位「誰選的」/)
  }

  // 6) All 6 check codes + FORMAT produced by REAL tool propagate to report & Telegram
  const cases = [
    ['COUNT', buildReviewMd({ result: '空手', cashReason: '無' }), undefined],
    ['POOL', buildReviewMd({ poolRows: ['| 9901 | 測試甲 | 上市 | 下週有法說或公告 | 是 | -1.00% | 缺另一來源 |'] }), undefined],
    ['IDENTITY', buildReviewMd({ picks: [{ code: '9901', name: '錯名字', market: '上市', prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜', reason: 'r', currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%', prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%', catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9901', peer: 'p', invalidation: 'i' }] }), undefined],
    ['PRICE', buildReviewMd({ picks: [{ code: '9901', name: '測試甲', market: '上市', prevClose: '100', lastClose: '98', pct: '-2.00%', lane: '安靜', reason: 'r', currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%', prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%', catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9901', peer: 'p', invalidation: 'i' }] }), undefined],
    ['CATALYST', buildReviewMd({ picks: [{ code: '9901', name: '測試甲', market: '上市', prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜', reason: 'r', currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%', prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%', catalyst: '法說會', catalystDate: '2027-01-11', catalystUrl: 'not-a-url', peer: 'p', invalidation: 'i' }] }), undefined],
    ['CONSISTENCY', buildReviewMd(), '這份口播稿完全沒提那個名稱。'],
    ['FORMAT', buildReviewMd({ approved: '昨天' }), undefined],
  ]
  for (const [code, review, script] of cases) {
    const f = setupReal(0, { review, ...(script ? { script } : {}) })
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'VERIFY_FAILED', code)
    assert.ok(res.errors.some(e => e.code === code), `${code} not in ${JSON.stringify(res.errors)}`)
    assert.match(sent[0].body, new RegExp(`\\[${code}\\]`))
    assert.match(fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8'), new RegExp(`\\[${code}\\]`))
  }

  // 7) Boundaries via REAL tool: +3.00% ok (安靜), +3.01% fail (PRICE), -3.00% ok (安靜), -3.01% ok (反轉)
  const boundaryCases = [
    ['9904', '測試丁', '103', '3.00%', '安靜', true],
    ['9903', '測試丙', '103.01', '3.01%', '安靜', false],
    ['9905', '測試戊', '97', '-3.00%', '安靜', true],
    ['9906', '測試己', '96.99', '-3.01%', '反轉', true],
  ]
  for (const [code, name, lastClose, pct, lane, shouldPass] of boundaryCases) {
    const f = setupReal(0, {
      review: buildReviewMd({
        poolRows: [
          `| ${code} | ${name} | 上市 | 下週有法說或公告 | 是 | ${pct} | 邊界測試 |`,
          '| 9902 | 測試乙 | 上櫃 | 同一條供應鏈 | 是 | -3.50% | 配對 |',
        ],
        picks: [{
          code, name, market: '上市', prevClose: '100', lastClose, pct, lane,
          reason: 'r', currFin: '2026第三季：營收 3,000千元、毛利率 20%、營益率 10%',
          prevFin: '2025第三季：營收 3,000千元、毛利率 20%、營益率 10%',
          catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/b',
          peer: 'p', invalidation: 'i',
        }],
      }),
    })
    const { notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, shouldPass ? 'VERIFIED_OK' : 'VERIFY_FAILED', `${code} ${pct}`)
    if (!shouldPass) assert.ok(res.errors.some(e => e.code === 'PRICE'))
  }

  // 8) v1.0.1 --全套: deleting financials CSV blocks formal verification even if light CSV exists
  {
    const f = setupReal(0, { review: buildReviewMd() })
    writeFile(f.root, 'data/ambush-data/2026-12-31/6-選股料-5-備用輕量.csv', '\uFEFF日期,代號,名稱\n')
    fs.unlinkSync(path.join(f.root, 'data/ambush-data/2026-12-31/6-選股料-3-財報.csv'))
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'issue', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'DATA_UNAVAILABLE')
    assert.equal(fs.existsSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json')), false)
    assert.equal(sent.length, 1)
  }
})

// ---------------------------------------------------------------------------
// 13. Review Round 1 regressions (M1, M2, M3, m1-m5, dedup-with-round, v1.0.1)
// ---------------------------------------------------------------------------
test('13. 第一輪審查回歸：M1/M2/M3、m1-m5、同錯新輪再通知、v1.0.1 旗標、EP84 --from-round', async t => {
  // M3: Per-episode verifier tool copy survives deleting app-tools/, and ambush-data immutability blocks rebuild
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const { notify } = makeFakeNotify()
    const issued = await runWriterPicks({ podcastDir: f.root, mode: 'issue', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(issued.status, 'ISSUED')
    const iss = JSON.parse(fs.readFileSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json'), 'utf8'))
    const toolRef = iss.source_refs.find(r => r.role === 'VERIFIER_TOOL')
    assert.equal(toolRef.path, 'ep86/research-mainline-verifier-tool-2027-01-01.py')
    fs.unlinkSync(path.join(f.root, DEFAULT_AMBUSH_CHECKER_REL))
    assert.equal(checkResearchMainlineStrategyState(f.root, 'ep86').active_policy_version, 'research-mainline-shadow-v4')
    // m4: Post-issuance newer round r1 triggers reminder & Telegram alert without altering ledger
    writeRound(f.root, 'ep86', 1, { review: '# r1\n' })
    const nPost = makeFakeNotify()
    const rerun = await runWriterPicks({ podcastDir: f.root, mode: 'issue', now: new Date('2027-01-01T21:15:00+08:00'), priorYearCalendar: f.priorCal, notify: nPost.notify })
    assert.equal(rerun.status, 'ALREADY_ISSUED')
    assert.equal(rerun.revision, 0)
    assert.equal(rerun.post_issue_revision, 1)
    assert.equal(nPost.sent.length, 1)
    assert.match(nPost.sent[0].title, /又收到新一輪 r1/)
    // M3: Pinned ambush-data date refuses regeneration when manifest is missing/tampered
    fs.unlinkSync(path.join(f.root, 'data/ambush-data/2026-12-31/6-選股料-0-資料說明.json'))
    const { ensureAmbushData } = await import('./lib/research-mainline-writer-picks.mjs')
    const blockedData = ensureAmbushData({ podcastDir: f.root, episode: 'ep86', closeDate: '2026-12-31' })
    assert.equal(blockedData.ok, false)
    assert.match(blockedData.message, /已被既有發行檔.*釘住/)
  }

  // M1: Invalid field that passes Python checker is caught during 18:30 verify via validateResearchMainlineIssuance
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const badTool = path.join(f.root, DEFAULT_AMBUSH_CHECKER_REL)
    fs.writeFileSync(badTool, fs.readFileSync(badTool, 'utf8').replace("'假入選理由'", "'無'"))
    const { sent, notify } = makeFakeNotify()
    const v = await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(v.status, 'VERIFY_FAILED')
    assert.equal(v.errors[0].field, '發行檔規則驗證')
    assert.equal(sent.length, 1)
  }

  // M2: LOCKED notifies & writes reason; runWeekly v4 runs preflight even if writer-picks fails
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const lockDir = path.join(f.root, 'data/strategy-evaluation/.process-settlement-lock')
    fs.mkdirSync(lockDir, { recursive: true })
    const { sent, notify } = makeFakeNotify()
    const locked = await runWriterPicks({ podcastDir: f.root, mode: 'issue', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(locked.status, 'LOCKED')
    assert.equal(sent.length, 1)
    assert.match(sent[0].title, /LOCKED/)
    assert.doesNotMatch(fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8'), /問題明細\n\n- 無/)
    fs.rmdirSync(lockDir)

    const ran = []
    const weekly = runWeekly({
      podcastDir: f.root,
      now: new Date('2027-01-01T21:10:00+08:00'),
      run(_dir, script) {
        ran.push(script)
        if (script === 'run-research-mainline-writer-picks.mjs') throw Object.assign(Error('writer failed'), { exitCode: 1 })
      },
    })
    assert.equal(weekly.status, 'COMMAND_FAILED')
    assert.equal(weekly.step, 'run-research-mainline-writer-picks.mjs')
    assert.ok(ran.includes('run-research-mainline-preflight.mjs'), 'v4 weekly must still run preflight after writer failure')
  }

  // m1/m2/v1.0.1: exit code 3 with ok:true rejected; full_data:false & self_reported rejected
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const toolPath = path.join(f.root, DEFAULT_AMBUSH_CHECKER_REL)
    const orig = fs.readFileSync(toolPath, 'utf8')
    fs.writeFileSync(toolPath, orig.replace('sys.exit(0)', 'sys.exit(3)'))
    const rExit3 = await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify: makeFakeNotify().notify })
    assert.equal(rExit3.status, 'VERIFY_FAILED')

    fs.writeFileSync(toolPath, orig.replace("'ok': True,", "'ok': True, 'full_data': False, 'missing': ['6-選股料-3-財報.csv'],"))
    const rPartial = await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify: makeFakeNotify().notify })
    assert.equal(rPartial.status, 'DATA_UNAVAILABLE')
    assert.match(rPartial.errors[0].message, /正式機不放行/)

    fs.writeFileSync(toolPath, orig.replace("'ok': True,", "'ok': True, 'full_data': True, 'self_reported': ['9901'],"))
    const rSelf = await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify: makeFakeNotify().notify })
    assert.equal(rSelf.status, 'DATA_UNAVAILABLE')
    assert.match(rSelf.errors[0].message, /自填未核對代號/)
  }

  // m3: owner approval pending is silent at 18:30 and notifies at 20:10
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const { sent, notify } = makeFakeNotify()
    await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, env: { ...process.env, FAKE_CHECKER_MODE: 'pending-owner' }, notify })
    assert.equal(sent.length, 0)
    await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T20:10:00+08:00'), priorYearCalendar: f.priorCal, env: { ...process.env, FAKE_CHECKER_MODE: 'pending-owner' }, notify })
    assert.equal(sent.length, 1)
    assert.match(sent[0].title, /提醒補「本人說好」/)
  }

  // m5: card-data.json containing null reminds without throwing/blocking
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const cRaw = jsonBuf(null)
    writeFile(f.root, 'data/drive-received/ep86/cards/r0/card-data.json', cRaw)
    writeFile(f.root, 'data/drive-received/ep86/cards/r0/receipt.json', jsonBuf({
      episode: 'ep86', revision: 0, complete: true, at: '2027-01-01T10:00:40.529187+00:00',
      files: [{ name: 'card-data.json', sha256: sha(cRaw), bytes: cRaw.length }],
    }))
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'issue', now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify: makeFakeNotify().notify })
    assert.equal(res.status, 'ISSUED')
    assert.ok(res.reminders.some(r => r.includes('只提醒不擋')))
  }

  // Dedup includes round: same error on r0 then r1 notifies TWICE
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const { sent, notify } = makeFakeNotify()
    await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, env: { ...process.env, FAKE_CHECKER_MODE: 'error:PRICE' }, notify })
    assert.equal(sent.length, 1)
    writeRound(f.root, 'ep86', 1, { review: '# r1\n' })
    await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T20:10:00+08:00'), priorYearCalendar: f.priorCal, env: { ...process.env, FAKE_CHECKER_MODE: 'error:PRICE' }, notify })
    assert.equal(sent.length, 2)
  }

  // EP84 --from-round r0 --ambush-data auto-build without hand-crafted issuance JSON
  await withMockDateNow(Date.parse('2027-01-02T10:00:00+08:00'), async () => {
    const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v3', revealEpisode: 'ep85', revealAirDate: '2026-12-31' })
    const missedRef = writeFile(f.root, 'ep84/research-mainline-shadow-settlement.json', jsonBuf({
      contract_version: 'research-mainline-shadow-settlement-v1', strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
      episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, settled_at: '2026-12-26T00:05:00+08:00',
      issuance_ref: null, price_evidence_ref: null, status: 'MISSED_ISSUANCE', window: null, results: [],
      reason: '週五 23:59 前未發行', source_refs: [],
    }))
    const idx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    idx.entries.push({ episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25', issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 } })
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
    writeSyntheticAmbushData(f.root, {
      prevCloseDate: '2026-12-18', lastCloseDate: '2026-12-24',
      weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
    })
    writeRound(f.root, 'ep84', 0, {
      review: buildReviewMd({ result: '空手', cashReason: '無符合標的', picks: [] }),
      at: '2026-12-25T10:00:40.529187+00:00',
    })
    // Also place a newer complete r1 on disk: --from-round r0 must still succeed and notify.
    writeRound(f.root, 'ep84', 1, {
      review: buildReviewMd({ result: '空手', cashReason: '播出後更新輪次', picks: [] }),
      at: '2026-12-25T12:30:00.123456+00:00',
    })
    const rulingPath = path.join(f.root, 'ruling.json')
    fs.writeFileSync(rulingPath, jsonBuf({
      ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: '本人確認補登 EP84 空手', relay_evidence: 'fixture-auto' },
      issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
      issued_at_simulated: true,
    }))
    const built = await recordMainlineCorrectionAsync([
      '--episode', 'ep84', '--status', 'CLOSED_CASH',
      '--from-round', 'r0',
      '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24'),
      '--ruling-file', rulingPath,
      '--write',
    ], f.root)
    assert.equal(built.status, 'CLOSED_CASH')
    assert.equal(built.newer_round_notice, '還有更新的 r1，這次用的是 r0')
    assert.equal(checkResearchMainlineStrategyState(f.root, 'ep84').target_terminal_status, 'CLOSED_CASH')
  })
})

// ---------------------------------------------------------------------------
// 14. fix-3: v4 --from-round dedup by content hashes + --supersede guard
// ---------------------------------------------------------------------------
test('14. fix-3：--from-round 重跑回 ALREADY_CORRECTED，內容不同須帶正確 --supersede（空手與有股票）', async t => {
  // CLOSED_CASH
  {
    let fakeNow = Date.parse('2027-01-02T10:00:00+08:00')
    await withMockDateNow(() => fakeNow, async () => {
    const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v3', revealEpisode: 'ep85', revealAirDate: '2026-12-31' })
    const missedRef = writeFile(f.root, 'ep84/research-mainline-shadow-settlement.json', jsonBuf({
      contract_version: 'research-mainline-shadow-settlement-v1', strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
      episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, settled_at: '2026-12-26T00:05:00+08:00',
      issuance_ref: null, price_evidence_ref: null, status: 'MISSED_ISSUANCE', window: null, results: [],
      reason: '週五 23:59 前未發行', source_refs: [],
    }))
    const idx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    idx.entries.push({ episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25', issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 } })
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
    writeSyntheticAmbushData(f.root, {
      prevCloseDate: '2026-12-18', lastCloseDate: '2026-12-24',
      weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      eventDate: '2026-12-29',
    })
    writeRound(f.root, 'ep84', 0, {
      review: buildReviewMd({ result: '空手', approved: '2026-12-25 17:30', cashReason: '無符合標的', picks: [], prevCloseLabel: '12/18 收盤', lastCloseLabel: '12/24 收盤' }),
      at: '2026-12-25T10:00:40.529187+00:00',
    })
    writeRound(f.root, 'ep84', 1, {
      review: buildReviewMd({ result: '空手', approved: '2026-12-25 17:40', cashReason: '改寫空手原因', picks: [], prevCloseLabel: '12/18 收盤', lastCloseLabel: '12/24 收盤' }),
      at: '2026-12-25T10:15:40.529187+00:00',
    })
    const rulingPath = path.join(f.root, 'ruling.json')
    fs.writeFileSync(rulingPath, jsonBuf({
      ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: '本人確認補登 EP84 空手', relay_evidence: 'fixture-fix3-cash' },
      issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
      issued_at_simulated: true,
    }))
    const argsR0 = [
      '--episode', 'ep84', '--status', 'CLOSED_CASH',
      '--from-round', 'r0',
      '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24'),
      '--ruling-file', rulingPath,
      '--write',
    ]
    const first = await recordMainlineCorrectionAsync(argsR0, f.root)
    assert.equal(first.status, 'CLOSED_CASH')
    // Rerun same --from-round r0 (different folder number 000002!) -> ALREADY_CORRECTED
    const second = await recordMainlineCorrectionAsync(argsR0, f.root)
    assert.equal(second.status, 'ALREADY_CORRECTED')
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8')).owner_corrections.length, 1)

    // Different round content without --supersede MUST fail
    const argsR1 = [
      '--episode', 'ep84', '--status', 'CLOSED_CASH',
      '--from-round', 'r1',
      '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24'),
      '--ruling-file', rulingPath,
      '--write',
    ]
    await assert.rejects(() => recordMainlineCorrectionAsync(argsR1, f.root), /這集已補登過，第 1 筆/)
    await assert.rejects(() => recordMainlineCorrectionAsync([...argsR1, '--supersede', '9'], f.root), /--supersede.*不符/)

    // Valid --supersede 1 appends row 2 cleanly
    fakeNow += 1000
    const superseded = await recordMainlineCorrectionAsync([...argsR1, '--supersede', '1'], f.root)
    assert.equal(superseded.status, 'CLOSED_CASH')
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8')).owner_corrections.length, 2)
    assert.equal(checkResearchMainlineStrategyState(f.root, 'ep84').target_terminal_status, 'CLOSED_CASH')
    })
  }

  // CLOSED_POSITIONS
  {
    let fakeNow = Date.parse('2027-01-02T10:00:00+08:00')
    await withMockDateNow(() => fakeNow, async () => {
    const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v3', revealEpisode: 'ep85', revealAirDate: '2026-12-31' })
    const missedRef = writeFile(f.root, 'ep84/research-mainline-shadow-settlement.json', jsonBuf({
      contract_version: 'research-mainline-shadow-settlement-v1', strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
      episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, settled_at: '2026-12-26T00:05:00+08:00',
      issuance_ref: null, price_evidence_ref: null, status: 'MISSED_ISSUANCE', window: null, results: [],
      reason: '週五 23:59 前未發行', source_refs: [],
    }))
    const idx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    idx.entries.push({ episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25', issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 } })
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
    writeSyntheticAmbushData(f.root, {
      prevCloseDate: '2026-12-18', lastCloseDate: '2026-12-24',
      weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      eventDate: '2026-12-29',
    })
    writeRound(f.root, 'ep84', 0, {
      review: buildReviewMd({
        result: '選股', approved: '2026-12-25 17:30', cashReason: '無',
        prevCloseLabel: '12/18 收盤', lastCloseLabel: '12/24 收盤',
        picks: [{
          code: '9901', name: '測試甲', market: '上市',
          prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜',
          reason: '假入選理由',
          currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%',
          prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%',
          catalyst: '法說會', catalystDate: '2026-12-29', catalystUrl: 'https://example.com/mops/9901',
          peer: '優於 9902 測試乙', invalidation: '跌破季線',
        }],
      }),
      script: '本週提到測試甲與測試乙。',
      at: '2026-12-25T10:00:40.529187+00:00',
    })
    const rulingPath = path.join(f.root, 'ruling.json')
    fs.writeFileSync(rulingPath, jsonBuf({
      ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: '本人確認補登 EP84 一檔', relay_evidence: 'fixture-fix3-pos-1' },
      issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
      issued_at_simulated: true,
    }))
    const fetcher = makeSimulationFetcher(f.root)
    const argsPos = [
      '--episode', 'ep84', '--status', 'CLOSED_POSITIONS',
      '--from-round', 'r0',
      '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24'),
      '--ruling-file', rulingPath,
      '--write',
    ]
    const first = await recordMainlineCorrectionAsync(argsPos, f.root, { now: new Date(fakeNow), fetcher })
    assert.equal(first.status, 'CLOSED_POSITIONS')
    const second = await recordMainlineCorrectionAsync(argsPos, f.root, { now: new Date(fakeNow + 500), fetcher })
    assert.equal(second.status, 'ALREADY_CORRECTED')
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8')).owner_corrections.length, 1)

    // Different ruling without --supersede MUST fail
    const rulingPath2 = path.join(f.root, 'ruling-2.json')
    fs.writeFileSync(rulingPath2, jsonBuf({
      ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: '本人確認更正 EP84 裁示', relay_evidence: 'fixture-fix3-pos-2' },
      issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
      issued_at_simulated: true,
    }))
    const argsPosChanged = [
      '--episode', 'ep84', '--status', 'CLOSED_POSITIONS',
      '--from-round', 'r0',
      '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24'),
      '--ruling-file', rulingPath2,
      '--write',
    ]
    await assert.rejects(() => recordMainlineCorrectionAsync(argsPosChanged, f.root, { now: new Date(fakeNow + 1000), fetcher }), /這集已補登過，第 1 筆/)
    await assert.rejects(() => recordMainlineCorrectionAsync([...argsPosChanged, '--supersede', '2'], f.root, { now: new Date(fakeNow + 1000), fetcher }), /--supersede.*不符/)

    // Valid --supersede 1 succeeds and appends row 2
    fakeNow += 1000
    const superseded = await recordMainlineCorrectionAsync([...argsPosChanged, '--supersede', '1'], f.root, { now: new Date(fakeNow), fetcher })
    assert.equal(superseded.status, 'CLOSED_POSITIONS')
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8')).owner_corrections.length, 2)
    assert.equal(checkResearchMainlineStrategyState(f.root, 'ep84').target_terminal_status, 'CLOSED_POSITIONS')
    })
  }
})

// ---------------------------------------------------------------------------
// 15. Review Round 2 regressions (Majors 1-6, Minors 1-10)
// ---------------------------------------------------------------------------
test('15. 第二輪審查回歸：外層逾時、財報降級重抓、上週結算失敗、保留還沒、resume 三條、21:10 重試、通知拋錯、兩檔結算、跨午夜、認不得代號、18:30 壞帳、雜項', async t => {
  const { ensureAmbushData, runAmbushPicksChecker, verifyAmbushDataManifest } = await import('./lib/research-mainline-writer-picks.mjs')
  const { prepareResearchMainlineCalendar } = await import('./prepare-research-mainline-calendar.mjs')
  const { extractPublishedPickCodes } = await import('./lib/research-mainline-lineage.mjs')
  const { correctionPaths } = await import('./lib/research-mainline-strategy.mjs')

  // (1) Major 1: Outer timeout updates result report and sends Telegram blaming code, not writer
  {
    const f = makeTempPodcast(t)
    const alerts = []
    const res = runWeekly({
      podcastDir: f.root,
      now: new Date('2027-01-01T18:30:00+08:00'),
      run(_dir, script) {
        if (script === 'run-research-mainline-writer-picks.mjs') {
          throw Object.assign(Error('COMMAND_FAILED'), { exitCode: 124, timedOut: true, errorCode: 'ETIMEDOUT' })
        }
      },
      notify(_dir, title, body) { alerts.push({ title, body }) },
    })
    assert.equal(res.status, 'COMMAND_FAILED')
    assert.equal(alerts.length, 1)
    assert.match(alerts[0].body, /程式端的事，不是寫稿端寫錯/)
    const report = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(report, /執行逾時/)
    assert.match(report, /程式端的事，不是寫稿端寫錯/)
  }

  // (2) Major 2: Failed quarterly income triggers refetch; if still failed, exclude financials & run real v1.0.1 without --全套
  {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
    writeSyntheticAmbushData(f.root)
    const dataDir = path.join(f.root, 'data/ambush-data/2026-12-31')
    const manifestPath = path.join(dataDir, '6-選股料-0-資料說明.json')
    const failedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    failedManifest.sources = [{ '欄位': '上市季損益 2026Q3', '狀態': 'failed', '原因': 'MOPS timeout' }]
    fs.writeFileSync(manifestPath, jsonBuf(failedManifest))
    let buildCalls = 0
    const counterFile = path.join(f.root, 'm2-builder-count.txt')
    const builder = `#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
const argv = process.argv.slice(2)
const out = argv[argv.indexOf('--out') + 1]
const cp = ${JSON.stringify(counterFile)}
fs.writeFileSync(cp, String((fs.existsSync(cp) ? Number(fs.readFileSync(cp, 'utf8')) : 0) + 1))
const src = ${JSON.stringify(dataDir)}
fs.mkdirSync(out, { recursive: true })
for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
  if (entry.isFile()) fs.copyFileSync(path.join(src, entry.name), path.join(out, entry.name))
}
`
    writeFile(f.root, DEFAULT_AMBUSH_DATA_BUILDER_REL, builder)
    writeRound(f.root, 'ep86', 0, {
      review: buildReviewMd({
        picks: [{
          code: '9901', name: '測試甲', market: '上市',
          prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜',
          reason: '假入選理由',
          currFin: '缺件：官方季損益沒抓到',
          prevFin: '缺件：官方季損益沒抓到',
          catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9901',
          peer: '優於 9902 測試乙', invalidation: '跌破季線',
        }],
      }),
      script: '本週提到測試甲與測試乙。',
    })
    const { sent, notify } = makeFakeNotify()
    const issued = await runWriterPicks({
      podcastDir: f.root, mode: 'issue', episode: 'ep86',
      now: new Date('2027-01-01T21:10:00+08:00'), priorYearCalendar: f.priorCal, notify,
    })
    assert.equal(issued.status, 'ISSUED', JSON.stringify(issued.errors ?? issued.message))
    assert.equal(Number(fs.readFileSync(counterFile, 'utf8')), 1, 'failed financials must trigger refetch instead of reusing cache')
    const iss = JSON.parse(fs.readFileSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json'), 'utf8'))
    assert.ok(iss.unverified_notes.includes('財報沒核對：官方來源沒抓到'))
    const report = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(report, /財報沒核對：官方來源沒抓到/)
    assert.ok(sent.some(a => a.body.includes('財報沒核對：官方來源沒抓到')))
    assert.equal(checkResearchMainlineStrategyState(f.root, 'ep86').active_policy_version, 'research-mainline-shadow-v4')

    // Even in financial-fallback mode, missing market or events file MUST still block.
    fs.unlinkSync(path.join(dataDir, '6-選股料-2-下週事件.csv'))
    const blockedNoEvents = runAmbushPicksChecker({
      podcastDir: f.root,
      dataDirAbs: dataDir,
      reviewAbs: path.join(f.root, 'data/drive-received/ep86/r0/candidate-review.md'),
      scriptAbs: path.join(f.root, 'data/drive-received/ep86/r0/broadcast-script.md'),
      allowFinancialFallback: true,
    })
    assert.equal(blockedNoEvents.ok, false)
    assert.equal(blockedNoEvents.status, 'DATA_UNAVAILABLE')
    void buildCalls
  }

  // (3) Major 3: Prior-week settlement failure in v4 still runs calendar, writer-picks, preflight, then alerts & exits non-zero;
  //     broken ledger blocks issuance and alerts.
  {
    const f = makeTempPodcast(t, { episode: 'ep86', airDate: '2027-01-01', policyVersion: 'v4', revealEpisode: 'ep87', revealAirDate: '2027-01-08' })
    const regPath = path.join(f.root, 'episode-registry.json')
    const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'))
    reg.active_episode = 'ep87'
    reg.episodes.ep87.status = 'in_production'
    writeFile(f.root, 'episode-registry.json', jsonBuf(reg))
    const revRef = writeFile(f.root, 'data/drive-received/ep86/r0/candidate-review.md', '# review\n')
    const scrRef = writeFile(f.root, 'data/drive-received/ep86/r0/broadcast-script.md', 'script')
    const recRef = writeFile(f.root, 'data/drive-received/ep86/r0/receipt.json', jsonBuf({ episode: 'ep86', revision: 0, complete: true, at: '2027-01-01T09:45:12.529187+00:00', files: [] }))
    const toolRef = writeFile(f.root, 'ep86/research-mainline-verifier-tool-2027-01-01.py', '# tool\n')
    const dataRef = writeFile(f.root, 'data/ambush-data/2026-12-31/6-選股料-0-資料說明.json', jsonBuf({ schema: 'ambush-data/v1' }))
    const issRef = writeFile(f.root, 'ep86/research-mainline-shadow-issuance.json', jsonBuf(makeV4IssuanceObj({
      episode: 'ep86', selectionDate: '2027-01-01', entryDate: '2027-01-04', exitDate: '2027-01-08',
      skippedClosedDates: [], policyRef: f.policyRef, calRef: f.calRef,
      reviewRef: revRef, scriptRef: scrRef, receiptRef: recRef,
      issuedAt: '2027-01-01T21:10:00+08:00', receivedAt: '2027-01-01T09:45:12.529Z',
      issuedAtInferred: false, verifierToolSha256: toolRef.sha256,
      toolRef: { path: toolRef.path, sha256: toolRef.sha256 },
      dataRefs: [{ role: 'AMBUSH_DATA', path: dataRef.path, sha256: dataRef.sha256 }],
    })))
    const idx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    idx.entries.push({ episode: 'ep86', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2027-01-01', issuance_ref: { path: issRef.path, sha256: issRef.sha256 }, settlement_ref: null })
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
    // Force settlement failure in v4 (even when ep86 is NOT in an overdue 4-week block!)
    const ran = []
    const alerts = []
    const res = runWeekly({
      podcastDir: f.root,
      now: new Date('2027-01-08T21:10:00+08:00'),
      run(_dir, script) {
        ran.push(script)
        if (script === 'settle-research-mainline.mjs') throw Object.assign(Error('ex-div missing'), { exitCode: 1 })
      },
      notify(_dir, title, body) { alerts.push({ title, body }) },
    })
    assert.equal(res.issuance_steps_completed, true)
    assert.ok(ran.includes('prepare-research-mainline-calendar.mjs'))
    assert.ok(ran.includes('run-research-mainline-writer-picks.mjs'))
    assert.ok(ran.includes('run-research-mainline-preflight.mjs'))
    assert.ok(res.settlement_failures.length >= 1)
    assert.ok(alerts.some(a => a.title.includes('上週結算失敗') && a.body.includes('EP86')))

    // Broken ledger MUST stop BEFORE writer-picks and alert
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, '{ broken json')
    const ran2 = []
    const alerts2 = []
    const badRes = runWeekly({
      podcastDir: f.root,
      now: new Date('2027-01-08T21:10:00+08:00'),
      run(_dir, script) { ran2.push(script) },
      notify(_dir, title, body) { alerts2.push({ title, body }) },
    })
    assert.equal(badRes.status, 'BLOCKED')
    assert.equal(ran2.length, 0)
    assert.equal(alerts2.length, 1)
    assert.match(alerts2[0].title, /正式帳驗不過/)
  }

  // (4) Major 4: Correction preserves '還沒' without fabricating a timestamp; normal Friday issuance still rejects '還沒'
  await withMockDateNow(Date.parse('2027-01-02T10:00:00+08:00'), async () => {
    const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v3', revealEpisode: 'ep85', revealAirDate: '2026-12-31' })
    const missedRef = writeFile(f.root, 'ep84/research-mainline-shadow-settlement.json', jsonBuf({
      contract_version: 'research-mainline-shadow-settlement-v1', strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
      episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, settled_at: '2026-12-26T00:05:00+08:00',
      issuance_ref: null, price_evidence_ref: null, status: 'MISSED_ISSUANCE', window: null, results: [],
      reason: '週五 23:59 前未發行', source_refs: [],
    }))
    const idx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    idx.entries.push({ episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25', issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 } })
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
    writeSyntheticAmbushData(f.root, {
      prevCloseDate: '2026-12-18', lastCloseDate: '2026-12-24',
      weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      eventDate: '2026-12-29',
    })
    writeRound(f.root, 'ep84', 0, {
      review: buildReviewMd({ result: '空手', approved: '還沒', cashReason: '無符合標的', picks: [], prevCloseLabel: '12/18 收盤', lastCloseLabel: '12/24 收盤' }),
      at: '2026-12-25T10:00:40.529187+00:00',
    })
    const rulingPath = path.join(f.root, 'ruling.json')
    fs.writeFileSync(rulingPath, jsonBuf({
      ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: '本人確認補登 EP84 空手（原稿寫還沒）', relay_evidence: 'fixture-m4' },
      issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
      issued_at_simulated: true,
    }))
    const res = await recordMainlineCorrectionAsync([
      '--episode', 'ep84', '--status', 'CLOSED_CASH',
      '--from-round', 'r0',
      '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24'),
      '--ruling-file', rulingPath,
      '--write',
    ], f.root)
    const savedIss = JSON.parse(fs.readFileSync(path.join(f.root, res.issuance_ref.path), 'utf8'))
    assert.equal(savedIss.selection_provenance.owner_approved_at, '還沒')
    assert.equal(checkResearchMainlineStrategyState(f.root, 'ep84').target_terminal_status, 'CLOSED_CASH')
  })

  // (5) Major 5: --resume 4 cases: clean resume, blocked when another episode issued, blocked when existing correction modified, blocked when another correction added
  await withMockDateNow(Date.parse('2027-01-02T10:00:00+08:00'), async () => {
    const makeInterrupted = async (tag) => {
      const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v3', revealEpisode: 'ep85', revealAirDate: '2026-12-31' })
      const missedRef = writeFile(f.root, 'ep84/research-mainline-shadow-settlement.json', jsonBuf({
        contract_version: 'research-mainline-shadow-settlement-v1', strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
        episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, settled_at: '2026-12-26T00:05:00+08:00',
        issuance_ref: null, price_evidence_ref: null, status: 'MISSED_ISSUANCE', window: null, results: [],
        reason: '週五 23:59 前未發行', source_refs: [],
      }))
      const idxPath = path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)
      const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'))
      idx.entries.push({ episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25', issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 } })
      writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
      writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
      writeSyntheticAmbushData(f.root, {
        prevCloseDate: '2026-12-18', lastCloseDate: '2026-12-24',
        weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
        windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
        eventDate: '2026-12-29',
      })
      writeRound(f.root, 'ep84', 0, {
        review: buildReviewMd({ result: '空手', approved: '2026-12-25 17:30', cashReason: '無符合標的', picks: [], prevCloseLabel: '12/18 收盤', lastCloseLabel: '12/24 收盤' }),
        at: '2026-12-25T10:00:40.529187+00:00',
      })
      const rulingPath = path.join(f.root, 'ruling.json')
      fs.writeFileSync(rulingPath, jsonBuf({
        ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: `resume-${tag}`, relay_evidence: tag },
        issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
        issued_at_simulated: true,
      }))
      const beforeBytes = fs.readFileSync(idxPath)
      const args = ['--episode', 'ep84', '--status', 'CLOSED_CASH', '--from-round', 'r0', '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24'), '--ruling-file', rulingPath, '--write']
      await recordMainlineCorrectionAsync(args, f.root)
      const afterBytes = fs.readFileSync(idxPath)
      const cDir = path.join(f.root, correctionPaths(0).dir)
      // Simulate crash between staging->dir rename and pending-index->index rename!
      fs.writeFileSync(path.join(cDir, 'pending-index.json'), afterBytes)
      fs.writeFileSync(idxPath, beforeBytes)
      return { f, idxPath, args }
    }

    // 5a: clean resume succeeds
    {
      const { f, args } = await makeInterrupted('ok')
      const resumed = await recordMainlineCorrectionAsync([...args, '--resume'], f.root)
      assert.equal(resumed.status, 'CLOSED_CASH')
      assert.equal(checkResearchMainlineStrategyState(f.root, 'ep84').target_terminal_status, 'CLOSED_CASH')
    }
    // 5b: another episode issued in between -> BLOCK
    {
      const { f, idxPath, args } = await makeInterrupted('other-ep')
      const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'))
      idx.entries.push({ episode: 'ep86', cohort_kind: 'WEEKLY', sequence: 2, selection_date: '2027-01-01', issuance_ref: { path: 'ep86/research-mainline-shadow-issuance.json', sha256: 'a'.repeat(64) }, settlement_ref: null })
      fs.writeFileSync(idxPath, jsonBuf(idx))
      await assert.rejects(() => recordMainlineCorrectionAsync([...args, '--resume'], f.root), /不一致.*拒絕 --resume/)
    }
    // 5c: existing correction row modified in between -> BLOCK (schema-valid drifted row hits pendingBase mismatch)
    {
      let fakeNow = Date.parse('2027-01-02T10:00:00+08:00')
      await withMockDateNow(() => fakeNow, async () => {
        const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v3', revealEpisode: 'ep85', revealAirDate: '2026-12-31' })
        const missedRef = writeFile(f.root, 'ep84/research-mainline-shadow-settlement.json', jsonBuf({
          contract_version: 'research-mainline-shadow-settlement-v1', strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
          episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, settled_at: '2026-12-26T00:05:00+08:00',
          issuance_ref: null, price_evidence_ref: null, status: 'MISSED_ISSUANCE', window: null, results: [],
          reason: '週五 23:59 前未發行', source_refs: [],
        }))
        const idxPath = path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)
        const idxSeed = JSON.parse(fs.readFileSync(idxPath, 'utf8'))
        idxSeed.entries.push({ episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25', issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 } })
        writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idxSeed))
        writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
        writeSyntheticAmbushData(f.root, {
          prevCloseDate: '2026-12-18', lastCloseDate: '2026-12-24',
          weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
          windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
          eventDate: '2026-12-29',
        })
        writeRound(f.root, 'ep84', 0, {
          review: buildReviewMd({ result: '空手', approved: '2026-12-25 17:30', cashReason: '無符合標的', picks: [], prevCloseLabel: '12/18 收盤', lastCloseLabel: '12/24 收盤' }),
          at: '2026-12-25T10:00:40.529187+00:00',
        })
        const rulingPath1 = path.join(f.root, 'ruling-1.json')
        fs.writeFileSync(rulingPath1, jsonBuf({
          ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: 'first-corr', relay_evidence: 'other-corr-1' },
          issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
          issued_at_simulated: true,
        }))
        const baseArgs = ['--episode', 'ep84', '--status', 'CLOSED_CASH', '--from-round', 'r0', '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24')]
        await recordMainlineCorrectionAsync([...baseArgs, '--ruling-file', rulingPath1, '--write'], f.root)

        // Start a 2nd correction, save its pending-index.json, then roll index back to [corr0]
        const before2Bytes = fs.readFileSync(idxPath)
        const rulingPath2 = path.join(f.root, 'ruling-2.json')
        fs.writeFileSync(rulingPath2, jsonBuf({
          ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: 'second-corr', relay_evidence: 'other-corr-2' },
          issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
          issued_at_simulated: true,
        }))
        fakeNow += 1000
        const args2 = [...baseArgs, '--ruling-file', rulingPath2, '--supersede', '1', '--write']
        await recordMainlineCorrectionAsync(args2, f.root)
        const after2Bytes = fs.readFileSync(idxPath)
        fs.writeFileSync(path.join(f.root, correctionPaths(1).dir, 'pending-index.json'), after2Bytes)
        fs.writeFileSync(idxPath, before2Bytes)

        // Mutate the existing valid correction row so current index stays schema-valid yet diverges from pendingBase
        const driftedIdx = JSON.parse(fs.readFileSync(idxPath, 'utf8'))
        driftedIdx.owner_corrections[0].ruling.summary = 'concurrent-other-corr'
        const driftedBytes = jsonBuf(driftedIdx)
        fs.writeFileSync(idxPath, driftedBytes)
        await assert.rejects(() => recordMainlineCorrectionAsync([...args2, '--resume'], f.root), /不一致.*拒絕 --resume/)
        assert.deepEqual(fs.readFileSync(idxPath), driftedBytes)
      })
    }
    // 5d: another valid correction row added in between -> BLOCK (correctionPaths advances to next slot: invalid pending index)
    {
      const { f, idxPath, args } = await makeInterrupted('extra-corr')
      const pending = JSON.parse(fs.readFileSync(path.join(f.root, correctionPaths(0).dir, 'pending-index.json'), 'utf8'))
      const concurrentRow = structuredClone(pending.owner_corrections[0])
      concurrentRow.ruling.summary = 'concurrent-added-corr'
      const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'))
      idx.owner_corrections = [concurrentRow]
      const beforeResumeBytes = jsonBuf(idx)
      fs.writeFileSync(idxPath, beforeResumeBytes)
      await assert.rejects(() => recordMainlineCorrectionAsync([...args, '--resume'], f.root), /invalid pending index/)
      assert.deepEqual(fs.readFileSync(idxPath), beforeResumeBytes)
    }
  })

  // (6) Minor 3: 21:10 retry succeeds when lock clears, retries until 21:45 then attaches manual command, does NOT retry NO_DRAFT_RECEIVED
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const lockDir = path.join(f.root, 'data/strategy-evaluation/.process-settlement-lock')
    fs.mkdirSync(lockDir, { recursive: true })
    let curMs = Date.parse('2027-01-01T21:10:00+08:00')
    let sleeps = 0
    const res = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled', priorYearCalendar: f.priorCal,
      clock: () => new Date(curMs),
      sleep: async (ms) => { sleeps += 1; curMs += ms; if (sleeps === 2) fs.rmdirSync(lockDir) },
      notify: makeFakeNotify().notify,
    })
    assert.equal(res.status, 'ISSUED')
    assert.equal(sleeps, 2)

    // Exhaust retries up to 21:45 -> manual rerun command included in alert & report
    const f2 = makeTempPodcast(t)
    writeFakePythonTools(f2.root)
    writeRound(f2.root, 'ep86', 0)
    const lockDir2 = path.join(f2.root, 'data/strategy-evaluation/.process-settlement-lock')
    fs.mkdirSync(lockDir2, { recursive: true })
    let curMs2 = Date.parse('2027-01-01T21:10:00+08:00')
    const { sent, notify } = makeFakeNotify()
    const exhausted = await runWriterPicks({
      podcastDir: f2.root, mode: 'scheduled', priorYearCalendar: f2.priorCal,
      clock: () => new Date(curMs2),
      sleep: async (ms) => { curMs2 += ms },
      notify,
    })
    assert.equal(exhausted.status, 'LOCKED')
    assert.match(exhausted.manual_rerun_command, /--issue --episode ep86/)
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /--issue --episode ep86/)
    fs.rmdirSync(lockDir2)

    // NO_DRAFT_RECEIVED must NOT retry
    const f3 = makeTempPodcast(t)
    writeFakePythonTools(f3.root)
    let sleeps3 = 0
    const noRetry = await runWriterPicks({
      podcastDir: f3.root, mode: 'scheduled', priorYearCalendar: f3.priorCal,
      clock: () => new Date('2027-01-01T21:10:00+08:00'),
      sleep: async () => { sleeps3 += 1 },
      notify: makeFakeNotify().notify,
    })
    assert.equal(noRetry.status, 'NO_DRAFT_RECEIVED')
    assert.equal(sleeps3, 0)
  }

  // (7) Minor 2: Notify throwing must NOT overwrite a committed ISSUED result report
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const res = await runWriterPicks({
      podcastDir: f.root, mode: 'issue',
      now: new Date('2027-01-01T21:10:00+08:00'),
      priorYearCalendar: f.priorCal,
      env: { ...process.env, FAKE_CHECKER_MODE: 'unverified' },
      notify: async () => { throw new Error('OPS_ALERT_LOCK_FAILED') },
    })
    assert.equal(res.status, 'ISSUED')
    assert.equal(res.notified.action, 'notify_failed')
    const report = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(report, /已發行入帳/)
    assert.doesNotMatch(report, /程式發生例外/)
  }

  // (8) Two-stock formal v4 issuance + next-week settlement passes full checker
  {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
    writeSyntheticAmbushData(f.root)
    writeRound(f.root, 'ep86', 0, {
      review: buildReviewMd({
        picks: [
          {
            code: '9901', name: '測試甲', market: '上市',
            prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜',
            reason: '假入選理由一',
            currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%',
            prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%',
            catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9901',
            peer: '優於 9902 測試乙', invalidation: '跌破季線',
          },
          {
            code: '9902', name: '測試乙', market: '上櫃',
            prevClose: '200', lastClose: '193', pct: '-3.50%', lane: '反轉',
            reason: '假入選理由二',
            currFin: '2026第三季：營收 6,600千元、毛利率 25%、營益率 10%',
            prevFin: '2025第三季：營收 6,000千元、毛利率 24%、營益率 9%',
            catalyst: '法說會', catalystDate: '2027-01-07', catalystUrl: 'https://example.com/mops/9902',
            peer: '優於 9901 測試甲', invalidation: '跌破月線',
          },
        ],
      }),
      script: '本週提到測試甲與測試乙。',
    })
    const issued = await runWriterPicks({
      podcastDir: f.root, mode: 'issue',
      now: new Date('2027-01-01T21:10:00+08:00'),
      priorYearCalendar: f.priorCal,
      notify: makeFakeNotify().notify,
    })
    assert.equal(issued.status, 'ISSUED', JSON.stringify(issued.errors ?? issued.message))
    const iss = JSON.parse(fs.readFileSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json'), 'utf8'))
    assert.equal(iss.calls.length, 2)
    await prepareMainlineEvidence({
      podcastDir: f.root, revealEpisode: 'ep87',
      now: new Date('2027-01-08T14:30:00+08:00'),
      fetcher: makeSimulationFetcher(f.root),
    })
    const settled = settleResearchMainline({
      podcastDir: f.root, revealEpisode: 'ep87',
      now: new Date('2027-01-08T14:30:00+08:00'),
      write: true,
    })
    assert.equal(settled.settlement.status, 'CLOSED_POSITIONS')
    assert.equal(settled.settlement.results.length, 2)
    assert.equal(checkResearchMainlineStrategyState(f.root, 'ep86').active_policy_version, 'research-mainline-shadow-v4')
  }

  // (9) Minor 8: Clock re-read right before commit catches midnight rollover
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    let calls = 0
    const res = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled',
      priorYearCalendar: f.priorCal,
      clock: () => {
        calls += 1
        // Initial schedule check + attempt start are 23:55; commit clock re-read crosses midnight to 00:02!
        return calls <= 3 ? new Date('2027-01-01T23:55:00+08:00') : new Date('2027-01-02T00:02:00+08:00')
      },
      notify: makeFakeNotify().notify,
    })
    assert.equal(res.status, 'DEADLINE_PASSED')
    assert.equal(fs.existsSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json')), false)
  }

  // (10) Minor 7: Unrecognized JSON code field MUST NOT become MATCHED against CASH
  {
    const badJson = Buffer.from(JSON.stringify([{ ticker: '9901' }]))
    assert.deepEqual(extractPublishedPickCodes(badJson), { parseable: false, codes: null })
    assert.deepEqual(extractPublishedPickCodes(Buffer.from('[]')), { parseable: false, codes: null })

    await withMockDateNow(Date.parse('2027-01-02T10:00:00+08:00'), async () => {
    const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v3', revealEpisode: 'ep85', revealAirDate: '2026-12-31' })
    const missedRef = writeFile(f.root, 'ep84/research-mainline-shadow-settlement.json', jsonBuf({
      contract_version: 'research-mainline-shadow-settlement-v1', strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
      episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, settled_at: '2026-12-26T00:05:00+08:00',
      issuance_ref: null, price_evidence_ref: null, status: 'MISSED_ISSUANCE', window: null, results: [],
      reason: '週五 23:59 前未發行', source_refs: [],
    }))
    const idx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    idx.entries.push({ episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25', issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 } })
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
    writeSyntheticAmbushData(f.root, {
      prevCloseDate: '2026-12-18', lastCloseDate: '2026-12-24',
      weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      eventDate: '2026-12-29',
    })
    writeRound(f.root, 'ep84', 0, {
      review: buildReviewMd({ result: '空手', approved: '2026-12-25 17:30', cashReason: '無符合標的', picks: [], prevCloseLabel: '12/18 收盤', lastCloseLabel: '12/24 收盤' }),
      at: '2026-12-25T10:00:40.529187+00:00',
    })
    const pubPath = path.join(f.root, 'published-unknown.json')
    fs.writeFileSync(pubPath, badJson)
    const rulingPath = path.join(f.root, 'ruling.json')
    fs.writeFileSync(rulingPath, jsonBuf({
      ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: 'unknown-code-check', relay_evidence: 'm7' },
      issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
      issued_at_simulated: true,
    }))
    const wrote = await recordMainlineCorrectionAsync([
      '--episode', 'ep84', '--status', 'CLOSED_CASH',
      '--from-round', 'r0',
      '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24'),
      '--received-review', path.join(f.root, 'data/drive-received/ep84/r0/candidate-review.md'),
      '--picks-file', pubPath,
      '--ruling-file', rulingPath,
      '--write',
    ], f.root)
    assert.equal(wrote.published_picks_code_check, 'UNVERIFIED_FREEFORM')
    const savedIdx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    assert.equal(savedIdx.owner_corrections[0].published_picks_code_check, 'UNVERIFIED_FREEFORM')
    assert.equal(checkResearchMainlineStrategyState(f.root, 'ep84').target_terminal_status, 'CLOSED_CASH')
    })
  }

  // (11) Minor 6: Broken ledger caught during 18:30 verify (LEDGER_INVALID)
  {
    const f = makeTempPodcast(t)
    const idxPath = path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)
    const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'))
    idx.entries.push({
      episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25',
      issuance_ref: { path: 'ep84/research-mainline-shadow-issuance.json', sha256: 'f'.repeat(64) },
      settlement_ref: null,
    })
    fs.writeFileSync(idxPath, jsonBuf(idx))
    const { sent, notify } = makeFakeNotify()
    const v = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled',
      now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify,
    })
    assert.equal(v.status, 'LEDGER_INVALID')
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /不是寫稿端寫錯/)
  }

  // (12) Minor 1, Minor 4, Minor 5, Minor 9 & Major 6 (--to v3 message)
  {
    // Minor 1 & Minor 5
    const f = makeTempPodcast(t, { policyVersion: 'v3' })
    const { sent, notify } = makeFakeNotify()
    const notV4 = await runWriterPicks({
      podcastDir: f.root, mode: 'verify',
      now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify,
    })
    assert.equal(notV4.status, 'POLICY_NOT_V4')
    assert.match(sent[0].body, /不是寫稿端寫錯/)
    assert.match(fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8'), /不是寫稿端寫錯/)

    // Minor 4: --manual-backfill bypasses 20:00 cutoff for current Friday only
    const fCal = makeTempPodcast(t)
    fs.unlinkSync(path.join(fCal.root, 'ep86/research-mainline-trading-calendar-2027-01-01.json'))
    const calBytes = makeHolidayCalendar(2027, [['2027-01-01', '中華民國開國紀念日', '放假一日']])
    const filled = await prepareResearchMainlineCalendar({
      podcastDir: fCal.root,
      now: new Date('2027-01-01T21:30:00+08:00'),
      write: true,
      manualBackfill: true,
      archive: { 2027: { source: 'fixture', bytes: calBytes } },
      request: async () => new Response(calBytes, { status: 200, headers: { 'content-type': 'application/json' } }),
    })
    assert.equal(filled.status, 'WRITTEN')

    // Minor 9: .raw-run/ close raw original is pinned and missing file fails verifyAmbushDataManifest
    const fRaw = makeTempPodcast(t)
    writeSyntheticAmbushData(fRaw.root)
    const dDir = path.join(fRaw.root, 'data/ambush-data/2026-12-31')
    const rawBuf = Buffer.from('{"stat":"OK"}')
    fs.mkdirSync(path.join(dDir, '.raw-run'), { recursive: true })
    fs.writeFileSync(path.join(dDir, '.raw-run/mi-2026-12-31.json'), rawBuf)
    const mPath = path.join(dDir, '6-選股料-0-資料說明.json')
    const m = JSON.parse(fs.readFileSync(mPath, 'utf8'))
    m.sources = [{ '欄位': '上市收盤 2026-12-31', '狀態': 'ok', '原始檔': 'mi-2026-12-31.json', sha256: sha(rawBuf) }]
    fs.writeFileSync(mPath, jsonBuf(m))
    const okRaw = verifyAmbushDataManifest(dDir, 'data/ambush-data/2026-12-31')
    assert.equal(okRaw.ok, true)
    assert.ok(okRaw.files.some(x => x.path.endsWith('/.raw-run/mi-2026-12-31.json')))
    fs.unlinkSync(path.join(dDir, '.raw-run/mi-2026-12-31.json'))
    assert.equal(verifyAmbushDataManifest(dDir, 'data/ambush-data/2026-12-31').ok, false)

    // Major 6: --to v3 refusal explains that once v4 records exist you cannot roll back
    const fSw = makeTempPodcast(t)
    const revRef = writeFile(fSw.root, 'data/drive-received/ep86/r0/candidate-review.md', '# review\n')
    const scrRef = writeFile(fSw.root, 'data/drive-received/ep86/r0/broadcast-script.md', 'script')
    const recRef = writeFile(fSw.root, 'data/drive-received/ep86/r0/receipt.json', jsonBuf({ episode: 'ep86', revision: 0, complete: true, at: '2027-01-01T09:45:12.529187+00:00', files: [] }))
    const toolRefSw = writeFile(fSw.root, 'ep86/research-mainline-verifier-tool-2027-01-01.py', '# tool\n')
    const dataRefSw = writeFile(fSw.root, 'data/ambush-data/2026-12-31/6-選股料-0-資料說明.json', jsonBuf({ schema: 'ambush-data/v1' }))
    const issRef = writeFile(fSw.root, 'ep86/research-mainline-shadow-issuance.json', jsonBuf(makeV4IssuanceObj({
      episode: 'ep86', selectionDate: '2027-01-01', entryDate: '2027-01-04', exitDate: '2027-01-08',
      skippedClosedDates: [], policyRef: fSw.policyRef, calRef: fSw.calRef,
      reviewRef: revRef, scriptRef: scrRef, receiptRef: recRef,
      issuedAt: '2027-01-01T21:10:00+08:00', receivedAt: '2027-01-01T09:45:12.529Z',
      issuedAtInferred: false, verifierToolSha256: toolRefSw.sha256,
      toolRef: { path: toolRefSw.path, sha256: toolRefSw.sha256 },
      dataRefs: [{ role: 'AMBUSH_DATA', path: dataRefSw.path, sha256: dataRefSw.sha256 }],
    })))
    const idxSw = JSON.parse(fs.readFileSync(path.join(fSw.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    idxSw.entries.push({ episode: 'ep86', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2027-01-01', issuance_ref: { path: issRef.path, sha256: issRef.sha256 }, settlement_ref: null })
    writeFile(fSw.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idxSw))
    assert.throws(() => switchResearchMainlinePolicy({ podcastDir: fSw.root, to: 'v3', write: false }), /有 v4 紀錄後不能退回.*只能往前修/)
    void ensureAmbushData
  }
})

// ---------------------------------------------------------------------------
// 16. Review Round 3 regressions (M1 via main(), M2, Minors 1-5)
// ---------------------------------------------------------------------------
test('16. 第三輪審查回歸：M1 main() 時鐘重試與跨午夜、M2 指令分時段與 --before-slot、Minor 1-5', async t => {
  const { ensureAmbushData } = await import('./lib/research-mainline-writer-picks.mjs')
  const { correctionPaths } = await import('./lib/research-mainline-strategy.mjs')

  // M1(a): main(['--scheduled']) with fake clock starting 21:10 and lock held forever stops by 21:45 with LOCKED (not timeout)
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const lockDir = path.join(f.root, 'data/strategy-evaluation/.process-settlement-lock')
    fs.mkdirSync(lockDir, { recursive: true })
    let curMs = Date.parse('2027-01-01T21:10:00+08:00')
    const { sent, notify } = makeFakeNotify()
    const { result, code } = await writerPicksMain(['--scheduled'], {
      podcastDir: f.root,
      priorYearCalendar: f.priorCal,
      clock: () => new Date(curMs),
      sleep: async (ms) => { curMs += ms },
      notify,
    })
    assert.equal(code, 1)
    assert.equal(result.status, 'LOCKED')
    assert.equal(result.attempts, 8)
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /--issue --episode ep86/)
    fs.rmdirSync(lockDir)
  }

  // M1(b): main(['--scheduled']) where lock releases before 21:25 records issued_at = 21:25 (NOT 21:10)
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const lockDir = path.join(f.root, 'data/strategy-evaluation/.process-settlement-lock')
    fs.mkdirSync(lockDir, { recursive: true })
    let curMs = Date.parse('2027-01-01T21:10:00+08:00')
    let sleeps = 0
    const { result, code } = await writerPicksMain(['--scheduled'], {
      podcastDir: f.root,
      priorYearCalendar: f.priorCal,
      clock: () => new Date(curMs),
      sleep: async (ms) => {
        sleeps += 1
        curMs += ms
        if (sleeps === 3) fs.rmdirSync(lockDir)
      },
      notify: makeFakeNotify().notify,
    })
    assert.equal(code, 0)
    assert.equal(result.status, 'ISSUED')
    assert.equal(sleeps, 3)
    const iss = JSON.parse(fs.readFileSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json'), 'utf8'))
    assert.equal(iss.issued_at, '2027-01-01T21:25:00+08:00')
  }

  // M1(c): main(['--scheduled']) starting at 23:58 whose clock crosses midnight before write blocks with DEADLINE_PASSED
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    const idxPath = path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)
    const beforeIndex = fs.readFileSync(idxPath)
    let calls = 0
    const { result, code } = await writerPicksMain(['--scheduled'], {
      podcastDir: f.root,
      priorYearCalendar: f.priorCal,
      clock: () => {
        calls += 1
        return calls <= 3
          ? new Date('2027-01-01T23:58:00+08:00')
          : new Date('2027-01-02T00:01:00+08:00')
      },
      notify: makeFakeNotify().notify,
    })
    assert.equal(code, 1)
    assert.equal(result.status, 'DEADLINE_PASSED')
    assert.equal(fs.existsSync(path.join(f.root, 'ep86/research-mainline-shadow-issuance.json')), false)
    assert.deepEqual(fs.readFileSync(idxPath), beforeIndex)
  }

  // M2: 18:30/20:10 outer failure gives --verify (no --issue, no --before-slot);
  //     21:10 gives --issue; manual --issue before 21:05 blocked unless --before-slot.
  {
    const f = makeTempPodcast(t)
    const alerts18 = []
    runWeekly({
      podcastDir: f.root,
      now: new Date('2027-01-01T18:30:00+08:00'),
      run(_dir, script) {
        if (script === 'run-research-mainline-writer-picks.mjs') {
          throw Object.assign(Error('COMMAND_FAILED'), { exitCode: 124, timedOut: true, errorCode: 'ETIMEDOUT' })
        }
      },
      notify(_dir, title, body) { alerts18.push({ title, body }) },
    })
    assert.match(alerts18[0].body, /--verify --episode ep86/)
    assert.doesNotMatch(alerts18[0].body, /--issue|--before-slot/)
    const report18 = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(report18, /--verify --episode ep86/)
    assert.doesNotMatch(report18, /--issue|--before-slot/)

    const alerts21 = []
    runWeekly({
      podcastDir: f.root,
      now: new Date('2027-01-01T21:10:00+08:00'),
      run(_dir, script) {
        if (script === 'run-research-mainline-writer-picks.mjs') {
          throw Object.assign(Error('COMMAND_FAILED'), { exitCode: 124, timedOut: true, errorCode: 'ETIMEDOUT' })
        }
      },
      notify(_dir, title, body) { alerts21.push({ title, body }) },
    })
    assert.match(alerts21[0].body, /--issue --episode ep86/)
    assert.doesNotMatch(alerts21[0].body, /--before-slot/)

    const fManual = makeTempPodcast(t)
    writeFakePythonTools(fManual.root)
    writeRound(fManual.root, 'ep86', 0)
    const nBlocked = makeFakeNotify()
    const blocked = await writerPicksMain(['--issue', '--episode', 'ep86'], {
      podcastDir: fManual.root,
      priorYearCalendar: fManual.priorCal,
      clock: () => new Date('2027-01-01T18:45:00+08:00'),
      notify: nBlocked.notify,
    })
    assert.equal(blocked.code, 1)
    assert.equal(blocked.result.status, 'BEFORE_ISSUE_SLOT')
    assert.match(blocked.result.message, /還沒到入帳時間（21:05），現在只能核對/)
    assert.match(nBlocked.sent[0].body, /--verify --episode ep86/)
    assert.doesNotMatch(nBlocked.sent[0].body, /--before-slot/)
    assert.equal(fs.existsSync(path.join(fManual.root, 'ep86/research-mainline-shadow-issuance.json')), false)

    const early = await writerPicksMain(['--issue', '--episode', 'ep86', '--before-slot'], {
      podcastDir: fManual.root,
      priorYearCalendar: fManual.priorCal,
      clock: () => new Date('2027-01-01T18:45:00+08:00'),
      notify: makeFakeNotify().notify,
    })
    assert.equal(early.code, 0)
    assert.equal(early.result.status, 'ISSUED')
    assert.equal(early.result.early_manual_issue, true)
    const earlyReport = fs.readFileSync(path.join(fManual.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(earlyReport, /人工提早入帳/)

    // Review 4 N4: Re-running --issue before 21:05 WITHOUT --before-slot after early issuance returns ALREADY_ISSUED
    const rerunEarly = await writerPicksMain(['--issue', '--episode', 'ep86'], {
      podcastDir: fManual.root,
      priorYearCalendar: fManual.priorCal,
      clock: () => new Date('2027-01-01T19:00:00+08:00'),
      notify: makeFakeNotify().notify,
    })
    assert.equal(rerunEarly.code, 0)
    assert.equal(rerunEarly.result.status, 'ALREADY_ISSUED')
    assert.match(fs.readFileSync(path.join(fManual.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8'), /先前已發行入帳/)
  }

  // Minor 1 & Minor 2: Lunar New Year missing reveal Friday (no ep on 2027-01-08) in v4
  //   - Alert is sent BEFORE writer-picks runs (once per run), even when writer-picks later throws.
  //   - This week still runs calendar/verify/issue/preflight and returns non-zero.
  for (const writerThrows of [false, true]) {
    const f = makeTempPodcast(t, { episode: 'ep86', airDate: '2027-01-01', policyVersion: 'v4', revealEpisode: 'ep87', revealAirDate: '2027-01-08' })
    const regPath = path.join(f.root, 'episode-registry.json')
    const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'))
    delete reg.episodes.ep87
    reg.episodes.ep88 = { episode: 88, slot_type: 'fri', air_date: '2027-01-15', status: 'in_production' }
    reg.active_episode = 'ep88'
    writeFile(f.root, 'episode-registry.json', jsonBuf(reg))
    const revRef = writeFile(f.root, 'data/drive-received/ep86/r0/candidate-review.md', '# review\n')
    const scrRef = writeFile(f.root, 'data/drive-received/ep86/r0/broadcast-script.md', 'script')
    const recRef = writeFile(f.root, 'data/drive-received/ep86/r0/receipt.json', jsonBuf({ episode: 'ep86', revision: 0, complete: true, at: '2027-01-01T09:45:12.529187+00:00', files: [] }))
    const toolRef = writeFile(f.root, 'ep86/research-mainline-verifier-tool-2027-01-01.py', '# tool\n')
    const dataRef = writeFile(f.root, 'data/ambush-data/2026-12-31/6-選股料-0-資料說明.json', jsonBuf({ schema: 'ambush-data/v1' }))
    const issRef = writeFile(f.root, 'ep86/research-mainline-shadow-issuance.json', jsonBuf(makeV4IssuanceObj({
      episode: 'ep86', selectionDate: '2027-01-01', entryDate: '2027-01-04', exitDate: '2027-01-08',
      skippedClosedDates: [], policyRef: f.policyRef, calRef: f.calRef,
      reviewRef: revRef, scriptRef: scrRef, receiptRef: recRef,
      issuedAt: '2027-01-01T21:10:00+08:00', receivedAt: '2027-01-01T09:45:12.529Z',
      issuedAtInferred: false, verifierToolSha256: toolRef.sha256,
      toolRef: { path: toolRef.path, sha256: toolRef.sha256 },
      dataRefs: [{ role: 'AMBUSH_DATA', path: dataRef.path, sha256: dataRef.sha256 }],
    })))
    const idx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    idx.entries.push({ episode: 'ep86', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2027-01-01', issuance_ref: { path: issRef.path, sha256: issRef.sha256 }, settlement_ref: null })
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
    const events = []
    const res = runWeekly({
      podcastDir: f.root,
      now: new Date('2027-01-15T21:10:00+08:00'),
      run(_dir, script) {
        events.push(`run:${script}`)
        if (writerThrows && script === 'run-research-mainline-writer-picks.mjs') {
          throw Object.assign(Error('writer crashed'), { exitCode: 1 })
        }
      },
      notify(_dir, title, body) { events.push(`notify:${title}`); void body },
    })
    const settlementAlerts = events.filter(e => e === 'notify:韭菜之聲｜研究主線上週結算失敗')
    assert.equal(settlementAlerts.length, 1, 'settlement alert must be sent exactly once even if writer-picks throws')
    assert.ok(events.indexOf(settlementAlerts[0]) < events.indexOf('run:prepare-research-mainline-calendar.mjs'))
    assert.ok(events.includes('run:run-research-mainline-writer-picks.mjs'))
    assert.ok(events.includes('run:run-research-mainline-preflight.mjs'))
    assert.notEqual(res.status, 'COMMAND_COMPLETED')
    assert.ok(res.settlement_failures?.length === 1)
    assert.equal(res.settlement_failures[0].message, 'REVEAL_NOT_UNIQUE')
    if (!writerThrows) assert.equal(res.issuance_steps_completed, true)
  }

  // Minor 3: --resume rejects modified ruling or modified ambush-data/round inputs
  await withMockDateNow(Date.parse('2027-01-02T10:00:00+08:00'), async () => {
    const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v3', revealEpisode: 'ep85', revealAirDate: '2026-12-31' })
    const missedRef = writeFile(f.root, 'ep84/research-mainline-shadow-settlement.json', jsonBuf({
      contract_version: 'research-mainline-shadow-settlement-v1', strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
      episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, settled_at: '2026-12-26T00:05:00+08:00',
      issuance_ref: null, price_evidence_ref: null, status: 'MISSED_ISSUANCE', window: null, results: [],
      reason: '週五 23:59 前未發行', source_refs: [],
    }))
    const idxPath = path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)
    const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'))
    idx.entries.push({ episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25', issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 } })
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
    writeSyntheticAmbushData(f.root, {
      prevCloseDate: '2026-12-18', lastCloseDate: '2026-12-24',
      weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      eventDate: '2026-12-29',
    })
    writeRound(f.root, 'ep84', 0, {
      review: buildReviewMd({ result: '空手', approved: '2026-12-25 17:30', cashReason: '無符合標的', picks: [], prevCloseLabel: '12/18 收盤', lastCloseLabel: '12/24 收盤' }),
      at: '2026-12-25T10:00:40.529187+00:00',
    })
    const rulingPath = path.join(f.root, 'ruling.json')
    fs.writeFileSync(rulingPath, jsonBuf({
      ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: 'orig-ruling', relay_evidence: 'm3' },
      issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
      issued_at_simulated: true,
    }))
    const beforeBytes = fs.readFileSync(idxPath)
    const baseArgs = ['--episode', 'ep84', '--status', 'CLOSED_CASH', '--from-round', 'r0', '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24'), '--ruling-file', rulingPath, '--write']
    await recordMainlineCorrectionAsync(baseArgs, f.root)
    const afterBytes = fs.readFileSync(idxPath)
    fs.writeFileSync(path.join(f.root, correctionPaths(0).dir, 'pending-index.json'), afterBytes)
    fs.writeFileSync(idxPath, beforeBytes)

    const alteredRulingPath = path.join(f.root, 'ruling-altered.json')
    fs.writeFileSync(alteredRulingPath, jsonBuf({
      ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: 'altered-ruling', relay_evidence: 'm3' },
      issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
      issued_at_simulated: true,
    }))
    const alteredArgs = ['--episode', 'ep84', '--status', 'CLOSED_CASH', '--from-round', 'r0', '--ambush-data', path.join(f.root, 'data/ambush-data/2026-12-24'), '--ruling-file', alteredRulingPath, '--write', '--resume']
    await assert.rejects(() => recordMainlineCorrectionAsync(alteredArgs, f.root), /中斷的那次內容不同，先用原來的內容收尾/)
    const cleanResumed = await recordMainlineCorrectionAsync([...baseArgs, '--resume'], f.root)
    assert.equal(cleanResumed.status, 'CLOSED_CASH')
  })

  // Minor 4: Staging temp dir protects existing dataDir on failure or late pinning, and cleans only stale .building-* dirs
  {
    const f = makeTempPodcast(t)
    const parentAbs = path.join(f.root, 'data/ambush-data')
    const liveDir = path.join(parentAbs, '2026-12-31')
    fs.mkdirSync(liveDir, { recursive: true })
    const markerPath = path.join(liveDir, 'keep-me.txt')
    fs.writeFileSync(markerPath, 'original-bytes')

    const staleDir = path.join(parentAbs, '.building-2026-12-24-99999')
    const freshDir = path.join(parentAbs, '.building-2026-12-24-88888')
    const otherDir = path.join(parentAbs, '.other-keep')
    fs.mkdirSync(staleDir, { recursive: true })
    fs.mkdirSync(freshDir, { recursive: true })
    fs.mkdirSync(otherDir, { recursive: true })
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000)
    fs.utimesSync(staleDir, twoHoursAgo, twoHoursAgo)

    const failBuilder = 'process.exit(1)\n'
    writeFile(f.root, DEFAULT_AMBUSH_DATA_BUILDER_REL, failBuilder)
    const failRes = ensureAmbushData({ podcastDir: f.root, episode: 'ep86', selectionDate: '2027-01-01', closeDate: '2026-12-31' })
    assert.equal(failRes.ok, false)
    assert.equal(fs.readFileSync(markerPath, 'utf8'), 'original-bytes')
    assert.equal(fs.existsSync(staleDir), false, 'stale .building-* (>1h) must be removed')
    assert.equal(fs.existsSync(freshDir), true, 'fresh .building-* (<1h) must be kept')
    assert.equal(fs.existsSync(otherDir), true, 'unrelated hidden dir must be kept')
    assert.equal(fs.readdirSync(parentAbs).some(n => n.startsWith('.building-2026-12-31-')), false)

    // Pinning happens DURING build -> swap aborted, liveDir untouched, temp dir discarded
    const pinDuringBuild = `#!/usr/bin/env node
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
const argv = process.argv.slice(2)
const out = argv[argv.indexOf('--out') + 1]
fs.mkdirSync(out, { recursive: true })
const files = {}
for (const [key, name] of [['market', '6-選股料-1-全市場.csv'], ['events', '6-選股料-2-下週事件.csv'], ['financials', '6-選股料-3-財報.csv']]) {
  const raw = Buffer.from('code,name\\n9901,x\\n', 'utf8')
  fs.writeFileSync(path.join(out, name), raw)
  files[key] = { name, sha256: createHash('sha256').update(raw).digest('hex'), rows: 1 }
}
fs.writeFileSync(path.join(out, '6-選股料-0-資料說明.json'), JSON.stringify({ schema: 'ambush-data/v1', files, sources: [] }))
const root = ${JSON.stringify(f.root)}
const issPath = path.join(root, 'ep86/late-pin.json')
fs.mkdirSync(path.dirname(issPath), { recursive: true })
fs.writeFileSync(issPath, JSON.stringify({ source_refs: [{ role: 'AMBUSH_DATA', path: 'data/ambush-data/2026-12-31/6-選股料-0-資料說明.json' }] }))
const idxPath = path.join(root, ${JSON.stringify(CANONICAL_RESEARCH_MAINLINE_INDEX)})
const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'))
idx.entries.push({ episode: 'ep86', issuance_ref: { path: 'ep86/late-pin.json', sha256: '0'.repeat(64) } })
fs.writeFileSync(idxPath, JSON.stringify(idx))
`
    writeFile(f.root, DEFAULT_AMBUSH_DATA_BUILDER_REL, pinDuringBuild)
    const latePinRes = ensureAmbushData({ podcastDir: f.root, episode: 'ep86', selectionDate: '2027-01-01', closeDate: '2026-12-31' })
    assert.equal(latePinRes.ok, false)
    assert.match(latePinRes.message, /已被既有發行檔.*釘住.*已捨棄暫存檔/)
    assert.equal(fs.readFileSync(markerPath, 'utf8'), 'original-bytes')
    assert.equal(fs.readdirSync(parentAbs).some(n => n.startsWith('.building-2026-12-31-')), false)
  }

  // Minor 5: Correction tool blocks missing raw close or failed financials with exact file & folder guidance
  await withMockDateNow(Date.parse('2027-01-02T10:00:00+08:00'), async () => {
    const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v3', revealEpisode: 'ep85', revealAirDate: '2026-12-31' })
    const missedRef = writeFile(f.root, 'ep84/research-mainline-shadow-settlement.json', jsonBuf({
      contract_version: 'research-mainline-shadow-settlement-v1', strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
      episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, settled_at: '2026-12-26T00:05:00+08:00',
      issuance_ref: null, price_evidence_ref: null, status: 'MISSED_ISSUANCE', window: null, results: [],
      reason: '週五 23:59 前未發行', source_refs: [],
    }))
    const idx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
    idx.entries.push({ episode: 'ep84', cohort_kind: 'WEEKLY', sequence: 1, selection_date: '2026-12-25', issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 } })
    writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL)))
    writeSyntheticAmbushData(f.root, {
      prevCloseDate: '2026-12-18', lastCloseDate: '2026-12-24',
      weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      eventDate: '2026-12-29',
    })
    writeRound(f.root, 'ep84', 0, {
      review: buildReviewMd({ result: '空手', approved: '2026-12-25 17:30', cashReason: '無符合標的', picks: [], prevCloseLabel: '12/18 收盤', lastCloseLabel: '12/24 收盤' }),
      at: '2026-12-25T10:00:40.529187+00:00',
    })
    const rulingPath = path.join(f.root, 'ruling.json')
    fs.writeFileSync(rulingPath, jsonBuf({
      ruling: { date: '2026-12-25', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: 'm5', relay_evidence: 'm5' },
      issuance_produced_at: '2026-12-25T10:00:40.529187+00:00',
      issued_at_simulated: true,
    }))
    const dataDir = path.join(f.root, 'data/ambush-data/2026-12-24')
    const mPath = path.join(dataDir, '6-選股料-0-資料說明.json')
    const origManifest = JSON.parse(fs.readFileSync(mPath, 'utf8'))

    // Missing raw close file
    fs.writeFileSync(mPath, jsonBuf({ ...origManifest, sources: [{ '欄位': '上市收盤 2026-12-24', '狀態': 'ok', '原始檔': 'mi-2026-12-24.json', sha256: 'a'.repeat(64) }] }))
    const args = ['--episode', 'ep84', '--status', 'CLOSED_CASH', '--from-round', 'r0', '--ambush-data', dataDir, '--ruling-file', rulingPath, '--dry-run']
    await assert.rejects(() => recordMainlineCorrectionAsync(args, f.root), /\.raw-run\/mi-2026-12-24\.json.*data\/ambush-data\/2026-12-24\//)

    // Failed financials (no downgrade in correction tool)
    fs.writeFileSync(mPath, jsonBuf({ ...origManifest, sources: [{ '欄位': '上市季損益 2026Q3', '狀態': 'failed', '原因': 'timeout' }] }))
    await assert.rejects(() => recordMainlineCorrectionAsync(args, f.root), /不降級.*上市季損益 2026Q3.*6-選股料-3-財報\.csv.*data\/ambush-data\/2026-12-24\//)
  })

  // Review 4 N2: CLI --issue and --scheduled reject --now; --verify --now still allowed
  {
    const f = makeTempPodcast(t)
    writeFakePythonTools(f.root)
    writeRound(f.root, 'ep86', 0)
    await assert.rejects(
      () => writerPicksMain(['--issue', '--episode', 'ep86', '--now', '2027-01-01T21:10:00+08:00'], { podcastDir: f.root, priorYearCalendar: f.priorCal }),
      /入帳時間只能用當下，不能指定/,
    )
    await assert.rejects(
      () => writerPicksMain(['--scheduled', '--now', '2027-01-01T21:10:00+08:00'], { podcastDir: f.root, priorYearCalendar: f.priorCal }),
      /入帳時間只能用當下，不能指定/,
    )
    const okVerify = await writerPicksMain(['--verify', '--episode', 'ep86', '--now', '2027-01-01T18:30:00+08:00'], {
      podcastDir: f.root, priorYearCalendar: f.priorCal, notify: makeFakeNotify().notify,
    })
    assert.equal(okVerify.code, 0)
    assert.equal(okVerify.result.status, 'VERIFIED_OK')
  }

  // Review 4 N3: Clean stale .replacing-<closeDate>-* (>1h) only when live folder exists & passes manifest
  {
    const f = makeTempPodcast(t)
    writeSyntheticAmbushData(f.root)
    const parentAbs = path.join(f.root, 'data/ambush-data')
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000)
    const staleSame = path.join(parentAbs, '.replacing-2026-12-31-99999-1000')
    const freshSame = path.join(parentAbs, '.replacing-2026-12-31-88888-2000')
    const staleOther = path.join(parentAbs, '.replacing-2026-12-24-77777-1000')
    for (const d of [staleSame, freshSame, staleOther]) fs.mkdirSync(d, { recursive: true })
    fs.utimesSync(staleSame, twoHoursAgo, twoHoursAgo)
    fs.utimesSync(staleOther, twoHoursAgo, twoHoursAgo)
    const reused = ensureAmbushData({ podcastDir: f.root, episode: 'ep86', selectionDate: '2027-01-01', closeDate: '2026-12-31' })
    assert.equal(reused.ok, true)
    assert.equal(fs.existsSync(staleSame), false, 'stale .replacing-2026-12-31-* (>1h) must be removed when live dir passes')
    assert.equal(fs.existsSync(freshSame), true, 'fresh .replacing-2026-12-31-* (<1h) must be kept')
    assert.equal(fs.existsSync(staleOther), true, 'stale .replacing-* for another date must be kept')

    // Missing live dir + failed build -> do NOT clean stale .replacing-*
    fs.rmSync(path.join(parentAbs, '2026-12-31'), { recursive: true, force: true })
    const staleKept = path.join(parentAbs, '.replacing-2026-12-31-55555-1000')
    fs.mkdirSync(staleKept, { recursive: true })
    fs.utimesSync(staleKept, twoHoursAgo, twoHoursAgo)
    writeFile(f.root, DEFAULT_AMBUSH_DATA_BUILDER_REL, 'process.exit(1)\n')
    const failed = ensureAmbushData({ podcastDir: f.root, episode: 'ep86', selectionDate: '2027-01-01', closeDate: '2026-12-31' })
    assert.equal(failed.ok, false)
    assert.equal(fs.existsSync(staleKept), true, 'stale .replacing-* must NOT be removed when live dir is missing/failed')
  }
})

// ---------------------------------------------------------------------------
// 17. JP-92 / JP-114: Real build-ambush-data.mjs + real cross-year holiday fixture
// ---------------------------------------------------------------------------
test('17. JP-92/JP-114 真 build-ambush-data.mjs 搭配兩年合一休市表，不卡休市表而停在抓收盤連線（並鎖住不叫舊 .py）', async t => {
  assert.equal(DEFAULT_AMBUSH_DATA_BUILDER_REL, 'tools/build-ambush-data.mjs')
  const driverSrc = fs.readFileSync(path.join(REPO_PODCAST, 'tools/lib/research-mainline-writer-picks.mjs'), 'utf8')
  assert.doesNotMatch(driverSrc, /tools\/build-ambush-data\.py/u)

  const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v4', revealEpisode: 'ep85', revealAirDate: '2027-01-01' })
  // Trap legacy Python script: ensureAmbushData MUST ignore it and run build-ambush-data.mjs.
  writeFile(f.root, 'tools/build-ambush-data.py', 'import sys\nsys.stderr.write("LEGACY_PY_SHOULD_NOT_RUN\\n")\nsys.exit(99)\n')
  const stageFiles = [
    DEFAULT_AMBUSH_DATA_BUILDER_REL,
    'tools/lib/shared-rules.mjs',
    'tools/lib/shared-rules.json',
    'tools/lib/calendar-date.mjs',
    'tools/lib/sha256.mjs',
    'tools/lib/market-fetch.mjs',
    'tools/lib/official-vm-transport.mjs',
    'tools/lib/postclose-step-result.mjs',
    'tools/lib/strict-number.mjs',
    'tools/lib/research-mainline-strategy.mjs',
    ...fs.readdirSync(path.join(REPO_PODCAST, 'tools/lib/ambush-data')).map(n => `tools/lib/ambush-data/${n}`),
  ]
  for (const rel of stageFiles) {
    writeFile(f.root, rel, fs.readFileSync(path.join(REPO_PODCAST, rel)))
  }
  const realYearsBytes = fs.readFileSync(path.join(REPO_PODCAST, 'tools/fixtures/twse-holiday-schedule/years-2026-2027.json'))
  const calRef = writeFile(f.root, 'ep84/research-mainline-trading-calendar-2026-12-25.json', realYearsBytes)
  const { ensureAmbushData } = await import('./lib/research-mainline-writer-picks.mjs')

  const started = performance.now()
  const res = ensureAmbushData({
    podcastDir: f.root,
    episode: 'ep84',
    selectionDate: '2026-12-25',
    closeDate: '2026-12-24',
    calendarAbs: path.join(f.root, calRef.path),
    env: {
      ...process.env,
      http_proxy: 'http://127.0.0.1:9',
      https_proxy: 'http://127.0.0.1:9',
      HTTP_PROXY: 'http://127.0.0.1:9',
      HTTPS_PROXY: 'http://127.0.0.1:9',
      no_proxy: '',
      NO_PROXY: '',
    },
  })
  const elapsedMs = performance.now() - started
  t.diagnostic(`ensureAmbushData real build-ambush-data.mjs elapsed: ${Math.round(elapsedMs)}ms`)

  assert.equal(res.ok, false)
  assert.equal(res.status, 'DATA_UNAVAILABLE')
  assert.equal(res.code, 'DATA_UNAVAILABLE')
  assert.match(res.message, /build-ambush-data 失敗.*exit=2.*STOPPED:/u)
  assert.doesNotMatch(res.message, /LEGACY_PY_SHOULD_NOT_RUN/u)
  assert.doesNotMatch(res.message, /休市表|不認得|JSON 格式|不得外推/u)
  assert.match(res.message, /fetch failed|ECONNREFUSED|EPERM|Connection refused|Operation not permitted|Tunnel connection failed|Cannot connect|Errno/iu)
  assert.ok(elapsedMs < 20_000, `expected < 20s, took ${Math.round(elapsedMs)}ms`)
})

// ---------------------------------------------------------------------------
// 18. JP-101: Issued drive-feed ambush data verification & source attribution
// ---------------------------------------------------------------------------
function snapshotTreeHashes(rootDir) {
  const entries = []
  const walk = (absDir) => {
    if (!fs.existsSync(absDir)) return
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(absDir, entry.name)
      const rel = path.relative(rootDir, full).split(path.sep).join('/')
      if (entry.isDirectory()) {
        entries.push({ path: `${rel}/`, type: 'dir' })
        walk(full)
      } else if (entry.isFile()) {
        const raw = fs.readFileSync(full)
        entries.push({ path: rel, type: 'file', bytes: raw.length, sha256: sha(raw) })
      }
    }
  }
  walk(rootDir)
  return entries
}

function writeIssuedAmbushRun(runsDir, dirName, {
  prevCloseDate = '2026-12-31',
  lastCloseDate = '2027-01-08',
  weekDays = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
  windowDays = ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15'],
  generatedAt = '2027-01-08T15:52:00+08:00',
  eventDate = '2027-01-12',
  close9999 = '99',
  pct9999 = '-1.00%',
  receipts = { 'drive-api-upload': { status: 'DONE' } },
  includeRawClose = true,
  rawCloseName = `mi-${lastCloseDate}.json`,
  rawCloseBytes = Buffer.from(`{"stat":"OK","date":"${lastCloseDate}","tag":"${dirName}"}`),
  rawCloseExpectedSha = null,
  extraSources = [],
  writeUploadFiles = true,
} = {}) {
  const dirAbs = path.join(runsDir, dirName)
  fs.mkdirSync(dirAbs, { recursive: true })
  const bom = '\uFEFF'
  const marketCsv = [
    `代號,名稱,市場,產業,${prevCloseDate}收盤,${lastCloseDate}收盤,這週漲跌%,屬於,外資買賣超(張),投信買賣超(張),自營商買賣超(張),三大法人合計(張),外資每日(張),投信每日(張),備註`,
    `9999,測試甲九,上市,測試業,100,${close9999},${pct9999},安靜,10,5,0,15,1 2 3 4,1 1 1 2,`,
    '9998,測試乙八,上櫃,測試業,200,193,-3.50%,反轉,-5,0,0,-5,-1 -2 -1 -1,0 0 0 0,',
  ].join('\n') + '\n'
  const eventsCsv = [
    '日期,代號,名稱,市場,事件,時間,內容,出處,這週漲跌%,屬於',
    `${eventDate},9999,測試甲九,上市,法說會,14:00,假測試法說,https://example.com/mops/9999,${pct9999},安靜`,
  ].join('\n') + '\n'
  const finCsv = [
    '代號,名稱,市場,2026年11月營收(千元),2025年11月營收(千元),11月營收年增%,2026第三季營收(千元),2026第三季毛利率%,2026第三季營益率%,2025第三季營收(千元),2025第三季毛利率%,2025第三季營益率%,第三季營收年增%',
    '9999,測試甲九,上市,1100,1000,10,3300,30,15,3000,28,12,10',
    '9998,測試乙八,上櫃,2200,2000,10,6600,25,10,6000,24,9,10',
  ].join('\n') + '\n'
  const newsCsv = '發言日,代號,名稱,市場,主旨,符合條款,事實發生日,說明（前 300 字）,出處\n'
  const fileMap = {
    market: ['6-選股料-1-全市場.csv', bom + marketCsv, 2],
    events: ['6-選股料-2-下週事件.csv', bom + eventsCsv, 1],
    financials: ['6-選股料-3-財報.csv', bom + finCsv, 2],
    news: ['6-選股料-4-重大公告.csv', bom + newsCsv, 0],
  }
  const filesMeta = {}
  for (const [key, [name, text, rows]] of Object.entries(fileMap)) {
    const raw = Buffer.from(text, 'utf8')
    fs.writeFileSync(path.join(dirAbs, name), raw)
    filesMeta[key] = { name, sha256: sha(raw), rows }
  }
  fs.writeFileSync(path.join(dirAbs, '6-選股料-0-先看說明.md'), `# Synthetic issued data ${dirName}\n`)
  const rawSha = rawCloseExpectedSha ?? sha(rawCloseBytes)
  if (includeRawClose) {
    fs.mkdirSync(path.join(dirAbs, '.raw-run'), { recursive: true })
    fs.writeFileSync(path.join(dirAbs, '.raw-run', rawCloseName), rawCloseBytes)
  }
  const manifest = {
    schema: 'ambush-data/v1',
    prev_close_date: prevCloseDate,
    last_close_date: lastCloseDate,
    week_days: weekDays,
    window_days: windowDays,
    generated_at: generatedAt,
    files: filesMeta,
    sources: [
      { '欄位': `上市收盤 ${lastCloseDate}`, '狀態': 'ok', '原始檔': rawCloseName, sha256: rawSha },
      ...extraSources,
    ],
  }
  const manifestBuf = jsonBuf(manifest)
  fs.writeFileSync(path.join(dirAbs, '6-選股料-0-資料說明.json'), manifestBuf)
  if (writeUploadFiles && receipts) {
    for (const [sub, payload] of Object.entries(receipts)) {
      const uDir = path.join(dirAbs, sub)
      fs.mkdirSync(uDir, { recursive: true })
      if (payload !== null) {
        fs.writeFileSync(path.join(uDir, 'upload-receipt.json'), jsonBuf(payload))
      }
    }
  }
  return { dirAbs, manifest, manifestSha: sha(manifestBuf), manifestSha12: sha(manifestBuf).slice(0, 12), rawCloseBytes, rawSha }
}

function buildEp88Review({
  eventDate = '2027-01-12',
  prevCloseLabel = '12/31 收盤',
  lastCloseLabel = '1/8 收盤',
  lastClose = '99',
  pct = '-1.00%',
  approved = '2027-01-08 17:30',
  currFin = '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%',
  prevFin = '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%',
} = {}) {
  return buildReviewMd({
    approved,
    prevCloseLabel,
    lastCloseLabel,
    poolRows: [
      `| 9999 | 測試甲九 | 上市 | 下週有法說或公告 | 是 | ${pct} | 假測試理由一 |`,
      '| 9998 | 測試乙八 | 上櫃 | 同一條供應鏈 | 是 | -3.50% | 假測試理由二 |',
    ],
    picks: [{
      code: '9999', name: '測試甲九', market: '上市',
      prevClose: '100', lastClose, pct, lane: '安靜',
      reason: '假入選理由',
      currFin,
      prevFin,
      catalyst: '法說會', catalystDate: eventDate, catalystUrl: 'https://example.com/mops/9999',
      peer: '優於 9998 測試乙八', invalidation: '跌破季線',
    }],
  })
}

test('18. JP-101 選股核對優先採用發給寫稿端的那份料（第一版／補抓版／晚上版／重跑／收據／唯讀）', async t => {
  const realToolBytes = fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_CHECKER_REL))
  const mkEp88 = () => {
    const f = makeTempPodcast(t, { episode: 'ep88', airDate: '2027-01-08', revealEpisode: 'ep89', revealAirDate: '2027-01-15' })
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, realToolBytes)
    const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp101-runs-'))
    t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }))
    return { ...f, runsDir, env: { ...process.env, PODCAST_DRIVE_FEED_RUNS: runsDir } }
  }

  // (1) Draft matches feed-1, feed-2 changed event date -> PASS using 第一版 (15:52), runs dir untouched byte-for-byte
  {
    const f = mkEp88()
    const v1 = writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:52:00+08:00', eventDate: '2027-01-12',
    })
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-2', {
      generatedAt: '2027-01-08T18:51:00+08:00', eventDate: '2027-01-15',
    })
    writeRound(f.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const beforeRuns = snapshotTreeHashes(f.runsDir)
    const { sent, notify } = makeFakeNotify()
    const v = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-08T18:30:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify,
    })
    assert.equal(v.status, 'VERIFIED_OK', JSON.stringify(v.errors))
    assert.equal(sent.length, 0, JSON.stringify(sent))
    assert.match(v.data_source?.label ?? '', new RegExp(`第一版（15:52）.*${v1.manifestSha12}`))
    const report = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep88.md`), 'utf8')
    assert.match(report, /第一版（15:52）/)
    assert.match(report, new RegExp(v1.manifestSha12))

    const issued = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-08T21:10:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify,
    })
    assert.equal(issued.status, 'ISSUED', JSON.stringify(issued.errors ?? issued.message))
    assert.equal(checkResearchMainlineStrategyState(f.root, 'ep88').active_policy_version, 'research-mainline-shadow-v4')
    const issObj = JSON.parse(fs.readFileSync(path.join(f.root, 'ep88/research-mainline-shadow-issuance.json'), 'utf8'))
    assert.ok(issObj.source_refs.every(r => !r.path.includes('drive-api-upload')))
    assert.equal(fs.existsSync(path.join(f.root, 'data/ambush-data/2027-01-08/drive-api-upload')), false)
    assert.deepEqual(snapshotTreeHashes(f.runsDir), beforeRuns, 'drive-feed runs dir must remain untouched byte-for-byte')
  }

  // (2) Refetch missing .raw-run/ supplemented from feed-1; bad feed-1 SHA skips refetch and falls back to older valid run
  {
    const f = mkEp88()
    const sharedRaw = Buffer.from('{"stat":"OK","date":"2027-01-08","source":"v1-real"}')
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:50:00+08:00', eventDate: '2027-01-12', rawCloseBytes: sharedRaw,
    })
    const refetch = writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1-refetch', {
      generatedAt: '2027-01-08T16:21:00+08:00', eventDate: '2027-01-12',
      includeRawClose: false, rawCloseExpectedSha: sha(sharedRaw),
    })
    writeRound(f.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const beforeRuns = snapshotTreeHashes(f.runsDir)
    const { notify } = makeFakeNotify()
    const v = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', episode: 'ep88', now: new Date('2027-01-08T18:30:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify,
    })
    assert.equal(v.status, 'VERIFIED_OK', JSON.stringify(v.errors))
    assert.match(v.data_source?.label ?? '', new RegExp(`補抓版（16:21）.*${refetch.manifestSha12}`))
    const { verifyAmbushDataManifest } = await import('./lib/research-mainline-writer-picks.mjs')
    const installedCheck = verifyAmbushDataManifest(path.join(f.root, 'data/ambush-data/2027-01-08'), 'data/ambush-data/2027-01-08')
    assert.equal(installedCheck.ok, true, installedCheck.reason)
    assert.equal(installedCheck.manifest_sha256, refetch.manifestSha)
    assert.deepEqual(fs.readFileSync(path.join(f.root, 'data/ambush-data/2027-01-08/.raw-run/mi-2027-01-08.json')), sharedRaw)
    assert.deepEqual(snapshotTreeHashes(f.runsDir), beforeRuns)

    // Corrupt feed-1 raw SHA (while an earlier timestamped feed-1 rerun still has a valid raw matching its own manifest)
    const fBad = mkEp88()
    const oldValid = writeIssuedAmbushRun(fBad.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:48:00+08:00', eventDate: '2027-01-12',
      rawCloseBytes: Buffer.from('{"stat":"OK","ver":"old-valid"}'),
    })
    const parentBad = writeIssuedAmbushRun(fBad.runsDir, '2027-01-08-ambush-feed-1-20270108T075500000000Z', {
      generatedAt: '2027-01-08T15:55:00+08:00', eventDate: '2027-01-12',
      rawCloseBytes: Buffer.from('{"stat":"OK","ver":"tampered"}'),
      rawCloseExpectedSha: sha(Buffer.from('{"stat":"OK","ver":"original"}')),
    })
    writeIssuedAmbushRun(fBad.runsDir, '2027-01-08-ambush-feed-1-20270108T075500000000Z-refetch', {
      generatedAt: '2027-01-08T16:23:00+08:00', eventDate: '2027-01-12',
      includeRawClose: false,
      rawCloseExpectedSha: sha(Buffer.from('{"stat":"OK","ver":"original"}')),
    })
    void parentBad
    writeRound(fBad.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const vFallback = await runWriterPicks({
      podcastDir: fBad.root, mode: 'verify', episode: 'ep88', now: new Date('2027-01-08T18:30:00+08:00'),
      priorYearCalendar: fBad.priorCal, env: fBad.env, notify,
    })
    assert.equal(vFallback.status, 'VERIFIED_OK', JSON.stringify(vFallback.errors))
    assert.match(vFallback.data_source?.label ?? '', new RegExp(`第一版（15:48）.*${oldValid.manifestSha12}`))
  }

  // (3) Price really wrong -> fails all 3 versions, reports newest error + 跟發出去的 3 份都對過
  {
    const f = mkEp88()
    const sharedRaw = Buffer.from('{"stat":"OK","date":"2027-01-08","source":"v1"}')
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:50:00+08:00', eventDate: '2027-01-12', rawCloseBytes: sharedRaw,
    })
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1-refetch', {
      generatedAt: '2027-01-08T16:21:00+08:00', eventDate: '2027-01-12',
      includeRawClose: false, rawCloseExpectedSha: sha(sharedRaw),
    })
    const v2 = writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-2', {
      generatedAt: '2027-01-08T18:51:00+08:00', eventDate: '2027-01-14', close9999: '98', pct9999: '-2.00%',
    })
    writeRound(f.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-14', lastClose: '97', pct: '-3.00%' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', episode: 'ep88', now: new Date('2027-01-08T19:00:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify,
    })
    assert.equal(res.status, 'VERIFY_FAILED')
    assert.ok(res.errors.some(e => e.code === 'PRICE'))
    const errText = JSON.stringify(res.errors)
    assert.match(errText, /98/, 'must report error from newest (feed-2) where close=98')
    assert.match(res.data_source?.label ?? '', new RegExp(`晚上版（18:51）.*${v2.manifestSha12}.*跟發出去的 3 份都對過`))
    const report = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep88.md`), 'utf8')
    assert.match(report, /晚上版（18:51）/)
    assert.match(report, new RegExp(v2.manifestSha12))
    assert.match(report, /跟發出去的 3 份都對過/)
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /晚上版（18:51）/)
    assert.match(sent[0].body, /跟發出去的 3 份都對過/)
  }

  // (4) Upload receipts: STOPPED and missing skipped (all share matching eventDate); retry DONE & timestamped retry DONE accepted
  {
    const f = mkEp88()
    const sharedRaw = Buffer.from('{"stat":"OK","date":"2027-01-08"}')
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:50:00+08:00', eventDate: '2027-01-12', rawCloseBytes: sharedRaw,
      receipts: { 'drive-api-upload': { status: 'STOPPED' } },
    })
    const retryOk = writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1-refetch', {
      generatedAt: '2027-01-08T16:22:00+08:00', eventDate: '2027-01-12',
      includeRawClose: false, rawCloseExpectedSha: sha(sharedRaw),
      receipts: {
        'drive-api-upload': { status: 'STOPPED' },
        'drive-api-upload-retry': { status: 'DONE' },
      },
    })
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-2', {
      generatedAt: '2027-01-08T18:50:00+08:00', eventDate: '2027-01-12',
      receipts: { 'drive-api-upload': { status: 'STOPPED' } },
    })
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-2-20270108T110000123456Z', {
      generatedAt: '2027-01-08T19:00:00+08:00', eventDate: '2027-01-12',
      writeUploadFiles: false,
    })
    writeRound(f.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const res = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', episode: 'ep88', now: new Date('2027-01-08T19:05:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify: makeFakeNotify().notify,
    })
    assert.equal(res.status, 'VERIFIED_OK', JSON.stringify(res.errors))
    assert.match(res.data_source?.label ?? '', new RegExp(`補抓版（16:22）.*${retryOk.manifestSha12}`))

    // Timestamped retry DONE receipt is also accepted
    const tsRetryOk = writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-2-20270108T111000123456Z', {
      generatedAt: '2027-01-08T19:10:00+08:00', eventDate: '2027-01-12',
      receipts: {
        'drive-api-upload': { status: 'STOPPED' },
        'drive-api-upload-20270108T111000123456Z-retry': { status: 'DONE' },
      },
    })
    const resTs = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', episode: 'ep88', now: new Date('2027-01-08T19:12:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify: makeFakeNotify().notify,
    })
    assert.equal(resTs.status, 'VERIFIED_OK', JSON.stringify(resTs.errors))
    assert.match(resTs.data_source?.label ?? '', new RegExp(`晚上版（19:10）.*${tsRetryOk.manifestSha12}`))
  }

  // (5) Other date / wrong last_close_date ignored; timestamped rerun names recognized
  {
    const f = mkEp88()
    writeIssuedAmbushRun(f.runsDir, '2027-01-01-ambush-feed-2', {
      generatedAt: '2027-01-01T18:50:00+08:00', lastCloseDate: '2026-12-31', eventDate: '2027-01-15',
    })
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-2', {
      generatedAt: '2027-01-08T18:55:00+08:00', lastCloseDate: '2027-01-07', eventDate: '2027-01-15',
    })
    const rerunRaw = Buffer.from('{"stat":"OK","tag":"rerun-v1"}')
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1-20270108T075500123456Z', {
      generatedAt: '2027-01-08T15:55:00+08:00', eventDate: '2027-01-12', rawCloseBytes: rerunRaw,
    })
    const refetchRerun = writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1-20270108T075500123456Z-refetch-20270108T082500654321Z', {
      generatedAt: '2027-01-08T16:25:00+08:00', eventDate: '2027-01-12',
      includeRawClose: false, rawCloseExpectedSha: sha(rerunRaw),
    })
    const v2Rerun = writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-2-20270108T110500123456Z', {
      generatedAt: '2027-01-08T19:05:00+08:00', eventDate: '2027-01-13',
    })
    writeRound(f.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-13' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const r2 = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', episode: 'ep88', now: new Date('2027-01-08T19:10:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify: makeFakeNotify().notify,
    })
    assert.equal(r2.status, 'VERIFIED_OK', JSON.stringify(r2.errors))
    assert.match(r2.data_source?.label ?? '', new RegExp(`晚上版（19:05）.*${v2Rerun.manifestSha12}`))

    writeRound(f.root, 'ep88', 1, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:10:00.000000+00:00',
    })
    const rRef = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', episode: 'ep88', now: new Date('2027-01-08T19:15:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify: makeFakeNotify().notify,
    })
    assert.equal(rRef.status, 'VERIFIED_OK', JSON.stringify(rRef.errors))
    assert.match(rRef.data_source?.label ?? '', new RegExp(`補抓版（16:25）.*${refetchRerun.manifestSha12}`))
  }

  // (6) Market-closed Friday (2027-01-01, closeDate 2026-12-31)
  {
    const f = makeTempPodcast(t, { episode: 'ep86', airDate: '2027-01-01', revealEpisode: 'ep87', revealAirDate: '2027-01-08' })
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, realToolBytes)
    const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp101-closed-'))
    t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }))
    const closedRun = writeIssuedAmbushRun(runsDir, '2027-01-01-ambush-feed-1', {
      prevCloseDate: '2026-12-24',
      lastCloseDate: '2026-12-31',
      weekDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      windowDays: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
      generatedAt: '2027-01-01T15:54:00+08:00',
      eventDate: '2027-01-06',
    })
    writeRound(f.root, 'ep86', 0, {
      review: buildEp88Review({
        eventDate: '2027-01-06', prevCloseLabel: '12/24 收盤', lastCloseLabel: '12/31 收盤', approved: '2027-01-01 17:30',
      }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-01T09:00:00.000000+00:00',
    })
    const res = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T21:10:00+08:00'),
      priorYearCalendar: f.priorCal, env: { ...process.env, PODCAST_DRIVE_FEED_RUNS: runsDir }, notify: makeFakeNotify().notify,
    })
    assert.equal(res.status, 'ISSUED', JSON.stringify(res.errors ?? res.message))
    assert.match(res.data_source?.label ?? '', new RegExp(`第一版（15:54）.*${closedRun.manifestSha12}`))
  }

  // (7) No delivered runs -> self-build fallback unchanged; default runs path respects HOME
  {
    const f = mkEp88()
    const counterFile = path.join(f.root, 'self-build-count.txt')
    writeFakePythonTools(f.root, { counterFile })
    const builderPath = path.join(f.root, DEFAULT_AMBUSH_DATA_BUILDER_REL)
    fs.writeFileSync(builderPath, fs.readFileSync(builderPath, 'utf8').replace("airDate === '2027-01-01' ? '2026-12-31' : airDate", "'2027-01-08'"))
    const checkerPath = path.join(f.root, DEFAULT_AMBUSH_CHECKER_REL)
    fs.writeFileSync(checkerPath, fs.readFileSync(checkerPath, 'utf8').replace("'2027-01-06'", "'2027-01-12'"))
    writeRound(f.root, 'ep88', 0)
    const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'jp101-home-'))
    t.after(() => fs.rmSync(fakeHome, { recursive: true, force: true }))
    const noVarEnv = { ...process.env, HOME: fakeHome }
    delete noVarEnv.PODCAST_DRIVE_FEED_RUNS
    const res = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', episode: 'ep88', now: new Date('2027-01-08T18:30:00+08:00'),
      priorYearCalendar: f.priorCal, env: noVarEnv, notify: makeFakeNotify().notify,
    })
    assert.equal(res.status, 'VERIFIED_OK', JSON.stringify(res.errors))
    assert.equal(Number(fs.readFileSync(counterFile, 'utf8')), 1)
    assert.match(res.data_source?.label ?? '', /正式機自己重產的，說明檔 [0-9a-f]{12}/)
    const report = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep88.md`), 'utf8')
    assert.match(report, /正式機自己重產的/)

    // Default HOME/.local/state/jcv-podcast/drive-feed/runs path is read when PODCAST_DRIVE_FEED_RUNS is unset
    const defaultRuns = path.join(fakeHome, '.local/state/jcv-podcast/drive-feed/runs')
    const fHome = mkEp88()
    const defRun = writeIssuedAmbushRun(defaultRuns, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:53:00+08:00', eventDate: '2027-01-12',
    })
    writeRound(fHome.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const resHome = await runWriterPicks({
      podcastDir: fHome.root, mode: 'verify', episode: 'ep88', now: new Date('2027-01-08T18:30:00+08:00'),
      priorYearCalendar: fHome.priorCal, env: noVarEnv, notify: makeFakeNotify().notify,
    })
    assert.equal(resHome.status, 'VERIFIED_OK', JSON.stringify(resHome.errors))
    assert.match(resHome.data_source?.label ?? '', new RegExp(`第一版（15:53）.*${defRun.manifestSha12}`))
  }

  // (8) 18:30 uses refetch, 21:10 upgrades to feed-2 before issuance; after issuance pinned date is never replaced
  {
    const f = mkEp88()
    const sharedRaw = Buffer.from('{"stat":"OK","date":"2027-01-08","v":"r"}')
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:50:00+08:00', eventDate: '2027-01-12', rawCloseBytes: sharedRaw,
    })
    const refetch = writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1-refetch', {
      generatedAt: '2027-01-08T16:20:00+08:00', eventDate: '2027-01-12',
      includeRawClose: false, rawCloseExpectedSha: sha(sharedRaw),
    })
    writeRound(f.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const v18 = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-08T18:30:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify: makeFakeNotify().notify,
    })
    assert.equal(v18.status, 'VERIFIED_OK')
    assert.match(v18.data_source?.label ?? '', new RegExp(`補抓版（16:20）.*${refetch.manifestSha12}`))

    const v2 = writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-2', {
      generatedAt: '2027-01-08T18:50:00+08:00', eventDate: '2027-01-12',
      rawCloseBytes: Buffer.from('{"stat":"OK","date":"2027-01-08","v":"2"}'),
    })
    const i21 = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-08T21:10:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify: makeFakeNotify().notify,
    })
    assert.equal(i21.status, 'ISSUED', JSON.stringify(i21.errors ?? i21.message))
    assert.match(i21.data_source?.label ?? '', new RegExp(`晚上版（18:50）.*${v2.manifestSha12}`))
    const dataManifestPath = path.join(f.root, 'data/ambush-data/2027-01-08/6-選股料-0-資料說明.json')
    const pinnedBytes = fs.readFileSync(dataManifestPath)
    assert.equal(sha(pinnedBytes), v2.manifestSha)

    // Newer feed-2 rerun arrives after issuance -> must NOT replace pinned data, and attribution must stay 晚上版 (18:50)
    writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-2-20270108T133000000000Z', {
      generatedAt: '2027-01-08T21:30:00+08:00', eventDate: '2027-01-12',
      rawCloseBytes: Buffer.from('{"stat":"OK","date":"2027-01-08","v":"late"}'),
    })
    const after = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-08T21:35:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify: makeFakeNotify().notify,
    })
    assert.equal(after.status, 'ALREADY_ISSUED')
    assert.match(after.data_source?.label ?? '', new RegExp(`晚上版（18:50）.*${v2.manifestSha12}`))
    assert.match(fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep88.md`), 'utf8'), new RegExp(`晚上版（18:50）.*${v2.manifestSha12}`))
    const { verifyWriterPicks } = await import('./lib/research-mainline-writer-picks.mjs')
    const direct = await verifyWriterPicks({
      podcastDir: f.root, episode: 'ep88', now: new Date('2027-01-08T21:35:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env,
    })
    assert.equal(direct.ok, true, JSON.stringify(direct.errors))
    assert.match(direct.data_source?.label ?? '', new RegExp(`晚上版（18:50）.*${v2.manifestSha12}`))
    assert.deepEqual(fs.readFileSync(dataManifestPath), pinnedBytes, 'pinned ambush-data must not be overwritten')

    // Post-issuance new round Telegram alert also retains data_source
    writeRound(f.root, 'ep88', 1, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T13:40:00.000000+00:00',
    })
    const nPost = makeFakeNotify()
    const afterNewRound = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-08T21:42:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify: nPost.notify,
    })
    assert.equal(afterNewRound.status, 'ALREADY_ISSUED')
    assert.equal(nPost.sent.length, 1)
    assert.match(nPost.sent[0].body, new RegExp(`晚上版（18:50）.*${v2.manifestSha12}`))
  }

  // (9) Existing degraded-financials rule still applies to delivered runs
  {
    const f = mkEp88()
    const degRun = writeIssuedAmbushRun(f.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:52:00+08:00', eventDate: '2027-01-12',
      extraSources: [{ '欄位': '上市季損益 2026Q3', '狀態': 'failed', '原因': 'MOPS timeout' }],
    })
    writeRound(f.root, 'ep88', 0, {
      review: buildEp88Review({
        eventDate: '2027-01-12', currFin: '缺件：官方季損益沒抓到', prevFin: '缺件：官方季損益沒抓到',
      }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const { sent, notify } = makeFakeNotify()
    const issued = await runWriterPicks({
      podcastDir: f.root, mode: 'issue', episode: 'ep88', now: new Date('2027-01-08T21:10:00+08:00'),
      priorYearCalendar: f.priorCal, env: f.env, notify,
    })
    assert.equal(issued.status, 'ISSUED', JSON.stringify(issued.errors ?? issued.message))
    assert.match(issued.data_source?.label ?? '', new RegExp(`第一版（15:52）.*${degRun.manifestSha12}`))
    const iss = JSON.parse(fs.readFileSync(path.join(f.root, 'ep88/research-mainline-shadow-issuance.json'), 'utf8'))
    assert.ok(iss.unverified_notes.includes('財報沒核對：官方來源沒抓到'))
    assert.ok(sent.some(a => a.body.includes('財報沒核對：官方來源沒抓到')))
  }

  // (10) Round 1 review regressions:
  //   - Blocker: degraded run must NEVER override a complete run's VERIFY_FAILED (both orderings)
  //   - Major: reusing cached data after runs dir disappears keeps original source attribution
  //   - Minor: replacing a complete version with a degraded version clears stale ambush-data-ready receipt
  {
    // Case A: complete feed-2 (fails IDENTITY 3,900 != 3,300) + degraded feed-1
    const fA = mkEp88()
    writeIssuedAmbushRun(fA.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:50:00+08:00', eventDate: '2027-01-12',
      extraSources: [{ '欄位': '上櫃季損益 2026Q3', '狀態': 'failed', '原因': 'MOPS timeout' }],
    })
    const v2A = writeIssuedAmbushRun(fA.runsDir, '2027-01-08-ambush-feed-2', {
      generatedAt: '2027-01-08T18:50:00+08:00', eventDate: '2027-01-12',
    })
    writeRound(fA.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12', currFin: '2026第三季：營收 3,900千元、毛利率 30%、營益率 15%' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const resA = await runWriterPicks({
      podcastDir: fA.root, mode: 'scheduled', now: new Date('2027-01-08T21:10:00+08:00'),
      priorYearCalendar: fA.priorCal, env: fA.env, notify: makeFakeNotify().notify,
    })
    assert.equal(resA.status, 'VERIFY_FAILED')
    assert.ok(resA.errors.some(e => e.code === 'IDENTITY'))
    assert.match(resA.data_source?.label ?? '', new RegExp(`晚上版（18:50）.*${v2A.manifestSha12}.*跟發出去的 2 份都對過`))
    assert.equal(fs.existsSync(path.join(fA.root, 'ep88/research-mainline-shadow-issuance.json')), false)

    // Case B: degraded feed-2 (would pass with unverified) + complete feed-1 (fails IDENTITY 3,900 != 3,300)
    const fB = mkEp88()
    const v1B = writeIssuedAmbushRun(fB.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:50:00+08:00', eventDate: '2027-01-12',
    })
    writeIssuedAmbushRun(fB.runsDir, '2027-01-08-ambush-feed-2', {
      generatedAt: '2027-01-08T18:50:00+08:00', eventDate: '2027-01-12',
      extraSources: [{ '欄位': '上櫃季損益 2026Q3', '狀態': 'failed', '原因': 'MOPS timeout' }],
    })
    writeRound(fB.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12', currFin: '2026第三季：營收 3,900千元、毛利率 30%、營益率 15%' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const resB = await runWriterPicks({
      podcastDir: fB.root, mode: 'scheduled', now: new Date('2027-01-08T21:10:00+08:00'),
      priorYearCalendar: fB.priorCal, env: fB.env, notify: makeFakeNotify().notify,
    })
    assert.equal(resB.status, 'VERIFY_FAILED')
    assert.ok(resB.errors.some(e => e.code === 'IDENTITY'))
    assert.match(resB.data_source?.label ?? '', new RegExp(`第一版（15:50）.*${v1B.manifestSha12}.*跟發出去的 2 份都對過`))
    assert.equal(fs.existsSync(path.join(fB.root, 'ep88/research-mainline-shadow-issuance.json')), false)

    // Case C: Reuse after runs dir disappears keeps original 第一版 attribution;
    //         replacing complete feed-1 with degraded feed-2 clears stale ambush-data-ready receipt.
    const fC = mkEp88()
    const v1C = writeIssuedAmbushRun(fC.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:52:00+08:00', eventDate: '2027-01-12',
    })
    writeRound(fC.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const v18C = await runWriterPicks({
      podcastDir: fC.root, mode: 'scheduled', now: new Date('2027-01-08T18:30:00+08:00'),
      priorYearCalendar: fC.priorCal, env: fC.env, notify: makeFakeNotify().notify,
    })
    assert.equal(v18C.status, 'VERIFIED_OK')
    const readyFile = path.join(fC.root, 'data/mainline-writer-picks/ep88/ambush-data-ready-2027-01-08.json')
    assert.equal(fs.existsSync(readyFile), true)

    // Point PODCAST_DRIVE_FEED_RUNS at empty dir -> reuses data/ambush-data/2027-01-08/ with original 第一版 label
    const emptyRuns = path.join(os.tmpdir(), `jp101-empty-c-${process.pid}`)
    const v20C = await runWriterPicks({
      podcastDir: fC.root, mode: 'scheduled', now: new Date('2027-01-08T20:10:00+08:00'),
      priorYearCalendar: fC.priorCal, env: { ...fC.env, PODCAST_DRIVE_FEED_RUNS: emptyRuns }, notify: makeFakeNotify().notify,
    })
    assert.equal(v20C.status, 'VERIFIED_OK')
    assert.match(v20C.data_source?.label ?? '', new RegExp(`第一版（15:52）.*${v1C.manifestSha12}`))

    // Replace with degraded feed-2 (and draft writing 缺件) -> readyFile must be removed!
    const fD = mkEp88()
    writeIssuedAmbushRun(fD.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:52:00+08:00', eventDate: '2027-01-12',
    })
    writeRound(fD.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12', currFin: '缺件：官方季損益沒抓到', prevFin: '缺件：官方季損益沒抓到' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    await runWriterPicks({
      podcastDir: fD.root, mode: 'scheduled', now: new Date('2027-01-08T18:30:00+08:00'),
      priorYearCalendar: fD.priorCal, env: fD.env, notify: makeFakeNotify().notify,
    })
    const readyFileD = path.join(fD.root, 'data/mainline-writer-picks/ep88/ambush-data-ready-2027-01-08.json')
    assert.equal(fs.existsSync(readyFileD), true)
    // Remove feed-1 from runs so degraded feed-2 is selected and replaces live dir
    fs.rmSync(path.join(fD.runsDir, '2027-01-08-ambush-feed-1'), { recursive: true, force: true })
    const degV2 = writeIssuedAmbushRun(fD.runsDir, '2027-01-08-ambush-feed-2', {
      generatedAt: '2027-01-08T18:50:00+08:00', eventDate: '2027-01-12',
      extraSources: [{ '欄位': '上市季損益 2026Q3', '狀態': 'failed', '原因': 'MOPS timeout' }],
    })
    const i21D = await runWriterPicks({
      podcastDir: fD.root, mode: 'scheduled', now: new Date('2027-01-08T21:10:00+08:00'),
      priorYearCalendar: fD.priorCal, env: fD.env, notify: makeFakeNotify().notify,
    })
    assert.equal(i21D.status, 'ISSUED', JSON.stringify(i21D.errors ?? i21D.message))
    assert.match(i21D.data_source?.label ?? '', new RegExp(`晚上版（18:50）.*${degV2.manifestSha12}`))
    assert.equal(fs.existsSync(readyFileD), false, 'stale ambush-data-ready receipt must be cleared when swapped to degraded version')

    // Round 2 Major: After degraded issuance, removing runs and calling verifyWriterPicks directly
    // must reuse the pinned degraded folder with its original 晚上版 label (not DATA_UNAVAILABLE).
    const { verifyWriterPicks } = await import('./lib/research-mainline-writer-picks.mjs')
    const directDeg = await verifyWriterPicks({
      podcastDir: fD.root, episode: 'ep88', now: new Date('2027-01-08T21:20:00+08:00'),
      priorYearCalendar: fD.priorCal, env: { ...fD.env, PODCAST_DRIVE_FEED_RUNS: emptyRuns },
    })
    assert.equal(directDeg.ok, true, JSON.stringify(directDeg.errors))
    assert.match(directDeg.data_source?.label ?? '', new RegExp(`晚上版（18:50）.*${degV2.manifestSha12}`))
    assert.ok(directDeg.unverified.includes('財報沒核對：官方來源沒抓到'))
  }

  // (11) Round 2 regressions:
  //   - Blocker: 3-version mix (newest degraded pass + middle complete pass w/ CATALYST unverified + oldest complete fail) keeps middle complete pass
  //   - Minor: pre-existing reused self-built cache without sidecar persists source so subsequent ALREADY_ISSUED keeps 正式機自己重產的
  {
    const f3 = mkEp88()
    writeIssuedAmbushRun(f3.runsDir, '2027-01-08-ambush-feed-1', {
      generatedAt: '2027-01-08T15:50:00+08:00', eventDate: '2027-01-12', close9999: '98', pct9999: '-2.00%',
    })
    const v2Complete = writeIssuedAmbushRun(f3.runsDir, '2027-01-08-ambush-feed-2', {
      generatedAt: '2027-01-08T18:50:00+08:00', eventDate: '2027-01-15',
    })
    writeIssuedAmbushRun(f3.runsDir, '2027-01-08-ambush-feed-2-20270108T110000000000Z', {
      generatedAt: '2027-01-08T19:00:00+08:00', eventDate: '2027-01-12',
      extraSources: [{ '欄位': '上市季損益 2026Q3', '狀態': 'failed', '原因': 'MOPS timeout' }],
    })
    writeRound(f3.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const res3 = await runWriterPicks({
      podcastDir: f3.root, mode: 'scheduled', now: new Date('2027-01-08T21:10:00+08:00'),
      priorYearCalendar: f3.priorCal, env: f3.env, notify: makeFakeNotify().notify,
    })
    assert.equal(res3.status, 'ISSUED', JSON.stringify(res3.errors ?? res3.message))
    assert.match(res3.data_source?.label ?? '', new RegExp(`晚上版（18:50）.*${v2Complete.manifestSha12}`))

    // Pre-existing self-built cache with NO sidecar -> first ISSUED writes sidecar -> ALREADY_ISSUED retains label
    const fPre = mkEp88()
    const preData = writeIssuedAmbushRun(fPre.root, 'data/ambush-data/2027-01-08', {
      generatedAt: '2027-01-08T18:00:00+08:00', eventDate: '2027-01-12', writeUploadFiles: false,
    })
    writeRound(fPre.root, 'ep88', 0, {
      review: buildEp88Review({ eventDate: '2027-01-12' }),
      script: '本週提到測試甲九與測試乙八。',
      at: '2027-01-08T09:00:00.000000+00:00',
    })
    const firstPre = await runWriterPicks({
      podcastDir: fPre.root, mode: 'scheduled', now: new Date('2027-01-08T21:10:00+08:00'),
      priorYearCalendar: fPre.priorCal, env: fPre.env, notify: makeFakeNotify().notify,
    })
    assert.equal(firstPre.status, 'ISSUED', JSON.stringify(firstPre.errors ?? firstPre.message))
    assert.match(firstPre.data_source?.label ?? '', new RegExp(`正式機自己重產的，說明檔 ${preData.manifestSha12}`))

    const rerunPre = await runWriterPicks({
      podcastDir: fPre.root, mode: 'scheduled', now: new Date('2027-01-08T21:15:00+08:00'),
      priorYearCalendar: fPre.priorCal, env: fPre.env, notify: makeFakeNotify().notify,
    })
    assert.equal(rerunPre.status, 'ALREADY_ISSUED')
    assert.match(rerunPre.data_source?.label ?? '', new RegExp(`正式機自己重產的，說明檔 ${preData.manifestSha12}`))
    assert.match(fs.readFileSync(path.join(fPre.root, `${AMBUSH_RESULTS_DIR_REL}/ep88.md`), 'utf8'), new RegExp(`正式機自己重產的，說明檔 ${preData.manifestSha12}`))
  }
})

// ---------------------------------------------------------------------------
// 19. JP-101: Card reminder object & legacy array formats
// ---------------------------------------------------------------------------
test('19. JP-101 圖卡提醒：物件格式、舊陣列格式、沒有那一格、代號漏一檔、空手', async t => {
  const { inspectReceivedCardsForRound } = await import('./lib/research-mainline-writer-picks.mjs')
  const writeRawCard = (root, ep, rev, obj) => {
    const dirRel = `data/drive-received/${ep}/cards/r${rev}`
    const f = writeFile(root, `${dirRel}/card-data.json`, jsonBuf(obj))
    writeFile(root, `${dirRel}/receipt.json`, jsonBuf({
      episode: ep, revision: rev, complete: true, at: '2027-01-08T10:00:00.000000+00:00',
      files: [{ name: 'card-data.json', sha256: f.sha256, bytes: f.bytes }],
    }))
  }

  // Object format without scriptRound (but with card's own `round: 9` != revision 0) -> no round warning, finds 9999
  {
    const f = makeTempPodcast(t, { episode: 'ep88', airDate: '2027-01-08', revealEpisode: 'ep89', revealAirDate: '2027-01-15' })
    writeRawCard(f.root, 'ep88', 0, {
      round: 9,
      series: {
        '下週族群風向': {
          cards: [
            { text: '封面：EP88' },
            { text: '下週觀察：\n偷偷埋伏：9999 測試甲九' },
          ],
        },
      },
    })
    const ok = inspectReceivedCardsForRound(f.root, 'ep88', 0, ['9999'])
    assert.equal(ok.present, true)
    assert.equal(ok.matchedRound, true)
    assert.equal(ok.reminder, null)
    assert.deepEqual(ok.ambushCodes, ['9999'])

    // Missing one selected code (9998)
    const miss = inspectReceivedCardsForRound(f.root, 'ep88', 0, ['9999', '9998'])
    assert.match(miss.reminder ?? '', /圖卡上沒看到入選的 9998/)
  }

  // Object format with no 偷偷埋伏 card
  {
    const f = makeTempPodcast(t, { episode: 'ep88', airDate: '2027-01-08', revealEpisode: 'ep89', revealAirDate: '2027-01-15' })
    writeRawCard(f.root, 'ep88', 0, {
      series: {
        '每週台股大小事': { cards: [{ text: '只有別的內容' }] },
      },
    })
    const noSlot = inspectReceivedCardsForRound(f.root, 'ep88', 0, ['9999'])
    assert.match(noSlot.reminder ?? '', /圖卡還沒有偷偷埋伏那一格/)
  }

  // Object format empty-hand (空手 / 沒挑 vs missing)
  {
    const f = makeTempPodcast(t, { episode: 'ep88', airDate: '2027-01-08', revealEpisode: 'ep89', revealAirDate: '2027-01-15' })
    writeRawCard(f.root, 'ep88', 0, {
      series: { '下週族群風向': { cards: [{ text: '偷偷埋伏：本週空手' }] } },
    })
    assert.equal(inspectReceivedCardsForRound(f.root, 'ep88', 0, []).reminder, null)

    writeRawCard(f.root, 'ep88', 1, {
      series: { '下週族群風向': { cards: [{ text: '偷偷埋伏：這週沒挑' }] } },
    })
    assert.equal(inspectReceivedCardsForRound(f.root, 'ep88', 0, []).reminder, null)

    writeRawCard(f.root, 'ep88', 2, {
      series: { '下週族群風向': { cards: [{ text: '偷偷埋伏：9999 測試甲九' }] } },
    })
    assert.match(inspectReceivedCardsForRound(f.root, 'ep88', 0, []).reminder ?? '', /空手|沒挑/)
  }

  // Legacy array format: matching scriptRound, mismatched scriptRound, missing pick
  {
    const f = makeTempPodcast(t, { episode: 'ep88', airDate: '2027-01-08', revealEpisode: 'ep89', revealAirDate: '2027-01-15' })
    writeCardData(f.root, 'ep88', 0, { scriptRound: 0, ambushCodes: ['9999'] })
    assert.equal(inspectReceivedCardsForRound(f.root, 'ep88', 0, ['9999']).reminder, null)
    assert.match(inspectReceivedCardsForRound(f.root, 'ep88', 0, ['9999', '9998']).reminder ?? '', /圖卡上沒看到入選的 9998/)

    writeCardData(f.root, 'ep88', 1, { scriptRound: 1, ambushCodes: ['9999'] })
    const wrongRound = inspectReceivedCardsForRound(f.root, 'ep88', 0, ['9999'])
    assert.equal(wrongRound.matchedRound, false)
    assert.match(wrongRound.reminder ?? '', /scriptRound=1 與本輪 r0 不同/)
  }
})

test('JP-124 B1-B17 & D6-D10：格式模式、分類去重、v1.0.2/v1.0.3 原模式逐 byte 相同、跨時段去重與已上架帳本檢查', async t => {
  const {
    classifyAmbushErrors,
    formatAmbushFormatAlert,
    formatAmbushResultMarkdown,
    formatWriterPicksAlert,
    inspectPublishedAmbushLedger,
    runAmbushFormatChecker,
  } = await import('./lib/research-mainline-writer-picks.mjs')
  const { sendOpsAlert } = await import('./send-ops-alert.mjs')
  const v102Path = path.join(REPO_PODCAST, 'app-tools/ambush-picks/ambush-picks-v1.0.2.py')
  const v103Path = path.join(REPO_PODCAST, 'app-tools/ambush-picks/ambush-picks-v1.0.3.py')
  const v103Bytes = fs.readFileSync(v103Path)

  // B1, B2, B3, B4, B5, B6, B7, B8, B9, B10, B11: format-only mode with ZERO ambush data directory
  {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, v103Bytes)
    const runFmt = reviewText => {
      const reviewAbs = path.join(f.root, 'tmp-review.md')
      fs.writeFileSync(reviewAbs, reviewText, 'utf8')
      return runAmbushFormatChecker({
        podcastDir: f.root,
        reviewAbs,
        prevCloseDate: '2026-12-24',
        lastCloseDate: '2026-12-31',
        windowDays: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
      })
    }

    // B1: no heading -> missing_section
    const b1 = runFmt('# 別的標題\n沒有那一段。\n')
    assert.equal(b1.classification.kind, 'missing_section')
    assert.match(formatAmbushFormatAlert({ episode: 'ep86', revision: 2, classification: b1.classification }).title, /沒交「偷偷埋伏」這一段/)

    // B2: heading only inside fenced code block -> missing_section
    const b2 = runFmt('```md\n## 偷偷埋伏\n- 結果：空手\n```\n')
    assert.equal(b2.classification.kind, 'missing_section')

    // B3: duplicate heading -> duplicate_section (NOT missing_section)
    const dupText = `${buildReviewMd({ result: '空手', cashReason: 'r', picks: [] })}\n${buildReviewMd({ result: '空手', cashReason: 'r', picks: [] })}`
    const b3 = runFmt(dupText)
    assert.equal(b3.classification.kind, 'duplicate_section')
    const b3Alert = formatAmbushFormatAlert({ episode: 'ep86', revision: 2, classification: b3.classification })
    assert.match(b3Alert.title, /有交，段落重複/)
    assert.doesNotMatch(b3Alert.title, /沒交/)
    assert.match(formatAmbushResultMarkdown({ episode: 'ep86', revision: 2, status: 'VERIFY_FAILED', errors: b3.errors }), /段落重複/)

    // B4: delete ONLY 本人說好 -> 有交，差 1 欄 (NOT 沒交這一段!)
    const noOwner = buildReviewMd({ result: '空手', cashReason: '本週空手', picks: [] }).replace(/^- 本人說好：.*\n/mu, '')
    const b4 = runFmt(noOwner)
    assert.equal(b4.classification.kind, 'field_issues')
    assert.equal(b4.classification.count, 1)
    assert.match(formatAmbushFormatAlert({ episode: 'ep86', revision: 2, classification: b4.classification }).title, /有交，差 1 欄/)
    const b4Md = formatAmbushResultMarkdown({ episode: 'ep86', revision: 2, status: 'VERIFY_FAILED', errors: b4.errors })
    assert.match(b4Md, /有交「偷偷埋伏」，差 1 欄/)
    assert.doesNotMatch(b4Md, /沒交「偷偷埋伏」這一段/)

    // B6: missing 候選池
    const b6 = runFmt('## 偷偷埋伏\n\n- 結果：空手\n- 誰選的：寫稿對話，claude-test\n- 本人說好：還沒\n- 空手原因：理由\n')
    assert.equal(b6.classification.kind, 'field_issues')
    assert.ok(b6.errors.some(e => e.field.includes('候選池')))

    // B7: bad approval timestamp
    const b7 = runFmt(buildReviewMd({ result: '空手', cashReason: '理由', picks: [], approved: '昨天' }))
    assert.equal(b7.classification.kind, 'field_issues')
    assert.ok(b7.errors.some(e => e.field === '本人說好'))

    // B8: picker channel without model name caught early at receive time
    const b8 = runFmt(buildReviewMd({ result: '空手', cashReason: '理由', picks: [], who: '寫稿對話' }))
    assert.equal(b8.classification.kind, 'field_issues')
    assert.ok(b8.errors.some(e => e.field === '誰選的'))

    // B9: dedupe duplicate errors on same field (缺欄 + 空白 count as 1)
    const b9 = classifyAmbushErrors([
      { code: 'FORMAT', field: '偷偷埋伏.本人說好', got: '缺欄', expected: '必填欄位' },
      { code: 'FORMAT', field: '本人說好', got: '空白', expected: '還沒 或 YYYY-MM-DD HH:MM' },
      { code: 'FORMAT', field: '入選 1.失效條件', got: '空白', expected: '不可空白' },
      { code: 'FORMAT', field: '入選1.失效條件', got: '空白', expected: '不可空白' },
      { code: 'FORMAT', field: '入選2.失效條件', got: '空白', expected: '不可空白' },
    ])
    assert.equal(b9.count, 3)

    // B10 & B11: clean empty-hand review passes format-only with zero ambush data directory
    const b10 = runFmt(buildReviewMd({ result: '空手', cashReason: '本週無符合條件標的', picks: [] }))
    assert.equal(b10.ok, true)
    assert.equal(b10.status, 'FORMAT_OK')
    assert.equal(fs.existsSync(path.join(f.root, 'data/ambush-data')), false)

    // B5: 3 missing fields are all listed in both Telegram alert and Markdown report
    const missingThree = buildReviewMd()
      .replace(/^- 本人說好：.*\n/mu, '')
      .replace(/^- 失效條件：.*\n/mu, '')
      .replace(/^- 和同業比：.*\n/mu, '')
    const b5 = runFmt(missingThree)
    assert.equal(b5.classification.kind, 'field_issues')
    assert.equal(b5.classification.count, 3)
    const b5Alert = formatAmbushFormatAlert({ episode: 'ep86', revision: 2, classification: b5.classification })
    const b5Md = formatAmbushResultMarkdown({ episode: 'ep86', revision: 2, status: 'VERIFY_FAILED', errors: b5.errors })
    for (const label of ['本人說好', '失效條件', '和同業比']) {
      assert.match(b5Alert.body, new RegExp(label))
      assert.match(b5Md, new RegExp(label))
    }
    assert.match(b5Alert.title, /有交，差 3 欄/)
    assert.match(b5Md, /有交「偷偷埋伏」，差 3 欄/)
  }

  // B12: formal mode with missing ambush-data still returns DATA_UNAVAILABLE (never FORMAT_OK)
  {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, v103Bytes)
    writeRound(f.root, 'ep86', 2, { review: buildReviewMd() })
    const { notify } = makeFakeNotify()
    const res = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'),
      priorYearCalendar: f.priorCal, notify,
      dataBuilderPath: 'tools/nonexistent-builder.mjs',
    })
    assert.equal(res.status, 'DATA_UNAVAILABLE')
  }

  // B16: r3 present in data/drive-received/ with NO drive-candidates/ delivery is still read and issued at 21:10
  {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, v103Bytes)
    writeSyntheticAmbushData(f.root)
    writeRound(f.root, 'ep86', 3, { review: buildReviewMd(), script: '本週講到測試甲、測試乙。' })
    assert.equal(fs.existsSync(path.join(f.root, 'data/drive-candidates')), false)
    const { notify } = makeFakeNotify()
    const res = await runWriterPicks({
      podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T21:10:00+08:00'),
      priorYearCalendar: f.priorCal, notify,
    })
    assert.equal(res.status, 'ISSUED', res.message)
    assert.equal(res.revision, 3)
  }

  // B13 (Minor #4 & Minor #3): v1.0.2 and v1.0.3 original modes (`查`, `檢查`, `寫出`) are byte-for-byte identical (using 9991/9992)
  {
    const f = makeTempPodcast(t)
    const dirRel = 'data/ambush-data/2026-12-31'
    const bom = '\uFEFF'
    const mkCsv = [
      '代號,名稱,市場,產業,2026-12-24收盤,2026-12-31收盤,這週漲跌%,屬於,外資買賣超(張),投信買賣超(張),自營商買賣超(張),三大法人合計(張),外資每日(張),投信每日(張),備註',
      '9991,假股甲,上市,假業,100,99,-1.00%,安靜,10,5,0,15,1 2 3 4,1 1 1 2,',
      '9992,假股乙,上櫃,假業,200,193,-3.50%,反轉,-5,0,0,-5,-1 -2 -1 -1,0 0 0 0,',
    ].join('\n') + '\n'
    const evCsv = [
      '日期,代號,名稱,市場,事件,時間,內容,出處,這週漲跌%,屬於',
      '2027-01-06,9991,假股甲,上市,法說會,14:00,假測試法說,https://example.invalid/mops/9991,-1.00%,安靜',
    ].join('\n') + '\n'
    const finCsv = [
      '代號,名稱,市場,2026年11月營收(千元),2025年11月營收(千元),11月營收年增%,2026第三季營收(千元),2026第三季毛利率%,2026第三季營益率%,2025第三季營收(千元),2025第三季毛利率%,2025第三季營益率%,第三季營收年增%',
      '9991,假股甲,上市,1100,1000,10,3300,30,15,3000,28,12,10',
      '9992,假股乙,上櫃,2200,2000,10,6600,25,10,6000,24,9,10',
    ].join('\n') + '\n'
    const newsCsv = '發言日,代號,名稱,主旨,出處\n'
    const fMk = writeFile(f.root, `${dirRel}/6-選股料-1-全市場.csv`, `${bom}${mkCsv}`)
    const fEv = writeFile(f.root, `${dirRel}/6-選股料-2-下週事件.csv`, `${bom}${evCsv}`)
    const fFin = writeFile(f.root, `${dirRel}/6-選股料-3-財報.csv`, `${bom}${finCsv}`)
    const fNews = writeFile(f.root, `${dirRel}/6-選股料-4-重大公告.csv`, `${bom}${newsCsv}`)
    writeFile(f.root, `${dirRel}/6-選股料-0-資料說明.json`, JSON.stringify({
      schema: 'ambush-data/v1',
      prev_close_date: '2026-12-24',
      last_close_date: '2026-12-31',
      week_days: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      window_days: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
      files: {
        market: { name: '6-選股料-1-全市場.csv', sha256: fMk.sha256, rows: 2 },
        events: { name: '6-選股料-2-下週事件.csv', sha256: fEv.sha256, rows: 1 },
        financials: { name: '6-選股料-3-財報.csv', sha256: fFin.sha256, rows: 2 },
        news: { name: '6-選股料-4-重大公告.csv', sha256: fNews.sha256, rows: 0 },
      },
    }, null, 2))
    const dataDir = path.join(f.root, dirRel)
    const scriptPath = path.join(f.root, 'script.md')
    fs.writeFileSync(scriptPath, '本週講到假股甲、假股乙。\n', 'utf8')
    const synthReview = buildReviewMd().replaceAll('9901', '9991').replaceAll('9902', '9992').replaceAll('測試甲', '假股甲').replaceAll('測試乙', '假股乙')
    const synthCash = buildReviewMd({ result: '空手', cashReason: '本週空手', picks: [] }).replaceAll('9901', '9991').replaceAll('9902', '9992').replaceAll('測試甲', '假股甲').replaceAll('測試乙', '假股乙')
    const variants = [
      synthReview,
      synthCash,
      buildReviewMd({ approved: '昨天' }).replaceAll('9901', '9991').replaceAll('9902', '9992'),
      '# 無此段落\n',
    ]
    for (const [idx, text] of variants.entries()) {
      const reviewPath = path.join(f.root, `review-${idx}.md`)
      fs.writeFileSync(reviewPath, text, 'utf8')
      const args = ['檢查', '--data', dataDir, '--review', reviewPath, '--script', scriptPath, '--全套', '--json']
      const r2 = spawnSync('python3', ['-I', v102Path, ...args], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
      const r3 = spawnSync('python3', ['-I', v103Path, ...args], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
      assert.equal(r3.status, r2.status, `check variant ${idx} exit mismatch`)
      assert.deepEqual(r3.stdout, r2.stdout, `check variant ${idx} stdout mismatch`)
      assert.deepEqual(r3.stderr, r2.stderr, `check variant ${idx} stderr mismatch`)
    }
    // `查` (lookup)
    for (const lookupArgs of [['查', '--data', dataDir, '9991', '--同業'], ['查', '--data', dataDir, '--事件']]) {
      const r2 = spawnSync('python3', ['-I', v102Path, ...lookupArgs], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
      const r3 = spawnSync('python3', ['-I', v103Path, ...lookupArgs], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
      assert.equal(r3.status, r2.status, `lookup exit mismatch`)
      assert.deepEqual(r3.stdout, r2.stdout, `lookup stdout mismatch`)
      assert.deepEqual(r3.stderr, r2.stderr, `lookup stderr mismatch`)
    }
    // `寫出` (write + output files)
    const picksPath = path.join(f.root, 'picks.json')
    fs.writeFileSync(picksPath, JSON.stringify({
      結果: '選股',
      誰選的: '寫稿對話',
      模型: 'claude-test-model',
      本人說好: '2027-01-01 17:30',
      空手原因: '',
      候選池: [
        { 代號: '9991', 怎麼找到的: '下週有法說或公告', 完整研究過: '是', 原因: '法說追蹤' },
        { 代號: '9992', 怎麼找到的: '同一條供應鏈', 完整研究過: '是', 原因: '同業比較' },
      ],
      入選: [{
        代號: '9991',
        入選理由: '假理由',
        下週催化: '法說',
        催化日期: '2027-01-06',
        催化出處: 'https://example.invalid/9991',
        和同業比: '優於 9992',
        失效條件: '跌破季線',
      }],
    }), 'utf8')
    const out2 = path.join(f.root, 'out-v102')
    const out3 = path.join(f.root, 'out-v103')
    const w2 = spawnSync('python3', ['-I', v102Path, '寫出', '--data', dataDir, '--picks', picksPath, '--out', out2, '--script', scriptPath, '--全套'], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
    const w3 = spawnSync('python3', ['-I', v103Path, '寫出', '--data', dataDir, '--picks', picksPath, '--out', out3, '--script', scriptPath, '--全套'], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
    assert.equal(w3.status, w2.status, 'write exit mismatch')
    assert.equal(w3.stdout.toString('utf8').replaceAll(out3, '<OUT>'), w2.stdout.toString('utf8').replaceAll(out2, '<OUT>'), 'write stdout mismatch')
    assert.equal(w3.stderr.toString('utf8').replaceAll(out3, '<OUT>'), w2.stderr.toString('utf8').replaceAll(out2, '<OUT>'), 'write stderr mismatch')
    if (w2.status === 0) {
      for (const fname of ['偷偷埋伏.md', '偷偷埋伏-圖卡.json']) {
        assert.deepEqual(fs.readFileSync(path.join(out3, fname)), fs.readFileSync(path.join(out2, fname)), `${fname} bytes mismatch`)
      }
    }
  }

  // B14 (Major #3 & Minor #4): end-to-end 13:37 -> 18:30 -> 20:10 -> 21:10 content-based dedupe
  {
    const { checkDriveReceiveAmbushFormat } = await import('./check-drive-receive-ambush-format.mjs')
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, v103Bytes)
    writeFile(f.root, 'data/production-notify/telegram-channel.json', JSON.stringify({ enabled: true, env_file: path.join(f.root, 'unused') }))
    // Missing 本人說好 (FORMAT) and blank 催化出處 (CATALYST)
    const badReview = buildReviewMd()
      .replace(/^- 本人說好：.*\n/mu, '')
      .replace(/^- 催化出處：.*\n/mu, '- 催化出處：\n')
    writeRound(f.root, 'ep86', 2, { review: badReview })
    const sent = []
    const transport = async msg => { sent.push(msg); return { outcome: 'sent' } }
    const realNotify = args => sendOpsAlert({ ...args, transport, env: {} })
    // 13:37 receive format check sends FORMAT + CATALYST and records both keys
    const r1337 = await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 2,
      now: new Date('2027-01-01T13:37:00+08:00'),
      priorYearCalendar: f.priorCal,
      notify: realNotify,
    })
    assert.equal(r1337.status, 'FORMAT_ERROR')
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /本人說好/)
    assert.match(sent[0].body, /催化出處/)

    // 18:30 formal verify encounters same FORMAT + CATALYST plus a NEW PRICE error -> sends ONLY PRICE
    const mixedChecker = `#!/usr/bin/env python3
import json, sys
print(json.dumps({
  "ok": False,
  "errors": [
    {"code": "FORMAT", "field": "偷偷埋伏.本人說好", "got": "缺欄", "expected": "必填欄位"},
    {"code": "CATALYST", "field": "入選1.催化出處", "got": "空白", "expected": "http 或 https 網址"},
    {"code": "PRICE", "field": "入選1.這週漲跌", "got": "-9.00%", "expected": "-1.00%"},
  ],
  "unverified": [],
  "record": None,
}, ensure_ascii=False))
sys.exit(1)
`
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, mixedChecker)
    writeSyntheticAmbushData(f.root)
    const r1830 = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'),
      priorYearCalendar: f.priorCal, notify: realNotify,
    })
    assert.equal(r1830.status, 'VERIFY_FAILED')
    assert.equal(sent.length, 2, '18:30 must send ONLY the new PRICE error')
    assert.match(sent[1].body, /這週漲跌/)
    assert.doesNotMatch(sent[1].body, /本人說好/)
    assert.doesNotMatch(sent[1].body, /催化出處/)

    // 20:10 sees identical 3 errors -> completely silent
    const r2010 = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T20:10:00+08:00'),
      priorYearCalendar: f.priorCal, notify: realNotify,
    })
    assert.equal(r2010.status, 'VERIFY_FAILED')
    assert.equal(sent.length, 2, '20:10 must stay silent when all issue keys were already sent')

    // 21:10 issue mode still sends actionable alert with --issue rerun command
    const r2110 = await runWriterPicks({
      podcastDir: f.root, mode: 'issue', now: new Date('2027-01-01T21:10:00+08:00'),
      priorYearCalendar: f.priorCal, notify: realNotify,
    })
    assert.equal(r2110.status, 'VERIFY_FAILED')
    assert.equal(sent.length, 3, '21:10 issue mode must still alert')
    assert.match(sent[2].body, /--issue --episode ep86/)
    assert.doesNotMatch(sent[2].body, /21:00 前補交/)
  }

  // D6, D7, D8, D9 & t11-A / Major #4: inspectPublishedAmbushLedger (single ledger fn + owner_corrections)
  await withMockDateNow(Date.parse('2027-01-02T10:00:00+08:00'), async () => {
    const f = makeTempPodcast(t)
    // D6: empty index -> NOT_ISSUED
    assert.equal(inspectPublishedAmbushLedger({ podcastDir: f.root, episode: 'ep86' }).status, 'NOT_ISSUED')
    // D7: settlement_ref without issuance_ref and without owner_corrections -> still NOT_ISSUED
    const idxPath = path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)
    const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'))
    idx.entries.push({
      episode: 'ep86',
      cohort_kind: 'WEEKLY',
      sequence: 1,
      selection_date: '2027-01-01',
      issuance_ref: null,
      settlement_ref: { path: 'ep86/settlement.json', sha256: '0'.repeat(64) },
    })
    fs.writeFileSync(idxPath, JSON.stringify(idx))
    assert.equal(inspectPublishedAmbushLedger({ podcastDir: f.root, episode: 'ep86' }).status, 'NOT_ISSUED')

    // t11-A: owner_corrections present and checker passes -> ISSUED with via: 'owner_correction'
    idx.owner_corrections = [{
      episode: 'ep86',
      sequence: 1,
      replaces_settlement_ref: { path: 'ep86/settlement.json', sha256: '0'.repeat(64) },
      issuance_ref: { path: 'data/strategy-evaluation/research-mainline-owner-corrections/000001/issuance.json', sha256: '1'.repeat(64) },
      settlement_ref: { path: 'data/strategy-evaluation/research-mainline-owner-corrections/000001/settlement.json', sha256: '2'.repeat(64) },
      status: 'CLOSED_POSITIONS',
      ruling: { date: '2027-01-02', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false, summary: '更正', relay_evidence: 'fixture' },
      recorded_at: '2027-01-02T00:00:00+08:00',
      issuance_produced_at: '2027-01-01T18:00:00+08:00',
      issued_at_simulated: true,
    }]
    fs.writeFileSync(idxPath, JSON.stringify(idx))
    const corrIssued = inspectPublishedAmbushLedger({ podcastDir: f.root, episode: 'ep86', checker: () => ({}) })
    assert.equal(corrIssued.status, 'ISSUED', JSON.stringify(corrIssued))
    assert.equal(corrIssued.via, 'owner_correction')

    // Major #4: runWriterPicks reuses the exact same ledger check and returns ALREADY_ISSUED via owner_correction
    const { notify, sent } = makeFakeNotify()
    const runRes = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'),
      priorYearCalendar: f.priorCal, checker: () => ({}), notify,
    })
    assert.equal(runRes.status, 'ALREADY_ISSUED')
    assert.equal(runRes.via, 'owner_correction')
    assert.equal(sent.length, 0)

    // t11-A: owner_corrections corrupt (checker throws) -> LEDGER_INVALID
    const corrBad = inspectPublishedAmbushLedger({ podcastDir: f.root, episode: 'ep86', checker: () => { throw new Error('BAD_CORRECTION') } })
    assert.equal(corrBad.status, 'LEDGER_INVALID')
    const runBad = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'),
      priorYearCalendar: f.priorCal, checker: () => { throw new Error('BAD_CORRECTION') }, notify,
    })
    assert.equal(runBad.status, 'LEDGER_INVALID')
    assert.equal(sent.length, 1)

    // D8: issuance_ref present but checker throws -> LEDGER_INVALID
    idx.entries[0].issuance_ref = { path: 'ep86/missing.json', sha256: '0'.repeat(64) }
    fs.writeFileSync(idxPath, JSON.stringify(idx))
    assert.equal(inspectPublishedAmbushLedger({ podcastDir: f.root, episode: 'ep86', checker: () => { throw new Error('BAD') } }).status, 'LEDGER_INVALID')
    // D9: issuance_ref present and checker passes -> ISSUED
    const entryIssued = inspectPublishedAmbushLedger({ podcastDir: f.root, episode: 'ep86', checker: () => ({}) })
    assert.equal(entryIssued.status, 'ISSUED')
    assert.equal(entryIssued.via, 'entry')
  })
})

test('JP-124 Round 1 fixes: t11-B grouping, Blocker #3/#4, Major #1/#2', async t => {
  const {
    checkDriveReceiveAmbushFormat,
    buildUnissuedAlert,
  } = await import('./check-drive-receive-ambush-format.mjs')
  const {
    classifyAmbushErrors,
    formatAmbushFormatAlert,
    formatAmbushResultMarkdown,
    formatWriterPicksAlert,
    loadDriveRoundReview,
    runAmbushFormatChecker,
  } = await import('./lib/research-mainline-writer-picks.mjs')
  const v103Bytes = fs.readFileSync(path.join(REPO_PODCAST, 'app-tools/ambush-picks/ambush-picks-v1.0.3.py'))

  // t11-B: 6 pool rows missing 怎麼找到的 + 2 picks missing 失效條件 -> grouped into 2 lines across all 3 alert sites; title count stays 8
  {
    const rawErrors = [
      ...Array.from({ length: 6 }, (_, i) => ({ code: 'POOL', field: `候選池[${i + 1}].怎麼找到的`, got: '空白', expected: '下週有法說或公告 或 同一條供應鏈' })),
      { code: 'FORMAT', field: '入選1.失效條件', got: '空白', expected: '不可空白' },
      { code: 'FORMAT', field: '入選2.失效條件', got: '空白', expected: '不可空白' },
    ]
    const cls = classifyAmbushErrors(rawErrors)
    assert.equal(cls.count, 8)
    const a1 = formatAmbushFormatAlert({ episode: 'ep86', revision: 2, classification: cls })
    const a2 = formatWriterPicksAlert({ episode: 'ep86', revision: 2, status: 'VERIFY_FAILED', errors: cls.issues, unverified: [] }, new Date('2027-01-01T18:30:00+08:00'))
    const a3 = buildUnissuedAlert({ episode: 'ep86', revision: 2, classification: cls, ledger: { status: 'NOT_ISSUED' } })
    assert.match(a1.title, /差 8 欄/)
    for (const a of [a1, a2, a3]) {
      assert.match(a.body, /候選池第 1、2、3、4、5、6 檔．怎麼找到的：寫了「空白」/)
      assert.match(a.body, /入選第 1、2 檔．失效條件：寫了「空白」/)
    }
    // Raw report keeps all 8 ungrouped lines
    const md = formatAmbushResultMarkdown({ episode: 'ep86', revision: 2, status: 'VERIFY_FAILED', errors: cls.issues })
    assert.match(md, /候選池\[1\]\.怎麼找到的/)
    assert.match(md, /候選池\[6\]\.怎麼找到的/)
  }

  // Blocker #3: missing_section & duplicate_section include unissued ledger notice
  {
    const missCls = classifyAmbushErrors([{ code: 'FORMAT', field: '## 偷偷埋伏', got: '找到 0 段', expected: '恰好 1 段 ## 偷偷埋伏' }])
    const dupCls = classifyAmbushErrors([{ code: 'FORMAT', field: '## 偷偷埋伏', got: '找到 2 段', expected: '恰好 1 段 ## 偷偷埋伏' }])
    for (const cls of [missCls, dupCls]) {
      const a = formatAmbushFormatAlert({ episode: 'ep86', revision: 2, classification: cls, unissuedAfterPublish: true })
      assert.match(a.body, /正式帳本尚無本集偷偷埋伏發行紀錄/)
    }
  }

  // Blocker #4: format-only validates 入選.這週漲跌 and 入選.屬於
  {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, v103Bytes)
    const badPick = buildReviewMd()
      .replace(/^- 這週漲跌：-1\.00%$/mu, '- 這週漲跌：亂填')
      .replace(/^- 屬於：安靜$/mu, '- 屬於：亂填')
    const reviewAbs = path.join(f.root, 'bad-pick.md')
    fs.writeFileSync(reviewAbs, badPick, 'utf8')
    const res = runAmbushFormatChecker({
      podcastDir: f.root,
      reviewAbs,
      prevCloseDate: '2026-12-24',
      lastCloseDate: '2026-12-31',
      windowDays: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
    })
    assert.equal(res.ok, false)
    assert.ok(res.errors.some(e => e.field === '入選1.這週漲跌' && e.code === 'FORMAT'), JSON.stringify(res.errors))
    assert.ok(res.errors.some(e => e.field === '入選1.屬於' && e.code === 'FORMAT'), JSON.stringify(res.errors))
  }

  // Major #1: receipt with files: [] returns RECEIPT_EMPTY with zero alerts and no state write
  {
    const f = makeTempPodcast(t)
    writeFile(f.root, 'data/drive-received/ep86/r4/receipt.json', JSON.stringify({
      episode: 'ep86', revision: 4, complete: false, at: '2027-01-01T05:37:00.000000+00:00', files: [],
    }))
    const loaded = loadDriveRoundReview(path.join(f.root, 'data/drive-received'), 'ep86', 4)
    assert.equal(loaded.ok, false)
    assert.equal(loaded.status, 'RECEIPT_EMPTY')
    const sent = []
    const res = await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 4,
      afterPublish: true,
      notify: async msg => { sent.push(msg); return { action: 'notified' } },
    })
    assert.equal(res.status, 'RECEIPT_EMPTY')
    assert.equal(sent.length, 0)
    assert.equal(fs.existsSync(path.join(f.root, 'state/ambush-format/ep86/r4.json')), false)
  }

  // Major #2: after publish, send AT MOST ONE alert per (episode, revision, after_publish)
  {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, v103Bytes)
    writeRound(f.root, 'ep86', 5, { dropFile: 'candidate-review.md' })
    const sent = []
    const notify = async msg => { sent.push(msg); return { action: 'notified' } }
    const first = await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 5,
      now: new Date('2027-01-01T18:00:00+08:00'),
      afterPublish: true,
      priorYearCalendar: f.priorCal,
      notify,
    })
    assert.equal(first.status, 'REVIEW_NOT_PRESENT')
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /審查稿還沒到，格式還沒查。/)

    // Now candidate-review.md arrives in the same round r5 -> format IS checked & saved, NO second alert
    writeRound(f.root, 'ep86', 5, { review: buildReviewMd().replace(/^- 本人說好：.*\n/mu, '') })
    const second = await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 5,
      now: new Date('2027-01-01T18:05:00+08:00'),
      afterPublish: true,
      priorYearCalendar: f.priorCal,
      notify,
    })
    assert.equal(second.status, 'FORMAT_ERROR')
    assert.equal(second.notification_action, 'suppressed_after_publish')
    assert.equal(sent.length, 1, 'must NOT send a second alert after review arrives in same published round')
    const saved = JSON.parse(fs.readFileSync(path.join(f.root, 'state/ambush-format/ep86/r5.json'), 'utf8'))
    assert.equal(saved.check_status, 'FORMAT_ERROR')
    assert.equal(saved.issues_count, 1)
  }
})

test('JP-124 Round 2 rules 1-8, unified trading-day window, and CLI error code', async t => {
  const { checkDriveReceiveAmbushFormat } = await import('./check-drive-receive-ambush-format.mjs')
  const {
    classifyAmbushErrors,
    emitAmbushNotice,
    readAmbushNoticeLedger,
  } = await import('./lib/ambush-notice.mjs')
  const { resolveFormatCheckCalendarDates } = await import('./lib/research-mainline-writer-picks.mjs')
  const { parseResearchMainlineTradingCalendar, resolveResearchMainlineExecutionWindow } = await import('./lib/research-mainline-strategy.mjs')
  const { sendOpsAlert } = await import('./send-ops-alert.mjs')
  const v103Bytes = fs.readFileSync(path.join(REPO_PODCAST, 'app-tools/ambush-picks/ambush-picks-v1.0.3.py'))

  // Rule #1 / Blocker #2: same field with FORMAT then FORMAT + CONSISTENCY keeps both keys, count=1 field
  {
    const f = makeTempPodcast(t)
    const sent = []
    const notify = async msg => { sent.push(msg); return { action: 'notified' } }
    const cls1 = classifyAmbushErrors([{ code: 'FORMAT', field: '入選1.名稱', got: '空白', expected: '不可空白' }])
    assert.equal(cls1.count, 1)
    assert.equal(cls1.issues.length, 1)
    const cls2 = classifyAmbushErrors([
      { code: 'FORMAT', field: '入選1.名稱', got: '空白', expected: '不可空白' },
      { code: 'CONSISTENCY', field: '入選 1.名稱', got: '假股甲', expected: '需出現在口播稿' },
    ])
    assert.equal(cls2.count, 1, 'title field count must stay 1')
    assert.equal(cls2.issues.length, 2, 'two different error codes on the same field are two issues')

    await emitAmbushNotice({ podcastDir: f.root, episode: 'ep86', revision: 2, slot: 'receive', now: new Date('2027-01-01T13:37:00+08:00'), classification: cls1, notify })
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /\[FORMAT\]/)
    await emitAmbushNotice({ podcastDir: f.root, episode: 'ep86', revision: 2, slot: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), classification: cls2, notify })
    assert.equal(sent.length, 2)
    assert.match(sent[1].body, /\[CONSISTENCY\]/)
    assert.doesNotMatch(sent[1].body, /\[FORMAT\]/)
    await emitAmbushNotice({ podcastDir: f.root, episode: 'ep86', revision: 2, slot: 'verify', now: new Date('2027-01-01T20:10:00+08:00'), classification: cls2, notify })
    assert.equal(sent.length, 2)
  }

  // Rule #3 / Major #5: no_channel and disabled do NOT count as sent; enabling channel sends
  for (const mode of ['no_channel', 'disabled']) {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, v103Bytes)
    writeRound(f.root, 'ep86', 2, { review: buildReviewMd().replace(/^- 本人說好：.*\n/mu, '') })
    const sent = []
    const transport = async msg => { sent.push(msg); return { outcome: 'sent' } }
    const envFirst = mode === 'disabled' ? { PODCAST_DISABLE_TELEGRAM_ALERT: '1' } : {}
    if (mode === 'disabled') {
      writeFile(f.root, 'data/production-notify/telegram-channel.json', JSON.stringify({ enabled: true, env_file: path.join(f.root, 'unused') }))
    }
    const r1 = await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 2,
      now: new Date('2027-01-01T13:37:00+08:00'),
      priorYearCalendar: f.priorCal,
      env: envFirst,
      notify: args => sendOpsAlert({ ...args, transport }),
    })
    assert.equal(r1.notification_action, mode)
    assert.equal(sent.length, 0)
    const ledgerAfter = readAmbushNoticeLedger(f.root, 'ep86')
    assert.deepEqual(ledgerAfter.rounds.r2?.sent_issues ?? [], [])

    // Enable channel / unset disable -> next scan delivers!
    writeFile(f.root, 'data/production-notify/telegram-channel.json', JSON.stringify({ enabled: true, env_file: path.join(f.root, 'unused') }))
    const r2 = await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 2,
      now: new Date('2027-01-01T13:42:00+08:00'),
      priorYearCalendar: f.priorCal,
      env: {},
      notify: args => sendOpsAlert({ ...args, transport }),
    })
    assert.equal(r2.cached, true)
    assert.equal(r2.notification_action, 'notified')
    assert.equal(sent.length, 1)
  }

  // Rule #5 / Minor #4: truncated alert does NOT record omitted issues; next scan sends the rest
  {
    const f = makeTempPodcast(t)
    const sent = []
    const notify = async msg => { sent.push(msg); return { action: 'notified' } }
    const manyErrors = Array.from({ length: 8 }, (_, i) => ({
      code: 'FORMAT',
      field: `入選1.欄位${i + 1}`,
      got: '錯誤'.repeat(12),
      expected: '正確內容'.repeat(10),
    }))
    const r1 = await emitAmbushNotice({
      podcastDir: f.root, episode: 'ep86', revision: 2, slot: 'receive',
      now: new Date('2027-01-01T13:37:00+08:00'), rawErrors: manyErrors, maxChars: 280, notify,
    })
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /……另有 \d+ 項略/)
    assert.ok(r1.omittedKeys.length > 0)
    const ledger1 = readAmbushNoticeLedger(f.root, 'ep86')
    for (const k of r1.omittedKeys) {
      assert.equal(ledger1.rounds.r2.sent_issues.includes(k), false, `${k} must NOT be marked sent when omitted`)
    }
    // Second pass sends remaining omitted issues (with full budget)
    const r2 = await emitAmbushNotice({
      podcastDir: f.root, episode: 'ep86', revision: 2, slot: 'verify',
      now: new Date('2027-01-01T18:30:00+08:00'), rawErrors: manyErrors, maxChars: 3400, notify,
    })
    assert.equal(sent.length, 2)
    assert.equal(r2.omittedKeys.length, 0)
    // Third pass is completely quiet
    const r3 = await emitAmbushNotice({
      podcastDir: f.root, episode: 'ep86', revision: 2, slot: 'verify',
      now: new Date('2027-01-01T20:10:00+08:00'), rawErrors: manyErrors, maxChars: 3400, notify,
    })
    assert.equal(r3.action, 'quiet')
    assert.equal(sent.length, 2)
  }

  // Rule #6 / Blocker #3: published tool error includes published + unissued wording; after recovery, format + unissued still fire
  {
    const f = makeTempPodcast(t)
    writeRound(f.root, 'ep86', 3, { review: buildReviewMd().replace(/^- 本人說好：.*\n/mu, '') })
    const sent = []
    const notify = async msg => { sent.push(msg); return { action: 'notified' } }
    // First scan: broken tool (missing) on published unissued episode
    const rErr = await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 3,
      now: new Date('2027-01-01T18:00:00+08:00'),
      afterPublish: true,
      checkUnissued: true,
      priorYearCalendar: f.priorCal,
      checkerToolPath: 'app-tools/ambush-picks/missing.py',
      notify,
    })
    assert.equal(rErr.status, 'TOOL_ERROR')
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /已上架，不會換掉已播出內容/)
    assert.match(sent[0].body, /正式帳本尚無本集偷偷埋伏發行紀錄/)
    // Ledger MUST have ONLY tool_error_notified=true, NOT after_publish_notified or unissued_notified
    const led = readAmbushNoticeLedger(f.root, 'ep86')
    assert.equal(led.rounds.r3.tool_error_notified, true)
    assert.equal(led.rounds.r3.after_publish_notified, false)
    assert.equal(led.rounds.r3.unissued_notified, false)

    // Tool recovers -> format issues + unissued reminder STILL fire!
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, v103Bytes)
    const rOk = await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 3,
      now: new Date('2027-01-01T18:05:00+08:00'),
      afterPublish: true,
      checkUnissued: true,
      priorYearCalendar: f.priorCal,
      notify,
    })
    assert.equal(rOk.status, 'FORMAT_ERROR')
    assert.equal(sent.length, 2)
    assert.match(sent[1].body, /本人說好/)
    assert.match(sent[1].body, /正式帳本尚無本集偷偷埋伏發行紀錄/)
  }

  // Rule #8 / Major #1: 18:00 post-publish no review -> 18:05 review arrives (suppressed) -> 18:30 & 20:10 stay quiet!
  {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, v103Bytes)
    writeSyntheticAmbushData(f.root)
    writeRound(f.root, 'ep86', 5, { dropFile: 'candidate-review.md' })
    const sent = []
    const notify = async msg => { sent.push(msg); return { action: 'notified' } }
    await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 5,
      now: new Date('2027-01-01T18:00:00+08:00'),
      afterPublish: true,
      priorYearCalendar: f.priorCal,
      notify,
    })
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /審查稿還沒到，格式還沒查。/)

    const badReview = buildReviewMd().replace(/^- 本人說好：.*\n/mu, '')
    writeRound(f.root, 'ep86', 5, { review: badReview })
    const r1805 = await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 5,
      now: new Date('2027-01-01T18:05:00+08:00'),
      afterPublish: true,
      priorYearCalendar: f.priorCal,
      notify,
    })
    assert.equal(r1805.notification_action, 'suppressed_after_publish')
    assert.equal(sent.length, 1)
    const led = readAmbushNoticeLedger(f.root, 'ep86')
    assert.ok(led.rounds.r5.suppressed_issues.includes('FORMAT::本人說好'))

    // 18:30 & 20:10 verify see the exact same issue -> completely quiet!
    const badErr = [{ code: 'FORMAT', field: '偷偷埋伏.本人說好', got: '缺欄', expected: '必填欄位' }]
    assert.equal((await emitAmbushNotice({ podcastDir: f.root, episode: 'ep86', revision: 5, slot: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), rawErrors: badErr, notify })).action, 'suppressed_after_publish')
    assert.equal((await emitAmbushNotice({ podcastDir: f.root, episode: 'ep86', revision: 5, slot: 'verify', now: new Date('2027-01-01T20:10:00+08:00'), rawErrors: badErr, notify })).action, 'suppressed_after_publish')
    assert.equal(sent.length, 1)
  }

  // Rule #8 / Major #3: 13:37 notifies missing 本人說好; later published unissued reminder does NOT repeat 本人說好
  {
    const f = makeTempPodcast(t)
    writeFile(f.root, DEFAULT_AMBUSH_CHECKER_REL, v103Bytes)
    writeRound(f.root, 'ep86', 2, { review: buildReviewMd().replace(/^- 本人說好：.*\n/mu, '') })
    const sent = []
    const notify = async msg => { sent.push(msg); return { action: 'notified' } }
    await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 2,
      now: new Date('2027-01-01T13:37:00+08:00'),
      priorYearCalendar: f.priorCal,
      notify,
    })
    assert.equal(sent.length, 1)
    assert.match(sent[0].body, /本人說好/)
    await checkDriveReceiveAmbushFormat({
      podcastDir: f.root,
      receivedRoot: path.join(f.root, 'data/drive-received'),
      stateRoot: path.join(f.root, 'state'),
      episode: 'ep86',
      revision: 2,
      now: new Date('2027-01-01T18:00:00+08:00'),
      afterPublish: false,
      checkUnissued: true,
      priorYearCalendar: f.priorCal,
      notify,
    })
    assert.equal(sent.length, 2)
    assert.match(sent[1].body, /正式帳本尚無本集偷偷埋伏發行紀錄/)
    assert.doesNotMatch(sent[1].body, /本人說好/, 'unissued reminder must NOT repeat already-notified missing field')
  }

  // Major #4: resolveFormatCheckCalendarDates and resolveResearchMainlineExecutionWindow share ONE function & return identical days
  {
    const f = makeTempPodcast(t)
    const { resolveResearchMainlineNextWeekTradingDays } = await import('./lib/research-mainline-strategy.mjs')
    for (const selDate of ['2026-10-16', '2027-01-01']) {
      const cal = selDate.startsWith('2026-') ? f.priorCal : f.calendar
      const fmt = resolveFormatCheckCalendarDates({ podcastDir: f.root, episode: 'ep86', selectionDate: selDate, priorYearCalendar: f.priorCal })
      const win = resolveResearchMainlineExecutionWindow({
        selectionDate: selDate,
        entryTiming: 'FIRST_TRADING_DAY_OPEN',
        exitRule: 'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE',
        calendar: cal,
      })
      const shared = resolveResearchMainlineNextWeekTradingDays({ selectionDate: selDate, calendar: cal })
      assert.deepEqual(fmt.window_days, shared.tradingDates, `${selDate} must match shared trading days`)
      assert.equal(fmt.window_days[0], win.entry_date, `${selDate} entry_date mismatch`)
      assert.equal(fmt.window_days.at(-1), win.exit_date, `${selDate} exit_date mismatch`)
    }
  }

  // Extra minor: CLI prints fixed error code (never raw Error message or file content)
  {
    const cli = path.join(REPO_PODCAST, 'tools/check-drive-receive-ambush-format.mjs')
    const proc = spawnSync('node', [cli, '--podcast-dir', '/tmp', '--received-root', '/tmp', '--state-root', '/tmp', '--episode', 'ep86', '--revision', 'bad'], { encoding: 'utf8' })
    assert.equal(proc.status, 1)
    assert.equal(proc.stderr.trim(), 'AMBUSH_FORMAT_CLI_ERROR INVALID_REVISION')
  }
})
