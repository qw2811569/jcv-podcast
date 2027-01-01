// M3 Contract Test: run ALL 8 real step-result writers on real offline failure paths
// (zero fake-node shims, zero network calls), capture BOTH merged stdout+stderr text
// AND JCV_POSTCLOSE_RESULT_FILE, and assert that the baseline text-parsing classifier
// (from 2536a55e:podcast/tools/post-close-trigger.sh) produces the EXACT SAME
// classification as the new structured classifier for every failure category.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { POSTCLOSE_RESULT_FILE_ENV, readPostcloseStepResult, recordPostcloseStepResult } from './lib/postclose-step-result.mjs'
import { classifyStepFailure, extractStepSource, runOrBlock } from './lib/post-close/retry-collect.mjs'
import { createContext, PostCloseExit } from './lib/post-close/runtime.mjs'
import { fetchOfficial } from './lib/market-fetch.mjs'
import { executeCoworkHandoffPlan } from './run-cowork-handoff.mjs'

const TOOLS_DIR = import.meta.dirname
const PODCAST_ROOT = path.resolve(TOOLS_DIR, '..')

// Faithful replica of baseline text-parsing rules from 2536a55e:podcast/tools/post-close-trigger.sh.
function baselineClassifyCollect({ phase, rc, today, output }) {
  if (rc !== 1) return { kind: `COLLECT_FAILED_EXIT_${rc}`, retry: false }
  const lines = output.split(/\r?\n/u)
  // Match baseline `sort -u` deduplication before classifying failure lines.
  const failures = [...new Set(lines.filter((l) => /^(?:MARKET_PACK_FAILURE|SECTOR_BOARD_FAILURE|POSTCLOSE_FAILURE) /u.test(l)))].sort()
  if (failures.length !== 1) return { kind: `COLLECT_FAILED_EXIT_${rc}`, retry: false }
  const f = failures[0]
  if (f === `MARKET_PACK_FAILURE T86_NOT_PUBLISHED ${today}`) return { kind: 'T86_NOT_PUBLISHED', retry: false }
  if (f === `MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED ${today}`) {
    if (phase === 'sector-board-collect') return { kind: `COLLECT_FAILED_EXIT_${rc}`, retry: false }
    return { kind: 'TPEX_NOT_PUBLISHED', retry: true }
  }
  if (f === `MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED ${today}`) return { kind: 'TWSE_NOT_PUBLISHED', retry: true }
  if (f === `SECTOR_BOARD_FAILURE QUOTES_NOT_PUBLISHED ${today}`) return { kind: 'QUOTES_NOT_PUBLISHED', retry: true }
  if (f === 'POSTCLOSE_FAILURE TIMEOUT' || f === 'POSTCLOSE_FAILURE HTTP_5XX') {
    return { kind: f.split(' ')[1], retry: true }
  }
  if (['POSTCLOSE_FAILURE DATA_CONFLICT', 'POSTCLOSE_FAILURE SCHEMA', 'POSTCLOSE_FAILURE CHECK_FAILED'].includes(f)) {
    return { kind: f.split(' ')[1], retry: false }
  }
  return { kind: `COLLECT_FAILED_EXIT_${rc}`, retry: false }
}

function baselineExtractSource(output) {
  const matches = output.split(/\r?\n/u).filter((l) => l.startsWith('POSTCLOSE_SOURCE '))
  if (matches.length !== 1) return ''
  if (matches[0] === 'POSTCLOSE_SOURCE MOPS') return 'MOPS'
  if (matches[0] === 'POSTCLOSE_SOURCE SECTOR') return 'SECTOR'
  if (matches[0] === 'POSTCLOSE_SOURCE MARKET') return 'MARKET'
  return ''
}

function baselineRevealMissing(output) {
  return output.includes('previous-window 必須exact一集，找到 0：')
}

function baselineImapReject(output, episode, today) {
  const line = output.split(/\r?\n/u).find((l) =>
    l.startsWith(`IMAP_CANDIDATE_REJECTED episode=${episode} date=${today} reason=`))
  if (!line) return ''
  const m = /reason=([a-z0-9-]+)/u.exec(line)
  return m ? m[1] : ''
}

function baselineMopsSystemicIds(output) {
  const m = /^COWORK_MATERIALS_BLOCKED MOPS_SYSTEMIC_UNAVAILABLE exhausted=[0-9]+ planned=[0-9]+ threshold=[0-9]+ stock_ids=([0-9]{4,6}[A-Z]?(?:,[0-9]{4,6}[A-Z]?)*)$/mu.exec(output)
  return m ? m[1] : ''
}

function baselineMainlineDrift(output) {
  return /^COWORK_BRIEF_BLOCKED (?:(?:required input 缺|required_inputs 有未授權|(?:path|bytes|SHA) 漂移) role=current_research_mainline_issuance(?: |$)|current research issuance SHA 漂移$)/mu.test(output)
}

function runToolWithResult(script, args, { cwd, env = {} }) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp111-contract-res-'))
  const resultFile = path.join(tmpDir, 'result.json')
  try {
    const child = spawnSync(process.execPath, [script, ...args], {
      cwd,
      encoding: 'utf8',
      env: {
        PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
        TZ: 'Asia/Taipei',
        PODCAST_OFFICIAL_OFFLINE: '1',
        PODCAST_OFFICIAL_TRANSPORT: 'direct',
        PODCAST_OFFICIAL_RELAY_SSH: '0',
        ...env,
        [POSTCLOSE_RESULT_FILE_ENV]: resultFile,
      },
    })
    const output = `${child.stdout ?? ''}${child.stderr ?? ''}`
    const stepResult = readPostcloseStepResult(resultFile)
    return { rc: child.status, stdout: child.stdout ?? '', stderr: child.stderr ?? '', output, stepResult }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

let cachedToolsTemplate = null

function getToolsTemplate() {
  if (cachedToolsTemplate && fs.existsSync(cachedToolsTemplate)) return cachedToolsTemplate
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp111-contract-tpl-'))
  process.once('exit', () => {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
  })
  fs.cpSync(TOOLS_DIR, path.join(dir, 'tools'), {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(TOOLS_DIR, src)
      if (!rel) return true
      const base = path.basename(src)
      if (rel === 'browser' || rel.startsWith(`browser${path.sep}`)) return false
      if (rel === 'fixtures' || rel.startsWith(`fixtures${path.sep}`)) return false
      if (rel.startsWith('__pycache__')) return false
      if (base.endsWith('.test.mjs') || base.endsWith('.test.py')) return false
      if (/\.(?:png|jpg|jpeg|webp|pdf|html|svg|md|woff2?|ttf|otf|mp4|webm)$/iu.test(base)) return false
      return true
    },
  })
  cachedToolsTemplate = dir
  return dir
}

function makeMinimalPodcastCopy(t, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `jp111-contract-${name}-`))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true })
  fs.mkdirSync(path.join(dir, '.cache', 'official'), { recursive: true })
  const tplTools = path.join(getToolsTemplate(), 'tools')
  const clone = spawnSync('cp', ['-c', '-R', tplTools, path.join(dir, 'tools')], { encoding: 'utf8' })
  if (clone.status !== 0) {
    fs.cpSync(tplTools, path.join(dir, 'tools'), { recursive: true })
  }
  for (const rel of ['data/ordinary-share-rule.json', 'data/official-empty-means-zero-fields.json', 'data/tpex-corporate-actions.json']) {
    const src = path.join(PODCAST_ROOT, rel)
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, rel))
  }
  return dir
}

