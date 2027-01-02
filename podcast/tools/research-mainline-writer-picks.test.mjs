import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

import {
  CANONICAL_RESEARCH_MAINLINE_INDEX,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
  RESEARCH_MAINLINE_POLICY_CONTRACT_V3,
  RESEARCH_MAINLINE_POLICY_CONTRACT_V4,
  RESEARCH_MAINLINE_STRATEGY_ID,
  parseResearchMainlineTradingCalendar,
  validateResearchMainlineIssuance,
} from './lib/research-mainline-strategy.mjs'
import { TELEGRAM_MAX_TEXT_LENGTH } from './lib/telegram-transport.mjs'
import { ambushSectionCount, organizeAmbushErrors } from './lib/ambush-format-errors.mjs'
import { checkRoundAmbushFormat } from './check-drive-receive-ambush-format.mjs'
import {
  AMBUSH_RESULTS_DIR_REL,
  DEFAULT_AMBUSH_CHECKER_REL,
  DEFAULT_AMBUSH_DATA_BUILDER_REL,
  formatWriterPicksAlert,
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
import { collectLockedScan } from './collect-reveal-scan.mjs'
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
// GitHub CI does not have the locked toolchain path; supply host Python only in test setup.
const TEST_PYTHON_BIN = (() => {
  if (process.env.PODCAST_PYTHON_BIN) return process.env.PODCAST_PYTHON_BIN
  const found = spawnSync('which', ['python3'], { encoding: 'utf8' })
  return found.status === 0 ? found.stdout.trim() : ''
})()
if (!process.env.PODCAST_PYTHON_BIN && TEST_PYTHON_BIN) {
  process.env.PODCAST_PYTHON_BIN = TEST_PYTHON_BIN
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
  const builderScript = `#!/usr/bin/env python3
import argparse, hashlib, json, pathlib, os, sys
p = argparse.ArgumentParser()
p.add_argument('--air-date', required=True)
p.add_argument('--out', required=True)
p.add_argument('--episode', default='')
p.add_argument('--cache-dir', default='')
p.add_argument('--deadline-seconds', type=float, default=0.0)
p.add_argument('--holidays', action='append', default=[])
args = p.parse_args()
last_close = '2026-12-31' if args.air_date == '2027-01-01' else args.air_date
counter = os.environ.get('FAKE_BUILDER_COUNTER', ${JSON.stringify(counterFile ?? '')})
if counter:
    path = pathlib.Path(counter)
    n = int(path.read_text()) if path.exists() else 0
    path.write_text(str(n + 1))
if os.environ.get('FAKE_BUILDER_FAIL') == '1':
    sys.stderr.write('upstream timeout\\n')
    sys.exit(1)
out = pathlib.Path(args.out)
out.mkdir(parents=True, exist_ok=True)
(out / '6-選股料-0-先看說明.md').write_text(f'# ambush data {last_close}\\n', encoding='utf-8')
files_meta = {}
for key, name in [('market', '6-選股料-1-全市場.csv'), ('events', '6-選股料-2-下週事件.csv'), ('financials', '6-選股料-3-財報.csv'), ('news', '6-選股料-4-重大公告.csv')]:
    raw = ('code,name\\n9991,測試甲\\n9992,測試乙\\n').encode('utf-8')
    (out / name).write_bytes(raw)
    files_meta[key] = {'name': name, 'sha256': hashlib.sha256(raw).hexdigest(), 'rows': 2}
manifest = {
    'schema': 'ambush-data/v1',
    'prev_close_date': '2026-12-24',
    'last_close_date': last_close,
    'week_days': ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
    'window_days': ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
    'files': files_meta,
}
(out / '6-選股料-0-資料說明.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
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
    {'code': '9991', 'name': '測試甲', 'market': '上市', 'route': '下週有法說或公告', 'fully_researched': '是', 'week_change_pct': -1.0, 'reason': '假測試理由一'},
    {'code': '9992', 'name': '測試乙', 'market': '上櫃', 'route': '同一條供應鏈', 'fully_researched': '是', 'week_change_pct': -3.5, 'reason': '假測試理由二'},
]
picks = [] if result_kind == '空手' else [
    {
        'code': '9991', 'name': '測試甲', 'market': '上市',
        'prev_close_date': '2026-12-24', 'prev_close': 100.0,
        'last_close_date': '2026-12-31', 'last_close': 99.0,
        'week_change_pct': -1.0, 'price_lane': '安靜',
        'reason': '假入選理由',
        'latest_quarter': '營收 +10%',
        'same_quarter_last_year': '營收 +2%',
        'catalyst': '法說會',
        'catalyst_date': '2027-01-06',
        'catalyst_url': 'https://example.com/mops/9991',
        'peer_comparison': '優於 9992 測試乙',
        'invalidation': '跌破季線',
    }
]
if 'r1' in review_text and picks:
    picks[0]['code'] = '9992'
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
    if (once && seen.has(key)) return { action: 'suppressed_duplicate', key }
    seen.add(key)
    sent.push({ title, body, key })
    return { action: 'sent', key }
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
      { stock_id: '9991', name: '測試甲', market: 'TWSE', discovery_source: '下週有法說或公告', deep_dived: true, prior_week_return_pct: -1, decision_reason: '測試一' },
      { stock_id: '9992', name: '測試乙', market: 'TPEx', discovery_source: '同一條供應鏈', deep_dived: true, prior_week_return_pct: -3.5, decision_reason: '測試二' },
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

test('JP-134 Telegram 上限縮短時，傳送、IMAP、選股核對與收件格式提醒一起縮短', async t => {
  const { root, episode, airDate } = makeTempPodcast(t)
  writeRound(root, episode, 1)
  const errors = Array.from({ length: 16 }, (_, i) => ({
    code: 'FORMAT', field: `欄位${i}`, got: '錯'.repeat(260), expected: '修正',
  }))
  const payload = { ok: false, errors, record: { picked_by: '寫稿對話', model: 'test-m' } }
  writeFile(root, 'checker.py', `print(${JSON.stringify(JSON.stringify(payload))})\nraise SystemExit(1)\n`)

  // 只替換暫存副本的上限。用不同 URL 載入使用端，避免讀到已快取的正式值。
  const limit = 1200
  const original = new URL('./lib/telegram-transport.mjs', import.meta.url)
  const copy = path.join(root, 'telegram-transport.mjs')
  fs.writeFileSync(copy, fs.readFileSync(original, 'utf8').replace(
    /export const TELEGRAM_MAX_TEXT_LENGTH = [\d_]+/u, `export const TELEGRAM_MAX_TEXT_LENGTH = ${limit}`,
  ))
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const resolved = next(specifier, context)
      return resolved.url === original.href ? { ...resolved, url: pathToFileURL(copy).href } : resolved
    },
  })
  const [transport, imap, writer, receiver, tolerance] = await Promise.all([
    import('./lib/telegram-transport.mjs'),
    import('./send-imap-alert.mjs?short-limit'),
    import('./lib/research-mainline-writer-picks.mjs?short-limit'),
    import('./check-drive-receive-ambush-format.mjs?short-limit'),
    import('./lib/input-tolerance.mjs?short-limit'),
  ]).finally(() => hook.deregister())
  let sentText = ''
  const send = transport.telegramTransport({
    credentials: { token: 'fake', chat: 'fake' },
    fetchImpl: async (_, init) => {
      sentText = JSON.parse(init.body).text
      return { status: 200, json: async () => ({ ok: true }) }
    },
  })
  await send({ title: '標題', body: '字'.repeat(limit * 4) })
  const alert = writer.formatWriterPicksAlert({ episode, revision: 1, status: 'VERIFY_FAILED', errors })
  const received = receiver.checkRoundAmbushFormat({
    podcastDir: root, receivedRoot: path.join(root, 'data/drive-received'),
    episode, revision: 1, selectionDate: airDate, checkerToolPath: 'checker.py',
  })
  assert.equal(received.status, 'FORMAT_ERROR')
  assert.deepEqual({
    transport: sentText.length,
    imap: imap.PREFIX.length + 1 + imap.MAX_TEXT_LENGTH,
    writer: alert.body.split('\n').at(-1),
    receiver: received.message.split('\n').at(-1),
  }, { transport: limit, imap: limit, writer: '另外還有 13 條沒列', receiver: '另外還有 14 條沒列' })
  assert.ok(`${alert.title}\n${alert.body}`.length <= limit)
  assert.ok(received.message.length <= limit)

  const round = tolerance.composeRoundAlert({
    runLabel: 'postclose',
    entries: [{ path_label: '測試', skipped: 50, total: 50, items: Array(50).fill('明細'.repeat(40)) }],
  })
  assert.match(round.body, /項明細未列/u)
  assert.ok(`${round.title}\n${round.body}`.length <= limit, round.body.length.toString())
})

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
  writeCardData(f.root, 'ep86', 0, { scriptRound: 0, ambushCodes: ['9992'] })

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
    kind: 'STOCK', stock_id: '9991', name: '測試甲', market: 'TWSE', editorial_label: 'AMBUSH',
    prior_close_date: '2026-12-24', prior_close: 100, current_close_date: '2026-12-31', current_close: close,
    prior_week_return_pct: pct, price_lane: lane, selection_reason: '測試', current_period_metrics: '測試',
    prior_period_metrics: '測試', next_week_catalyst: '法說', catalyst_date: '2027-01-06',
    catalyst_source_url: 'https://example.com/1', peer_comparison: '優於 9992', invalidation: '破線',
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
  assert.equal(issuance.calls[0].stock_id, '9992')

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
      const data = date === '2026' ? [[1, '上櫃股票', '9999', '假股甲', '115/01/01', '8:00', '-', '-']] : []
      json = { date, stat: 'ok', tables: [{ date, totalCount: data.length, fields: ['編號', '有價證券類別', '有價證券代號', '有價證券名稱', '暫停交易日期', '暫停交易時間', '恢復交易日期', '恢復交易時間'], data }] }
    } else if (key.includes('twse_')) {
      json = closed
        ? { date, stat: '很抱歉，沒有符合條件的資料!' }
        : {
          date,
          stat: 'OK',
          tables: [{
            title: '每日收盤行情',
            fields: ['證券代號', '證券名稱', '開盤價', '收盤價'],
            data: [['9991', '測試甲', '100', date === '20261231' || date === '20270108' ? '106' : '99']],
          }],
        }
    } else if (key.includes('tpex_')) {
      json = {
        date,
        stat: 'ok',
        tables: [{
          title: '上櫃股票行情',
          fields: ['代號', '名稱', '開盤', '收盤'],
          data: closed ? [] : [['9992', '測試乙', '200', date === '20261231' || date === '20270108' ? '224' : '193']],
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
    if (picksCount >= 1) picks.push(mkPick('9991', '測試甲', 'TWSE', 100, 99, -1, 'QUIET'))
    if (picksCount >= 2) picks.push(mkPick('9992', '測試乙', 'TPEx', 200, 193, -3.5, 'REVERSAL'))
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
    '9991,測試甲,上市,測試業,100,99,-1.00%,安靜,10,5,0,15,1 2 3 4,1 1 1 2,',
    '9992,測試乙,上櫃,測試業,200,193,-3.50%,反轉,-5,0,0,-5,-1 -2 -1 -1,0 0 0 0,',
    '9903,測試丙,上市,測試業,100,103.01,3.01%,動能,2,0,0,2,0 1 0 1,0 0 0 0,',
    '9990,測試丁,上市,測試業,100,103,3.00%,安靜,2,0,0,2,0 1 0 1,0 0 0 0,',
    '9993,測試戊,上市,測試業,100,97,-3.00%,安靜,-2,0,0,-2,0 -1 0 -1,0 0 0 0,',
    '9989,測試己,上市,測試業,100,96.99,-3.01%,反轉,-2,0,0,-2,0 -1 0 -1,0 0 0 0,',
  ].join('\n') + '\n'
  const eventsCsv = [
    '日期,代號,名稱,市場,事件,時間,內容,出處,這週漲跌%,屬於',
    `${eventDate},9991,測試甲,上市,法說會,14:00,假測試法說,https://example.com/mops/9991,-1.00%,安靜`,
  ].join('\n') + '\n'
  const finCsv = [
    '代號,名稱,市場,2026年11月營收(千元),2025年11月營收(千元),11月營收年增%,2026第三季營收(千元),2026第三季毛利率%,2026第三季營益率%,2025第三季營收(千元),2025第三季毛利率%,2025第三季營益率%,第三季營收年增%',
    '9991,測試甲,上市,1100,1000,10,3300,30,15,3000,28,12,10',
    '9992,測試乙,上櫃,2200,2000,10,6600,25,10,6000,24,9,10',
    '9903,測試丙,上市,1000,1000,0,3000,20,10,3000,20,10,0',
    '9990,測試丁,上市,1000,1000,0,3000,20,10,3000,20,10,0',
    '9993,測試戊,上市,1000,1000,0,3000,20,10,3000,20,10,0',
    '9989,測試己,上市,1000,1000,0,3000,20,10,3000,20,10,0',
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
    '| 9991 | 測試甲 | 上市 | 下週有法說或公告 | 是 | -1.00% | 假測試理由一 |',
    '| 9992 | 測試乙 | 上櫃 | 同一條供應鏈 | 是 | -3.50% | 假測試理由二 |',
  ],
  picks = [{
    code: '9991', name: '測試甲', market: '上市',
    prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜',
    reason: '假入選理由',
    currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%',
    prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%',
    catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9991',
    peer: '優於 9992 測試乙', invalidation: '跌破季線',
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
    const missingMd = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(missingMd, /- 結果：沒過（沒交這一段）/)
    assert.match(missingMd, /沒交「偷偷埋伏」這一段/)
  }

  // 4b) Section present with only a missing field (e.g. 本人說好) -> MUST NOT say 沒交
  {
    const f = setupReal(0, { review: buildReviewMd().replace(/^- 本人說好：.*\n/mu, '') })
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'VERIFY_FAILED')
    assert.match(sent[0].title, /偷偷埋伏有欄位沒填好/)
    assert.doesNotMatch(sent[0].title, /沒交/)
    assert.doesNotMatch(sent[0].body, /沒交/)
    assert.doesNotMatch(fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8'), /沒交/)
  }

  // 4c) miss_cash (delete only 空手原因) -> lists every tool error, no N 處 wording
  {
    const f = setupReal(0, { review: buildReviewMd({ result: '空手', cashReason: '本週無符合條件標的', picks: [] }).replace(/^- 空手原因：.*\n/mu, '') })
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'VERIFY_FAILED')
    assert.match(sent[0].title, /偷偷埋伏有欄位沒填好/)
    const errLines = sent[0].body.split('\n').filter(l => l.includes('｜寫了：'))
    assert.equal(errLines.length, res.errors.length, sent[0].body)
    assert.doesNotMatch(sent[0].body, /\d+\s*處/)
    const md = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(md, /- 結果：沒過（有交，格式要改）/)
    assert.match(md, /- 入帳狀態：未入帳（有交，格式要改，見下面明細）/)
    assert.doesNotMatch(md, /\d+\s*處/)
    assert.equal((md.match(/^- \[[^\]]+\] 欄位/gmu) ?? []).length, res.errors.length, md)
  }

  // 4d) blank 誰選的 label kept -> lists every tool error, 有交，格式要改
  {
    const f = setupReal(0, { review: buildReviewMd({ result: '空手', cashReason: '本週無符合條件標的', picks: [], who: '' }) })
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'VERIFY_FAILED')
    const errLines = sent[0].body.split('\n').filter(l => l.includes('｜寫了：'))
    assert.equal(errLines.length, res.errors.length, sent[0].body)
    assert.match(errLines[0], /寫稿對話 或 排程任務/)
    const md = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(md, /- 結果：沒過（有交，格式要改）/)
    assert.match(md, /- 入帳狀態：未入帳（有交，格式要改，見下面明細）/)
    assert.doesNotMatch(md, /\d+\s*處/)
  }

  // 4e) Complete empty-hand draft pasted twice -> alert & result md ONLY say 找到 2 段
  {
    const validCash = buildReviewMd({ result: '空手', cashReason: '本週無符合條件標的', picks: [] })
    const f = setupReal(0, { review: `${validCash}\n${validCash}` })
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'scheduled', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'VERIFY_FAILED')
    const errLines = sent[0].body.split('\n').filter(l => l.includes('｜寫了：'))
    assert.equal(errLines.length, 1, sent[0].body)
    assert.match(errLines[0], /找到 2 段/)
    assert.doesNotMatch(sent[0].body, /空手原因|候選池/)
    const md = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(md, /- 結果：沒過（找到 2 段「## 偷偷埋伏」，請只留 1 段）/)
    assert.match(md, /- 入帳狀態：未入帳（找到 2 段「## 偷偷埋伏」，請只留 1 段）/)
    assert.doesNotMatch(md, /\d+\s*處|空手原因|候選池/)
    assert.equal((md.match(/^- \[[^\]]+\] 欄位/gmu) ?? []).length, 1, md)
  }

  // 4f) Second stock wrong name (IDENTITY) -> 有交，核對不合 (no N 處)
  {
    const f = setupReal(0, {
      review: buildReviewMd({
        result: '空手', cashReason: '本週無符合條件標的', picks: [],
        poolRows: [
          '| 9991 | 測試甲 | 上市 | 下週有法說或公告 | 是 | -1.00% | 假測試理由一 |',
          '| 9992 | 測試丙 | 上櫃 | 同一條供應鏈 | 是 | -3.50% | 假測試理由二 |',
        ],
      }),
    })
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, 'VERIFY_FAILED')
    assert.doesNotMatch(sent[0].title, /沒填好/)
    const md = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
    assert.match(md, /- 結果：沒過（有交，核對不合）/)
    assert.match(md, /- 入帳狀態：未入帳（有交，核對不合，見下面明細）/)
    assert.doesNotMatch(md, /\d+\s*處/)
  }

  // 4g) Pkg round 5: identical duplicate errors kept in order; section counts 0, 2, 10, 19
  {
    const dup = organizeAmbushErrors([
      { code: 'FORMAT', field: '候選池列', got: '6 欄', expected: '7 欄' },
      { code: 'FORMAT', field: '候選池列', got: '6 欄', expected: '7 欄' },
    ])
    assert.equal(dup.errors.length, 2)
    for (const n of [0, 2, 10, 19]) {
      const errs = [{ code: 'FORMAT', field: '## 偷偷埋伏', got: `找到 ${n} 段`, expected: '需有 1 段' }]
      assert.equal(ambushSectionCount(errs), n)
      const org = organizeAmbushErrors(errs)
      assert.equal(org.errors.length, 1)
      assert.equal(org.sectionError, n === 0 ? 'missing' : 'duplicate')
      assert.match(org.errors[0].summary, new RegExp(n === 0 ? '找不到' : `找到 ${n} 段`))
    }
  }

  // 4h) Pkg round 5: review-5 cases 1 & 2 list every returned error with no N 處 wording
  {
    const whoReview = buildReviewMd({ result: '空手', cashReason: '本週無符合條件標的', picks: [], who: '寫稿人, test-model' })
    const f1 = setupReal(0, { review: whoReview })
    const recv1 = checkRoundAmbushFormat({
      podcastDir: f1.root, receivedRoot: path.join(f1.root, 'data/drive-received'),
      episode: 'ep86', revision: 0, selectionDate: '2027-01-01',
    })
    assert.equal(recv1.status, 'FORMAT_ERROR')
    assert.equal(recv1.count, 2)
    assert.doesNotMatch(recv1.message, /\d+\s*處/)
    const { sent: s1, notify: n1 } = makeFakeNotify()
    const res1 = await runWriterPicks({ podcastDir: f1.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f1.priorCal, notify: n1 })
    assert.equal(res1.status, 'VERIFY_FAILED')
    assert.equal(s1[0].body.split('\n').filter(l => l.includes('｜寫了：')).length, res1.errors.length)
    assert.doesNotMatch(s1[0].body, /\d+\s*處/)

    const dupPickMd = buildReviewMd({
      result: '選股', cashReason: '無',
      picks: [
        { code: '9991', name: '測試甲', market: '上市', prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜', reason: 'r', currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%', prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%', catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9991', peer: 'p', invalidation: 'i' },
        { code: '9992', name: '測試乙', market: '上櫃', prevClose: '200', lastClose: '193', pct: '-3.50%', lane: '反轉', reason: 'r', currFin: '2026第三季：營收 6,600千元、毛利率 25%、營益率 10%', prevFin: '2025第三季：營收 6,000千元、毛利率 24%、營益率 9%', catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9992', peer: 'p', invalidation: 'i' },
      ],
    }).replaceAll('### 入選 1', '### 入選 2').replace(/^- 催化出處：.*\n/gmu, '')
    const f2 = setupReal(0, { review: dupPickMd })
    const recv2 = checkRoundAmbushFormat({
      podcastDir: f2.root, receivedRoot: path.join(f2.root, 'data/drive-received'),
      episode: 'ep86', revision: 0, selectionDate: '2027-01-01',
    })
    assert.equal(recv2.status, 'FORMAT_ERROR')
    assert.equal(recv2.message.split('\n').slice(1).length, recv2.count)
    assert.doesNotMatch(recv2.message, /\d+\s*處/)
    const { sent: s2, notify: n2 } = makeFakeNotify()
    const res2 = await runWriterPicks({ podcastDir: f2.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f2.priorCal, notify: n2 })
    assert.equal(res2.status, 'VERIFY_FAILED')
    assert.equal(res2.errors.length, 5)
    assert.ok(res2.errors.some(e => e.field === '### 入選 2' && e.got === '重複標題'))
    for (const code of ['FORMAT', 'CATALYST']) {
      assert.equal(res2.errors.filter(e => e.code === code && e.field.endsWith('.催化出處')).length, 2)
    }
    assert.equal(s2[0].body.split('\n').filter(l => l.includes('｜寫了：')).length, res2.errors.length)
    assert.doesNotMatch(s2[0].body, /\d+\s*處/)
  }

  // 4i) Two incomplete picks overflow Telegram. Preserve whole errors and the source line.
  {
    const review = `## 偷偷埋伏
- 結果：選股
### 候選池
|代號|名稱|理由|
|---|---|---|
|9991|測試甲|看下週法說|
|9992|測試乙|看下週法說|
### 入選 1
- 代號：9991
看下週法說。
### 入選 2
- 代號：9992
看訂單。
`
    const f = setupReal(2, { review })
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({
      podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'),
      priorYearCalendar: f.priorCal, notify,
    })
    assert.equal(res.status, 'VERIFY_FAILED')
    const { title, body } = sent[0]
    const text = `${title}\n${body}`
    assert.ok(text.length <= TELEGRAM_MAX_TEXT_LENGTH, `alert length: ${text.length}`)
    const lines = body.split('\n')
    assert.equal(lines.at(-1), `EP86 r2｜核對用料：${res.data_source.label}`)
    const details = lines.filter(line => line.startsWith('EP86 r2｜['))
    const omitted = /^另外還有 ([1-9]\d*) 條沒列$/u.exec(lines[details.length])
    assert.ok(omitted)
    assert.ok(details.length > 12)
    assert.equal(details.length + Number(omitted[1]), res.errors.length)
    for (const [i, line] of details.entries()) {
      const single = formatWriterPicksAlert({ episode: 'ep86', revision: 2, status: res.status, errors: [res.errors[i]] })
      assert.equal(line, single.body)
    }
    const md = fs.readFileSync(path.join(f.root, AMBUSH_RESULTS_DIR_REL, 'ep86.md'), 'utf8')
    assert.equal(md.split('\n').filter(line => line.startsWith('- [')).length, res.errors.length)
    assert.doesNotMatch(md, /條沒列/)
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
    ['POOL', buildReviewMd({ poolRows: ['| 9991 | 測試甲 | 上市 | 下週有法說或公告 | 是 | -1.00% | 缺另一來源 |'] }), undefined],
    ['IDENTITY', buildReviewMd({ picks: [{ code: '9991', name: '錯名字', market: '上市', prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜', reason: 'r', currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%', prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%', catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9991', peer: 'p', invalidation: 'i' }] }), undefined],
    ['PRICE', buildReviewMd({ picks: [{ code: '9991', name: '測試甲', market: '上市', prevClose: '100', lastClose: '98', pct: '-2.00%', lane: '安靜', reason: 'r', currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%', prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%', catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9991', peer: 'p', invalidation: 'i' }] }), undefined],
    ['CATALYST', buildReviewMd({ picks: [{ code: '9991', name: '測試甲', market: '上市', prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜', reason: 'r', currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%', prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%', catalyst: '法說會', catalystDate: '2027-01-11', catalystUrl: 'not-a-url', peer: 'p', invalidation: 'i' }] }), undefined],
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
    ['9990', '測試丁', '103', '3.00%', '安靜', true],
    ['9903', '測試丙', '103.01', '3.01%', '安靜', false],
    ['9993', '測試戊', '97', '-3.00%', '安靜', true],
    ['9989', '測試己', '96.99', '-3.01%', '反轉', true],
  ]
  for (const [code, name, lastClose, pct, lane, shouldPass] of boundaryCases) {
    const f = setupReal(0, {
      review: buildReviewMd({
        poolRows: [
          `| ${code} | ${name} | 上市 | 下週有法說或公告 | 是 | ${pct} | 邊界測試 |`,
          '| 9992 | 測試乙 | 上櫃 | 同一條供應鏈 | 是 | -3.50% | 配對 |',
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
    const { sent, notify } = makeFakeNotify()
    const res = await runWriterPicks({ podcastDir: f.root, mode: 'verify', now: new Date('2027-01-01T18:30:00+08:00'), priorYearCalendar: f.priorCal, notify })
    assert.equal(res.status, shouldPass ? 'VERIFIED_OK' : 'VERIFY_FAILED', `${code} ${pct}`)
    if (!shouldPass) {
      assert.ok(res.errors.some(e => e.code === 'PRICE'))
      assert.doesNotMatch(sent[0].title, /沒填好/)
      assert.match(sent[0].title, /偷偷埋伏異常（VERIFY_FAILED）/)
      const priceMd = fs.readFileSync(path.join(f.root, `${AMBUSH_RESULTS_DIR_REL}/ep86.md`), 'utf8')
      assert.match(priceMd, /- 結果：沒過（有交，核對不合）/)
      assert.match(priceMd, /- 入帳狀態：未入帳（有交，核對不合，見下面明細）/)
      assert.doesNotMatch(priceMd, /\d+\s*處/)
    }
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
      updateLedger: () => {},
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

    fs.writeFileSync(toolPath, orig.replace("'ok': True,", "'ok': True, 'full_data': True, 'self_reported': ['9991'],"))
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
          code: '9991', name: '測試甲', market: '上市',
          prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜',
          reason: '假入選理由',
          currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%',
          prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%',
          catalyst: '法說會', catalystDate: '2026-12-29', catalystUrl: 'https://example.com/mops/9991',
          peer: '優於 9992 測試乙', invalidation: '跌破季線',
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
      updateLedger: () => {},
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
    const builder = `#!/usr/bin/env python3
import argparse, pathlib, shutil
p = argparse.ArgumentParser()
p.add_argument('--air-date', required=True)
p.add_argument('--out', required=True)
p.add_argument('--episode', default='')
p.add_argument('--cache-dir', default='')
p.add_argument('--deadline-seconds', type=float, default=0.0)
p.add_argument('--holidays', action='append', default=[])
args = p.parse_args()
cp = pathlib.Path(${JSON.stringify(counterFile)})
cp.write_text(str((int(cp.read_text()) if cp.exists() else 0) + 1))
src = pathlib.Path(${JSON.stringify(dataDir)})
dst = pathlib.Path(args.out)
dst.mkdir(parents=True, exist_ok=True)
for item in src.iterdir():
    if item.is_file():
        shutil.copy2(item, dst / item.name)
`
    writeFile(f.root, DEFAULT_AMBUSH_DATA_BUILDER_REL, builder)
    writeRound(f.root, 'ep86', 0, {
      review: buildReviewMd({
        picks: [{
          code: '9991', name: '測試甲', market: '上市',
          prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜',
          reason: '假入選理由',
          currFin: '缺件：官方季損益沒抓到',
          prevFin: '缺件：官方季損益沒抓到',
          catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9991',
          peer: '優於 9992 測試乙', invalidation: '跌破季線',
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
      updateLedger: () => {},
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
      updateLedger: () => {},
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
            code: '9991', name: '測試甲', market: '上市',
            prevClose: '100', lastClose: '99', pct: '-1.00%', lane: '安靜',
            reason: '假入選理由一',
            currFin: '2026第三季：營收 3,300千元、毛利率 30%、營益率 15%',
            prevFin: '2025第三季：營收 3,000千元、毛利率 28%、營益率 12%',
            catalyst: '法說會', catalystDate: '2027-01-06', catalystUrl: 'https://example.com/mops/9991',
            peer: '優於 9992 測試乙', invalidation: '跌破季線',
          },
          {
            code: '9992', name: '測試乙', market: '上櫃',
            prevClose: '200', lastClose: '193', pct: '-3.50%', lane: '反轉',
            reason: '假入選理由二',
            currFin: '2026第三季：營收 6,600千元、毛利率 25%、營益率 10%',
            prevFin: '2025第三季：營收 6,000千元、毛利率 24%、營益率 9%',
            catalyst: '法說會', catalystDate: '2027-01-07', catalystUrl: 'https://example.com/mops/9992',
            peer: '優於 9991 測試甲', invalidation: '跌破月線',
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
    const badJson = Buffer.from(JSON.stringify([{ ticker: '9991' }]))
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
      updateLedger: () => {},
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
      updateLedger: () => {},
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
      updateLedger: () => {},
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

    const failBuilder = '#!/usr/bin/env python3\nimport sys\nsys.exit(1)\n'
    writeFile(f.root, DEFAULT_AMBUSH_DATA_BUILDER_REL, failBuilder)
    const failRes = ensureAmbushData({ podcastDir: f.root, episode: 'ep86', selectionDate: '2027-01-01', closeDate: '2026-12-31' })
    assert.equal(failRes.ok, false)
    assert.equal(fs.readFileSync(markerPath, 'utf8'), 'original-bytes')
    assert.equal(fs.existsSync(staleDir), false, 'stale .building-* (>1h) must be removed')
    assert.equal(fs.existsSync(freshDir), true, 'fresh .building-* (<1h) must be kept')
    assert.equal(fs.existsSync(otherDir), true, 'unrelated hidden dir must be kept')
    assert.equal(fs.readdirSync(parentAbs).some(n => n.startsWith('.building-2026-12-31-')), false)

    // Pinning happens DURING build -> swap aborted, liveDir untouched, temp dir discarded
    const pinDuringBuild = `#!/usr/bin/env python3
import argparse, hashlib, json, pathlib
p = argparse.ArgumentParser()
p.add_argument('--air-date', required=True)
p.add_argument('--out', required=True)
p.add_argument('--episode', default='')
p.add_argument('--cache-dir', default='')
p.add_argument('--deadline-seconds', type=float, default=0.0)
p.add_argument('--holidays', action='append', default=[])
args = p.parse_args()
out = pathlib.Path(args.out)
out.mkdir(parents=True, exist_ok=True)
files = {}
for key, name in [('market', '6-選股料-1-全市場.csv'), ('events', '6-選股料-2-下週事件.csv'), ('financials', '6-選股料-3-財報.csv')]:
    raw = b'code,name\\n9991,x\\n'
    (out / name).write_bytes(raw)
    files[key] = {'name': name, 'sha256': hashlib.sha256(raw).hexdigest(), 'rows': 1}
(out / '6-選股料-0-資料說明.json').write_text(json.dumps({'schema': 'ambush-data/v1', 'files': files, 'sources': []}, ensure_ascii=False))
root = pathlib.Path(${JSON.stringify(f.root)})
iss_path = root / 'ep86/late-pin.json'
iss_path.parent.mkdir(parents=True, exist_ok=True)
iss_path.write_text(json.dumps({'source_refs': [{'role': 'AMBUSH_DATA', 'path': 'data/ambush-data/2026-12-31/6-選股料-0-資料說明.json'}]}))
idx_path = root / ${JSON.stringify(CANONICAL_RESEARCH_MAINLINE_INDEX)}
idx = json.loads(idx_path.read_text())
idx['entries'].append({'episode': 'ep86', 'issuance_ref': {'path': 'ep86/late-pin.json', 'sha256': '0'*64}})
idx_path.write_text(json.dumps(idx))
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
    writeFile(f.root, DEFAULT_AMBUSH_DATA_BUILDER_REL, '#!/usr/bin/env python3\nimport sys\nsys.exit(1)\n')
    const failed = ensureAmbushData({ podcastDir: f.root, episode: 'ep86', selectionDate: '2027-01-01', closeDate: '2026-12-31' })
    assert.equal(failed.ok, false)
    assert.equal(fs.existsSync(staleKept), true, 'stale .replacing-* must NOT be removed when live dir is missing/failed')
  }
})

// ---------------------------------------------------------------------------
// 17. JP-92: Real build-ambush-data.py + real cross-year holiday fixture
// ---------------------------------------------------------------------------
test('17. JP-92 真 build-ambush-data.py 搭配兩年合一休市表，不卡休市表而停在抓收盤連線', async t => {
  const f = makeTempPodcast(t, { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v4', revealEpisode: 'ep85', revealAirDate: '2027-01-01' })
  writeFile(f.root, DEFAULT_AMBUSH_DATA_BUILDER_REL, fs.readFileSync(path.join(REPO_PODCAST, DEFAULT_AMBUSH_DATA_BUILDER_REL)))
  writeFile(f.root, 'tools/lib/shared_rules.py', fs.readFileSync(path.join(REPO_PODCAST, 'tools/lib/shared_rules.py')))
  writeFile(f.root, 'tools/lib/shared-rules.json', fs.readFileSync(path.join(REPO_PODCAST, 'tools/lib/shared-rules.json')))
  writeFile(f.root, 'tools/lib/emergency-closures.json', fs.readFileSync(path.join(REPO_PODCAST, 'tools/lib/emergency-closures.json')))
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
  t.diagnostic(`ensureAmbushData real build-ambush-data elapsed: ${Math.round(elapsedMs)}ms`)

  assert.equal(res.ok, false)
  assert.equal(res.status, 'DATA_UNAVAILABLE')
  assert.equal(res.code, 'DATA_UNAVAILABLE')
  assert.match(res.message, /build-ambush-data 失敗.*exit=2.*STOPPED:/u)
  assert.doesNotMatch(res.message, /休市表|不認得|JSON 格式|不得外推/u)
  assert.match(res.message, /urlopen error|Connection refused|Operation not permitted|Tunnel connection failed|Cannot connect|Errno/iu)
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
    fs.writeFileSync(builderPath, fs.readFileSync(builderPath, 'utf8').replace("'2026-12-31' if args.air_date == '2027-01-01' else args.air_date", "'2027-01-08'"))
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

// ---------------------------------------------------------------------------
// 20. JP-130: Post-hoc EP86 backfill missing fields ('沒有') — strict guards
// ---------------------------------------------------------------------------
function makeJp130SimulationFetcher(root, { closedDates = new Set(['20261225', '20270101']), withCorporateAction = false, missingClose = false, missingOpen = false } = {}) {
  fs.mkdirSync(path.join(root, 'data/raw'), { recursive: true })
  const calls = []
  const fetcher = async (url, key, options) => {
    calls.push({ url, key })
    assert.equal(options.forceRefresh, true)
    const params = new URL(url).searchParams
    const date = params.get('date')?.replaceAll('/', '')
    const closed = date ? closedDates.has(date) : false
    const strDate = params.get('strDate') ?? params.get('startDate') ?? '20251231'
    const endDate = params.get('endDate') ?? '20270108'
    const base = { stat: 'OK', strDate, endDate, fields: ['恢復買賣日期', '股票代號'], data: [] }
    let json
    if (key.includes('benchmark')) {
      json = { date, stat: 'OK', tables: [{ title: '報酬指數(臺灣證券交易所)', fields: ['報酬指數', '收盤指數'], data: [['發行量加權股價報酬指數', '100']] }] }
    } else if (key.includes('twse_actions')) {
      json = {
        ...base,
        strDate,
        endDate,
        fields: ['資料日期', '股票代號', '權值+息值', '權/息', '詳細資料'],
        data: withCorporateAction ? [['116年01月06日', '9998', '1.00', '息', '現金股利 1.00 元']] : [],
      }
    } else if (key.includes('exright')) {
      json = [{ SecuritiesCompanyCode: '9999', ExRrightsExDividendDate: '1150102', CashDividend: '0', StockDividendRatio: '0', SubscriptionRatioToNewSharesIssued: '0', SubscriptionPricePerShare: '0' }]
    } else if (key.includes('twseReduction')) {
      json = { ...base, title: '上市公司減資恢復買賣參考價格' }
    } else if (key.includes('twsePar')) {
      json = { ...base, title: '上市公司變更股票面額恢復買賣參考價格', params: { action: 'TWTB8U', startDate: base.strDate, endDate: base.endDate, response: 'json' } }
    } else if (key.includes('tpexSuspension')) {
      const data = date === '2026' ? [[1, '上櫃股票', '9999', '假股甲', '115/01/01', '8:00', '-', '-']] : []
      json = { date, stat: 'ok', tables: [{ date, totalCount: data.length, fields: ['編號', '有價證券類別', '有價證券代號', '有價證券名稱', '暫停交易日期', '暫停交易時間', '恢復交易日期', '恢復交易時間'], data }] }
    } else if (key.includes('twse_')) {
      const isExit = date === '20270108' || date === '20261231'
      const isRevealExit = date === '20270108'
      const isEntry = date === '20270104'
      json = closed
        ? { date, stat: '很抱歉，沒有符合條件的資料!' }
        : {
          date,
          stat: 'OK',
          tables: [{
            title: '每日收盤行情',
            fields: ['證券代號', '證券名稱', '開盤價', '收盤價'],
            data: (missingClose && isRevealExit) ? [['9999', '假股甲', '10', '10']] : [['9998', '假股甲', missingOpen && isEntry ? '--' : '100', isExit ? '106' : '99']],
          }],
        }
    } else if (key.includes('tpex_')) {
      const isExit = date === '20270108' || date === '20261231'
      json = {
        date,
        stat: 'ok',
        tables: [{
          title: '上櫃股票行情',
          fields: ['代號', '名稱', '開盤', '收盤'],
          data: closed ? [] : [['9997', '假股乙', '200', isExit ? '224' : '193']],
        }],
      }
    } else {
      assert.fail(`unexpected jp130 simulationFetcher key: ${key}`)
    }
    const raw = JSON.stringify(json)
    const raw_sha256 = sha(Buffer.from(raw, 'utf8'))
    const target = path.join(root, 'data/raw', `${raw_sha256}.json`)
    if (!fs.existsSync(target)) fs.writeFileSync(target, raw, { flag: 'wx' })
    return { json, raw_sha256 }
  }
  return { fetcher, calls }
}

const JP130_ALL_SEVEN_FIELDS = [
  'discovery_source',
  'deep_dived',
  'catalyst_date',
  'catalyst_source_url',
  'current_period_metrics',
  'prior_period_metrics',
  'peer_comparison',
]

function setupJp130Episode(t, {
  episode = 'ep86',
  airDate = '2027-01-01',
  policyVersion = 'v4',
  entryDate = '2027-01-04',
  exitDate = '2027-01-08',
  skippedClosedDates = [],
  revealEpisode = 'ep87',
  revealAirDate = '2027-01-08',
  priorCloseDate = '2026-12-24',
  currentCloseDate = '2026-12-31',
  catalystDate = '2027-01-06',
  missedAt = '2027-01-02T00:05:00+08:00',
  receivedAt = '2027-01-01T13:37:00+08:00',
  ownerApprovedAt = '2027-01-01 14:22',
  rulingDate = '2027-01-02',
  revision = 2,
} = {}) {
  const f = makeTempPodcast(t, { episode, airDate, policyVersion, revealEpisode, revealAirDate })
  const missedSettlement = {
    contract_version: 'research-mainline-shadow-settlement-v1',
    strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
    episode,
    cohort_kind: 'WEEKLY',
    sequence: 1,
    settled_at: missedAt,
    issuance_ref: null,
    price_evidence_ref: null,
    status: 'MISSED_ISSUANCE',
    window: null,
    results: [],
    reason: '週五 23:59 前未發行',
    source_refs: [],
  }
  const missedRef = writeFile(f.root, `${episode}/research-mainline-shadow-settlement.json`, jsonBuf(missedSettlement))
  const idx = JSON.parse(fs.readFileSync(path.join(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
  idx.entries.push({
    episode, cohort_kind: 'WEEKLY', sequence: 1, selection_date: airDate,
    issuance_ref: null, settlement_ref: { path: missedRef.path, sha256: missedRef.sha256 },
  })
  writeFile(f.root, CANONICAL_RESEARCH_MAINLINE_INDEX, jsonBuf(idx))

  const roundDir = `data/drive-received/${episode}/r${revision}`
  const revRef = writeFile(f.root, `${roundDir}/candidate-review.md`, `# ${episode} r${revision} 假收稿原檔\n推測事件日：${catalystDate}\n`)
  const scrRef = writeFile(f.root, `${roundDir}/broadcast-script.md`, `假逐字稿 ${episode} r${revision}：假股甲與假股乙\n`)
  const recRef = writeFile(f.root, `${roundDir}/receipt.json`, jsonBuf({
    episode, revision, complete: true, at: receivedAt,
    files: [
      { name: 'candidate-review.md', sha256: revRef.sha256, bytes: revRef.bytes },
      { name: 'broadcast-script.md', sha256: scrRef.sha256, bytes: scrRef.bytes },
    ],
  }))
  const cardRef = writeFile(f.root, `data/evidence/${episode}/broadcast-card.png`, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]))
  const audioRef = writeFile(f.root, `data/evidence/${episode}/published-audio.json`, jsonBuf({
    episode, published_at: `${airDate}T20:00:00+08:00`, duration_sec: 1234, source: 'fixture-audio',
  }))

  const makeIssuance = (overrides = {}) => ({
    contract_version: RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
    strategy_id: RESEARCH_MAINLINE_STRATEGY_ID,
    episode,
    cohort_kind: 'WEEKLY',
    sequence: 1,
    status: 'FROZEN',
    selection_date: airDate,
    issued_at: receivedAt,
    evidence_as_of: airDate,
    policy_ref: f.policyRef,
    selection_provenance: {
      picker_channel: '寫稿對話',
      picker_model: 'claude-test-model',
      owner_approved_at: ownerApprovedAt,
      revision,
      received_at: receivedAt,
      issued_at_inferred: true,
      verifier_tool_sha256: null,
    },
    candidate_pool: [
      { stock_id: '9998', name: '假股甲', market: 'TWSE', discovery_source: '下週有法說或公告', deep_dived: true, prior_week_return_pct: -1, decision_reason: '假入選候選原因' },
      { stock_id: '9997', name: '假股乙', market: 'TPEx', discovery_source: '同一條供應鏈', deep_dived: true, prior_week_return_pct: -3.5, decision_reason: '假未入選原因' },
    ],
    execution: {
      entry_date: entryDate,
      entry_timing: 'FIRST_TRADING_DAY_OPEN',
      exit_date: exitDate,
      skipped_closed_dates: skippedClosedDates,
      friday_close_entry_allowed: false,
    },
    calls: [{
      kind: 'STOCK',
      stock_id: '9998',
      name: '假股甲',
      market: 'TWSE',
      editorial_label: 'AMBUSH',
      prior_close_date: priorCloseDate,
      prior_close: 100,
      current_close_date: currentCloseDate,
      current_close: 99,
      prior_week_return_pct: -1,
      price_lane: 'QUIET',
      selection_reason: '假入選理由',
      current_period_metrics: '2026Q3 營收 3,300 千元',
      prior_period_metrics: '2025Q3 營收 3,000 千元',
      next_week_catalyst: '下週法說會（假事件）',
      catalyst_date: catalystDate,
      catalyst_source_url: 'https://example.com/mops/9998',
      peer_comparison: '優於 9997 假股乙',
      invalidation: '跌破季線即失效',
    }],
    source_refs: [
      { role: 'CANDIDATE_REVIEW', path: revRef.path, sha256: revRef.sha256 },
      { role: 'BROADCAST_SCRIPT', path: scrRef.path, sha256: scrRef.sha256 },
      { role: 'DELIVERY_RECEIPT', path: recRef.path, sha256: recRef.sha256 },
      { role: 'CALENDAR', path: f.calRef.path, sha256: f.calRef.sha256 },
    ],
    ...overrides,
  })

  const makeRuling = (missingFieldsAllowed, overrides = {}) => ({
    ruling: {
      date: rulingDate,
      source_type: 'OWNER_OPTION_RULING_RELAYED',
      owner_words_verbatim: false,
      summary: '假測試裁決：同意補登缺失欄位寫沒有',
      relay_evidence: 'jp130-fixture-relay',
    },
    issuance_produced_at: receivedAt,
    issued_at_simulated: true,
    ...(missingFieldsAllowed === undefined ? {} : { missing_fields_allowed: missingFieldsAllowed }),
    received_original_path: revRef.path,
    broadcast_card_path: cardRef.path,
    published_audio_metadata_path: audioRef.path,
    ...overrides,
  })

  const applyMissing = (iss, fields) => {
    const copy = structuredClone(iss)
    const set = new Set(fields)
    if (set.has('discovery_source')) copy.candidate_pool[0].discovery_source = '沒有'
    if (set.has('deep_dived')) copy.candidate_pool[0].deep_dived = '沒有'
    if (set.has('catalyst_date')) copy.calls[0].catalyst_date = '沒有'
    if (set.has('catalyst_source_url')) copy.calls[0].catalyst_source_url = '沒有'
    if (set.has('current_period_metrics')) copy.calls[0].current_period_metrics = '沒有'
    if (set.has('prior_period_metrics')) copy.calls[0].prior_period_metrics = '沒有'
    if (set.has('peer_comparison')) copy.calls[0].peer_comparison = '沒有'
    return copy
  }

  const pinIssuance = (issOrBuf) => {
    const raw = Buffer.isBuffer(issOrBuf) ? issOrBuf : jsonBuf(issOrBuf)
    const digest = createHash('sha256').update(raw).digest('hex')
    return writeFile(f.root, 'data/research-mainline-backfill-pin.json', jsonBuf({ episode: 'ep86', issuance_sha256: digest }))
  }

  return { f, revRef, scrRef, recRef, cardRef, audioRef, makeIssuance, makeRuling, applyMissing, pinIssuance }
}

test('20. JP-130 EP86 事後補登：缺四欄 dry-run/write/checker/冪等重跑；非 EP86 鎖死；時間閘門 14:00', async t => {
  const fourMissing = ['discovery_source', 'deep_dived', 'catalyst_date', 'catalyst_source_url']
  const afterExit = new Date('2027-01-08T14:00:00+08:00')
  const beforeExit = new Date('2027-01-08T13:59:59+08:00')

  await withMockDateNow(afterExit.getTime(), async () => {
    // 01-04: EP86 happy path + idempotent rerun
    {
      const ctx = setupJp130Episode(t)
      const iss = ctx.applyMissing(ctx.makeIssuance({
        unverified_notes: ['稿上推估催化日 2027-01-06，未搬入 catalyst_date'],
      }), fourMissing)
      const issPath = path.join(ctx.f.root, 'ep86-missing-4.json')
      const rulingPath = path.join(ctx.f.root, 'ep86-ruling.json')
      fs.writeFileSync(issPath, jsonBuf(iss))
      const pinRef = ctx.pinIssuance(iss)
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(fourMissing)))
      const args = ['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath]
      const sim = makeJp130SimulationFetcher(ctx.f.root)

      // R6: repo's real pin file matches expected schema (no stock code/name)
      const realPin = JSON.parse(fs.readFileSync(path.join(REPO_PODCAST, 'data/research-mainline-backfill-pin.json'), 'utf8'))
      assert.equal(realPin.episode, 'ep86')
      assert.match(realPin.issuance_sha256, /^[a-f0-9]{64}$/u)

      // 23: Before 2027-01-08 14:00 MUST block BEFORE calling fetcher
      await assert.rejects(
        () => recordMainlineCorrectionAsync([...args, '--write'], ctx.f.root, { now: beforeExit, fetcher: sim.fetcher }),
        /2027-01-08.*14:00/,
      )
      assert.equal(sim.calls.length, 0)

      // 01: dry-run leaves index and correction dir untouched, and forwards injected now to collectScan (R5 minor 4)
      const indexBefore = fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX))
      let seenCollectNow = null
      const spyCollectScan = opts => { seenCollectNow = opts.now; return collectLockedScan(opts) }
      const dry = await recordMainlineCorrectionAsync([...args, '--dry-run'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher, collectScan: spyCollectScan })
      assert.equal(dry.status, 'CLOSED_POSITIONS')
      assert.equal(dry.backfill_kind, '事後補登')
      assert.deepEqual(dry.missing_fields_allowed, fourMissing)
      assert.equal(seenCollectNow instanceof Date && seenCollectNow.getTime() === afterExit.getTime(), true, 'collectScan must receive injected now')
      assert.deepEqual(fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)), indexBefore)
      assert.equal(fs.existsSync(path.join(ctx.f.root, 'data/strategy-evaluation/research-mainline-owner-corrections')), false)

      // 02-03: write persists backfill_kind, three evidence refs, original entries unchanged, 6% 平手
      const wrote = await recordMainlineCorrectionAsync([...args, '--write'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher })
      assert.equal(wrote.status, 'CLOSED_POSITIONS')
      assert.equal(wrote.backfill_kind, '事後補登')
      assert.equal(wrote.received_original_ref.sha256, ctx.revRef.sha256)
      assert.equal(wrote.broadcast_card_ref.sha256, ctx.cardRef.sha256)
      assert.equal(wrote.published_audio_metadata_ref.sha256, ctx.audioRef.sha256)
      const savedIdx = JSON.parse(fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
      assert.deepEqual(savedIdx.entries, JSON.parse(indexBefore.toString('utf8')).entries)
      assert.equal(savedIdx.owner_corrections.length, 1)
      const savedIss = JSON.parse(fs.readFileSync(path.join(ctx.f.root, wrote.issuance_ref.path), 'utf8'))
      assert.equal(savedIss.candidate_pool[0].discovery_source, '沒有')
      assert.equal(savedIss.candidate_pool[0].deep_dived, '沒有')
      assert.equal(savedIss.calls[0].catalyst_date, '沒有')
      assert.equal(savedIss.calls[0].catalyst_source_url, '沒有')
      const savedSet = JSON.parse(fs.readFileSync(path.join(ctx.f.root, wrote.settlement_ref.path), 'utf8'))
      assert.equal(savedSet.results[0].return_pct, 6)
      assert.equal(savedSet.results[0].verdict, '平手')
      const checked = checkResearchMainlineStrategyState(ctx.f.root, 'ep86')
      assert.equal(checked.target_terminal_status, 'CLOSED_POSITIONS')

      // 04: rerun returns ALREADY_CORRECTED
      const rerun = await recordMainlineCorrectionAsync([...args, '--write'], ctx.f.root, { now: new Date('2027-01-08T14:05:00+08:00'), fetcher: sim.fetcher })
      assert.equal(rerun.status, 'ALREADY_CORRECTED')
      assert.equal(rerun.written, false)
      assert.equal(JSON.parse(fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8')).owner_corrections.length, 1)

      // 20: tampering any of the three evidence files fails readback SHA check
      for (const [label, ref] of [
        ['received_original', ctx.revRef],
        ['broadcast_card', ctx.cardRef],
        ['published_audio_metadata', ctx.audioRef],
      ]) {
        const abs = path.join(ctx.f.root, ref.path)
        const orig = fs.readFileSync(abs)
        fs.writeFileSync(abs, Buffer.concat([orig, Buffer.from('x')]))
        assert.throws(() => checkResearchMainlineStrategyState(ctx.f.root, 'ep86'), /SHA|不一致/, `${label} tamper must fail`)
        fs.writeFileSync(abs, orig)
      }
      assert.equal(checkResearchMainlineStrategyState(ctx.f.root, 'ep86').target_terminal_status, 'CLOSED_POSITIONS')

      // R6/R7: tampering (valid 64-hex diff), wrong episode, or removing pin file after write breaks ledger check
      const pinAbs = path.join(ctx.f.root, pinRef.path)
      const pinOrig = fs.readFileSync(pinAbs)
      const pinObj = JSON.parse(pinOrig.toString('utf8'))
      const flippedSha = `${pinObj.issuance_sha256[0] === '0' ? '1' : '0'}${pinObj.issuance_sha256.slice(1)}`
      assert.equal(flippedSha.length, 64)
      fs.writeFileSync(pinAbs, jsonBuf({ ...pinObj, issuance_sha256: flippedSha }))
      assert.throws(() => checkResearchMainlineStrategyState(ctx.f.root, 'ep86'), /這不是核過的那一份 EP86 發行檔/)
      fs.writeFileSync(pinAbs, jsonBuf({ ...pinObj, episode: 'ep87' }))
      assert.throws(() => checkResearchMainlineStrategyState(ctx.f.root, 'ep86'), /這不是核過的那一份 EP86 發行檔/)
      fs.rmSync(pinAbs)
      assert.throws(() => checkResearchMainlineStrategyState(ctx.f.root, 'ep86'), /這不是核過的那一份 EP86 發行檔/)
      fs.writeFileSync(pinAbs, pinOrig)
      assert.equal(checkResearchMainlineStrategyState(ctx.f.root, 'ep86').target_terminal_status, 'CLOSED_POSITIONS')

      // 21: rerun with altered ruling auth / list / evidence / issuance MUST NOT return ALREADY_CORRECTED
      const badRuling1 = path.join(ctx.f.root, 'ruling-no-allow.json')
      fs.writeFileSync(badRuling1, jsonBuf(ctx.makeRuling(undefined, {
        received_original_path: undefined, broadcast_card_path: undefined, published_audio_metadata_path: undefined,
      })))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', badRuling1, '--write'], ctx.f.root, { now: new Date('2027-01-08T14:10:00+08:00'), fetcher: sim.fetcher }),
        /已補登過|missing_fields_allowed|沒有/,
      )
      const badRuling2 = path.join(ctx.f.root, 'ruling-extra-allow.json')
      fs.writeFileSync(badRuling2, jsonBuf(ctx.makeRuling([...fourMissing, 'peer_comparison'])))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', badRuling2, '--write'], ctx.f.root, { now: new Date('2027-01-08T14:10:00+08:00'), fetcher: sim.fetcher }),
        /已補登過/,
      )
      const altCard = writeFile(ctx.f.root, 'data/evidence/ep86/broadcast-card-alt.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x99]))
      const badRuling3 = path.join(ctx.f.root, 'ruling-alt-card.json')
      fs.writeFileSync(badRuling3, jsonBuf(ctx.makeRuling(fourMissing, { broadcast_card_path: altCard.path })))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', badRuling3, '--write'], ctx.f.root, { now: new Date('2027-01-08T14:10:00+08:00'), fetcher: sim.fetcher }),
        /已補登過/,
      )
      const issChangedPath = path.join(ctx.f.root, 'ep86-missing-4-changed.json')
      const issChanged = structuredClone(iss)
      issChanged.calls[0].selection_reason = '改過的理由'
      fs.writeFileSync(issChangedPath, jsonBuf(issChanged))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issChangedPath, '--ruling-file', rulingPath, '--write'], ctx.f.root, { now: new Date('2027-01-08T14:10:00+08:00'), fetcher: sim.fetcher }),
        /已補登過/,
      )
      // R2 major 2: changing issuance_produced_at or issued_at_simulated MUST NOT return ALREADY_CORRECTED
      const badRulingProduced = path.join(ctx.f.root, 'ruling-alt-produced.json')
      fs.writeFileSync(badRulingProduced, jsonBuf(ctx.makeRuling(fourMissing, {
        issuance_produced_at: '2027-01-01T13:38:00+08:00',
      })))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', badRulingProduced, '--write'], ctx.f.root, { now: new Date('2027-01-08T14:10:00+08:00'), fetcher: sim.fetcher }),
        /已補登過/,
      )
      const badRulingSim = path.join(ctx.f.root, 'ruling-alt-sim.json')
      fs.writeFileSync(badRulingSim, jsonBuf(ctx.makeRuling(fourMissing, {
        issued_at_simulated: false,
      })))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', badRulingSim, '--write'], ctx.f.root, { now: new Date('2027-01-08T14:10:00+08:00'), fetcher: sim.fetcher }),
        /已補登過/,
      )
    }

    // R3 major: backfill rerun MUST compare optional --picks-file and --received-review presence & SHA
    {
      const ctx = setupJp130Episode(t)
      const pubOk = writeFile(ctx.f.root, 'published-ok.md', '- 代號：9998\n')
      const pubOther = writeFile(ctx.f.root, 'published-other.md', '- 代號：9997\n')
      const pubRef = { path: 'data/strategy-evaluation/research-mainline-owner-corrections/000001/published-picks.md', sha256: pubOk.sha256 }
      const iss = ctx.applyMissing(ctx.makeIssuance({
        source_refs: [
          { role: 'CANDIDATE_REVIEW', path: ctx.revRef.path, sha256: ctx.revRef.sha256 },
          { role: 'BROADCAST_SCRIPT', path: ctx.scrRef.path, sha256: ctx.scrRef.sha256 },
          { role: 'DELIVERY_RECEIPT', path: ctx.recRef.path, sha256: ctx.recRef.sha256 },
          { role: 'CALENDAR', path: ctx.f.calRef.path, sha256: ctx.f.calRef.sha256 },
          { role: 'PUBLISHED_PICKS', path: pubRef.path, sha256: pubRef.sha256 },
        ],
      }), fourMissing)
      const issPath = path.join(ctx.f.root, 'ep86-with-picks.json')
      const rulingPath = path.join(ctx.f.root, 'ep86-with-picks-ruling.json')
      fs.writeFileSync(issPath, jsonBuf(iss))
      ctx.pinIssuance(iss)
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(fourMissing)))
      const sim = makeJp130SimulationFetcher(ctx.f.root)
      const baseArgs = ['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath]
      const okArgs = [...baseArgs, '--picks-file', path.join(ctx.f.root, pubOk.path), '--received-review', path.join(ctx.f.root, ctx.revRef.path)]

      const wrote = await recordMainlineCorrectionAsync([...okArgs, '--write'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher })
      assert.equal(wrote.published_picks_ref.sha256, pubOk.sha256)
      assert.equal(wrote.received_review_ref.sha256, ctx.revRef.sha256)

      const rerunOk = await recordMainlineCorrectionAsync([...okArgs, '--write'], ctx.f.root, { now: new Date('2027-01-08T14:05:00+08:00'), fetcher: sim.fetcher })
      assert.equal(rerunOk.status, 'ALREADY_CORRECTED')

      await assert.rejects(
        () => recordMainlineCorrectionAsync([...baseArgs, '--picks-file', path.join(ctx.f.root, pubOther.path), '--received-review', path.join(ctx.f.root, ctx.revRef.path), '--write'], ctx.f.root, { now: new Date('2027-01-08T14:06:00+08:00'), fetcher: sim.fetcher }),
        /已補登過/,
      )
      await assert.rejects(
        () => recordMainlineCorrectionAsync([...baseArgs, '--write'], ctx.f.root, { now: new Date('2027-01-08T14:06:00+08:00'), fetcher: sim.fetcher }),
        /已補登過/,
      )
      await assert.rejects(
        () => recordMainlineCorrectionAsync([...baseArgs, '--picks-file', path.join(ctx.f.root, pubOk.path), '--received-review', path.join(ctx.f.root, ctx.scrRef.path), '--write'], ctx.f.root, { now: new Date('2027-01-08T14:06:00+08:00'), fetcher: sim.fetcher }),
        /已補登過/,
      )
      await assert.rejects(
        () => recordMainlineCorrectionAsync([...baseArgs, '--picks-file', path.join(ctx.f.root, pubOk.path), '--received-review', path.join(ctx.f.root, 'no-such-review.md'), '--write'], ctx.f.root, { now: new Date('2027-01-08T14:06:00+08:00'), fetcher: sim.fetcher }),
        /ENOENT|no-such-review\.md/,
      )
    }

    // R5 B1: EP86 issuance with unauthorized '沒有' and ruling omitting all 4 new keys MUST reject before fetcher or writes
    {
      const ctx = setupJp130Episode(t)
      const iss = ctx.makeIssuance()
      iss.calls[0] = {
        kind: 'STOCK', stock_id: '9998', name: '假股甲', market: 'TWSE', editorial_label: 'AMBUSH',
        prior_close_date: '2026-12-24', prior_close: 100, current_close_date: '2026-12-31', current_close: 99,
        prior_week_return_pct: -1, price_lane: 'QUIET', selection_reason: '假入選理由',
        current_period_metrics: '2026Q3 營收 3,300 千元', prior_period_metrics: '2025Q3 營收 3,000 千元',
        next_week_catalyst: '下週法說會（假事件）', catalyst_date: '2027-01-06',
        catalyst_source_url: 'https://example.com/mops/9998', peer_comparison: '沒有', invalidation: '跌破季線即失效',
      }
      const ruling = {
        ruling: {
          date: '2027-01-02', source_type: 'OWNER_OPTION_RULING_RELAYED', owner_words_verbatim: false,
          summary: '假測試裁決：同意補登缺失欄位寫沒有', relay_evidence: 'jp130-fixture-relay',
        },
        issuance_produced_at: '2027-01-01T13:37:00+08:00',
        issued_at_simulated: true,
      }
      const issPath = path.join(ctx.f.root, 'ep86-unauth-missing.json')
      const rulingPath = path.join(ctx.f.root, 'ep86-unauth-ruling.json')
      fs.writeFileSync(issPath, jsonBuf(iss))
      fs.writeFileSync(rulingPath, jsonBuf(ruling))
      const idxBefore = fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX))
      const sim = makeJp130SimulationFetcher(ctx.f.root)
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath, '--write'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
        /peer_comparison.*missing_fields_allowed/,
      )
      assert.equal(sim.calls.length, 0)
      assert.deepEqual(fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)), idxBefore)
      assert.equal(fs.existsSync(path.join(ctx.f.root, 'data/strategy-evaluation/research-mainline-owner-corrections')), false)
    }

    // EP86-only lock: ep84 and ep87 MUST be rejected even with valid ruling & 3 evidence files
    for (const other of [
      { episode: 'ep84', airDate: '2026-12-25', policyVersion: 'v3', entryDate: '2026-12-28', exitDate: '2026-12-31', skippedClosedDates: ['2027-01-01'], revealEpisode: 'ep85', revealAirDate: '2026-12-31', priorCloseDate: '2026-12-18', currentCloseDate: '2026-12-24', catalystDate: '2026-12-29', missedAt: '2026-12-26T00:05:00+08:00', receivedAt: '2026-12-25T13:37:00+08:00', ownerApprovedAt: '2026-12-25 14:22', rulingDate: '2026-12-26' },
      { episode: 'ep87', airDate: '2027-01-08', policyVersion: 'v4', entryDate: '2027-01-11', exitDate: '2027-01-15', skippedClosedDates: [], revealEpisode: 'ep88', revealAirDate: '2027-01-15', priorCloseDate: '2026-12-31', currentCloseDate: '2027-01-08', catalystDate: '2027-01-13', missedAt: '2027-01-09T00:05:00+08:00', receivedAt: '2027-01-08T13:37:00+08:00', ownerApprovedAt: '2027-01-08 14:22', rulingDate: '2027-01-09' },
    ]) {
      const ctx = setupJp130Episode(t, other)
      const iss = ctx.applyMissing(ctx.makeIssuance(), fourMissing)
      const issPath = path.join(ctx.f.root, `${other.episode}-missing.json`)
      const rulingPath = path.join(ctx.f.root, `${other.episode}-ruling.json`)
      fs.writeFileSync(issPath, jsonBuf(iss))
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(fourMissing)))
      const sim = makeJp130SimulationFetcher(ctx.f.root)
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', other.episode, '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath, '--dry-run'], ctx.f.root, { now: new Date('2027-01-16T10:00:00+08:00'), fetcher: sim.fetcher }),
        /只限 ep86|ep86/i,
      )
      assert.equal(sim.calls.length, 0)
    }
  })
})

