#!/usr/bin/env node
/**
 * Parity and edge-case tests for podcast/tools/build-ambush-data.mjs vs build-ambush-data.py.
 * Uses ONLY synthetic stock codes (9999, 9998, 9997) and fake company names.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  buildAmbushData,
  computeDates,
  MOPS_CONF_URL,
  MOPS_INC_URL,
  parseCliArgs,
  refetchAmbushData,
  TPEX_DISPOSAL,
  TPEX_EX,
  TPEX_INSTI,
  TPEX_MTG,
  TPEX_NEWS,
  TPEX_QUOTES,
  TPEX_REV,
  TPEX_ROSTER,
  TWSE_EX_DONE,
  TWSE_EX_NEXT,
  TWSE_MI_INDEX,
  TWSE_MTG,
  TWSE_NEWS,
  TWSE_PUNISH,
  TWSE_REV,
  TWSE_ROSTER,
  TWSE_T86,
} from './build-ambush-data.mjs'
import {
  dec,
  fmtDec,
  fmtPlain,
  fmtPrice,
  fmtRatio,
  fmtYoy,
  sharesToLots,
  weeklyChangeAndBucket,
} from './lib/ambush-data/decimal.mjs'
import {
  cleanWs,
  compareCodePoint,
  compareTuple,
  fileMtimeIso,
  formatTaipeiIso,
  latestQuarterFor,
  parseRocDate,
  parseRocYm,
  pyJsonDumps,
  serializeCsv,
  taipeiDateIso,
} from './lib/ambush-data/format.mjs'
import { defaultFetcher } from './lib/ambush-data/fetch.mjs'
import {
  parseJsonUtf8,
  parseTpexInsti,
  parseTpexQuotes,
  parseTwseExDone,
  parseTwseHolidays,
  parseTwseMiIndex,
  parseTwseT86,
} from './lib/ambush-data/parsers.mjs'
import { rule } from './lib/shared-rules.mjs'
import { DEFAULT_AMBUSH_DATA_BUILDER_REL } from './lib/research-mainline-writer-picks.mjs'

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url))
const PODCAST_DIR = path.resolve(TOOLS_DIR, '..')
const PY_BUILDER = path.join(TOOLS_DIR, 'build-ambush-data.py')
const JS_BUILDER = path.join(TOOLS_DIR, 'build-ambush-data.mjs')
const PICK_TOOL_V102 = path.join(PODCAST_DIR, 'app-tools/ambush-picks/ambush-picks-v1.0.2.py')
const H2026 = path.join(TOOLS_DIR, 'lib/twse-holiday-schedule/holidaySchedule-2026.json')
const H2027 = path.join(TOOLS_DIR, 'lib/twse-holiday-schedule/holidaySchedule-2027.json')
const TWSE_NO_DATA_STATUS = rule('twse.no_data_status')

function mkTempDir(t, prefix = 'jp114-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

function pyEvalJson(script, inputObj = null) {
  const proc = spawnSync('python3', ['-c', script], {
    input: inputObj !== null ? JSON.stringify(inputObj) : undefined,
    encoding: 'utf8',
    timeout: 20_000,
  })
  assert.equal(proc.status, 0, proc.stderr || proc.stdout)
  return JSON.parse(proc.stdout)
}

function makeSyntheticPayloadMap({
  d0,
  d1,
  weekDays,
  windowDays,
  failUrls = new Set(),
  partialTwseFlowMissing = new Set(),
  partialTpexFlowMissing = new Set(),
  twt49uOverride = null,
  punishTitle = null,
  punishRows = null,
  disposalRows = null,
  includeNews = true,
  extraBlankRows = false,
  rocFullwidth = false,
  incOverride = null,
}) {
  const ymd0 = d0.replaceAll('-', '')
  const ymd1 = d1.replaceAll('-', '')
  const slash0 = d0.replaceAll('-', '/')
  const slash1 = d1.replaceAll('-', '/')
  const d0Next = new Date(`${d0}T00:00:00Z`)
  d0Next.setUTCDate(d0Next.getUTCDate() + 1)
  const expS = d0Next.toISOString().slice(0, 10).replaceAll('-', '')
  const expE = ymd1
  const win0 = windowDays[0] ?? d1
  const winRoc = `${Number(win0.slice(0, 4)) - 1911}/${win0.slice(5, 7)}/${win0.slice(8, 10)}`
  const d1Roc = `${Number(d1.slice(0, 4)) - 1911}/${d1.slice(5, 7)}/${d1.slice(8, 10)}`
  const d1RocCompact = `${Number(d1.slice(0, 4)) - 1911}${d1.slice(5, 7)}${d1.slice(8, 10)}`
  const ws = rocFullwidth ? '\u3000' : ''

  const makeMi = (ymd, rows) => Buffer.from(JSON.stringify({
    stat: 'OK',
    date: ymd,
    tables: [{ title: `${ymd} 每日收盤行情`, fields: ['證券代號', '證券名稱', '收盤價'], data: rows }],
  }))
  const makeQ = (ymd, rows) => Buffer.from(JSON.stringify({
    stat: 'ok',
    date: ymd,
    tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: rows }],
  }))
  const makeT86 = (ymd, rows) => Buffer.from(JSON.stringify({
    stat: 'OK',
    date: ymd,
    fields: ['證券代號', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數', '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數'],
    data: rows,
  }))
  const makeTpexInsti = (ymd, rows) => {
    const fields = Array.from({ length: 24 }, (_, i) => (i === 23 ? '三大法人買賣超股數' : `欄${i}`))
    return Buffer.from(JSON.stringify({
      stat: 'ok',
      date: ymd,
      tables: [{ fields, data: rows }],
    }))
  }
  const makeIncHtml = (rows, heading) => Buffer.from(
    `<html>${heading}<table><tr><th>公司代號</th><th>公司名稱</th><th>營業收入</th><th>營業毛利（毛損）</th><th>營業利益（損失）</th></tr>${
      rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')
    }</table></html>`,
  )
  const makeConfHtml = (rocY, cm, rows) => Buffer.from(
    `<html><body>${rocY}年${cm}月 召開法人說明會<table>${
      rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')
    }</table></body></html>`,
  )

  const map = new Map()
  map.set(TWSE_MI_INDEX.replace('{ymd}', ymd0), makeMi(ymd0, [
    ['9999', '測試甲', `${ws}100.00${ws}`],
    ['9998', '測試乙', '50.00'],
    ...(extraBlankRows ? [['', '', '--']] : []),
  ]))
  map.set(TWSE_MI_INDEX.replace('{ymd}', ymd1), makeMi(ymd1, [
    ['9999', '測試甲', '96.50'],
    ['9998', '測試乙', '50.00'],
  ]))
  map.set(TPEX_QUOTES.replace('{y_m_d}', slash0), makeQ(ymd0, [['9997', '測試丙', '200.00']]))
  map.set(TPEX_QUOTES.replace('{y_m_d}', slash1), makeQ(ymd1, [['9997', '測試丙', '208.00']]))

  for (const d of weekDays) {
    const dy = d.replaceAll('-', '')
    const ds = d.replaceAll('-', '/')
    if (!partialTwseFlowMissing.has(d)) {
      map.set(TWSE_T86.replace('{ymd}', dy), makeT86(dy, [
        ['9999', '1,500', '500', '1,000', '-500', '2,500'],
        ['9998', '0', '0', '2,500', '0', '2,500'],
      ]))
    }
    if (!partialTpexFlowMissing.has(d)) {
      const r9997 = Array(24).fill('0')
      r9997[0] = '9997'; r9997[10] = '3,500'; r9997[13] = '-1,500'; r9997[22] = '0'; r9997[23] = '2,000'
      map.set(TPEX_INSTI.replace('{y_m_d}', ds), makeTpexInsti(dy, [r9997]))
    }
  }

  map.set(TWSE_ROSTER, Buffer.from(JSON.stringify([
    { '出表日期': d1RocCompact, '公司代號': '9999', '公司簡稱': '測試甲' },
    { '出表日期': d1RocCompact, '公司代號': '9998', '公司簡稱': '測試乙舊名' },
  ])))
  map.set(TPEX_ROSTER, Buffer.from(JSON.stringify([
    { Date: d1RocCompact, SecuritiesCompanyCode: '9997', CompanyAbbreviation: '測試丙' },
  ])))

  const prevYmRoc = `${Number(d1.slice(0, 4)) - 1911}${String(Number(d1.slice(5, 7)) === 1 ? 12 : Number(d1.slice(5, 7)) - 1).padStart(2, '0')}`
  map.set(TWSE_REV, Buffer.from(JSON.stringify([
    {
      '資料年月': prevYmRoc, '公司代號': '9999', '產業別': '測試電',
      '營業收入-當月營收': '1005', '營業收入-去年當月營收': '1000',
      '累計營業收入-當月累計營收': '12000', '累計營業收入-去年累計營收': '10000',
      '備註': '測試備註，含"引號"與逗號\n換行',
    },
    {
      '資料年月': prevYmRoc, '公司代號': '9998', '產業別': '測試工',
      '營業收入-當月營收': '500', '營業收入-去年當月營收': '0',
      '累計營業收入-當月累計營收': '6000', '累計營業收入-去年累計營收': '6000',
      '備註': '-',
    },
  ])))
  map.set(TPEX_REV, Buffer.from(JSON.stringify([
    {
      '資料年月': prevYmRoc, '公司代號': '9997', '產業別': '',
      '營業收入-當月營收': '2500', '營業收入-去年當月營收': '2000',
      '累計營業收入-當月累計營收': '20000', '累計營業收入-去年累計營收': '16000',
      '備註': '-',
    },
  ])))

  const exwUrl = TWSE_EX_DONE.replace('{s}', expS).replace('{e}', expE)
  map.set(exwUrl, Buffer.from(JSON.stringify(twt49uOverride ?? {
    stat: 'OK',
    strDate: expS,
    endDate: expE,
    fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息', '詳細資料'],
    data: [[`${Number(d1.slice(0, 4)) - 1911}年${d1.slice(5, 7)}月${d1.slice(8, 10)}日`, '9999', '測試甲', '100', '98', '2', '息', '9999,20261224']],
  })))
  map.set(TWSE_EX_NEXT, Buffer.from(JSON.stringify({
    stat: 'OK',
    date: ymd1,
    data: [[winRoc, '9999', '測試甲', '息', '0', '0', '0', '<b>1.500</b>']],
  })))
  map.set(TPEX_EX, Buffer.from(JSON.stringify([
    {
      Date: d1RocCompact,
      ExRrightsExDividendDate: winRoc,
      SecuritiesCompanyCode: '9997',
      ExRrightsExDividend: '除息',
      CashDividend: '2.50',
      StockDividendRatio: '0',
      SubscriptionRatioToNewSharesIssued: '0',
    },
  ])))
  map.set(TWSE_MTG, Buffer.from(JSON.stringify([
    { '出表日期': d1RocCompact, '開會日期': winRoc, '公司代號': '9998', '股東常(臨時)會': '常會', '是否改選董監': '否' },
  ])))
  map.set(TPEX_MTG, Buffer.from(JSON.stringify([])))
  if (includeNews) {
    map.set(TWSE_NEWS, Buffer.from(JSON.stringify([
      { '發言日期': d1RocCompact, '公司代號': '9999', '主旨 ': '測試重大訊息', '符合條款': '第1款', '事實發生日': d1RocCompact, '說明': '合成測試說明內容' },
    ])))
    map.set(TPEX_NEWS, Buffer.from(JSON.stringify([])))
  }
  map.set(TWSE_PUNISH, Buffer.from(JSON.stringify({
    title: punishTitle ?? `公布處置有價證券資訊 資訊更新日期：${d1Roc}`,
    fields: ['證券代號', '證券名稱', '處置條件', '處置起迄時間', '處置內容'],
    data: punishRows ?? [['9999', '測試甲', '普通', `${d1Roc}～${winRoc}`, '約每五分鐘撮合一次']],
  })))
  map.set(TPEX_DISPOSAL, Buffer.from(JSON.stringify(disposalRows ?? [
    {
      Date: d1RocCompact, SecuritiesCompanyCode: '9997', CompanyName: '測試認購權證',
      DispositionReasons: '認購權證', DispositionPeriod: `${d1Roc}～${winRoc}`, DisposalCondition: '約每十分鐘撮合一次',
    },
  ])))

  return {
    map,
    failUrls,
    confHtml: (mk, y, m) => makeConfHtml(y, m, [
      ['9999', '測試甲', winRoc, '14:00', '台北', '合成法說'],
      ['9999', '測試甲', winRoc, '14:00', '台北', '合成法說'], // duplicate row must dedupe
    ]),
    incHtml: incOverride ?? ((mk, y, q) => makeIncHtml([
      ['9999', '測試甲', q === 3 ? '3000' : '2000', q === 3 ? '900' : '600', q === 3 ? '300' : '200'],
      ['9998', '測試乙', q === 3 ? '1000' : '1500', q === 3 ? '100' : '200', q === 3 ? '-50' : '50'],
      ['9997', '測試丙', q === 3 ? '5000' : '3000', q === 3 ? '1500' : '900', q === 3 ? '500' : '300'],
    ], `${y}年第${q}季`)),
  }
}

function makeJsFetcher(fx) {
  return (url, opts) => {
    if (fx.failUrls.has(url)) throw new Error(`simulated failure: ${url}`)
    if (url === MOPS_CONF_URL) {
      const sp = new URLSearchParams(opts.data.toString())
      return fx.confHtml(sp.get('TYPEK'), Number(sp.get('year')), Number(sp.get('month')))
    }
    if (url === MOPS_INC_URL) {
      const sp = new URLSearchParams(opts.data.toString())
      return fx.incHtml(sp.get('TYPEK'), Number(sp.get('year')), Number(sp.get('season')))
    }
    if (!fx.map.has(url)) throw new Error(`simulated missing: ${url}`)
    return fx.map.get(url)
  }
}

function runPyBuild(outDir, rawDir, cacheDir, airDate, fx, { feedNumber = 1, episode = 'EP99', fixedIso = '2026-12-25T16:10:00+08:00' } = {}) {
  const runner = `
import base64, datetime as dt, importlib.util, json, pathlib, sys
spec = importlib.util.spec_from_file_location('b', sys.argv[1])
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
payload = json.loads(sys.stdin.read())
url_map = {k: base64.b64decode(v) for k, v in payload['map'].items()}
fails = set(payload['fails'])
fixed = dt.datetime.fromisoformat(payload['fixed'])
def fetcher(url, data=None, headers=None, timeout=30.0):
    if url in fails: raise RuntimeError('simulated failure: ' + url)
    if url == mod.MOPS_CONF_URL:
        import urllib.parse
        q = urllib.parse.parse_qs(data.decode())
        return base64.b64decode(payload['conf'][f"{q['TYPEK'][0]}|{q['year'][0]}|{int(q['month'][0])}"])
    if url == mod.MOPS_INC_URL:
        import urllib.parse
        q = urllib.parse.parse_qs(data.decode())
        return base64.b64decode(payload['inc'][f"{q['TYPEK'][0]}|{q['year'][0]}|{int(q['season'][0])}"])
    if url not in url_map: raise RuntimeError('simulated missing: ' + url)
    return url_map[url]
mod.build_ambush_data(
    air_date=payload['air_date'], out_dir=pathlib.Path(payload['out']),
    raw_dir=pathlib.Path(payload['raw']), cache_dir=pathlib.Path(payload['cache']),
    holiday_files=[pathlib.Path(p) for p in payload['holidays']],
    episode=payload['episode'], feed_number=payload['feed_number'],
    spacing=0.0, mops_spacing=0.0, fetcher=fetcher, sleep=lambda _: None,
    now_taipei=lambda: fixed,
)
`
  const conf = {}
  const inc = {}
  for (const mk of ['sii', 'otc']) {
    for (const y of [114, 115, 116]) {
      for (let m = 1; m <= 12; m += 1) conf[`${mk}|${y}|${m}`] = fx.confHtml(mk, y, m).toString('base64')
      for (let q = 1; q <= 4; q += 1) inc[`${mk}|${y}|${q}`] = fx.incHtml(mk, y, q).toString('base64')
    }
  }
  const input = {
    air_date: airDate,
    out: outDir,
    raw: rawDir,
    cache: cacheDir,
    holidays: [H2026, H2027],
    episode,
    feed_number: feedNumber,
    fixed: fixedIso,
    fails: Array.from(fx.failUrls),
    map: Object.fromEntries(Array.from(fx.map.entries()).map(([k, v]) => [k, v.toString('base64')])),
    conf,
    inc,
  }
  const proc = spawnSync('python3', ['-c', runner, PY_BUILDER], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    timeout: 30_000,
  })
  assert.equal(proc.status, 0, proc.stderr || proc.stdout)
}

function assertDirsByteIdentical(pyDir, jsDir) {
  const pyFiles = fs.readdirSync(pyDir).filter((n) => n.startsWith('6-選股料-')).sort()
  const jsFiles = fs.readdirSync(jsDir).filter((n) => n.startsWith('6-選股料-')).sort()
  assert.deepEqual(jsFiles, pyFiles)
  for (const name of pyFiles) {
    const pb = fs.readFileSync(path.join(pyDir, name))
    const jb = fs.readFileSync(path.join(jsDir, name))
    assert.deepEqual(jb, pb, `byte mismatch in ${name}\nPY:\n${pb.toString('utf8')}\nJS:\n${jb.toString('utf8')}`)
  }
}

test('1. Decimal / ROUND_HALF_UP / signed zero / huge digits / lane thresholds parity vs Python', () => {
  const vals = ['0', '-0', '-0.00', '-0.001', '-0.004', '-0.005', '0.005', '1.005', '2.5', '-2.5', '3.5', '100.000', '1234567890123456789012345.125']
  const pyOut = pyEvalJson(`
import json
from decimal import Decimal, ROUND_HALF_UP
vals = ${JSON.stringify(vals)}
def fmt_dec(val, places=2):
    q = Decimal(1) if places == 0 else Decimal('1.' + '0' * places)
    return str(val.quantize(q, rounding=ROUND_HALF_UP))
def fmt_plain(val):
    s = format(val.normalize(), 'f'); return s if s != '-0' else '0'
def fmt_price(val):
    s = format(val, 'f')
    if '.' in s: s = s.rstrip('0').rstrip('.')
    return s if s != '-0' else '0'
def lots(v): return int((v / Decimal('1000')).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
out = []
for s in vals:
    d = Decimal(s)
    out.append([fmt_dec(d, 2), fmt_dec(d, 0), fmt_plain(d), fmt_price(d), lots(d)])
pairs = [['97', '100'], ['96.99', '100'], ['103', '100'], ['103.01', '100'], ['1005', '1000'], ['500', '0'], ['-1', '100']]
r = []
for a, b in pairs:
    da, db = Decimal(a), Decimal(b)
    r.append([fmt_dec(da / db * Decimal('100'), 2) if db != 0 else '沒有',
              fmt_dec((da / db - Decimal('1')) * Decimal('100'), 2) if db > 0 else '沒有'])
print(json.dumps({'vals': out, 'pairs': r}, ensure_ascii=False))
`)
  vals.forEach((s, i) => {
    const d = dec(s)
    assert.deepEqual(
      [fmtDec(d, 2), fmtDec(d, 0), fmtPlain(d), fmtPrice(d), sharesToLots(d)],
      pyOut.vals[i],
      `mismatch for ${s}`,
    )
  })
  const pairs = [['97', '100'], ['96.99', '100'], ['103', '100'], ['103.01', '100'], ['1005', '1000'], ['500', '0'], ['-1', '100']]
  pairs.forEach(([a, b], i) => {
    assert.deepEqual([fmtRatio(dec(a), dec(b)), fmtYoy(dec(a), dec(b))], pyOut.pairs[i])
  })
  assert.deepEqual(weeklyChangeAndBucket(dec('100'), dec('97')), { chgStr: '-3.00', bucket: '安靜' })
  assert.deepEqual(weeklyChangeAndBucket(dec('100'), dec('96.99')), { chgStr: '-3.01', bucket: '反轉' })
  assert.deepEqual(weeklyChangeAndBucket(dec('100'), dec('103')), { chgStr: '3.00', bucket: '安靜' })
  assert.deepEqual(weeklyChangeAndBucket(dec('100'), dec('103.01')), { chgStr: '3.01', bucket: '動能' })
})

test('2. CSV / JSON / code-point sort / ROC / fullwidth whitespace parity vs Python', () => {
  const header = ['代號', '名稱', '備註', '空欄']
  const rows = [
    ['9999', '測試甲', '有,逗號"引號"\n換行', ''],
    ['9998', '測試乙', '一般', null],
  ]
  const pyCsvB64 = pyEvalJson(`
import base64, csv, io, json, sys
inp = json.loads(sys.stdin.read())
buf = io.StringIO()
w = csv.writer(buf)
w.writerow(inp['header'])
w.writerows(inp['rows'])
print(json.dumps(base64.b64encode(buf.getvalue().encode('utf-8-sig')).decode()))
`, { header, rows })
  assert.deepEqual(serializeCsv(header, rows), Buffer.from(pyCsvB64, 'base64'))

  const obj = { schema: 'ambush-data/v1', z: 1, a: '中文', arr: [1, 2.5, 'x'], empty: {}, eArr: [], '2': 'two', '1': 'one' }
  const pyJson = pyEvalJson(`
import json
print(json.dumps({'indent': json.dumps(${JSON.stringify(obj)}, ensure_ascii=False, indent=1),
                  'compact': json.dumps(${JSON.stringify(obj)}, ensure_ascii=False)}))
`)
  assert.equal(pyJsonDumps(obj, 1), pyJson.indent)
  assert.equal(pyJsonDumps(obj, null), pyJson.compact)

  const words = ['b', 'A', '10', '2', '測試乙', '測試甲', '𠮷測試', '！測試', '']
  const pySorted = pyEvalJson(`import json; print(json.dumps(sorted(${JSON.stringify(words)}), ensure_ascii=False))`)
  assert.deepEqual([...words].sort(compareCodePoint), pySorted)
  assert.notDeepEqual([...words].sort(), pySorted)
  assert.ok(compareTuple(['2026-12-28', '9999'], ['2026-12-28', '9998']) > 0)

  assert.equal(parseRocDate('\u3000115/12/24\u3000'), '2026-12-24')
  assert.equal(parseRocDate('1151224'), '2026-12-24')
  assert.equal(parseRocDate('115年1月5日'), '2026-01-05')
  assert.deepEqual(parseRocYm(' 11511 '), [2026, 11])
  assert.deepEqual(parseRocYm('115/1'), [2026, 1])
  assert.equal(cleanWs('a\u3000\tb\nc'), 'a b c')
  assert.equal(dec('\u30001,234.50\u3000')?.abs, 123450n)
})

test('3. Timezone invariance across TZ=UTC, TZ=America/Los_Angeles, TZ=Asia/Taipei', (t) => {
  const dir = mkTempDir(t, 'jp114-tz-')
  const stampFile = path.join(dir, 'sample.txt')
  fs.writeFileSync(stampFile, 'ok')
  const fixedMs = Date.parse('2026-12-31T16:30:45.999Z') // 2027-01-01 00:30:45+08:00
  fs.utimesSync(stampFile, fixedMs / 1000, fixedMs / 1000)

  const results = []
  for (const tz of ['UTC', 'America/Los_Angeles', 'Asia/Taipei']) {
    const proc = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', `
        import { formatTaipeiIso, taipeiDateIso, fileMtimeIso } from ${JSON.stringify(path.join(TOOLS_DIR, 'lib/ambush-data/format.mjs'))};
        console.log(JSON.stringify({
          iso: formatTaipeiIso(new Date(${fixedMs})),
          date: taipeiDateIso(new Date(${fixedMs})),
          mtime: fileMtimeIso(${JSON.stringify(stampFile)}),
        }));
      `],
      { env: { ...process.env, TZ: tz }, encoding: 'utf8' },
    )
    assert.equal(proc.status, 0, proc.stderr)
    results.push(JSON.parse(proc.stdout))
  }
  assert.deepEqual(results[0], { iso: '2027-01-01T00:30:45+08:00', date: '2027-01-01', mtime: '2027-01-01T00:30:45+08:00' })
  assert.deepEqual(results[1], results[0])
  assert.deepEqual(results[2], results[0])
})

test('4. Full scenario parity (JS vs Python byte-for-byte): normal, holiday Friday, cross-year, partial flows, feed 2, no-data TWT49U, missing optional', async (t) => {
  const scenarios = [
    {
      name: 'holiday-friday-thursday-close',
      airDate: '2026-12-25', d0: '2026-12-18', d1: '2026-12-24',
      weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      extra: { extraBlankRows: true, rocFullwidth: true },
    },
    {
      name: 'cross-year-2027-01-01',
      airDate: '2027-01-01', d0: '2026-12-24', d1: '2026-12-31',
      weekDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      windowDays: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
      extra: { twt49uOverride: { stat: TWSE_NO_DATA_STATUS }, punishTitle: '公布處置有價證券資訊（116/01/01～116/01/08）' },
      fixedIso: '2027-01-01T16:10:00+08:00',
    },
    {
      name: 'partial-flow-feed1-v1-promise',
      airDate: '2026-12-25', d0: '2026-12-18', d1: '2026-12-24',
      weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      extra: { partialTwseFlowMissing: new Set(['2026-12-24']), includeNews: false },
      fixedIso: '2026-12-24T16:05:00+08:00',
    },
    {
      name: 'partial-flow-feed2-1840',
      airDate: '2026-12-25', d0: '2026-12-18', d1: '2026-12-24',
      weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
      windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
      extra: { partialTwseFlowMissing: new Set(['2026-12-23', '2026-12-24']) },
      feedNumber: 2,
      fixedIso: '2026-12-24T18:40:00+08:00',
    },
    {
      name: 'normal-friday-2027-01-08',
      airDate: '2027-01-08', d0: '2026-12-31', d1: '2027-01-08',
      weekDays: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'],
      windowDays: ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15'],
      fixedIso: '2027-01-08T16:10:00+08:00',
    },
  ]

  for (const sc of scenarios) {
    await t.test(sc.name, async (st) => {
      const root = mkTempDir(st, `jp114-${sc.name}-`)
      const fx = makeSyntheticPayloadMap({
        d0: sc.d0, d1: sc.d1, weekDays: sc.weekDays, windowDays: sc.windowDays, ...(sc.extra ?? {}),
      })
      const fixedIso = sc.fixedIso ?? '2026-12-25T16:10:00+08:00'
      const pyOut = path.join(root, 'py-out')
      const jsOut = path.join(root, 'js-out')
      runPyBuild(pyOut, path.join(root, 'py-raw'), path.join(root, 'py-cache'), sc.airDate, fx, {
        feedNumber: sc.feedNumber ?? 1, episode: 'EP99', fixedIso,
      })
      await buildAmbushData({
        airDate: sc.airDate, outDir: jsOut, rawDir: path.join(root, 'js-raw'), cacheDir: path.join(root, 'js-cache'),
        holidayFiles: [H2026, H2027], episode: 'EP99', feedNumber: sc.feedNumber ?? 1,
        spacing: 0, mopsSpacing: 0, fetcher: makeJsFetcher(fx), sleep: () => {}, nowTaipei: () => new Date(fixedIso),
      })
      assertDirsByteIdentical(pyOut, jsOut)

      if (sc.name === 'normal-friday-2027-01-08') {
        // Real writer tool ambush-picks-v1.0.2.py reads JS output cleanly (full & lookup).
        const ap = spawnSync('python3', ['-I', PICK_TOOL_V102, '查', '--data', jsOut, '--全套', '9999'], { encoding: 'utf8', timeout: 15_000 })
        assert.equal(ap.status, 0, ap.stderr || ap.stdout)
        assert.match(ap.stdout, /9999 測試甲/)
      }
    })
  }
})

test('5. Refetch polling window (16:17–16:31, 16:45 cutoff, SKIPPED/NOT_READY, success replay, REFETCH_INVARIANT_MISMATCH)', async (t) => {
  const root = mkTempDir(t, 'jp114-refetch-')
  const v1Dir = path.join(root, 'v1')
  const fx = makeSyntheticPayloadMap({
    d0: '2026-12-18', d1: '2026-12-24',
    weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
    windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
    partialTwseFlowMissing: new Set(['2026-12-24']),
  })
  await buildAmbushData({
    airDate: '2026-12-25', outDir: v1Dir, cacheDir: path.join(root, 'cache'),
    holidayFiles: [H2026, H2027], episode: 'EP99', feedNumber: 1,
    spacing: 0, mopsSpacing: 0, fetcher: makeJsFetcher(fx), sleep: () => {},
    nowTaipei: () => new Date('2026-12-24T16:00:00+08:00'),
  })

  // Past 16:45 -> SKIPPED (null) with zero fetch calls; exact 16:45:00 still runs single-shot (1 call)
  for (const iso of ['2026-12-24T16:45:01+08:00', '2026-12-24T16:46:00+08:00']) {
    let skipCalls = 0
    const skipped = await refetchAmbushData({
      firstDir: v1Dir, outDir: path.join(root, 'out-skip'), cacheDir: path.join(root, 'cache'),
      holidayFiles: [H2026, H2027], episode: 'EP99',
      fetcher: () => { skipCalls += 1; throw new Error('must not fetch after 16:45') },
      sleep: () => {}, nowTaipei: () => new Date(iso),
    })
    assert.equal(skipped, null)
    assert.equal(skipCalls, 0, `expected 0 fetches at ${iso}`)
  }
  let boundaryCalls = 0
  const atCutoff = await refetchAmbushData({
    firstDir: v1Dir, outDir: path.join(root, 'out-at-1645'), cacheDir: path.join(root, 'cache'),
    holidayFiles: [H2026, H2027], episode: 'EP99',
    fetcher: () => { boundaryCalls += 1; throw new Error('not published') },
    sleep: () => {}, nowTaipei: () => new Date('2026-12-24T16:45:00+08:00'),
  })
  assert.equal(atCutoff, null)
  assert.equal(boundaryCalls, 1)

  // Always failing -> NOT_READY (null) after polling grid
  let attempts = 0
  let curMs = Date.parse('2026-12-24T16:17:00+08:00')
  const notReady = await refetchAmbushData({
    firstDir: v1Dir, outDir: path.join(root, 'out-nr'), cacheDir: path.join(root, 'cache'),
    holidayFiles: [H2026, H2027], episode: 'EP99',
    fetcher: () => { attempts += 1; throw new Error('not published') },
    sleep: (s) => { curMs += s * 1000 },
    nowTaipei: () => new Date(curMs),
  })
  assert.equal(notReady, null)
  assert.equal(attempts, 8) // 16:17,19,21,23,25,27,29,31

  // Succeeds on 16:19 and completes institutional_complete = true
  const t86Url = TWSE_T86.replace('{ymd}', '20261224')
  const t86Good = Buffer.from(JSON.stringify({
    stat: 'OK', date: '20261224',
    fields: ['證券代號', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數', '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數'],
    data: [['9999', '1000', '0', '500', '0', '1500']],
  }))
  let okAttempt = 0
  let okMs = Date.parse('2026-12-24T16:16:00+08:00')
  const v2Dir = path.join(root, 'v2')
  const manifest = await refetchAmbushData({
    firstDir: v1Dir, outDir: v2Dir, cacheDir: path.join(root, 'cache'),
    holidayFiles: [H2026, H2027], episode: 'EP99',
    fetcher: (url) => {
      assert.equal(url, t86Url)
      okAttempt += 1
      if (okAttempt === 1) throw new Error('too early')
      return t86Good
    },
    sleep: (s) => { okMs += s * 1000 },
    nowTaipei: () => new Date(okMs),
  })
  assert.ok(manifest)
  assert.equal(manifest.institutional_complete, true)
  assert.equal(okAttempt, 2)
  assert.match(fs.readFileSync(path.join(v2Dir, '6-選股料-0-先看說明.md'), 'utf8'), /16:19 抓的版本/)

  // Tampered v1 events file -> REFETCH_INVARIANT_MISMATCH and deletes outputs
  const v1Ev = path.join(v1Dir, '6-選股料-2-下週事件.csv')
  fs.writeFileSync(v1Ev, `${fs.readFileSync(v1Ev, 'utf8')}tamper\n`)
  const badOut = path.join(root, 'v2-bad')
  await assert.rejects(
    () => refetchAmbushData({
      firstDir: v1Dir, outDir: badOut, cacheDir: path.join(root, 'cache'),
      holidayFiles: [H2026, H2027], episode: 'EP99',
      fetcher: () => t86Good, sleep: () => {}, nowTaipei: () => new Date('2026-12-24T16:32:00+08:00'),
    }),
    /REFETCH_INVARIANT_MISMATCH/,
  )
  assert.deepEqual(fs.readdirSync(badOut).filter((n) => n.startsWith('6-選股料-')), [])
})

test('6. Spacing, timeouts, deadline, non-Friday exit=2 STOPPED, and formal-builder lock', async (t) => {
  const root = mkTempDir(t, 'jp114-cli-')
  // Non-Friday rejected identically by JS and Python CLI (exit 2 + STOPPED:)
  const pyBad = spawnSync('python3', [PY_BUILDER, '--air-date', '2026-12-24', '--out', path.join(root, 'pb')], { encoding: 'utf8' })
  const jsBad = spawnSync(process.execPath, [JS_BUILDER, '--air-date', '2026-12-24', '--out', path.join(root, 'jb')], { encoding: 'utf8' })
  assert.equal(pyBad.status, 2)
  assert.equal(jsBad.status, 2)
  assert.match(pyBad.stderr, /^STOPPED: --air-date 必須是星期五：2026-12-24/u)
  assert.match(jsBad.stderr, /^STOPPED: --air-date 必須是星期五：2026-12-24/u)

  // Verify default spacing (3.0 std, 8.0 mops) and timeouts (30.0 std, 90.0 mops)
  const fx = makeSyntheticPayloadMap({
    d0: '2026-12-18', d1: '2026-12-24',
    weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
    windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
  })
  const sleeps = []
  const seenTimeouts = new Map()
  let mono = 0
  await buildAmbushData({
    airDate: '2026-12-25', outDir: path.join(root, 'spaced'), holidayFiles: [H2026, H2027],
    fetcher: (url, opts) => { seenTimeouts.set(url, opts.timeout); return makeJsFetcher(fx)(url, opts) },
    sleep: (s) => { sleeps.push(s); mono += s },
    nowMono: () => mono,
    nowTaipei: () => new Date('2026-12-25T16:10:00+08:00'),
  })
  assert.ok(sleeps.includes(3.0))
  assert.ok(sleeps.includes(8.0))
  assert.equal(seenTimeouts.get(MOPS_CONF_URL), 90.0)
  assert.equal(seenTimeouts.get(MOPS_INC_URL), 90.0)
  assert.equal(seenTimeouts.get(TWSE_MI_INDEX.replace('{ymd}', '20261218')), 30.0)

  // Deadline exceeded mid-run still writes manifest marking skipped optionals failed
  let monoD = 0
  const dlManifest = await buildAmbushData({
    airDate: '2026-12-25', outDir: path.join(root, 'dl'), holidayFiles: [H2026, H2027],
    deadlineSeconds: 1.0, spacing: 0, mopsSpacing: 0,
    fetcher: (url, opts) => {
      if (url === TWSE_ROSTER) monoD = 5.0
      return makeJsFetcher(fx)(url, opts)
    },
    sleep: () => {}, nowMono: () => monoD, nowTaipei: () => new Date('2026-12-25T16:10:00+08:00'),
  })
  assert.ok(dlManifest.sources.some((s) => s['原因'] === '超過時限未抓'))

  // Formal production lock: default builder is .mjs and writer-picks never invokes .py
  assert.equal(DEFAULT_AMBUSH_DATA_BUILDER_REL, 'tools/build-ambush-data.mjs')
  const driverSrc = fs.readFileSync(path.join(TOOLS_DIR, 'lib/research-mainline-writer-picks.mjs'), 'utf8')
  assert.doesNotMatch(driverSrc, /tools\/build-ambush-data\.py/u)

  // Full-week holiday date math matches Python compute_dates
  const closed = new Set(['2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20'])
  const pyDates = pyEvalJson(`
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('b', ${JSON.stringify(PY_BUILDER)})
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
print(json.dumps(mod.compute_dates('2026-02-20', set(${JSON.stringify([...closed])}))))
`)
  assert.deepEqual(computeDates('2026-02-20', closed), pyDates)
})

test('7. Parity for TWT49U corrupted non-key headers and falsy numeric revenue note', async (t) => {
  const root = mkTempDir(t, 'jp114-ab-')
  const d0 = '2026-12-18'
  const d1 = '2026-12-24'
  const expS = '20261219'
  const expE = '20261224'

  // (A) TWT49U with corrupted non-key header names ('---', '1e3') still records ex-dividend note
  const fxA = makeSyntheticPayloadMap({
    d0, d1,
    weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
    windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
    twt49uOverride: {
      stat: 'OK',
      strDate: expS,
      endDate: expE,
      fields: ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '---', '1e3', '詳細資料'],
      data: [['115年12月22日', '9999', '測試甲', '100', '98', '2', '息', '9999,20261222']],
    },
  })
  const pyA = path.join(root, 'py-a')
  const jsA = path.join(root, 'js-a')
  runPyBuild(pyA, path.join(root, 'py-a-raw'), path.join(root, 'py-a-cache'), '2026-12-25', fxA)
  const manifestA = await buildAmbushData({
    airDate: '2026-12-25', outDir: jsA, rawDir: path.join(root, 'js-a-raw'), cacheDir: path.join(root, 'js-a-cache'),
    holidayFiles: [H2026, H2027], episode: 'EP99', feedNumber: 1,
    fetcher: makeJsFetcher(fxA), sleep: () => {}, nowTaipei: () => new Date('2026-12-25T16:10:00+08:00'),
  })
  const filesA = fs.readdirSync(pyA).filter((n) => n.startsWith('6-選股料-')).sort()
  assert.equal(filesA.length, 7)
  assert.deepEqual(fs.readdirSync(jsA).filter((n) => n.startsWith('6-選股料-')).sort(), filesA)
  for (const name of filesA) {
    assert.deepEqual(fs.readFileSync(path.join(jsA, name)), fs.readFileSync(path.join(pyA, name)), `TWT49U parity mismatch: ${name}`)
  }
  const exwSrc = manifestA.sources.find((s) => s['欄位'] === '上市本週除權息')
  assert.equal(exwSrc?.['狀態'], 'ok')
  const marketA = fs.readFileSync(path.join(jsA, '6-選股料-1-全市場.csv'), 'utf8')
  const row9999A = marketA.split(/\r?\n/).find((l) => l.startsWith('9999,')) ?? ''
  assert.match(row9999A, /12-22 除權息，漲跌沒有還原/u)

  // (B) Monthly revenue note: numeric 0 / false are falsy (omitted); string '0' and text are printed
  const fxB = makeSyntheticPayloadMap({
    d0, d1,
    weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
    windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
  })
  fxB.map.set(TWSE_REV, Buffer.from(JSON.stringify([
    {
      '資料年月': '11511', '公司代號': '9999', '產業別': '測試電',
      '營業收入-當月營收': '1005', '營業收入-去年當月營收': '1000',
      '累計營業收入-當月累計營收': '12000', '累計營業收入-去年累計營收': '10000',
      '備註': 0,
    },
    {
      '資料年月': '11511', '公司代號': '9998', '產業別': '測試工',
      '營業收入-當月營收': '500', '營業收入-去年當月營收': '400',
      '累計營業收入-當月累計營收': '6000', '累計營業收入-去年累計營收': '5000',
      '備註': '0',
    },
  ])))
  fxB.map.set(TPEX_REV, Buffer.from(JSON.stringify([
    {
      '資料年月': '11511', '公司代號': '9997', '產業別': '測試網',
      '營業收入-當月營收': '2500', '營業收入-去年當月營收': '2000',
      '累計營業收入-當月累計營收': '20000', '累計營業收入-去年累計營收': '16000',
      '備註': false,
    },
  ])))
  fxB.map.set(TPEX_ROSTER, Buffer.from(JSON.stringify([
    { Date: '1151224', SecuritiesCompanyCode: '9997', CompanyAbbreviation: '測試丙' },
  ])))

  const pyB = path.join(root, 'py-b')
  const jsB = path.join(root, 'js-b')
  runPyBuild(pyB, path.join(root, 'py-b-raw'), path.join(root, 'py-b-cache'), '2026-12-25', fxB)
  await buildAmbushData({
    airDate: '2026-12-25', outDir: jsB, rawDir: path.join(root, 'js-b-raw'), cacheDir: path.join(root, 'js-b-cache'),
    holidayFiles: [H2026, H2027], episode: 'EP99', feedNumber: 1,
    fetcher: makeJsFetcher(fxB), sleep: () => {}, nowTaipei: () => new Date('2026-12-25T16:10:00+08:00'),
  })
  const filesB = fs.readdirSync(pyB).filter((n) => n.startsWith('6-選股料-')).sort()
  assert.equal(filesB.length, 7)
  assert.deepEqual(fs.readdirSync(jsB).filter((n) => n.startsWith('6-選股料-')).sort(), filesB)
  for (const name of filesB) {
    assert.deepEqual(fs.readFileSync(path.join(jsB, name)), fs.readFileSync(path.join(pyB, name)), `rev-note parity mismatch: ${name}`)
  }
  const finLines = fs.readFileSync(path.join(jsB, '6-選股料-3-財報.csv'), 'utf8').split(/\r?\n/)
  const row9999B = finLines.find((l) => l.startsWith('9999,')) ?? ''
  const row9998B = finLines.find((l) => l.startsWith('9998,')) ?? ''
  const row9997B = finLines.find((l) => l.startsWith('9997,')) ?? ''
  assert.doesNotMatch(row9999B, /月營收備註/u)
  assert.match(row9998B, /11月營收備註：0/u)
  assert.doesNotMatch(row9997B, /月營收備註/u)
})

test('8. Round-1 review fixes: short/malformed rows, strict UTF-8, idle timeout, parseArgs, quarter boundaries', async (t) => {
  const root = mkTempDir(t, 'jp114-r1-')

  // (1) Short rows and non-array rows fail instead of being silently skipped
  const t86Fields = ['證券代號', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數', '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數']
  assert.throws(() => parseTwseT86(Buffer.from(JSON.stringify({
    stat: 'OK', date: '20261224', fields: t86Fields,
    data: [['9999', '1000', '0', '0', '0', '1000'], ['9998', '2500', '0', '0', '0']],
  })), '2026-12-24'))
  assert.throws(() => parseTwseT86(Buffer.from(JSON.stringify({
    stat: 'OK', date: '20261224', fields: t86Fields,
    data: [['9999', '1000', '0', '0', '0', '1000'], { bad: true }],
  })), '2026-12-24'))

  const tpexInstiFields = Array(24).fill('x'); tpexInstiFields[23] = '三大法人合計'
  const goodInsti = Array(24).fill('0'); goodInsti[0] = '9997'; goodInsti[10] = '1000'; goodInsti[23] = '1000'
  assert.throws(() => parseTpexInsti(Buffer.from(JSON.stringify({
    date: '20261224', tables: [{ fields: tpexInstiFields, data: [goodInsti, goodInsti.slice(0, 23)] }],
  })), '2026-12-24'))
  assert.throws(() => parseTpexInsti(Buffer.from(JSON.stringify({
    date: '20261224', tables: [{ fields: tpexInstiFields, data: [goodInsti, 123] }],
  })), '2026-12-24'))

  assert.throws(() => parseTwseMiIndex(Buffer.from(JSON.stringify({
    date: '20261224',
    tables: [{ title: '每日收盤行情', fields: ['證券代號', '證券名稱', '收盤價'], data: [['9999', '測試甲', '100'], ['9998', '測試乙']] }],
  })), '2026-12-24'))
  assert.throws(() => parseTwseMiIndex(Buffer.from(JSON.stringify({
    date: '20261224',
    tables: [{ title: '每日收盤行情', fields: ['證券代號', '證券名稱', '收盤價'], data: [['9999', '測試甲', '100'], {}] }],
  })), '2026-12-24'))

  assert.throws(() => parseTpexQuotes(Buffer.from(JSON.stringify({
    date: '20261224',
    tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: [['9997', '測試丙', '50'], ['9997', '測試丙']] }],
  })), '2026-12-24'))
  assert.throws(() => parseTpexQuotes(Buffer.from(JSON.stringify({
    date: '20261224',
    tables: [{ title: '上櫃股票行情', fields: ['代號', '名稱', '收盤'], data: [['9997', '測試丙', '50'], 'bad'] }],
  })), '2026-12-24'))

  // TWT49U: non-array row throws, 1-element array row skips (matching Python)
  assert.throws(() => parseTwseExDone(Buffer.from(JSON.stringify({
    stat: 'OK', strDate: '20261219', endDate: '20261224',
    fields: ['資料日期', '股票代號'], data: [{}],
  })), '20261219', '20261224', '2026-12-18', '2026-12-24'))
  assert.equal(parseTwseExDone(Buffer.from(JSON.stringify({
    stat: 'OK', strDate: '20261219', endDate: '20261224',
    fields: ['資料日期', '股票代號'], data: [['115年12月22日']],
  })), '20261219', '20261224', '2026-12-18', '2026-12-24').size, 0)

  // Full JS vs Python parity: T86 mixes valid 9999 with short 9998 row -> entire day fails, no fabricated 0
  const fxShort = makeSyntheticPayloadMap({
    d0: '2026-12-18', d1: '2026-12-24',
    weekDays: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
    windowDays: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
  })
  fxShort.map.set(TWSE_T86.replace('{ymd}', '20261224'), Buffer.from(JSON.stringify({
    stat: 'OK', date: '20261224', fields: t86Fields,
    data: [['9999', '1000', '0', '0', '0', '1000'], ['9998', '2500', '0', '0', '0']],
  })))
  fxShort.map.set(TWSE_EX_NEXT, Buffer.from(JSON.stringify({
    stat: 'OK', date: '20261224', data: [123],
  })))
  const pyS = path.join(root, 'py-s')
  const jsS = path.join(root, 'js-s')
  runPyBuild(pyS, path.join(root, 'py-s-raw'), path.join(root, 'py-s-cache'), '2026-12-25', fxShort)
  const mJs = await buildAmbushData({
    airDate: '2026-12-25', outDir: jsS, rawDir: path.join(root, 'js-s-raw'), cacheDir: path.join(root, 'js-s-cache'),
    holidayFiles: [H2026, H2027], episode: 'EP99', feedNumber: 1,
    fetcher: makeJsFetcher(fxShort), sleep: () => {}, nowTaipei: () => new Date('2026-12-25T16:10:00+08:00'),
  })
  const mPy = JSON.parse(fs.readFileSync(path.join(pyS, '6-選股料-0-資料說明.json'), 'utf8'))
  assert.equal(mPy.institutional_complete, false)
  assert.equal(mJs.institutional_complete, false)
  assert.equal(mPy.sources.find((s) => s['欄位'] === '上市三大法人 2026-12-24')?.['狀態'], 'failed')
  assert.equal(mJs.sources.find((s) => s['欄位'] === '上市三大法人 2026-12-24')?.['狀態'], 'failed')
  assert.equal(mPy.sources.find((s) => s['欄位'] === '上市除權息預告')?.['狀態'], 'failed')
  assert.equal(mJs.sources.find((s) => s['欄位'] === '上市除權息預告')?.['狀態'], 'failed')
  assert.deepEqual(
    fs.readFileSync(path.join(jsS, '6-選股料-1-全市場.csv')),
    fs.readFileSync(path.join(pyS, '6-選股料-1-全市場.csv')),
  )

  // (2) Strict UTF-8 JSON decoding rejects invalid 0xff byte and leading UTF-8 BOM
  const badUtf8 = Buffer.concat([Buffer.from('{"a":"'), Buffer.from([0xff]), Buffer.from('"}')])
  assert.throws(() => parseJsonUtf8(badUtf8))
  assert.throws(() => parseTwseMiIndex(badUtf8, '2026-12-24'))
  assert.throws(() => parseTwseHolidays(badUtf8))
  const bomJson = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"a":1}')])
  assert.throws(() => parseJsonUtf8(bomJson))

  // mopsTimeout=0 falls back to general timeout (matching Python req_timeout or timeout)
  const mopsTimeouts = new Map()
  await buildAmbushData({
    airDate: '2026-12-25', outDir: path.join(root, 'mops-to0'),
    holidayFiles: [H2026, H2027], episode: 'EP99',
    timeout: 30.0, mopsTimeout: 0, spacing: 0, mopsSpacing: 0,
    fetcher: (url, opts) => {
      mopsTimeouts.set(url, opts.timeout)
      return makeJsFetcher(fxShort)(url, opts)
    },
    sleep: () => {}, nowTaipei: () => new Date('2026-12-25T16:10:00+08:00'),
  })
  assert.equal(mopsTimeouts.get(MOPS_CONF_URL), 30.0)
  assert.equal(mopsTimeouts.get(MOPS_INC_URL), 30.0)

  // (3) Idle-read timeout resets on each received chunk and aborts when stalled (body or headers)
  const origFetch = globalThis.fetch
  const enc = new TextEncoder()
  globalThis.fetch = async (url, init) => {
    const signal = init?.signal
    const u = String(url)
    if (u.endsWith('/hang')) {
      return new Promise((_resolve, reject) => {
        const tm = setTimeout(() => reject(new Error('unexpected finish')), 500)
        signal?.addEventListener('abort', () => {
          clearTimeout(tm)
          reject(new Error('aborted'))
        }, { once: true })
      })
    }
    if (u.endsWith('/chunked')) {
      const stream = new ReadableStream({
        start(ctrl) {
          let i = 0
          const iv = setInterval(() => {
            i += 1
            ctrl.enqueue(enc.encode(`c${i}`))
            if (i === 4) {
              clearInterval(iv)
              ctrl.close()
            }
          }, 60)
          signal?.addEventListener('abort', () => {
            clearInterval(iv)
            ctrl.error(new Error('aborted'))
          }, { once: true })
        },
      })
      return new Response(stream, { status: 200 })
    }
    const stream = new ReadableStream({
      start(ctrl) {
        ctrl.enqueue(enc.encode('first'))
        const tm = setTimeout(() => {
          ctrl.enqueue(enc.encode('late'))
          ctrl.close()
        }, 500)
        signal?.addEventListener('abort', () => {
          clearTimeout(tm)
          ctrl.error(new Error('aborted'))
        }, { once: true })
      },
    })
    return new Response(stream, { status: 200 })
  }
  try {
    const okBuf = await defaultFetcher('https://example.invalid/chunked', { timeout: 0.15 })
    assert.equal(okBuf.toString('utf8'), 'c1c2c3c4')
    await assert.rejects(() => defaultFetcher('https://example.invalid/stall', { timeout: 0.12 }), /timed out/i)
    await assert.rejects(() => defaultFetcher('https://example.invalid/hang', { timeout: 0.1 }), /timed out/i)
  } finally {
    globalThis.fetch = origFetch
  }

  // (4) CLI parseArgs supports both --flag=value and --flag value; errors exit 2 with STOPPED:
  const eqParsed = parseCliArgs([
    '--air-date=2027-01-01', '--out=/tmp/o', '--holidays=a.json', '--holidays', 'b.json',
    '--feed-number=2', '--timeout=12.5', '--spacing', '1.5',
  ])
  assert.equal(eqParsed.airDate, '2027-01-01')
  assert.equal(eqParsed.out, '/tmp/o')
  assert.deepEqual(eqParsed.holidays, ['a.json', 'b.json'])
  assert.equal(eqParsed.feedNumber, 2)
  assert.equal(eqParsed.timeout, 12.5)
  assert.equal(eqParsed.spacing, 1.5)
  for (const badArgv of [
    ['--air-date=2026-12-24', `--out=${path.join(root, 'eq-bad')}`],
    ['--air-date=2027-01-01', `--out=${path.join(root, 'unk')}`, '--unknown-flag'],
    ['--air-date=2027-01-01'],
  ]) {
    const r = spawnSync(process.execPath, [JS_BUILDER, ...badArgv], { encoding: 'utf8' })
    assert.equal(r.status, 2, `expected exit 2 for ${badArgv.join(' ')}`)
    assert.match(r.stderr, /^STOPPED:/u)
  }

  // (5) Quarter switch boundaries and full 365-day parity vs Python latest_quarter_for
  const boundaries = [
    ['2026-03-31', [2025, 3]],
    ['2026-04-01', [2025, 4]],
    ['2026-05-15', [2025, 4]],
    ['2026-05-16', [2026, 1]],
    ['2026-08-14', [2026, 1]],
    ['2026-08-15', [2026, 2]],
    ['2026-11-14', [2026, 2]],
    ['2026-11-15', [2026, 3]],
  ]
  for (const [d, expected] of boundaries) {
    assert.deepEqual(latestQuarterFor(d), expected, `boundary ${d}`)
  }
  const pyYear = pyEvalJson(`
import datetime as dt, importlib.util, json
spec = importlib.util.spec_from_file_location('b', ${JSON.stringify(PY_BUILDER)})
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
d = dt.date(2026, 1, 1)
out = []
while d.year == 2026:
    out.append([d.isoformat(), list(mod.latest_quarter_for(d.isoformat()))])
    d += dt.timedelta(days=1)
print(json.dumps(out))
`)
  assert.equal(pyYear.length, 365)
  for (const [d, expected] of pyYear) {
    assert.deepEqual(latestQuarterFor(d), expected, `year parity ${d}`)
  }
})