function writeCache(pod, key, payload) {
  const p = path.join(pod, '.cache/official', `${key}.json`)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, JSON.stringify(payload))
}

function seedBaseTwseTpex(pod) {
  writeCache(pod, 'tpex_master', [{ SecuritiesCompanyCode: '9998', SecuritiesIndustryCode: '24' }])
  writeCache(pod, 'twse_master', [{ 公司代號: '9999', 產業別: '24' }])
  writeCache(pod, 'tpex_recent_listing', [])
  writeCache(pod, 'twse_recent_listing', [])
  writeCache(pod, 'twse_company_profile', [])
  writeCache(pod, 'tpex_company_profile', [])
}

function makeTwseMi(iso, { close = '100.00' } = {}) {
  const compact = iso.replaceAll('-', '')
  return {
    stat: 'OK',
    date: compact,
    tables: [
      {
        title: '價格指數(臺灣證券交易所)',
        fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數', '漲跌百分比(%)'],
        data: [['發行量加權股價指數', '23,000.00', '+', '100.00', '0.44']],
      },
      {
        title: '漲跌證券數合計',
        fields: ['類型', '整體市場', '股票'],
        data: [
          ['上漲(漲停)', '100(1)', '100(1)'],
          ['下跌(跌停)', '50(0)', '50(0)'],
          ['持平', '10', '10'],
          ['未成交', '0', '0'],
          ['無比價', '0', '0'],
        ],
      },
      {
        title: '每日收盤行情(全部(不含權證、牛熊證、可轉債))',
        fields: ['證券代號', '證券名稱', '成交股數', '成交筆數', '成交金額', '開盤價', '最高價', '最低價', '收盤價'],
        data: [['9999', '假股甲', '1,000,000', '1,000', '100,000,000', close, close, close, close]],
      },
    ],
  }
}

function makeTwseEmpty(iso) {
  return { stat: '很抱歉，沒有符合條件的資料！', date: iso.replaceAll('-', ''), tables: [] }
}

function makeTwseBfi(iso) {
  return {
    stat: 'OK',
    date: iso.replaceAll('-', ''),
    fields: ['單位名稱', '買進金額', '賣出金額', '買賣差額'],
    data: [
      ['自營商(自行買賣)', '100', '50', '50'],
      ['自營商(避險)', '100', '50', '50'],
      ['投信', '100', '50', '50'],
      ['外資及陸資(不含外資自營商)', '100', '50', '50'],
      ['外資自營商', '0', '0', '0'],
      ['合計', '400', '200', '200'],
    ],
  }
}

function makeTwseT86(iso) {
  return {
    stat: 'OK',
    date: iso.replaceAll('-', ''),
    fields: [
      '證券代號',
      '三大法人買賣超股數',
      '外陸資買進股數(不含外資自營商)',
      '外陸資賣出股數(不含外資自營商)',
      '外資自營商買進股數',
      '外資自營商賣出股數',
      '投信買進股數',
      '投信賣出股數',
      '自營商買進股數(自行買賣)',
      '自營商賣出股數(自行買賣)',
      '自營商買進股數(避險)',
      '自營商賣出股數(避險)',
    ],
    data: [['9999', '1,000', '1,000', '0', '0', '0', '0', '0', '0', '0', '0', '0']],
  }
}

function makeTwseFmt(iso) {
  const [y, m, d] = iso.split('-')
  return {
    stat: 'OK',
    date: `${y}${m}01`,
    fields: ['日期', '成交股數', '成交金額', '成交筆數', '發行量加權股價指數', '漲跌點數'],
    data: [[`${Number(y) - 1911}/${m}/${d}`, '1,000,000', '100,000,000', '1,000', '23,000.00', '100.00']],
  }
}

function makeTpexHl(iso) {
  const [y, m, d] = iso.split('-')
  const roc = `${Number(y) - 1911}/${m}/${d}`
  return {
    stat: 'OK',
    date: roc,
    tables: [{
      date: roc,
      fields: ['上櫃家數', '上漲家數', '下跌家數', '平盤家數', '未成交(含暫停交易)家數', '收市指數', '指數漲跌', '本日總成交值(佰萬元)'],
      data: [['1', '1', '0', '0', '0', '250.00', '1.00', '100.00']],
    }],
  }
}

function makeTpexDq(iso) {
  const [y, m, d] = iso.split('-')
  const roc = `${Number(y) - 1911}/${m}/${d}`
  return {
    stat: 'OK',
    date: roc,
    tables: [{
      date: roc,
      fields: ['代號', '名稱', '收盤', '漲跌', '成交股數', '成交金額(元)'],
      data: [['9998', '假股乙', '100.00', '+1.00', '1,000,000', '100,000,000']],
    }],
  }
}

function makeTpexIdx(iso) {
  const [y, m, d] = iso.split('-')
  return {
    stat: 'OK',
    date: `${y}${m}01`,
    tables: [{
      title: '日成交量值指數',
      fields: ['日期', '櫃買指數'],
      data: [[`${Number(y) - 1911}/${m}/${d}`, '250.00']],
    }],
  }
}

function makeTpexInst(iso) {
  const [y, m, d] = iso.split('-')
  const roc = `${Number(y) - 1911}/${m}/${d}`
  return {
    stat: 'OK',
    date: roc,
    tables: [{
      fields: ['單位名稱', '買進金額(元)', '賣出金額(元)', '買賣差額(元)'],
      data: [
        ['外資及陸資(不含自營商)', '100', '50', '50'],
        ['外資自營商', '0', '0', '0'],
        ['投信', '100', '50', '50'],
        ['自營商(自行買賣)', '100', '50', '50'],
        ['自營商(避險)', '100', '50', '50'],
        ['合計', '400', '200', '200'],
      ],
    }],
  }
}

function makeTpexDetail(iso) {
  const [y, m, d] = iso.split('-')
  const roc = `${Number(y) - 1911}/${m}/${d}`
  const fields = [
    '代號', '名稱',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '買進股數', '賣出股數', '買賣超股數',
    '三大法人買賣超股數合計',
  ]
  const row = ['9998', '假股乙', '1', '0', '1', '0', '0', '0', '1', '0', '1', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '1']
  return {
    stat: 'OK',
    date: roc,
    tables: [{ title: '三大法人買賣明細資訊', fields, data: [row] }],
  }
}

function makeTpexEmpty(iso) {
  const [y, m, d] = iso.split('-')
  const roc = `${Number(y) - 1911}/${m}/${d}`
  return { stat: '查無資料', date: roc, tables: [{ date: roc, fields: [], data: [] }] }
}

function seedFullSession(pod, iso) {
  const c = iso.replaceAll('-', '')
  writeCache(pod, `mi_${c}`, makeTwseMi(iso))
  writeCache(pod, `bfi_${c}`, makeTwseBfi(iso))
  writeCache(pod, `t86_${c}`, makeTwseT86(iso))
  writeCache(pod, `fmtqik_${c}`, makeTwseFmt(iso))
  writeCache(pod, `tpex_hl_${c}`, makeTpexHl(iso))
  writeCache(pod, `tpex_q_${c}`, makeTpexDq(iso))
  writeCache(pod, `tpex_index_${c}`, makeTpexIdx(iso))
  writeCache(pod, `tpex_insti_${c}`, makeTpexInst(iso))
  writeCache(pod, `tpex_detail_${c}`, makeTpexDetail(iso))
}