test('21. JP-130 七欄逐一驗證、平常入帳完全不放寬、占位字與必要欄防護、三份證據缺件與空檔', async t => {
  const afterExit = new Date('2027-01-08T14:00:00+08:00')
  await withMockDateNow(afterExit.getTime(), async () => {
    // 05-06: each of 7 fields individually + all 7 together
    for (const field of JP130_ALL_SEVEN_FIELDS) {
      const ctx = setupJp130Episode(t)
      const iss = ctx.applyMissing(ctx.makeIssuance(), [field])
      const issPath = path.join(ctx.f.root, `one-${field}.json`)
      const rulingPath = path.join(ctx.f.root, `ruling-${field}.json`)
      fs.writeFileSync(issPath, jsonBuf(iss))
      ctx.pinIssuance(iss)
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling([field])))
      const sim = makeJp130SimulationFetcher(ctx.f.root)
      const dry = await recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath, '--dry-run'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher })
      assert.equal(dry.status, 'CLOSED_POSITIONS', `single missing field ${field} should pass`)
    }
    {
      const ctx = setupJp130Episode(t)
      const iss = ctx.applyMissing(ctx.makeIssuance(), JP130_ALL_SEVEN_FIELDS)
      const issPath = path.join(ctx.f.root, 'all-seven.json')
      const rulingPath = path.join(ctx.f.root, 'ruling-all-seven.json')
      fs.writeFileSync(issPath, jsonBuf(iss))
      ctx.pinIssuance(iss)
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(JP130_ALL_SEVEN_FIELDS)))
      const sim = makeJp130SimulationFetcher(ctx.f.root)
      const wrote = await recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath, '--write'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher })
      assert.equal(wrote.status, 'CLOSED_POSITIONS')
      assert.deepEqual(wrote.missing_fields_allowed, JP130_ALL_SEVEN_FIELDS)
    }

    // 07: only current_period_metrics allowed, prior_period_metrics also '沒有' -> reject naming prior_period_metrics
    {
      const ctx = setupJp130Episode(t)
      const iss = ctx.applyMissing(ctx.makeIssuance(), ['current_period_metrics', 'prior_period_metrics'])
      const issPath = path.join(ctx.f.root, 'partial-metrics.json')
      const rulingPath = path.join(ctx.f.root, 'ruling-partial.json')
      fs.writeFileSync(issPath, jsonBuf(iss))
      ctx.pinIssuance(iss)
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(['current_period_metrics'])))
      const sim = makeJp130SimulationFetcher(ctx.f.root)
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath, '--dry-run'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
        /prior_period_metrics.*沒有/,
      )
    }

    // 08-09: Normal v4 issuance rejects every single one of the 7 fields set to '沒有'
    {
      const ctx = setupJp130Episode(t)
      const toolRef = writeFile(ctx.f.root, 'ep86/research-mainline-verifier-tool-2027-01-01.py', '# fake tool\n')
      const dataRef = writeFile(ctx.f.root, 'data/ambush-data/2026-12-31/6-選股料-0-資料說明.json', '{}')
      const normalBase = ctx.makeIssuance({
        issued_at: '2027-01-01T19:00:00+08:00',
        selection_provenance: {
          picker_channel: '寫稿對話',
          picker_model: 'claude-test-model',
          owner_approved_at: '2027-01-01 14:22',
          revision: 2,
          received_at: '2027-01-01T13:37:00+08:00',
          issued_at_inferred: false,
          verifier_tool_sha256: toolRef.sha256,
        },
        source_refs: [
          { role: 'CANDIDATE_REVIEW', path: ctx.revRef.path, sha256: ctx.revRef.sha256 },
          { role: 'BROADCAST_SCRIPT', path: ctx.scrRef.path, sha256: ctx.scrRef.sha256 },
          { role: 'DELIVERY_RECEIPT', path: ctx.recRef.path, sha256: ctx.recRef.sha256 },
          { role: 'CALENDAR', path: ctx.f.calRef.path, sha256: ctx.f.calRef.sha256 },
          { role: 'VERIFIER_TOOL', path: toolRef.path, sha256: toolRef.sha256 },
          { role: 'AMBUSH_DATA', path: dataRef.path, sha256: dataRef.sha256 },
        ],
      })
      validateResearchMainlineIssuance(normalBase, { policy: ctx.f.policy, calendar: ctx.f.calendar })
      // 平常週五入帳對照主線 d8fb32d3：同輸入收／擋與錯誤訊息必須逐字相同（含 peer_comparison 不詳/沒有/無/空白）
      const parityCases = [
        ['peer_comparison=不詳', i => { i.calls[0].peer_comparison = '不詳' }, null],
        ['peer_comparison=沒有', i => { i.calls[0].peer_comparison = '沒有' }, null],
        ['peer_comparison=無', i => { i.calls[0].peer_comparison = '無' }, 'issuance.calls[0].peer_comparison 不得寫「無」'],
        ['peer_comparison=空', i => { i.calls[0].peer_comparison = '' }, 'issuance.calls[0].peer_comparison 必須是非空字串'],
        ['peer_comparison=空白', i => { i.calls[0].peer_comparison = '   ' }, 'issuance.calls[0].peer_comparison 必須是非空字串'],
        ['discovery_source=沒有', i => { i.candidate_pool[0].discovery_source = '沒有' }, 'issuance.candidate_pool 必須同時出現「下週有法說或公告」與「同一條供應鏈」兩種來源'],
        ['deep_dived=沒有', i => { i.candidate_pool[0].deep_dived = '沒有' }, 'issuance.candidate_pool[0].deep_dived 必須是 boolean'],
        ['catalyst_date=沒有', i => { i.calls[0].catalyst_date = '沒有' }, 'issuance.calls[0].catalyst_date 必須是 YYYY-MM-DD'],
        ['catalyst_source_url=沒有', i => { i.calls[0].catalyst_source_url = '沒有' }, 'issuance.calls[0].catalyst_source_url 必須是合法網址（http:// 或 https://）：沒有'],
        ['invalidation=待補', i => { i.calls[0].invalidation = '待補' }, null],
        ['invalidation=空', i => { i.calls[0].invalidation = '' }, 'issuance.calls[0].invalidation 必須是非空字串'],
        ['invalidation=無', i => { i.calls[0].invalidation = '無' }, 'issuance.calls[0].invalidation 不得寫「無」'],
        ['peer_comparison+invalidation=空', i => { i.calls[0].peer_comparison = ''; i.calls[0].invalidation = '' }, 'issuance.calls[0].peer_comparison 必須是非空字串'],
        ['four_missing', i => Object.assign(i, ctx.applyMissing(i, ['discovery_source', 'deep_dived', 'catalyst_date', 'catalyst_source_url'])), 'issuance.candidate_pool[0].deep_dived 必須是 boolean'],
      ]
      const runValidate = (fn, iss, cal = ctx.f.calendar) => {
        try { fn(iss, { policy: ctx.f.policy, calendar: cal }); return { ok: true, message: null } }
        catch (err) { return { ok: false, message: err.message } }
      }
      for (const [label, mutate, expectedMsg] of parityCases) {
        const cand = structuredClone(normalBase)
        mutate(cand)
        const got = runValidate(validateResearchMainlineIssuance, cand)
        assert.deepEqual(got, { ok: expectedMsg === null, message: expectedMsg }, `normal parity mismatch: ${label}`)
      }
    }

    // 10: --from-round and CLOSED_CASH with missing_fields_allowed MUST reject
    {
      const ctx = setupJp130Episode(t)
      const rulingPath = path.join(ctx.f.root, 'ruling-cash.json')
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(['discovery_source'])))
      const cashIss = ctx.makeIssuance({ calls: [{ kind: 'CASH', reason: '本週無符合條件標的' }] })
      const cashPath = path.join(ctx.f.root, 'ep86-cash.json')
      fs.writeFileSync(cashPath, jsonBuf(cashIss))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_CASH', '--issuance', cashPath, '--ruling-file', rulingPath, '--dry-run'], ctx.f.root, { now: afterExit }),
        /CLOSED_POSITIONS|missing_fields_allowed/,
      )
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--from-round', 'r2', '--ambush-data', path.join(ctx.f.root, 'data/ambush-data/2026-12-31'), '--ruling-file', rulingPath, '--dry-run'], ctx.f.root, { now: afterExit }),
        /from-round|手寫|missing_fields_allowed/,
      )
    }

    // 11: bad ruling missing_fields_allowed values
    {
      const ctx = setupJp130Episode(t)
      const issPath = path.join(ctx.f.root, 'ep86-ds.json')
      fs.writeFileSync(issPath, jsonBuf(ctx.applyMissing(ctx.makeIssuance(), ['discovery_source'])))
      const sim = makeJp130SimulationFetcher(ctx.f.root)
      for (const [name, badAllow] of [
        ['absent', undefined],
        ['empty', []],
        ['unknown', ['not_a_field']],
        ['required', ['invalidation']],
        ['duplicate', ['discovery_source', 'discovery_source']],
      ]) {
        const rp = path.join(ctx.f.root, `ruling-bad-${name}.json`)
        const obj = ctx.makeRuling(badAllow)
        if (badAllow === undefined) {
          delete obj.received_original_path
          delete obj.broadcast_card_path
          delete obj.published_audio_metadata_path
        }
        fs.writeFileSync(rp, jsonBuf(obj))
        await assert.rejects(
          () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rp, '--dry-run'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
          /discovery_source|missing_fields_allowed|not_a_field|invalidation|重複|同時出現/,
          `badAllow=${name} must reject`,
        )
      }
    }

    // 12-16: exact '沒有' only (no null/' '/'無'/'不詳'/' 沒有'/'沒有 '); missing key; pool rules; deep_dived=false; bad catalyst date/url
    {
      const ctx = setupJp130Episode(t)
      const allow = ['discovery_source', 'deep_dived', 'catalyst_date', 'catalyst_source_url', 'current_period_metrics', 'prior_period_metrics', 'peer_comparison']
      const badPlaceholders = [null, '', '   ', '無', '不詳', ' 沒有', '沒有 ']
      for (const field of JP130_ALL_SEVEN_FIELDS) {
        for (const val of badPlaceholders) {
          const iss = ctx.makeIssuance()
          if (field === 'discovery_source' || field === 'deep_dived') iss.candidate_pool[0][field] = val
          else iss.calls[0][field] = val
          assert.throws(
            () => validateResearchMainlineIssuance(iss, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
            new RegExp(field),
            `${field}=${JSON.stringify(val)} must reject`,
          )
        }
      }
      // 13: missing key -> closed schema
      const missingKey = ctx.makeIssuance()
      delete missingKey.calls[0].catalyst_date
      assert.throws(
        () => validateResearchMainlineIssuance(missingKey, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
        /closed schema.*catalyst_date|missing=.*catalyst_date/,
      )
      // 14: all sources present but only one kind, even when discovery_source allowed -> reject
      const singleKind = ctx.makeIssuance()
      singleKind.candidate_pool[1].discovery_source = '下週有法說或公告'
      assert.throws(
        () => validateResearchMainlineIssuance(singleKind, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: ['discovery_source'] }),
        /同時出現/,
      )
      // 14b: candidate_pool with only 1 stock MUST still reject and say how many are missing
      const onePool = ctx.makeIssuance()
      onePool.candidate_pool = [onePool.candidate_pool[0]]
      assert.throws(
        () => validateResearchMainlineIssuance(onePool, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
        /至少要有 2 檔.*缺 1 檔/,
      )
      // 15: selected stock deep_dived=false even when deep_dived allowed -> reject
      const notDeep = ctx.makeIssuance()
      notDeep.candidate_pool[0].deep_dived = false
      assert.throws(
        () => validateResearchMainlineIssuance(notDeep, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: ['deep_dived'] }),
        /完整研究過/,
      )
      // 16: catalyst_date allowed but non-date / out-of-window / holiday; invalid URL
      for (const badDate of ['推估 2027-01-06', '2027-01-01', '2027-01-12']) {
        const bad = ctx.makeIssuance()
        bad.calls[0].catalyst_date = badDate
        assert.throws(
          () => validateResearchMainlineIssuance(bad, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: ['catalyst_date'] }),
          /catalyst_date/,
        )
      }
      const badUrl = ctx.makeIssuance()
      badUrl.calls[0].catalyst_source_url = 'not-a-url'
      assert.throws(
        () => validateResearchMainlineIssuance(badUrl, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: ['catalyst_source_url'] }),
        /catalyst_source_url/,
      )
    }

    // 17-18: required fields missing or placeholder; owner_approved_at strict on new path
    {
      const ctx = setupJp130Episode(t)
      const allow = ['discovery_source']
      for (const field of ['stock_id', 'name', 'selection_reason', 'next_week_catalyst', 'invalidation']) {
        const missing = ctx.makeIssuance()
        delete missing.calls[0][field]
        assert.throws(
          () => validateResearchMainlineIssuance(missing, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
          new RegExp(field),
        )
      }
      for (const field of ['name', 'selection_reason', 'next_week_catalyst', 'invalidation']) {
        for (const word of ['沒有', '不詳', '無', '缺件']) {
          const bad = ctx.makeIssuance()
          bad.calls[0][field] = word
          if (field === 'name') bad.candidate_pool[0].name = word
          assert.throws(
            () => validateResearchMainlineIssuance(bad, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
            new RegExp(field),
            `required ${field}=${word} must reject`,
          )
        }
      }
      for (const word of ['不詳', '沒有', '無', '缺件']) {
        const badDec = ctx.makeIssuance()
        badDec.candidate_pool[0].decision_reason = word
        assert.throws(
          () => validateResearchMainlineIssuance(badDec, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
          /decision_reason/,
        )
      }
      // R6: pinned SHA-256 blocks missing pin and any single-byte/content change (R6 B1, B2a, B2b, M1) before fetcher or writes
      {
        const pinFour = ['discovery_source', 'deep_dived', 'catalyst_date', 'catalyst_source_url']
        const baseIss = ctx.applyMissing(ctx.makeIssuance(), pinFour)
        const rulingPath = path.join(ctx.f.root, 'ep86-pin-ruling.json')
        fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(pinFour)))
        const baseIssPath = path.join(ctx.f.root, 'ep86-pin-base.json')
        fs.writeFileSync(baseIssPath, jsonBuf(baseIss))
        const sim = makeJp130SimulationFetcher(ctx.f.root)

        // Missing pin file
        const pinAbs = path.join(ctx.f.root, 'data/research-mainline-backfill-pin.json')
        fs.rmSync(pinAbs, { force: true })
        const snapMissing = snapshotTreeHashes(ctx.f.root)
        await assert.rejects(
          () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', baseIssPath, '--ruling-file', rulingPath, '--write'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
          /這不是核過的那一份 EP86 發行檔/,
        )
        assert.equal(sim.calls.length, 0)
        assert.deepEqual(snapshotTreeHashes(ctx.f.root), snapMissing)

        // Write pin for baseIss, then test B1/B2a/B2b/M1 tampered issuances
        ctx.pinIssuance(baseIss)
        const b1 = structuredClone(baseIss)
        b1.calls[0].current_period_metrics = '2025Q3 營收 3,000 千元'
        b1.calls[0].prior_period_metrics = '2026Q3 營收 3,300 千元'
        b1.calls[0].catalyst_date = '2027-01-06'
        const b2a = structuredClone(baseIss)
        b2a.candidate_pool[0].deep_dived = true
        const b2b = structuredClone(baseIss)
        b2b.selection_provenance.owner_approved_at = '2027-01-01 15:22'
        const r3Rev = writeFile(ctx.f.root, 'data/drive-received/ep86/r3/candidate-review.md', '# ep86 r3 假收稿\n')
        const r3Scr = writeFile(ctx.f.root, 'data/drive-received/ep86/r3/broadcast-script.md', '假逐字稿 ep86 r3\n')
        const r3Rec = writeFile(ctx.f.root, 'data/drive-received/ep86/r3/receipt.json', jsonBuf({
          episode: 'ep86', revision: 3, complete: true, at: '2027-01-01T13:37:00+08:00',
          files: [
            { name: 'candidate-review.md', sha256: r3Rev.sha256, bytes: r3Rev.bytes },
            { name: 'broadcast-script.md', sha256: r3Scr.sha256, bytes: r3Scr.bytes },
          ],
        }))
        const m1 = structuredClone(baseIss)
        m1.selection_provenance.revision = 3
        m1.source_refs = [
          { role: 'CANDIDATE_REVIEW', path: r3Rev.path, sha256: r3Rev.sha256 },
          { role: 'BROADCAST_SCRIPT', path: r3Scr.path, sha256: r3Scr.sha256 },
          { role: 'DELIVERY_RECEIPT', path: r3Rec.path, sha256: r3Rec.sha256 },
          { role: 'CALENDAR', path: ctx.f.calRef.path, sha256: ctx.f.calRef.sha256 },
        ]
        for (const [label, mutated] of [['B1-swapped', b1], ['B2a-deep', b2a], ['B2b-approved', b2b], ['M1-r3', m1]]) {
          const mp = path.join(ctx.f.root, `ep86-pin-${label}.json`)
          fs.writeFileSync(mp, jsonBuf(mutated))
          const snapBefore = snapshotTreeHashes(ctx.f.root)
          await assert.rejects(
            () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', mp, '--ruling-file', rulingPath, '--write'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
            /這不是核過的那一份 EP86 發行檔/,
            `${label} must be rejected by pin`,
          )
          assert.equal(sim.calls.length, 0)
          assert.deepEqual(snapshotTreeHashes(ctx.f.root), snapBefore)
        }
        // R7: trailing single space MUST fail (proves raw-byte SHA check, not re-serialized JSON)
        const wsPath = path.join(ctx.f.root, 'ep86-pin-trailing-space.json')
        fs.writeFileSync(wsPath, Buffer.concat([jsonBuf(baseIss), Buffer.from(' ')]))
        const snapWs = snapshotTreeHashes(ctx.f.root)
        await assert.rejects(
          () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', wsPath, '--ruling-file', rulingPath, '--write'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
          /這不是核過的那一份 EP86 發行檔/,
          'trailing space must be rejected by raw-byte pin check',
        )
        assert.equal(sim.calls.length, 0)
        assert.deepEqual(snapshotTreeHashes(ctx.f.root), snapWs)
      }
      for (const badApproved of ['還沒', '沒有', '不詳', '2027-01-01 25:00', '2027-02-30 10:00', '2027-02-30T10:00:00+08:00', '2027-01-01T24:00:00+08:00', '2027-01-01T10:60:00+08:00', '2027-01-01T10:00:60+08:00', '2027-01-01T10:00:00+25:00']) {
        const bad = ctx.makeIssuance()
        bad.selection_provenance.owner_approved_at = badApproved
        assert.throws(
          () => validateResearchMainlineIssuance(bad, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
          /owner_approved_at|本人/,
          `owner_approved_at=${badApproved} must reject on new path`,
        )
      }
      // M2: picker_model rejects empty/disallowed markers on new path
      for (const badModel of ['沒有', '不詳', '無', '缺件']) {
        const bad = ctx.makeIssuance()
        bad.selection_provenance.picker_model = badModel
        assert.throws(
          () => validateResearchMainlineIssuance(bad, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
          /picker_model/,
          `picker_model=${badModel} must reject on new path`,
        )
      }
      // Old correction path still tolerates '還沒'
      const oldStyle = ctx.makeIssuance()
      oldStyle.selection_provenance.owner_approved_at = '還沒'
      validateResearchMainlineIssuance(oldStyle, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true })

      // Missing DELIVERY_RECEIPT still rejects
      const noReceipt = ctx.makeIssuance()
      noReceipt.source_refs = noReceipt.source_refs.filter(r => r.role !== 'DELIVERY_RECEIPT')
      assert.throws(
        () => validateResearchMainlineIssuance(noReceipt, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
        /DELIVERY_RECEIPT/,
      )
    }

    // 19: each of 3 evidence files missing / nonexistent / empty / mismatched original
    {
      const ctx = setupJp130Episode(t)
      const issPath = path.join(ctx.f.root, 'ep86-ev.json')
      const evIss = ctx.applyMissing(ctx.makeIssuance(), ['discovery_source'])
      fs.writeFileSync(issPath, jsonBuf(evIss))
      ctx.pinIssuance(evIss)
      const sim = makeJp130SimulationFetcher(ctx.f.root)
      const emptyFile = writeFile(ctx.f.root, 'data/evidence/ep86/empty.bin', Buffer.alloc(0))
      const wrongOriginal = writeFile(ctx.f.root, 'data/drive-received/ep86/r2/wrong.md', 'wrong\n')
      for (const [key, badVal] of [
        ['received_original_path', undefined],
        ['broadcast_card_path', undefined],
        ['published_audio_metadata_path', undefined],
        ['received_original_path', 'data/evidence/ep86/nope.md'],
        ['broadcast_card_path', emptyFile.path],
        ['published_audio_metadata_path', 'data/evidence/ep86/nope.json'],
        ['received_original_path', wrongOriginal.path],
      ]) {
        const rp = path.join(ctx.f.root, `ruling-ev-${Math.random().toString(36).slice(2, 8)}.json`)
        fs.writeFileSync(rp, jsonBuf(ctx.makeRuling(['discovery_source'], { [key]: badVal })))
        await assert.rejects(
          () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rp, '--dry-run'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
          new RegExp(key.replace(/_path$/, '')),
          `${key}=${badVal} must reject`,
        )
      }
      // M3: alias path pointing to same physical file (./) MUST reject
      const aliasRp = path.join(ctx.f.root, 'ruling-alias-dup.json')
      fs.writeFileSync(aliasRp, jsonBuf(ctx.makeRuling(['discovery_source'], {
        broadcast_card_path: 'data/evidence/ep86/broadcast-card.png',
        published_audio_metadata_path: 'data/evidence/ep86/./broadcast-card.png',
      })))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', aliasRp, '--dry-run'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
        /正規化|重複|不同檔案/,
      )
      // R2 minor 1: different normalized path symlink pointing to same realpath MUST reject
      const symlinkAudioPath = 'data/evidence/ep86/audio-link-to-card.json'
      fs.symlinkSync(path.join(ctx.f.root, 'data/evidence/ep86/broadcast-card.png'), path.join(ctx.f.root, symlinkAudioPath))
      const symRp = path.join(ctx.f.root, 'ruling-symlink-dup.json')
      fs.writeFileSync(symRp, jsonBuf(ctx.makeRuling(['discovery_source'], {
        broadcast_card_path: 'data/evidence/ep86/broadcast-card.png',
        published_audio_metadata_path: symlinkAudioPath,
      })))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', symRp, '--dry-run'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
        /不同檔案|重複/,
      )
      // R2 major 1: title-and-description.md masquerading as CANDIDATE_REVIEW MUST reject
      {
        const titleCtx = setupJp130Episode(t)
        const titleRef = writeFile(titleCtx.f.root, 'data/drive-received/ep86/r2/title-and-description.md', '# 假標題檔\n')
        const titleRecRef = writeFile(titleCtx.f.root, 'data/drive-received/ep86/r2/receipt.json', jsonBuf({
          episode: 'ep86', revision: 2, complete: true, at: '2027-01-01T13:37:00+08:00',
          files: [{ name: 'title-and-description.md', sha256: titleRef.sha256, bytes: titleRef.bytes }],
        }))
        const titleIss = titleCtx.applyMissing(titleCtx.makeIssuance({
          source_refs: [
            { role: 'CANDIDATE_REVIEW', path: titleRef.path, sha256: titleRef.sha256 },
            { role: 'BROADCAST_SCRIPT', path: titleCtx.scrRef.path, sha256: titleCtx.scrRef.sha256 },
            { role: 'DELIVERY_RECEIPT', path: titleRecRef.path, sha256: titleRecRef.sha256 },
            { role: 'CALENDAR', path: titleCtx.f.calRef.path, sha256: titleCtx.f.calRef.sha256 },
          ],
        }), ['discovery_source'])
        const titleIssPath = path.join(titleCtx.f.root, 'title-masquerade.json')
        const titleRp = path.join(titleCtx.f.root, 'title-masquerade-ruling.json')
        fs.writeFileSync(titleIssPath, jsonBuf(titleIss))
        titleCtx.pinIssuance(titleIss)
        fs.writeFileSync(titleRp, jsonBuf(titleCtx.makeRuling(['discovery_source'], { received_original_path: titleRef.path })))
        await assert.rejects(
          () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', titleIssPath, '--ruling-file', titleRp, '--dry-run'], titleCtx.f.root, { now: afterExit, fetcher: makeJp130SimulationFetcher(titleCtx.f.root).fetcher }),
          /candidate-review\.md/,
        )
      }
      // B1: receipt.files missing / empty / missing filename / duplicate entry / single bad sha / wrong bytes MUST reject
      for (const [label, receiptFiles, expectedRe] of [
        ['missing', undefined, /DELIVERY_RECEIPT 缺 files/],
        ['empty', [], /恰好有一筆/],
        ['other-only', [{ name: 'broadcast-script.md', sha256: ctx.scrRef.sha256, bytes: ctx.scrRef.bytes }], /恰好有一筆/],
        ['dup-bad-sha', [
          { name: 'candidate-review.md', sha256: ctx.revRef.sha256, bytes: ctx.revRef.bytes },
          { name: 'candidate-review.md', sha256: '0'.repeat(64), bytes: ctx.revRef.bytes },
        ], /實際 2 筆/],
        ['single-bad-sha', [{ name: 'candidate-review.md', sha256: '0'.repeat(64), bytes: ctx.revRef.bytes }], /大小或 SHA/],
        ['wrong-bytes', [{ name: 'candidate-review.md', sha256: ctx.revRef.sha256, bytes: ctx.revRef.bytes + 1 }], /大小或 SHA/],
      ]) {
        const badRecCtx = setupJp130Episode(t)
        const recObj = { episode: 'ep86', revision: 2, complete: true, at: '2027-01-01T13:37:00+08:00' }
        if (receiptFiles !== undefined) recObj.files = receiptFiles
        const badRecRef = writeFile(badRecCtx.f.root, 'data/drive-received/ep86/r2/receipt.json', jsonBuf(recObj))
        const badIss = badRecCtx.applyMissing(badRecCtx.makeIssuance({
          source_refs: [
            { role: 'CANDIDATE_REVIEW', path: badRecCtx.revRef.path, sha256: badRecCtx.revRef.sha256 },
            { role: 'BROADCAST_SCRIPT', path: badRecCtx.scrRef.path, sha256: badRecCtx.scrRef.sha256 },
            { role: 'DELIVERY_RECEIPT', path: badRecRef.path, sha256: badRecRef.sha256 },
            { role: 'CALENDAR', path: badRecCtx.f.calRef.path, sha256: badRecCtx.f.calRef.sha256 },
          ],
        }), ['discovery_source'])
        const badIssPath = path.join(badRecCtx.f.root, `bad-rec-${label}.json`)
        const badRp = path.join(badRecCtx.f.root, `bad-rec-ruling-${label}.json`)
        fs.writeFileSync(badIssPath, jsonBuf(badIss))
        badRecCtx.pinIssuance(badIss)
        fs.writeFileSync(badRp, jsonBuf(badRecCtx.makeRuling(['discovery_source'])))
        await assert.rejects(
          () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', badIssPath, '--ruling-file', badRp, '--dry-run'], badRecCtx.f.root, { now: afterExit, fetcher: makeJp130SimulationFetcher(badRecCtx.f.root).fetcher }),
          expectedRe,
          `receipt.files case ${label} must reject`,
        )
      }
    }
  })
})

test('22. JP-130 中斷續作 resume、價格/漲跌 3%/公司行動規則照舊、同集完整vs缺欄一致與退回全目錄還原、下一週不受影響', async t => {
  const fourMissing = ['discovery_source', 'deep_dived', 'catalyst_date', 'catalyst_source_url']
  const afterExit = new Date('2027-01-08T14:00:00+08:00')

  await withMockDateNow(afterExit.getTime(), async () => {
    // 22: interrupted write -> --resume succeeds without refetching; altered auth/evidence rejected
    {
      const ctx = setupJp130Episode(t)
      const issPath = path.join(ctx.f.root, 'ep86-resume.json')
      const rulingPath = path.join(ctx.f.root, 'ep86-resume-ruling.json')
      const resumeIss = ctx.applyMissing(ctx.makeIssuance(), fourMissing)
      fs.writeFileSync(issPath, jsonBuf(resumeIss))
      ctx.pinIssuance(resumeIss)
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(fourMissing)))
      const args = ['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath]
      const sim = makeJp130SimulationFetcher(ctx.f.root)
      const indexFile = path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)
      const origIndex = fs.readFileSync(indexFile)

      // Interrupt right before final rename (pending-index.json stays in 000001/)
      const realRename = fs.renameSync
      const mockRename = t.mock.method(fs, 'renameSync', (from, to) => {
        if (String(from).endsWith('pending-index.json')) throw Error('SIMULATED_CRASH')
        return realRename(from, to)
      })
      await assert.rejects(
        () => recordMainlineCorrectionAsync([...args, '--write'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
        /SIMULATED_CRASH.*pending-index\.json/,
      )
      mockRename.mock.restore()
      assert.deepEqual(fs.readFileSync(indexFile), origIndex)

      const callsBeforeResume = sim.calls.length
      // Altered missing_fields_allowed on resume MUST reject
      const badResumeRuling = path.join(ctx.f.root, 'ep86-resume-bad.json')
      fs.writeFileSync(badResumeRuling, jsonBuf(ctx.makeRuling(['discovery_source'])))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', badResumeRuling, '--write', '--resume'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
        /中斷的那次內容不同.*missing_fields_allowed/,
      )
      // R2 minor 1: altered broadcast_card_path on resume MUST reject
      const altResumeCard = writeFile(ctx.f.root, 'data/evidence/ep86/broadcast-card-alt-resume.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x77]))
      const badResumeCardRuling = path.join(ctx.f.root, 'ep86-resume-bad-card.json')
      fs.writeFileSync(badResumeCardRuling, jsonBuf(ctx.makeRuling(fourMissing, { broadcast_card_path: altResumeCard.path })))
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', badResumeCardRuling, '--write', '--resume'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
        /中斷的那次內容不同.*broadcast_card_path/,
      )
      // Original inputs resume cleanly with 0 fetcher calls
      const resumed = await recordMainlineCorrectionAsync([...args, '--write', '--resume'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher })
      assert.equal(resumed.status, 'CLOSED_POSITIONS')
      assert.equal(resumed.backfill_kind, '事後補登')
      assert.equal(sim.calls.length, callsBeforeResume)
      assert.equal(checkResearchMainlineStrategyState(ctx.f.root, 'ep86').target_terminal_status, 'CLOSED_POSITIONS')
    }

    // R5 minor 2: --resume MUST compare full received_review_ref (path + sha256), not just sha256
    {
      const ctx = setupJp130Episode(t)
      const pubOk = writeFile(ctx.f.root, 'published-resume-ok.md', '- 代號：9998\n')
      const pubRef = { path: 'data/strategy-evaluation/research-mainline-owner-corrections/000001/published-picks.md', sha256: pubOk.sha256 }
      const iss = ctx.applyMissing(ctx.makeIssuance({
        source_refs: [
          { role: 'CANDIDATE_REVIEW', path: ctx.revRef.path, sha256: ctx.revRef.sha256 },
          { role: 'BROADCAST_SCRIPT', path: ctx.scrRef.path, sha256: ctx.scrRef.sha256 },
          { role: 'DELIVERY_RECEIPT', path: ctx.recRef.path, sha256: ctx.recRef.sha256 },
          { role: 'CALENDAR', path: ctx.f.calRef.path, sha256: ctx.f.calRef.sha256 },
          { role: 'PUBLISHED_PICKS', path: pubRef.path, sha256: pubRef.sha256 },
        ],
      }), fourMissing)
      const r3Rev = writeFile(ctx.f.root, 'data/drive-received/ep86/r3/candidate-review.md', fs.readFileSync(path.join(ctx.f.root, ctx.revRef.path)))
      const issPath = path.join(ctx.f.root, 'ep86-resume-revref.json')
      const rulingPath = path.join(ctx.f.root, 'ep86-resume-revref-ruling.json')
      fs.writeFileSync(issPath, jsonBuf(iss))
      ctx.pinIssuance(iss)
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(fourMissing)))
      const sim = makeJp130SimulationFetcher(ctx.f.root)
      const baseArgs = ['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath, '--picks-file', path.join(ctx.f.root, pubOk.path)]
      const realRename = fs.renameSync
      const mockRename = t.mock.method(fs, 'renameSync', (from, to) => {
        if (String(from).endsWith('pending-index.json')) throw Error('SIMULATED_CRASH_REVREF')
        return realRename(from, to)
      })
      await assert.rejects(
        () => recordMainlineCorrectionAsync([...baseArgs, '--received-review', path.join(ctx.f.root, ctx.revRef.path), '--write'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
        /SIMULATED_CRASH_REVREF.*pending-index\.json/,
      )
      mockRename.mock.restore()
      await assert.rejects(
        () => recordMainlineCorrectionAsync([...baseArgs, '--received-review', path.join(ctx.f.root, r3Rev.path), '--write', '--resume'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher }),
        /--received-review/,
      )
      const resumed = await recordMainlineCorrectionAsync([...baseArgs, '--received-review', path.join(ctx.f.root, ctx.revRef.path), '--write', '--resume'], ctx.f.root, { now: afterExit, fetcher: sim.fetcher })
      assert.equal(resumed.received_review_ref.path, ctx.revRef.path)
    }

    // 24: 3% cap, REVERSAL, return recomputation mismatch, corporate action all unchanged
    {
      const ctx = setupJp130Episode(t)
      const allow = ['discovery_source']
      const exact3 = ctx.applyMissing(ctx.makeIssuance(), allow)
      exact3.calls[0].current_close = 103
      exact3.calls[0].prior_week_return_pct = 3
      validateResearchMainlineIssuance(exact3, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow })

      const over3 = structuredClone(exact3)
      over3.calls[0].current_close = 103.01
      over3.calls[0].prior_week_return_pct = 3.01
      assert.throws(
        () => validateResearchMainlineIssuance(over3, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
        /超過 3%/,
      )

      const revWrong = ctx.applyMissing(ctx.makeIssuance(), allow)
      revWrong.calls[0].current_close = 96.5
      revWrong.calls[0].prior_week_return_pct = -3.5
      revWrong.calls[0].price_lane = 'QUIET'
      assert.throws(
        () => validateResearchMainlineIssuance(revWrong, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
        /REVERSAL/,
      )

      const badPct = ctx.applyMissing(ctx.makeIssuance(), allow)
      badPct.calls[0].prior_week_return_pct = -2
      assert.throws(
        () => validateResearchMainlineIssuance(badPct, { policy: ctx.f.policy, calendar: ctx.f.calendar, allowCrossPolicyCorrection: true, missingFieldsAllowed: allow }),
        /差距超過 0\.02/,
      )

      const issPath = path.join(ctx.f.root, 'ep86-ca.json')
      const rulingPath = path.join(ctx.f.root, 'ep86-ca-ruling.json')
      const caIss = ctx.applyMissing(ctx.makeIssuance(), fourMissing)
      fs.writeFileSync(issPath, jsonBuf(caIss))
      ctx.pinIssuance(caIss)
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(fourMissing)))
      const caSim = makeJp130SimulationFetcher(ctx.f.root, { withCorporateAction: true })
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath, '--dry-run'], ctx.f.root, { now: afterExit, fetcher: caSim.fetcher }),
        /公司行動/,
      )
      // R3 minor: missing official close on exit date 2027-01-08 and missing official open MUST reject and leave index untouched
      const idxBefore = fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX))
      const missCloseSim = makeJp130SimulationFetcher(ctx.f.root, { missingClose: true })
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath, '--write'], ctx.f.root, { now: afterExit, fetcher: missCloseSim.fetcher }),
        /2027-01-08.*(?:缺官方收盤|停牌|資料缺口|9998)|(?:缺官方收盤|停牌|資料缺口|9998).*2027-01-08/,
      )
      assert.deepEqual(fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)), idxBefore)
      const missOpenSim = makeJp130SimulationFetcher(ctx.f.root, { missingOpen: true })
      await assert.rejects(
        () => recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath, '--write'], ctx.f.root, { now: afterExit, fetcher: missOpenSim.fetcher }),
        /開盤|open|價格|9998|數字|缺/i,
      )
      assert.deepEqual(fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX)), idxBefore)
    }

    // 25: same episode complete vs 4-missing produce identical prices/return/verdict; full tree rollback matches
    {
      const ctxFull = setupJp130Episode(t)
      const ctxMiss = setupJp130Episode(t)
      const fullIssPath = path.join(ctxFull.f.root, 'full.json')
      const fullRulingPath = path.join(ctxFull.f.root, 'full-ruling.json')
      fs.writeFileSync(fullIssPath, jsonBuf(ctxFull.makeIssuance()))
      fs.writeFileSync(fullRulingPath, jsonBuf(ctxFull.makeRuling(undefined, {
        received_original_path: undefined, broadcast_card_path: undefined, published_audio_metadata_path: undefined,
      })))
      const missIssPath = path.join(ctxMiss.f.root, 'miss.json')
      const missRulingPath = path.join(ctxMiss.f.root, 'miss-ruling.json')
      const missIss = ctxMiss.applyMissing(ctxMiss.makeIssuance(), fourMissing)
      fs.writeFileSync(missIssPath, jsonBuf(missIss))
      ctxMiss.pinIssuance(missIss)
      fs.writeFileSync(missRulingPath, jsonBuf(ctxMiss.makeRuling(fourMissing)))

      const snapBefore = snapshotTreeHashes(ctxMiss.f.root)
      const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp130-backup-'))
      t.after(() => fs.rmSync(backupDir, { recursive: true, force: true }))
      fs.cpSync(ctxMiss.f.root, backupDir, { recursive: true })

      const fullRow = await recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', fullIssPath, '--ruling-file', fullRulingPath, '--write'], ctxFull.f.root, { now: afterExit, fetcher: makeJp130SimulationFetcher(ctxFull.f.root).fetcher })
      const missRow = await recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', missIssPath, '--ruling-file', missRulingPath, '--write'], ctxMiss.f.root, { now: afterExit, fetcher: makeJp130SimulationFetcher(ctxMiss.f.root).fetcher })
      const fullSet = JSON.parse(fs.readFileSync(path.join(ctxFull.f.root, fullRow.settlement_ref.path), 'utf8'))
      const missSet = JSON.parse(fs.readFileSync(path.join(ctxMiss.f.root, missRow.settlement_ref.path), 'utf8'))
      assert.deepEqual(missSet.window, fullSet.window)
      assert.deepEqual(missSet.results, fullSet.results)

      fs.rmSync(ctxMiss.f.root, { recursive: true, force: true })
      fs.cpSync(backupDir, ctxMiss.f.root, { recursive: true })
      assert.deepEqual(snapshotTreeHashes(ctxMiss.f.root), snapBefore)
    }

    // 30: after EP86 missing-field correction, next week (ep87) normal verify rejects missing field and accepts valid data
    {
      const ctx = setupJp130Episode(t)
      const issPath = path.join(ctx.f.root, 'ep86-seq1.json')
      const rulingPath = path.join(ctx.f.root, 'ep86-seq1-ruling.json')
      const seq1Iss = ctx.applyMissing(ctx.makeIssuance(), fourMissing)
      fs.writeFileSync(issPath, jsonBuf(seq1Iss))
      ctx.pinIssuance(seq1Iss)
      fs.writeFileSync(rulingPath, jsonBuf(ctx.makeRuling(fourMissing)))
      await recordMainlineCorrectionAsync(['--episode', 'ep86', '--status', 'CLOSED_POSITIONS', '--issuance', issPath, '--ruling-file', rulingPath, '--write'], ctx.f.root, { now: afterExit, fetcher: makeJp130SimulationFetcher(ctx.f.root).fetcher })
      writeFakePythonTools(ctx.f.root)
      writeRound(ctx.f.root, 'ep87', 0, { review: '# 稿件審核\n空手測試\n', at: '2027-01-08T17:00:00+08:00' })
      writeFile(ctx.f.root, 'ep87/research-mainline-trading-calendar-2027-01-08.json', makeHolidayCalendar(2027, [['2027-01-01', '中華民國開國紀念日', '放假一日']]))
      const { notify } = makeFakeNotify()
      const verifyOk = await runWriterPicks({
        podcastDir: ctx.f.root,
        mode: 'verify',
        episode: 'ep87',
        now: new Date('2027-01-08T18:30:00+08:00'),
        priorYearCalendar: ctx.f.priorCal,
        env: { ...process.env, FAKE_CHECKER_MODE: '空手' },
        notify,
      })
      assert.notEqual(verifyOk.code, 'LEDGER_INVALID', verifyOk.message)
      assert.equal(verifyOk.status, 'VERIFIED_OK', JSON.stringify(verifyOk))
      // m1: Actually issue ep87 (normal Friday path) and verify EP86 owner_corrections[0] stays intact
      const ep86RowBefore = JSON.parse(fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8')).owner_corrections[0]
      const issueOk = await runWriterPicks({
        podcastDir: ctx.f.root,
        mode: 'issue',
        episode: 'ep87',
        now: new Date('2027-01-08T21:10:00+08:00'),
        priorYearCalendar: ctx.f.priorCal,
        env: { ...process.env, FAKE_CHECKER_MODE: '空手' },
        notify,
      })
      assert.equal(issueOk.status, 'ISSUED', JSON.stringify(issueOk))
      const afterIdx = JSON.parse(fs.readFileSync(path.join(ctx.f.root, CANONICAL_RESEARCH_MAINLINE_INDEX), 'utf8'))
      assert.equal(afterIdx.entries.length, 2)
      assert.deepEqual(afterIdx.owner_corrections[0], ep86RowBefore)
      assert.equal(checkResearchMainlineStrategyState(ctx.f.root, 'ep86').target_terminal_status, 'CLOSED_POSITIONS')
      assert.equal(checkResearchMainlineStrategyState(ctx.f.root, 'ep87').episode, 'ep87')
      // New week normal issuance with '沒有' MUST still be blocked specifically on discovery_source
      const ep87CalBytes = makeHolidayCalendar(2027, [['2027-01-01', '中華民國開國紀念日', '放假一日']])
      const ep87CalRef = writeFile(ctx.f.root, 'ep87/research-mainline-trading-calendar-2027-01-08.json', ep87CalBytes)
      const ep87Cal = parseResearchMainlineTradingCalendar(ep87CalBytes)
      const ep87ToolRef = writeFile(ctx.f.root, 'ep87/research-mainline-verifier-tool-2027-01-08.py', '# fake tool\n')
      const ep87DataRef = writeFile(ctx.f.root, 'data/ambush-data/2027-01-08/6-選股料-0-資料說明.json', '{}')
      const ep87Bad = ctx.applyMissing(ctx.makeIssuance({
        episode: 'ep87',
        sequence: 2,
        selection_date: '2027-01-08',
        evidence_as_of: '2027-01-08',
        issued_at: '2027-01-08T19:00:00+08:00',
        selection_provenance: {
          picker_channel: '寫稿對話',
          picker_model: 'claude-test-model',
          owner_approved_at: '2027-01-08 17:30',
          revision: 0,
          received_at: '2027-01-08T17:00:00+08:00',
          issued_at_inferred: false,
          verifier_tool_sha256: ep87ToolRef.sha256,
        },
        execution: {
          entry_date: '2027-01-11',
          entry_timing: 'FIRST_TRADING_DAY_OPEN',
          exit_date: '2027-01-15',
          skipped_closed_dates: [],
          friday_close_entry_allowed: false,
        },
        source_refs: [
          { role: 'CANDIDATE_REVIEW', path: ctx.revRef.path, sha256: ctx.revRef.sha256 },
          { role: 'BROADCAST_SCRIPT', path: ctx.scrRef.path, sha256: ctx.scrRef.sha256 },
          { role: 'DELIVERY_RECEIPT', path: ctx.recRef.path, sha256: ctx.recRef.sha256 },
          { role: 'CALENDAR', path: ep87CalRef.path, sha256: ep87CalRef.sha256 },
          { role: 'VERIFIER_TOOL', path: ep87ToolRef.path, sha256: ep87ToolRef.sha256 },
          { role: 'AMBUSH_DATA', path: ep87DataRef.path, sha256: ep87DataRef.sha256 },
        ],
      }), ['discovery_source'])
      ep87Bad.calls[0].prior_close_date = '2026-12-31'
      ep87Bad.calls[0].current_close_date = '2027-01-08'
      ep87Bad.calls[0].catalyst_date = '2027-01-13'
      assert.throws(
        () => validateResearchMainlineIssuance(ep87Bad, { policy: ctx.f.policy, calendar: ep87Cal }),
        /必須同時出現「下週有法說或公告」與「同一條供應鏈」兩種來源/,
      )
    }
  })
})