function makeValidRegistry(episodes, activeEpisode) {
  return {
    schema_version: 1,
    active_episode: activeEpisode,
    episodes,
  }
}

test('contract 1/8: collect-market-pack.mjs (TWSE_NOT_PUBLISHED, TPEX_NOT_PUBLISHED, T86_NOT_PUBLISHED, MULTIPLE, UNPAIRED)', (t) => {
  const day = '2026-09-09'
  const prev = '2026-09-08'

  // TWSE_NOT_PUBLISHED (single-session test day so no unrelated prev-session failure masks it)
  {
    const pod = makeMinimalPodcastCopy(t, 'mp-twse')
    seedBaseTwseTpex(pod)
    writeCache(pod, `mi_${day.replaceAll('-', '')}`, makeTwseEmpty(day))
    const r = runToolWithResult('tools/collect-market-pack.mjs', ['--episode', 'ep53', '--sessions', day, '--baseline', prev, '--out', path.join(pod, 'ep53')], {
      cwd: pod,
      env: { JCV_POSTCLOSE_DATE: day, JCV_POSTCLOSE_ATTEMPT: '1' },
    })
    assert.equal(r.rc, 1, r.output)
    const st = classifyStepFailure({ phase: 'market-pack-collect', rc: r.rc, today: day, stepResult: r.stepResult })
    assert.deepEqual({ kind: st.kind, retry: st.retry }, baselineClassifyCollect({ phase: 'market-pack-collect', rc: r.rc, today: day, output: r.output }))
    assert.equal(r.stepResult.failures[0].code, 'TWSE_NOT_PUBLISHED')
  }

  // TPEX_NOT_PUBLISHED
  {
    const pod = makeMinimalPodcastCopy(t, 'mp-tpex')
    seedBaseTwseTpex(pod)
    seedFullSession(pod, day)
    writeCache(pod, `tpex_hl_${day.replaceAll('-', '')}`, makeTpexEmpty(day))
    const r = runToolWithResult('tools/collect-market-pack.mjs', ['--episode', 'ep53', '--sessions', day, '--baseline', prev, '--out', path.join(pod, 'ep53')], {
      cwd: pod,
      env: { JCV_POSTCLOSE_DATE: day, JCV_POSTCLOSE_ATTEMPT: '1' },
    })
    assert.equal(r.rc, 1, r.output)
    const st = classifyStepFailure({ phase: 'market-pack-collect', rc: r.rc, today: day, stepResult: r.stepResult })
    assert.deepEqual({ kind: st.kind, retry: st.retry }, baselineClassifyCollect({ phase: 'market-pack-collect', rc: r.rc, today: day, output: r.output }))
    assert.equal(r.stepResult.failures[0].code, 'TPEX_NOT_PUBLISHED')
  }

  // T86_NOT_PUBLISHED
  {
    const pod = makeMinimalPodcastCopy(t, 'mp-t86')
    seedBaseTwseTpex(pod)
    seedFullSession(pod, day)
    writeCache(pod, `t86_${day.replaceAll('-', '')}`, makeTwseEmpty(day))
    const r = runToolWithResult('tools/collect-market-pack.mjs', ['--episode', 'ep53', '--sessions', day, '--baseline', prev, '--out', path.join(pod, 'ep53')], {
      cwd: pod,
      env: { JCV_POSTCLOSE_DATE: day, JCV_POSTCLOSE_ATTEMPT: '1' },
    })
    assert.equal(r.rc, 1, r.output)
    const st = classifyStepFailure({ phase: 'market-pack-collect', rc: r.rc, today: day, stepResult: r.stepResult })
    assert.deepEqual({ kind: st.kind, retry: st.retry }, baselineClassifyCollect({ phase: 'market-pack-collect', rc: r.rc, today: day, output: r.output }))
    assert.equal(r.stepResult.failures[0].code, 'T86_NOT_PUBLISHED')
  }

  // UNPAIRED (non-not-published empty TPEx response)
  {
    const pod = makeMinimalPodcastCopy(t, 'mp-unpaired')
    seedBaseTwseTpex(pod)
    seedFullSession(pod, day)
    writeCache(pod, `tpex_hl_${day.replaceAll('-', '')}`, { stat: 'ERROR', tables: [] })
    const r = runToolWithResult('tools/collect-market-pack.mjs', ['--episode', 'ep53', '--sessions', day, '--baseline', prev, '--out', path.join(pod, 'ep53')], {
      cwd: pod,
      env: { JCV_POSTCLOSE_DATE: day, JCV_POSTCLOSE_ATTEMPT: '1' },
    })
    assert.equal(r.rc, 1, r.output)
    const st = classifyStepFailure({ phase: 'market-pack-collect', rc: r.rc, today: day, stepResult: r.stepResult })
    assert.deepEqual({ kind: st.kind, retry: st.retry }, baselineClassifyCollect({ phase: 'market-pack-collect', rc: r.rc, today: day, output: r.output }))
    assert.equal(r.stepResult.failures[0].code, 'UNPAIRED')
  }

  // MULTIPLE (both prev and day fail)
  {
    const pod = makeMinimalPodcastCopy(t, 'mp-multi')
    seedBaseTwseTpex(pod)
    writeCache(pod, `mi_${prev.replaceAll('-', '')}`, { stat: 'ERROR', tables: [] })
    writeCache(pod, `mi_${day.replaceAll('-', '')}`, makeTwseEmpty(day))
    const r = runToolWithResult('tools/collect-market-pack.mjs', ['--episode', 'ep53', '--sessions', `${prev},${day}`, '--baseline', prev, '--out', path.join(pod, 'ep53')], {
      cwd: pod,
      env: { JCV_POSTCLOSE_DATE: day, JCV_POSTCLOSE_ATTEMPT: '1' },
    })
    assert.equal(r.rc, 1, r.output)
    const st = classifyStepFailure({ phase: 'market-pack-collect', rc: r.rc, today: day, stepResult: r.stepResult })
    assert.deepEqual({ kind: st.kind, retry: st.retry }, baselineClassifyCollect({ phase: 'market-pack-collect', rc: r.rc, today: day, output: r.output }))
    assert.equal(r.stepResult.failures[0].code, 'MULTIPLE')
  }
})

test('contract 2/8: collect-sector-board.mjs (QUOTES_NOT_PUBLISHED)', (t) => {
  const baseline = '2026-09-08'
  const endDate = '2026-09-09'
  const pod = makeMinimalPodcastCopy(t, 'sb-quotes')
  seedBaseTwseTpex(pod)
  seedFullSession(pod, baseline)
  seedFullSession(pod, endDate)
  writeCache(pod, `tpex_q_${endDate.replaceAll('-', '')}`, makeTpexEmpty(endDate))
  fs.mkdirSync(path.join(pod, 'ep53'), { recursive: true })
  const mpPath = path.join(pod, 'ep53/market-pack.json')
  fs.writeFileSync(mpPath, JSON.stringify({
    baseline_date: baseline,
    session_dates: [endDate],
    as_of: endDate,
  }))
  const r = runToolWithResult('tools/collect-sector-board.mjs', ['--episode', 'ep53', '--baseline', baseline, '--end', endDate, '--out', path.join(pod, 'ep53'), '--market-pack', mpPath], {
    cwd: pod,
    env: { JCV_POSTCLOSE_DATE: endDate, JCV_POSTCLOSE_ATTEMPT: '1' },
  })
  assert.equal(r.rc, 1, r.output)
  const st = classifyStepFailure({ phase: 'sector-board-collect', rc: r.rc, today: endDate, stepResult: r.stepResult })
  assert.deepEqual({ kind: st.kind, retry: st.retry }, baselineClassifyCollect({ phase: 'sector-board-collect', rc: r.rc, today: endDate, output: r.output }))
  assert.equal(r.stepResult?.failures?.[0]?.code, 'QUOTES_NOT_PUBLISHED')
})

test('contract 3/8: lib/market-fetch.mjs (POSTCLOSE_FAILURE TIMEOUT and HTTP_5XX)', async (t) => {
  const origFetch = globalThis.fetch
  const origAttempt = process.env.JCV_POSTCLOSE_ATTEMPT
  const origOffline = process.env.PODCAST_OFFICIAL_OFFLINE
  const origRelay = process.env.PODCAST_OFFICIAL_RELAY_SSH
  const origResultFile = process.env[POSTCLOSE_RESULT_FILE_ENV]
  t.after(() => {
    globalThis.fetch = origFetch
    if (origAttempt === undefined) delete process.env.JCV_POSTCLOSE_ATTEMPT; else process.env.JCV_POSTCLOSE_ATTEMPT = origAttempt
    if (origOffline === undefined) delete process.env.PODCAST_OFFICIAL_OFFLINE; else process.env.PODCAST_OFFICIAL_OFFLINE = origOffline
    if (origRelay === undefined) delete process.env.PODCAST_OFFICIAL_RELAY_SSH; else process.env.PODCAST_OFFICIAL_RELAY_SSH = origRelay
    if (origResultFile === undefined) delete process.env[POSTCLOSE_RESULT_FILE_ENV]; else process.env[POSTCLOSE_RESULT_FILE_ENV] = origResultFile
  })
  process.env.JCV_POSTCLOSE_ATTEMPT = '1'
  delete process.env.PODCAST_OFFICIAL_OFFLINE
  process.env.PODCAST_OFFICIAL_RELAY_SSH = '0'

  for (const [label, expectedCode, impl] of [
    ['TIMEOUT', 'TIMEOUT', async () => { const e = new Error('timed out'); e.name = 'TimeoutError'; throw e }],
    ['HTTP_5XX', 'HTTP_5XX', async () => ({ ok: false, status: 503, text: async () => '' })],
  ]) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `jp111-contract-mf-${label}-`))
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
    const resFile = path.join(tmp, 'result.json')
    process.env[POSTCLOSE_RESULT_FILE_ENV] = resFile
    globalThis.fetch = impl
    const origErr = console.error
    const lines = []
    console.error = (...args) => lines.push(args.join(' '))
    try {
      await assert.rejects(() => fetchOfficial('https://www.twse.com.tw/example', `contract_${label}_${Date.now()}`, { forceRefresh: true }))
    } finally {
      console.error = origErr
    }
    const output = lines.join('\n')
    const stepResult = readPostcloseStepResult(resFile)
    const st = classifyStepFailure({ phase: 'market-pack-collect', rc: 1, today: '2026-09-09', stepResult })
    assert.deepEqual({ kind: st.kind, retry: st.retry }, baselineClassifyCollect({ phase: 'market-pack-collect', rc: 1, today: '2026-09-09', output }))
    assert.equal(stepResult.failures[0].code, expectedCode)
  }

  // Minor 2a / Minor 6: duplicate POSTCLOSE_FAILURE HTTP_5XX written twice via the real writer deduplicates and classifies retry=true.
  const dupTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jp111-contract-mf-dup-'))
  t.after(() => fs.rmSync(dupTmp, { recursive: true, force: true }))
  const dupResFile = path.join(dupTmp, 'result.json')
  const dupEnv = { [POSTCLOSE_RESULT_FILE_ENV]: dupResFile }
  assert.equal(recordPostcloseStepResult({ failures: [{ emitter: 'POSTCLOSE_FAILURE', code: 'HTTP_5XX' }] }, dupEnv), true)
  assert.equal(recordPostcloseStepResult({ failures: [{ emitter: 'POSTCLOSE_FAILURE', code: 'HTTP_5XX' }] }, dupEnv), true)
  const dupStepResult = readPostcloseStepResult(dupResFile)
  assert.equal(dupStepResult.failures.length, 1)
  const dupSt = classifyStepFailure({ phase: 'market-pack-collect', rc: 1, today: '2026-09-09', stepResult: dupStepResult })
  assert.deepEqual({ kind: dupSt.kind, retry: dupSt.retry }, { kind: 'HTTP_5XX', retry: true })
  assert.deepEqual(
    { kind: dupSt.kind, retry: dupSt.retry },
    baselineClassifyCollect({
      phase: 'market-pack-collect',
      rc: 1,
      today: '2026-09-09',
      output: 'POSTCLOSE_FAILURE HTTP_5XX\nPOSTCLOSE_FAILURE HTTP_5XX\n',
    }),
  )
})