test('JP-124 R3: v1.0.2/v1.0.3 原模式逐 byte 相同與次週交易日共用算法', async t => {
  const { resolveResearchMainlineExecutionWindow, resolveResearchMainlineNextWeekTradingDays } = await import('./lib/research-mainline-strategy.mjs')
  const v102Path = path.join(REPO_PODCAST, 'app-tools/ambush-picks/ambush-picks-v1.0.2.py')
  const v103Path = path.join(REPO_PODCAST, 'app-tools/ambush-picks/ambush-picks-v1.0.3.py')
  const f = makeTempPodcast(t)
  const dirRel = 'data/ambush-data/2026-12-31', bom = '\uFEFF'
  const fMk = writeFile(f.root, `${dirRel}/6-選股料-1-全市場.csv`, `${bom}代號,名稱,市場,產業,2026-12-24收盤,2026-12-31收盤,這週漲跌%,屬於,外資買賣超(張),投信買賣超(張),自營商買賣超(張),三大法人合計(張),外資每日(張),投信每日(張),備註\n9991,假股甲,上市,假業,100,99,-1.00%,安靜,10,5,0,15,1 2 3 4,1 1 1 2,\n9992,假股乙,上櫃,假業,200,193,-3.50%,反轉,-5,0,0,-5,-1 -2 -1 -1,0 0 0 0,\n`)
  const fEv = writeFile(f.root, `${dirRel}/6-選股料-2-下週事件.csv`, `${bom}日期,代號,名稱,市場,事件,時間,內容,出處,這週漲跌%,屬於\n2027-01-06,9991,假股甲,上市,法說會,14:00,假測試法說,https://example.invalid/mops/9991,-1.00%,安靜\n`)
  const fFin = writeFile(f.root, `${dirRel}/6-選股料-3-財報.csv`, `${bom}代號,名稱,市場,2026年11月營收(千元),2025年11月營收(千元),11月營收年增%,2026第三季營收(千元),2026第三季毛利率%,2026第三季營益率%,2025第三季營收(千元),2025第三季毛利率%,2025第三季營益率%,第三季營收年增%\n9991,假股甲,上市,1100,1000,10,3300,30,15,3000,28,12,10\n9992,假股乙,上櫃,2200,2000,10,6600,25,10,6000,24,9,10\n`)
  const fNews = writeFile(f.root, `${dirRel}/6-選股料-4-重大公告.csv`, `${bom}發言日,代號,名稱,主旨,出處\n`)
  writeFile(f.root, `${dirRel}/6-選股料-0-資料說明.json`, JSON.stringify({
    schema: 'ambush-data/v1', prev_close_date: '2026-12-24', last_close_date: '2026-12-31',
    week_days: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
    window_days: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
    files: {
      market: { name: '6-選股料-1-全市場.csv', sha256: fMk.sha256, rows: 2 },
      events: { name: '6-選股料-2-下週事件.csv', sha256: fEv.sha256, rows: 1 },
      financials: { name: '6-選股料-3-財報.csv', sha256: fFin.sha256, rows: 2 },
      news: { name: '6-選股料-4-重大公告.csv', sha256: fNews.sha256, rows: 0 },
    },
  }, null, 2))
  const dataDir = path.join(f.root, dirRel), scriptPath = path.join(f.root, 'script.md')
  const reviewPath = path.join(f.root, 'review.md'), picksPath = path.join(f.root, 'picks.json')
  fs.writeFileSync(scriptPath, '本週講到假股甲、假股乙。\n', 'utf8')
  fs.writeFileSync(reviewPath, '# 無此段落\n', 'utf8')
  fs.writeFileSync(picksPath, JSON.stringify({
    結果: '選股', 誰選的: '寫稿對話', 模型: 'claude-test-model', 本人說好: '2027-01-01 17:30', 空手原因: '',
    候選池: [
      { 代號: '9991', 怎麼找到的: '下週有法說或公告', 完整研究過: '是', 原因: '法說追蹤' },
      { 代號: '9992', 怎麼找到的: '同一條供應鏈', 完整研究過: '是', 原因: '同業比較' },
    ],
    入選: [{
      代號: '9991', 入選理由: '假理由', 下週催化: '法說', 催化日期: '2027-01-06',
      催化出處: 'https://example.invalid/mops/9991', 和同業比: '優於 9992', 失效條件: '跌破季線',
    }],
  }, null, 2))
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }
  const out2 = path.join(f.root, 'out-v102'), out3 = path.join(f.root, 'out-v103')
  for (const args of [
    ['查', '--data', dataDir, '9991', '--同業'],
    ['查', '--data', dataDir, '--事件'],
    ['檢查', '--data', dataDir, '--review', reviewPath, '--script', scriptPath, '--全套', '--json'],
    ['檢查', '--data', dataDir, '--picks', picksPath, '--script', scriptPath, '--全套', '--json'],
  ]) {
    const r2 = spawnSync('python3', ['-I', v102Path, ...args], { env })
    const r3 = spawnSync('python3', ['-I', v103Path, ...args], { env })
    assert.equal(r3.status, r2.status, args.join(' '))
    assert.deepEqual(r3.stdout, r2.stdout, args.join(' '))
    assert.deepEqual(r3.stderr, r2.stderr, args.join(' '))
  }
  const w2 = spawnSync('python3', ['-I', v102Path, '寫出', '--data', dataDir, '--picks', picksPath, '--out', out2, '--script', scriptPath, '--全套'], { env })
  const w3 = spawnSync('python3', ['-I', v103Path, '寫出', '--data', dataDir, '--picks', picksPath, '--out', out3, '--script', scriptPath, '--全套'], { env })
  assert.equal(w2.status, 0, w2.stdout.toString('utf8') + w2.stderr.toString('utf8'))
  assert.equal(w3.status, 0, w3.stdout.toString('utf8') + w3.stderr.toString('utf8'))
  assert.equal(w3.stdout.toString('utf8').replaceAll(out3, '<OUT>'), w2.stdout.toString('utf8').replaceAll(out2, '<OUT>'))
  assert.deepEqual(w3.stderr, w2.stderr)
  for (const fname of ['偷偷埋伏.md', '偷偷埋伏-圖卡.json']) {
    assert.deepEqual(fs.readFileSync(path.join(out3, fname)), fs.readFileSync(path.join(out2, fname)), `${fname} bytes mismatch`)
  }

  for (const selDate of ['2026-10-16', '2027-01-01']) {
    const cal = selDate.startsWith('2026-') ? f.priorCal : f.calendar
    const win = resolveResearchMainlineExecutionWindow({ selectionDate: selDate, entryTiming: 'FIRST_TRADING_DAY_OPEN', exitRule: 'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE', calendar: cal })
    const shared = resolveResearchMainlineNextWeekTradingDays({ selectionDate: selDate, calendar: cal })
    assert.equal(shared.tradingDates[0], win.entry_date)
    assert.equal(shared.tradingDates.at(-1), win.exit_date)
  }
})

test('ensureAmbushData 與 runAmbushPicksChecker 找不到指定 Python 時回 PINNED_PYTHON_MISSING 且不留暫存目錄', async (t) => {
  const f = makeTempPodcast(t)
  writeFakePythonTools(f.root)
  const missingPy = path.join(f.root, 'does-not-exist-python3.14')
  const { ensureAmbushData, runAmbushPicksChecker } = await import('./lib/research-mainline-writer-picks.mjs')

  const dataRes = ensureAmbushData({
    podcastDir: f.root,
    episode: 'ep86',
    selectionDate: '2027-01-01',
    closeDate: '2026-12-31',
    pythonBin: missingPy,
    env: { PODCAST_DISABLE_TELEGRAM_ALERT: '1' },
  })
  assert.equal(dataRes.ok, false)
  assert.equal(dataRes.code, 'PINNED_PYTHON_MISSING')
  assert.match(dataRes.message, /不退回 Homebrew/)
  assert.equal(fs.existsSync(path.join(f.root, 'data/ambush-data/.building-2026-12-31-' + process.pid)), false)

  writeSyntheticAmbushData(f.root)
  const dataDir = path.join(f.root, 'data/ambush-data/2026-12-31')
  const reviewPath = path.join(f.root, 'review.md')
  const scriptPath = path.join(f.root, 'script.md')
  fs.writeFileSync(reviewPath, '# r\n')
  fs.writeFileSync(scriptPath, '# s\n')
  const beforeTmp = new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('jp89-nofin-')))
  const chkRes = runAmbushPicksChecker({
    podcastDir: f.root,
    dataDirAbs: dataDir,
    reviewAbs: reviewPath,
    scriptAbs: scriptPath,
    allowFinancialFallback: true,
    pythonBin: missingPy,
    env: { PODCAST_DISABLE_TELEGRAM_ALERT: '1' },
  })
  assert.equal(chkRes.ok, false)
  assert.equal(chkRes.code, 'PINNED_PYTHON_MISSING')
  assert.equal(chkRes.errors[0].code, 'PINNED_PYTHON_MISSING')
  const afterTmp = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('jp89-nofin-') && !beforeTmp.has(n))
  assert.deepEqual(afterTmp, [])
})