test('contract 4/8: collect-editorial-intake.mjs (POSTCLOSE_SOURCE MARKET/SECTOR/MOPS and POSTCLOSE_FAILURE CHECK_FAILED/DATA_CONFLICT)', (t) => {
  const day = '2026-09-09'
  const baseline = '2026-09-08'
  const runCase = (label, { failScript, failOutput, auditStatus = null, preloadHook = null }) => {
    const pod = makeMinimalPodcastCopy(t, `intake-${label}`)
    fs.writeFileSync(path.join(pod, 'episode-registry.json'), JSON.stringify(makeValidRegistry({
      ep52: { episode: 52, air_date: '2026-09-04', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep50', status: 'published', exception: null },
      ep53: { episode: 53, air_date: day, weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep52', status: 'in_production', exception: null },
    }, 'ep53')))
    fs.mkdirSync(path.join(pod, 'ep53'), { recursive: true })
    fs.writeFileSync(path.join(pod, 'ep53/editorial-intake.preclose.json'), JSON.stringify({
      schema_version: 'editorial-intake/v1',
      episode: 'EP53',
      air_date: `${day}(Wed)`,
      phase: 'preclose',
      investor_conferences: [],
      tracking_universe: [],
      candidates: [],
      coverage: { candidate_union_count: 0 },
    }))
    fs.writeFileSync(path.join(pod, 'tools/collect-market-pack.mjs'), `
      import fs from 'node:fs'; import path from 'node:path';
      if (${JSON.stringify(failScript)} === 'collect-market-pack.mjs') { console.error(${JSON.stringify(failOutput)}); process.exit(1) }
      const outIdx = process.argv.indexOf('--out');
      const outDir = outIdx !== -1 ? process.argv[outIdx + 1] : path.join(process.cwd(), 'ep53');
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'recording-market-pack.draft.json'), JSON.stringify({
        schema_version: 'market-pack/v1',
        as_of: ${JSON.stringify(day)},
        baseline_date: ${JSON.stringify(baseline)},
        session_dates: [${JSON.stringify(day)}],
        rows: [{
          date: ${JSON.stringify(day)},
          market: 'twse',
          institutional_flows: {
            foreign_ex_dealer: { data_status: 'published' },
            investment_trust: { data_status: 'published' },
            dealer_proprietary: { data_status: 'published' },
            dealer_hedge: { data_status: 'published' },
          },
        }],
        extensions: { recording_freshness: { price_as_of: ${JSON.stringify(day)}, institutional_as_of: ${JSON.stringify(baseline)}, is_fallback: true } },
      }));
    `)
    fs.writeFileSync(path.join(pod, 'tools/check-market-pack.mjs'), `
      import crypto from 'node:crypto'; import fs from 'node:fs';
      const idx = process.argv.indexOf('--audit-out');
      const pIdx = process.argv.indexOf('--pack');
      if (idx !== -1) {
        if (${JSON.stringify(auditStatus)}) {
          fs.writeFileSync(process.argv[idx + 1], JSON.stringify({ status: ${JSON.stringify(auditStatus)} }));
        } else if (pIdx !== -1) {
          const sha = crypto.createHash('sha256').update(fs.readFileSync(process.argv[pIdx + 1])).digest('hex');
          fs.writeFileSync(process.argv[idx + 1], JSON.stringify({
            schema_version: 'market-pack-check-audit/v1',
            passed: true,
            status: 'PASS',
            pack: { sha256: sha },
            flow_estimate_warnings: [],
          }));
        }
      }
      if (${JSON.stringify(failScript)} === 'check-market-pack.mjs') { console.error(${JSON.stringify(failOutput)}); process.exit(1) }
    `)
    fs.writeFileSync(path.join(pod, 'tools/collect-sector-board.mjs'), `
      import fs from 'node:fs'; import path from 'node:path';
      if (${JSON.stringify(failScript)} === 'collect-sector-board.mjs') { console.error(${JSON.stringify(failOutput)}); process.exit(1) }
      const outIdx = process.argv.indexOf('--out');
      const outDir = outIdx !== -1 ? process.argv[outIdx + 1] : path.join(process.cwd(), 'ep53');
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'sector-board.draft.json'), JSON.stringify({
        schema_version: 'sector-board/v1',
        window: { baseline_date: ${JSON.stringify(baseline)}, as_of: ${JSON.stringify(day)}, session_dates: [${JSON.stringify(day)}] },
      }));
    `)
    fs.writeFileSync(path.join(pod, 'tools/check-sector-board.mjs'), `
      if (${JSON.stringify(failScript)} === 'check-sector-board.mjs') { console.error(${JSON.stringify(failOutput)}); process.exit(1) }
    `)
    if (preloadHook) {
      const tmpRes = fs.mkdtempSync(path.join(os.tmpdir(), `jp111-contract-mops-${label}-`))
      t.after(() => fs.rmSync(tmpRes, { recursive: true, force: true }))
      const resFile = path.join(tmpRes, 'result.json')
      const hook = path.join(pod, 'fail-fetch.mjs')
      fs.writeFileSync(hook, preloadHook)
      const child = spawnSync(process.execPath, ['--import', hook, 'tools/collect-editorial-intake.mjs', '--episode', 'ep53', '--phase', 'postclose', '--week', '2026-09-07', '--baseline', baseline, '--podcast-dir', pod], {
        cwd: pod,
        encoding: 'utf8',
        env: {
          PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
          TZ: 'Asia/Taipei',
          JCV_POSTCLOSE_DATE: day,
          JCV_POSTCLOSE_ATTEMPT: '1',
          [POSTCLOSE_RESULT_FILE_ENV]: resFile,
        },
      })
      return { rc: child.status, output: `${child.stdout ?? ''}${child.stderr ?? ''}`, stepResult: readPostcloseStepResult(resFile) }
    }
    return runToolWithResult('tools/collect-editorial-intake.mjs', [
      '--episode', 'ep53', '--phase', 'postclose', '--week', '2026-09-07', '--baseline', baseline, '--podcast-dir', pod,
    ], {
      cwd: pod,
      env: { JCV_POSTCLOSE_DATE: day, JCV_POSTCLOSE_ATTEMPT: '1' },
    })
  }

  // MARKET source failure
  {
    const r = runCase('market', { failScript: 'collect-market-pack.mjs', failOutput: 'boom market' })
    assert.equal(r.rc, 1, r.output)
    assert.equal(extractStepSource({ stepResult: r.stepResult }), baselineExtractSource(r.output))
    assert.equal(extractStepSource({ stepResult: r.stepResult }), 'MARKET')
  }
  // CHECK_FAILED on check-market-pack
  {
    const r = runCase('check-failed', { failScript: 'check-market-pack.mjs', failOutput: 'check failed', auditStatus: 'BLOCKED' })
    assert.equal(r.rc, 1, r.output)
    assert.equal(extractStepSource({ stepResult: r.stepResult }), baselineExtractSource(r.output))
    assert.equal(
      classifyStepFailure({ phase: 'editorial-intake-postclose-collect', rc: r.rc, today: day, stepResult: r.stepResult }).kind,
      baselineClassifyCollect({ phase: 'editorial-intake-postclose-collect', rc: r.rc, today: day, output: r.output }).kind,
    )
    assert.equal(r.stepResult.failures[0].code, 'CHECK_FAILED')
  }
  // DATA_CONFLICT on check-market-pack
  {
    const r = runCase('data-conflict', { failScript: 'check-market-pack.mjs', failOutput: 'conflict', auditStatus: 'DATA_CONFLICT' })
    assert.equal(r.rc, 1, r.output)
    assert.equal(
      classifyStepFailure({ phase: 'editorial-intake-postclose-collect', rc: r.rc, today: day, stepResult: r.stepResult }).kind,
      baselineClassifyCollect({ phase: 'editorial-intake-postclose-collect', rc: r.rc, today: day, output: r.output }).kind,
    )
    assert.equal(r.stepResult.failures[0].code, 'DATA_CONFLICT')
  }
  // SECTOR source failure
  {
    const r = runCase('sector', { failScript: 'collect-sector-board.mjs', failOutput: 'boom sector' })
    assert.equal(r.rc, 1, r.output)
    assert.equal(extractStepSource({ stepResult: r.stepResult }), baselineExtractSource(r.output))
    assert.equal(extractStepSource({ stepResult: r.stepResult }), 'SECTOR')
  }
  // MOPS source failure (preload makes fetch return HTTP 503 immediately, zero network)
  {
    const r = runCase('mops', {
      failScript: 'none',
      failOutput: '',
      preloadHook: 'globalThis.fetch = async () => ({ ok: false, status: 503, text: async () => "" })\n',
    })
    assert.equal(r.rc, 1, r.output)
    assert.equal(extractStepSource({ stepResult: r.stepResult }), baselineExtractSource(r.output))
    assert.equal(extractStepSource({ stepResult: r.stepResult }), 'MOPS')
    assert.deepEqual(
      { kind: classifyStepFailure({ phase: 'editorial-intake-postclose-collect', rc: r.rc, today: day, stepResult: r.stepResult }).kind },
      { kind: baselineClassifyCollect({ phase: 'editorial-intake-postclose-collect', rc: r.rc, today: day, output: r.output }).kind },
    )
    assert.equal(r.stepResult.failures[0].code, 'HTTP_5XX')
  }
})

test('contract 5/8: prepare-reveal-inputs.mjs (0 previous-window sets flag; 2 matches does not)', (t) => {
  // 0 matches
  {
    const pod = makeMinimalPodcastCopy(t, 'reveal-0')
    fs.writeFileSync(path.join(pod, 'episode-registry.json'), JSON.stringify(makeValidRegistry({
      ep82: { episode: 82, air_date: '2026-12-18', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep80', status: 'published', exception: null },
      ep84: { episode: 84, air_date: '2026-12-25', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep82', status: 'in_production', exception: null },
    }, 'ep84')))
    fs.mkdirSync(path.join(pod, 'ep84'), { recursive: true })
    const r = runToolWithResult('tools/prepare-reveal-inputs.mjs', ['--episode', 'ep84', '--source', 'previous-window', '--price-start', '2026-12-18', '--write'], { cwd: pod })
    assert.equal(r.rc, 1, r.output)
    assert.equal(r.stepResult?.reveal_previous_window_missing === true, baselineRevealMissing(r.output))
    assert.equal(r.stepResult.reveal_previous_window_missing, true)
  }
  // 2 matches (negative)
  {
    const pod = makeMinimalPodcastCopy(t, 'reveal-2')
    fs.writeFileSync(path.join(pod, 'episode-registry.json'), JSON.stringify(makeValidRegistry({
      ep80: { episode: 80, air_date: '2026-12-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep78', status: 'published', exception: null },
      ep82: { episode: 82, air_date: '2026-12-18', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep80', status: 'published', exception: null },
      ep84: { episode: 84, air_date: '2026-12-25', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep82', status: 'in_production', exception: null },
    }, 'ep84')))
    for (const ep of ['ep80', 'ep82']) {
      fs.mkdirSync(path.join(pod, ep), { recursive: true })
      fs.writeFileSync(path.join(pod, ep, 'published-calls.json'), JSON.stringify({ window: { end: '2026-12-24' } }))
    }
    fs.mkdirSync(path.join(pod, 'ep84'), { recursive: true })
    const r = runToolWithResult('tools/prepare-reveal-inputs.mjs', ['--episode', 'ep84', '--source', 'previous-window', '--price-start', '2026-12-18', '--write'], { cwd: pod })
    assert.equal(r.rc, 1, r.output)
    assert.equal(r.stepResult?.reveal_previous_window_missing === true, baselineRevealMissing(r.output))
    assert.equal(baselineRevealMissing(r.output), false)
  }
})

test('contract 6/8: run-cowork-handoff.mjs (imap_reject reason on exit 75 and exit 2)', (t) => {
  const pod = makeMinimalPodcastCopy(t, 'handoff-imap')
  const tmpRes = fs.mkdtempSync(path.join(os.tmpdir(), 'jp111-contract-imap-res-'))
  t.after(() => fs.rmSync(tmpRes, { recursive: true, force: true }))
  const origEnv = process.env[POSTCLOSE_RESULT_FILE_ENV]
  t.after(() => {
    if (origEnv === undefined) delete process.env[POSTCLOSE_RESULT_FILE_ENV]
    else process.env[POSTCLOSE_RESULT_FILE_ENV] = origEnv
  })

  // Exit 75: throws with exitCode 75 and records imap_reject.reason.
  {
    const resFile = path.join(tmpRes, 'result-75.json')
    process.env[POSTCLOSE_RESULT_FILE_ENV] = resFile
    const origLog = console.log
    const lines = []
    console.log = (...args) => lines.push(args.join(' '))
    try {
      assert.throws(
        () => executeCoworkHandoffPlan({
          podcastDir: pod,
          plan: {
            episode: 'ep85',
            steps: [{ tool: 'prepare-industry-map.mjs', args: ['--expected-date', '2026-12-30'] }],
          },
          runner: () => ({
            status: 75,
            stdout: `${JSON.stringify({ rejectedSameDay: true, rejectionReason: 'stale-snapshot', candidateReleaseId: '20261230-1500-abcdef12' })}\n`,
            stderr: '',
          }),
        }),
        (err) => err.exitCode === 75,
      )
    } finally {
      console.log = origLog
    }
    const output = lines.join('\n')
    const stepResult = readPostcloseStepResult(resFile)
    assert.equal(stepResult?.imap_reject?.reason, baselineImapReject(output, 'ep85', '2026-12-30'))
    assert.equal(stepResult?.imap_reject?.reason, 'stale-snapshot')
  }

  // Exit 2 (Minor 2b): records imap_reject.reason, defers IMAP ranking, returns without throwing.
  {
    const resFile = path.join(tmpRes, 'result-2.json')
    fs.writeFileSync(path.join(pod, 'tools/prepare-industry-map.mjs'), `
      import fs from 'node:fs';
      import path from 'node:path';
      export const contained = (root, rel) => path.join(root, rel);
      export const dateLabel = (d) => String(d);
      export const withIndustryMapLock = (root, fn) => fn(root);
      export const protectEpisode = () => {};
      export const read = () => null;
      export const write = (root, rel, buf) => {
        const p = path.join(root, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, buf);
      };
      export const validPacket = () => true;
    `)
    const origExecPath = process.execPath
    const child = spawnSync(origExecPath, ['--input-type=module', '-e', `
      import { executeCoworkHandoffPlan } from './tools/run-cowork-handoff.mjs';
      executeCoworkHandoffPlan({
        podcastDir: process.cwd(),
        plan: {
          episode: 'ep85',
          steps: [{ tool: 'prepare-industry-map.mjs', args: ['--expected-date', '2026-12-30'] }],
        },
        runner: (cmd, args) => {
          if (args[0]?.endsWith('prepare-industry-map.mjs')) {
            return {
              status: 2,
              stdout: JSON.stringify({ rejectedSameDay: true, rejectionReason: 'schema-mismatch', candidateReleaseId: '20261230-1500-abcdef12' }) + '\\n',
              stderr: '',
            };
          }
          return { status: 0, stdout: '', stderr: '' };
        },
      });
    `], {
      cwd: pod,
      encoding: 'utf8',
      env: {
        PATH: `${path.dirname(origExecPath)}:/usr/bin:/bin`,
        TZ: 'Asia/Taipei',
        [POSTCLOSE_RESULT_FILE_ENV]: resFile,
      },
    })
    const output = `${child.stdout ?? ''}${child.stderr ?? ''}`
    const stepResult = readPostcloseStepResult(resFile)
    assert.equal(child.status, 0, output)
    assert.equal(stepResult?.imap_reject?.reason, baselineImapReject(output, 'ep85', '2026-12-30'))
    assert.equal(stepResult?.imap_reject?.reason, 'schema-mismatch')
    assert.match(output, /IMAP_RANKING_DEFERRED ep85/u)
    assert.equal(fs.existsSync(path.join(pod, 'ep85/cowork/industry-map-deferred.json')), true)
  }
})

test('contract 7/8: prepare-cowork-materials.mjs (MOPS_SYSTEMIC_UNAVAILABLE stock_ids)', (t) => {
  const pod = makeMinimalPodcastCopy(t, 'mops-sys')
  fs.writeFileSync(path.join(pod, 'episode-registry.json'), JSON.stringify(makeValidRegistry({
    ep78: { episode: 78, air_date: '2026-12-04', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep76', status: 'published', exception: null },
    ep80: { episode: 80, air_date: '2026-12-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep78', status: 'in_production', exception: null },
  }, 'ep80')))
  fs.mkdirSync(path.join(pod, 'ep80/cowork'), { recursive: true })
  fs.writeFileSync(path.join(pod, 'ep80/editorial-intake.preclose.json'), JSON.stringify({
    schema_version: 'editorial-intake/v1',
    episode: 'EP80',
    phase: 'preclose',
    air_date: '2026-12-11(Fri)',
    candidate_union: [{ stock_id: '9999' }, { stock_id: '9997' }],
  }))
  fs.writeFileSync(path.join(pod, 'tools/collect-candidate-financials.mjs'), `
    export async function collectCandidateFinancials() {
      throw new Error('MOPS_SYSTEMIC_UNAVAILABLE exhausted=2 planned=2 threshold=2 stock_ids=9999,9997')
    }
  `)
  fs.writeFileSync(path.join(pod, 'tools/build-research-market-history.mjs'), `
    export async function collectResearchMarketHistory() {}
    export function buildResearchMarketHistory() { return {} }
  `)
  fs.writeFileSync(path.join(pod, 'tools/collect-research-documents.mjs'), `
    export function sanitizeMopsFilename(v) { return String(v) }
    export async function collectResearchDocuments() { return {} }
  `)
  const r = runToolWithResult('tools/prepare-cowork-materials.mjs', ['--episode', 'ep80', '--podcast-dir', pod], { cwd: pod })
  assert.equal(r.rc, 1, r.output)
  assert.equal(r.stepResult?.mops_systemic_stock_ids ?? '', baselineMopsSystemicIds(r.output))
  assert.equal(r.stepResult?.mops_systemic_stock_ids, '9999,9997')
})

test('contract 8/8: check-cowork-brief.mjs (mainline_issuance_drift positive and non-mainline drift negative)', (t) => {
  const makeBriefFixture = (label, { driftRole }) => {
    const pod = makeMinimalPodcastCopy(t, `brief-${label}`)
    fs.writeFileSync(path.join(pod, 'episode-registry.json'), JSON.stringify(makeValidRegistry({
      ep82: { episode: 82, air_date: '2026-12-18', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep80', status: 'published', exception: null },
      ep84: { episode: 84, air_date: '2026-12-25', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep82', status: 'in_production', exception: null },
    }, 'ep84')))
    const briefPath = path.join(pod, 'ep84/cowork/brief.research.json')
    fs.mkdirSync(path.dirname(briefPath), { recursive: true })
    const brief = {
      schema_version: 'cowork-brief/v1',
      episode: 'ep84',
      episode_number: 84,
      phase: 'research',
      slot_type: 'fri',
      air_date: '2026-12-25',
      post_close_witness: {
        status: 'RECORDING_DATA_READY_RELEASE_BLOCKED',
        recording_lane_exit_code: 0,
        release_lane_exit_code: -1,
      },
      canonical_contract: {
        priority: 'contract',
        segment_count: 3,
        segments: [
          { n: 1, role_id: 's1', note: 'n1' },
          { n: 2, role_id: 's2', note: 'n2' },
          { n: 3, role_id: 's3', note: 'n3' },
        ],
      },
      task: {
        owner: 'claude-cowork',
        goal: 'contract test',
        required_sections: ['sec1', 'sec2', 'sec3'],
        responsibility_boundary: 'staged only',
      },
      guardrails: {
        obsolete_template_policy: 'forbidden',
        staged_output_only: true,
        canonical_write_policy: 'forbidden',
        forbidden_paths: ['ep84/published-calls.json'],
        forbidden_path_baseline: [{ path: 'ep84/published-calls.json', state: 'absent' }],
        source_policy: ['p1', 'p2', 'p3', 'p4'],
      },
      required_inputs: [
        { role: driftRole, path: `ep84/${driftRole}.json`, bytes: 2, sha256: '0'.repeat(64), producer_lane: 'recording' },
      ],
      input_dispositions: {
        daily_analysis: {
          role: 'daily_analysis',
          path: 'data/cowork-daily/2026-12-25.md',
          requirement: 'optional',
          state: 'absent',
          producer_lane: 'none',
          consumable: false,
          reason: 'not_present_at_prepare',
        },
        recording_market_pack: {
          role: 'recording_market_pack',
          path: 'ep84/recording-market-pack.json',
          requirement: 'conditional',
          state: 'unbound',
          producer_lane: 'release',
          consumable: false,
          reason: 'immutable_snapshot_not_bound',
        },
        market_pack: {
          role: 'market_pack',
          path: 'ep84/market-pack.json',
          requirement: 'deferred_release',
          state: 'deferred',
          producer_lane: 'release',
          consumable: false,
        },
        biaotai_scan: {
          role: 'biaotai_scan',
          path: 'ep84/biaotai-scan.json',
          requirement: 'deferred_release',
          state: 'deferred',
          producer_lane: 'release',
          consumable: false,
        },
      },
      output_contract: {
        staged_path: 'ep84/cowork/staged/research-pack.md',
        format: 'markdown',
        direct_canonical_write: false,
        required_sections: ['sec1', 'sec2', 'sec3'],
        handoff: 'staged only',
      },
    }
    fs.writeFileSync(briefPath, JSON.stringify(brief, null, 2))
    fs.writeFileSync(path.join(pod, 'tools/build-cowork-brief.mjs'), `
      export const COWORK_PHASES = ['research', 'writing']
      export const HOLDINGS_PENDING_POLICY = 'pending'
      export class CoworkBriefError extends Error {}
      export function resolveCoworkBriefPath(dir, ep, phase) { return ${JSON.stringify(briefPath)} }
      export function isCodeFirst() { return true }
      export function researchVoiceRoleLeaks() { return [] }
      export function buildCoworkBrief() {
        return {
          ...${JSON.stringify(brief)},
          required_inputs: [
            { role: ${JSON.stringify(driftRole)}, path: 'ep84/${driftRole}.json', bytes: 2, sha256: '1'.repeat(64), producer_lane: 'recording' },
          ],
        }
      }
    `)
    return runToolWithResult('tools/check-cowork-brief.mjs', ['--episode', 'ep84', '--phase', 'research', '--check', '--podcast-dir', pod], { cwd: pod })
  }

  // Positive: current_research_mainline_issuance SHA drift
  {
    const r = makeBriefFixture('pos', { driftRole: 'current_research_mainline_issuance' })
    assert.equal(r.rc, 1, r.output)
    assert.equal(r.stepResult?.mainline_issuance_drift === true, baselineMainlineDrift(r.output))
    assert.equal(r.stepResult?.mainline_issuance_drift, true)
  }
  // Negative: other role drift must NOT set mainline_issuance_drift
  {
    const r = makeBriefFixture('neg', { driftRole: 'editorial_intake_postclose' })
    assert.equal(r.rc, 1, r.output)
    assert.equal(r.stepResult?.mainline_issuance_drift === true, baselineMainlineDrift(r.output))
    assert.equal(baselineMainlineDrift(r.output), false)
  }
})

test('contract JP-109: unreadable numeric field in collect-market-pack and collect-sector-board classifies as COLLECT_FAILED_EXIT_1 (no retry, matching legacy shell)', async (t) => {
  const day = '2026-09-09'
  const baseline = '2026-09-08'

  // Subcase A: collect-market-pack.mjs fails when TWSE 收盤指數 is unreadable ("尚未公告")
  {
    const pod = makeMinimalPodcastCopy(t, 'jp109-mp')
    seedBaseTwseTpex(pod)
    seedFullSession(pod, day)
    const mi = makeTwseMi(day)
    mi.tables[0].data[0][1] = '尚未公告'
    writeCache(pod, `mi_${day.replaceAll('-', '')}`, mi)
    const r = runToolWithResult('tools/collect-market-pack.mjs', ['--episode', 'ep53', '--sessions', day, '--baseline', baseline, '--out', path.join(pod, 'ep53')], {
      cwd: pod,
      env: { JCV_POSTCLOSE_DATE: day, JCV_POSTCLOSE_ATTEMPT: '1' },
    })
    assert.equal(r.rc, 1, r.output)
    assert.match(r.output, /表「TWSE MI_INDEX」欄「收盤指數」數值無法解析："尚未公告"/u)
    assert.deepEqual(r.stepResult?.failures, [])
    const st = classifyStepFailure({ phase: 'market-pack-collect', rc: r.rc, today: day, stepResult: r.stepResult })
    assert.deepEqual(st, { kind: 'COLLECT_FAILED_EXIT_1', retry: false, missingResult: false })
    assert.deepEqual({ kind: st.kind, retry: st.retry }, baselineClassifyCollect({ phase: 'market-pack-collect', rc: r.rc, today: day, output: r.output }))
  }

  // Subcase B: collect-sector-board.mjs fails when synthetic stock 9999 成交金額 is unreadable ("--")
  {
    const pod = makeMinimalPodcastCopy(t, 'jp109-sb')
    seedBaseTwseTpex(pod)
    fs.writeFileSync(path.join(pod, 'data/ordinary-share-rule.json'), JSON.stringify({
      rule_id: 'fixture',
      conditions: { code_pattern: '^[0-9]{4}$', must_exist_in_official_master: true, excluded_industry_codes: [] },
      canary_set: { must_include: [{ code: '9999' }], must_exclude: [] },
    }))
    writeCache(pod, 'twse_newlisting', { fields: ['公司代號', '公司簡稱', '股票上市買賣日期'], data: [] })
    writeCache(pod, 'tpex_exright_prepost', [])
    writeCache(pod, `twse_exright_${baseline.replaceAll('-', '')}_${day.replaceAll('-', '')}`, { stat: '很抱歉，沒有符合條件的資料!', data: [] })
    seedFullSession(pod, baseline)
    seedFullSession(pod, day)
    const mi = makeTwseMi(day)
    mi.tables[2].data[0][4] = '--'
    writeCache(pod, `mi_${day.replaceAll('-', '')}`, mi)
    fs.writeFileSync(path.join(pod, 'data/sector-taxonomy.json'), JSON.stringify({
      version: 'fixture',
      groups: {},
      catch_all_group_ids: ['其他'],
    }))
    fs.mkdirSync(path.join(pod, 'ep53'), { recursive: true })
    const mpPath = path.join(pod, 'ep53/market-pack.json')
    fs.writeFileSync(mpPath, JSON.stringify({
      baseline_date: baseline,
      session_dates: [day],
      as_of: day,
    }))
    const r = runToolWithResult('tools/collect-sector-board.mjs', ['--episode', 'ep53', '--baseline', baseline, '--end', day, '--out', path.join(pod, 'ep53'), '--market-pack', mpPath], {
      cwd: pod,
      env: { JCV_POSTCLOSE_DATE: day, JCV_POSTCLOSE_ATTEMPT: '1' },
    })
    assert.equal(r.rc, 1, r.output)
    assert.match(r.output, /表「TWSE MI_INDEX」欄「成交金額」數值無法解析："--"/u)
    assert.deepEqual(r.stepResult?.failures, [])
    const st = classifyStepFailure({ phase: 'sector-board-collect', rc: r.rc, today: day, stepResult: r.stepResult })
    assert.deepEqual(st, { kind: 'COLLECT_FAILED_EXIT_1', retry: false, missingResult: false })
    assert.deepEqual({ kind: st.kind, retry: st.retry }, baselineClassifyCollect({ phase: 'sector-board-collect', rc: r.rc, today: day, output: r.output }))
  }

  // Subcase C: end-to-end runOrBlock -> BLOCKED witness, alert receipt, no retry, and missing-item notification
  {
    const pod = makeMinimalPodcastCopy(t, 'jp109-e2e')
    seedBaseTwseTpex(pod)
    seedFullSession(pod, day)
    const mi = makeTwseMi(day)
    mi.tables[0].data[0][1] = '尚未公告'
    writeCache(pod, `mi_${day.replaceAll('-', '')}`, mi)
    const alertLogPath = path.join(pod, 'missing-alert-calls.txt')
    fs.writeFileSync(path.join(pod, 'tools/send-ops-alert.mjs'), `
      import fs from 'node:fs';
      fs.appendFileSync(${JSON.stringify(alertLogPath)}, process.argv.slice(2).join(' ') + '\\n');
      console.log('notified');
    `)
    const ctx = createContext({
      podcastDir: pod,
      targetNodeBin: process.execPath,
      env: {
        PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
        TZ: 'Asia/Taipei',
        PODCAST_OFFICIAL_OFFLINE: '1',
        PODCAST_OFFICIAL_TRANSPORT: 'direct',
        PODCAST_OFFICIAL_RELAY_SSH: '0',
        PODCAST_DISABLE_DESKTOP_ALERT: '1',
        PODCAST_DISABLE_TELEGRAM_ALERT: '0',
      },
    })
    ctx.activeEpisode = 'ep53'
    ctx.today = day
    ctx.dow = 3
    ctx.retryUntil = 600
    await assert.rejects(
      () => runOrBlock(
        ctx,
        'market-pack-collect',
        'market pack 收集失敗',
        ['tools/collect-market-pack.mjs', '--episode', 'ep53', '--sessions', day, '--baseline', baseline, '--out', path.join(pod, 'ep53')],
      ),
      (err) => err instanceof PostCloseExit && err.exitCode === 1,
    )
    const witness = JSON.parse(fs.readFileSync(ctx.latestReceipt, 'utf8'))
    assert.equal(witness.status, 'BLOCKED')
    assert.equal(witness.phase, 'market-pack-collect')
    assert.equal(witness.exit_code, 1)
    assert.equal(fs.existsSync(path.join(ctx.alertsDir, `${ctx.runId}.json`)), true)
    const log = fs.readFileSync(ctx.logPath, 'utf8')
    assert.match(log, /表「TWSE MI_INDEX」欄「收盤指數」數值無法解析："尚未公告"/u)
    assert.match(log, /POSTCLOSE_MISSING 2026-09-09 ep53 market-pack-collect（COLLECT_FAILED_EXIT_1）/u)
    assert.doesNotMatch(log, /POSTCLOSE_RETRY/u)
    assert.doesNotMatch(log, /POSTCLOSE_RESULT_MISSING/u)
    const alertLines = fs.readFileSync(alertLogPath, 'utf8').trim().split('\n')
    assert.equal(alertLines.length, 1)
    assert.match(alertLines[0], /--postclose-missing/u)
    assert.match(alertLines[0], /COLLECT_FAILED_EXIT_1/u)
    assert.match(alertLines[0], /ep53\/market-pack\.json/u)
  }
})
