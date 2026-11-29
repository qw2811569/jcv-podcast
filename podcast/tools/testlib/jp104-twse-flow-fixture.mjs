// JP-104 測試共用：2026-11-23 TWSE 法人金額 BFI／T86 VWAP 估算差異的隔離 fixture。
//
// TWSE 原件（BFI82U、T86、FMTQIK、MI_INDEX 逐檔行情）來自官方公開端點，由真 collector
// 凍結後取出；MI_INDEX 只保留 T86 出現的 1,370 檔（原表 42,665 列多為權證），T86×VWAP
// 估算與價格區間不受影響。來源與 SHA 見 tools/fixtures/jp104-twse-20261123/SOURCE.md。
// TPEx 列與 2026-11-27 錄音分層列是合成資料，只為讓 pack 通過兩市成對等既有契約。
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import zlib from 'node:zlib'

const FIXTURE_DIR = path.join(import.meta.dirname, '..', 'fixtures', 'jp104-twse-20261123')
export const RAW_DIR = path.resolve(import.meta.dirname, '../../.tmp-fixtures/raw')
export const DATE = '2026-11-23'
export const FRIDAY = '2026-11-27'

const readJson = (name) => JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, name), 'utf8'))
const readGzJson = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(FIXTURE_DIR, name))).toString('utf8'))

const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
  }
  return value
}

// content-addressed 且內容固定：同一份 fixture 永遠是同一個檔名。不在 t.after 刪除，
// 因為 node --test 會平行跑多個測試檔，其中一個刪掉共用 raw 會讓另一個在跑的 checker 找不到。
// .tmp-fixtures/ 已 gitignore，重跑只會覆蓋同一組檔。
export function writeRaw(_t, value) {
  fs.mkdirSync(RAW_DIR, { recursive: true })
  const bytes = Buffer.from(JSON.stringify(canonical(value)))
  const sha = crypto.createHash('sha256').update(bytes).digest('hex')
  const file = path.join(RAW_DIR, `${sha}.json`)
  if (!fs.existsSync(file) || crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== sha) {
    const temporary = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
    fs.writeFileSync(temporary, bytes)
    fs.renameSync(temporary, file)
  }
  return sha
}

/** 每次回傳全新深拷貝，測試可以任意改。 */
export function loadParts() {
  return {
    bfi: readJson('bfi82u.json'),
    fmtqik: readJson('fmtqik.json'),
    t86: readGzJson('t86.json.gz'),
    mi: readGzJson('mi-index-t86-codes.json.gz'),
    twseRow: readJson('twse-row.json'),
    witness: readJson('flow-cross-witness.json'),
  }
}

const BFI_NAMES = {
  dealer_proprietary: '自營商(自行買賣)',
  dealer_hedge: '自營商(避險)',
  investment_trust: '投信',
  foreign_ex_dealer: '外資及陸資(不含外資自營商)',
  foreign_dealer: '外資自營商',
}
const MEMBERS = ['foreign_ex_dealer', 'investment_trust', 'dealer_proprietary', 'dealer_hedge']
const fmt = (n) => n.toLocaleString('en-US')

/** 同時改 BFI 原件與 pack row，讓 identity／合計／row↔raw 綁定都仍成立，只改兩源差距。 */
export function setBfiLeg(parts, actor, leg, value) {
  const flows = parts.twseRow.institutional_flows
  flows[actor][`${leg}_ntd`] = value
  flows[actor].net_ntd = flows[actor].buy_ntd - flows[actor].sell_ntd
  for (const key of ['buy_ntd', 'sell_ntd', 'net_ntd']) {
    flows.three_major_total[key] = MEMBERS.reduce((sum, member) => sum + flows[member][key], 0)
  }
  for (const row of parts.bfi.data) {
    const name = String(row[0])
    const target = Object.entries(BFI_NAMES).find(([, label]) => label === name)?.[0]
    const source = target ? flows[target] : name === '合計' ? flows.three_major_total : null
    if (!source) continue
    row[1] = fmt(source.buy_ntd)
    row[2] = fmt(source.sell_ntd)
    row[3] = fmt(source.net_ntd)
  }
}

function syntheticFlows(offset = 0) {
  const values = {
    foreign_ex_dealer: [1000 + offset, 600 + offset],
    investment_trust: [400 + offset, 200 + offset],
    dealer_proprietary: [300 + offset, 100 + offset],
    dealer_hedge: [200 + offset, 150 + offset],
    foreign_dealer: [50 + offset, 50 + offset],
  }
  const flows = Object.fromEntries(Object.entries(values).map(([actor, [buy, sell]]) => [actor, {
    buy_ntd: buy, sell_ntd: sell, net_ntd: buy - sell, data_status: 'published',
  }]))
  flows.three_major_total = {
    buy_ntd: MEMBERS.reduce((sum, actor) => sum + flows[actor].buy_ntd, 0),
    sell_ntd: MEMBERS.reduce((sum, actor) => sum + flows[actor].sell_ntd, 0),
    net_ntd: MEMBERS.reduce((sum, actor) => sum + flows[actor].net_ntd, 0),
    data_status: 'published',
  }
  return flows
}

const unpublished = () => Object.fromEntries([...Object.keys(BFI_NAMES), 'three_major_total'].map((actor) => [actor, {
  buy_ntd: 0, sell_ntd: 0, net_ntd: 0, data_status: 'not_published',
}]))

function syntheticRow(date, market, flows, indexClose) {
  return {
    date,
    market,
    index_id: market === 'twse' ? 'TAIEX' : 'TPEX_WEIGHTED',
    index_basis: 'price_index',
    index_close: indexClose,
    index_change_pts: 1,
    turnover_ntd: 1_000_000,
    turnover_scope: market === 'twse' ? 'all_twse_securities' : 'tpex_listed_stocks',
    breadth: {
      scope: 'ordinary_share',
      universe_count: 10,
      advancing: 5,
      declining: 3,
      unchanged: 2,
      no_comparison: 0,
      not_traded: 0,
      limit_up: 1,
      limit_down: 1,
      unmatched_master_codes: [],
      limit_scope: market === 'twse' ? 'same_as_breadth' : 'tpex_highlight_includes_conversion_certificates',
      master_reconciliation_method: market === 'twse' ? 'not_available' : 'recomputed_from_quotes',
    },
    institutional_flows: flows,
  }
}

function tpexSummaryRaw(date, flows) {
  const names = {
    dealer_proprietary: '自營商(自行買賣)', dealer_hedge: '自營商(避險)', investment_trust: '投信',
    foreign_ex_dealer: '外資及陸資(不含自營商)', foreign_dealer: '外資自營商', three_major_total: '三大法人合計',
  }
  return {
    date: date.replaceAll('-', ''),
    tables: [{
      title: '三大法人買賣金額彙總表',
      fields: ['單位名稱', '買進金額', '賣出金額', '買賣超(元)'],
      data: Object.entries(names).map(([actor, name]) => [name, flows[actor].buy_ntd, flows[actor].sell_ntd, flows[actor].net_ntd]),
    }],
  }
}

const evidence = (t, date, market, role, endpoint, raw) => ({
  source_id: `${market}_${role}_${date}`,
  role,
  market,
  metric_paths: [`rows[date=${date},market=${market}]`],
  endpoint,
  returned_date: date,
  raw_sha256: writeRaw(t, raw),
  fetched_at: '2026-11-27 18:00:00',
})

/**
 * 組出 pack。mode：
 *   'standard'           只有 2026-11-23（標準 checker）
 *   'recording'          只有 2026-11-23，recording profile 非 fallback
 *   'recording-friday'   2026-11-23 法人完整 + 2026-11-27 價格層（法人 not_published），模擬週五盤後分層
 * tpexZeroActor：把 TPEx 某 actor 設成 published 全 0（可人工裁決的軟衝突）
 * witnessMode：'frozen'（真 collector 的 detail_shares_x_daily_security_vwap＋凍結輸入）或 'legacy'（無凍結輸入）
 */
export function buildPack(t, parts, { mode = 'standard', witnessMode = 'frozen', tpexWitnessMethod = 'detail_shares_x_daily_security_vwap', tpexVwapLegs = null, tpexZeroActor = null } = {}) {
  const sources = []
  const rows = []
  const miSha = writeRaw(t, parts.mi)
  const t86Sha = writeRaw(t, parts.t86)
  sources.push(
    { ...evidence(t, DATE, 'twse', 'index_primary', 'TWSE MI_INDEX 價格指數', parts.mi) },
    { ...evidence(t, DATE, 'twse', 'index_cross', 'TWSE FMTQIK', parts.fmtqik) },
    { ...evidence(t, DATE, 'twse', 'flow_primary', 'TWSE BFI82U', parts.bfi) },
  )
  const witness = witnessMode === 'frozen'
    ? {
        date: DATE,
        market: 'twse',
        method: parts.witness.method,
        input_raw_sha256: { quotes: miSha, institutional_detail: t86Sha },
        coverage: parts.witness.coverage,
        vwap_legs: parts.witness.vwap_legs,
      }
    : { date: DATE, market: 'twse', method: 'legacy_normalized_fixture', vwap_legs: parts.witness.vwap_legs }
  sources.push({
    ...evidence(t, DATE, 'twse', 'flow_cross', 'derived: TWSE T86 shares × MI_INDEX security VWAP', witness),
    ...(witnessMode === 'frozen' ? { selector: { method: witness.method, input_raw_sha256: witness.input_raw_sha256 } } : {}),
  })
  rows.push(parts.twseRow)

  const tpexFlows = syntheticFlows(10)
  if (tpexZeroActor) {
    // 合成「published 卻全 0」的可裁決衝突；raw 與 row 同步，合計照成員重算。
    tpexFlows[tpexZeroActor] = { buy_ntd: 0, sell_ntd: 0, net_ntd: 0, data_status: 'published' }
    for (const key of ['buy_ntd', 'sell_ntd', 'net_ntd']) {
      tpexFlows.three_major_total[key] = MEMBERS.reduce((sum, actor) => sum + tpexFlows[actor][key], 0)
    }
  }
  const tpexRow = syntheticRow(DATE, 'tpex', tpexFlows, 270.9)
  rows.push(tpexRow)
  sources.push(
    evidence(t, DATE, 'tpex', 'index_primary', 'TPEx highlight', { date: DATE, market: 'tpex', role: 'index_primary' }),
    evidence(t, DATE, 'tpex', 'index_cross', 'TPEx tradingIndex', { date: DATE, market: 'tpex', role: 'index_cross', index_close: 270.9 }),
    evidence(t, DATE, 'tpex', 'flow_primary', 'TPEx insti/summary', tpexSummaryRaw(DATE, tpexFlows)),
    evidence(t, DATE, 'tpex', 'flow_cross', 'derived: TPEx insti/dailyTrade shares × dailyQuotes security VWAP', {
      date: DATE,
      market: 'tpex',
      method: tpexWitnessMethod,
      coverage: { matched_rows: 1, unmatched_rows: 0 },
      vwap_legs: tpexVwapLegs ?? { 'foreign_ex_dealer.buy': tpexFlows.foreign_ex_dealer.buy_ntd },
      input_raw_sha256: {},
    }),
  )
  const sessions = [DATE]
  if (mode === 'recording-friday') {
    sessions.push(FRIDAY)
    for (const [market, close] of [['twse', 37000], ['tpex', 272]]) {
      rows.push(syntheticRow(FRIDAY, market, unpublished(), close))
      sources.push(
        evidence(t, FRIDAY, market, 'index_primary', `${market} index primary`, { date: FRIDAY, market, role: 'index_primary' }),
        evidence(t, FRIDAY, market, 'index_cross', `${market} index cross`, { date: FRIDAY, market, role: 'index_cross', index_close: close }),
      )
    }
  }
  const asOf = sessions.at(-1)
  const pack = {
    schema_version: 'market-pack/v1',
    episode: 76,
    baseline_date: '2026-11-20',
    session_dates: sessions,
    as_of: asOf,
    fetched_at: `${asOf} 18:00:00`,
    rows,
    source_evidence: sources,
    validation: {
      overall: 'PENDING_CHECKER',
      date_coverage: `${sessions.length} 個交易日`,
      index_crosscheck: 'pending-checker',
      breadth_reconciliation: 'pending-checker',
      flow_identities: 'pending-checker',
      flow_crosscheck: 'pending-checker',
      errors: [],
    },
    extensions: {},
  }
  if (mode === 'recording') {
    pack.extensions.recording_freshness = { price_as_of: DATE, institutional_as_of: DATE, is_fallback: false, fallback_reason: null }
  }
  if (mode === 'recording-friday') {
    pack.extensions.recording_freshness = {
      price_as_of: FRIDAY,
      institutional_as_of: DATE,
      is_fallback: true,
      fallback_reason: `${FRIDAY} TWSE T86 尚未發布（JP-104 隔離 fixture）`,
    }
  }
  return pack
}

// 原封載入 Drive formal reader（tools/lib/drive-session/formal-reader.py），只換 ROOT 與 GCE metadata
// （隔離目錄、不連外），回傳收件清單或錯誤字串。用來驗「實際產出的 brief」綁的 audit 是否以 SHA 收件。
export function formalReaderCollect(root, { episode, airDate, slot }) {
  const reader = path.resolve(import.meta.dirname, '../lib/drive-session/formal-reader.py')
  const script = [
    'import importlib.util, io, json',
    'from pathlib import Path',
    'from unittest.mock import patch',
    `spec = importlib.util.spec_from_file_location('reader', ${JSON.stringify(reader)})`,
    'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    `root = Path(${JSON.stringify(root)})`,
    "with patch.object(m, 'ROOT', root), patch.object(m.urllib.request, 'urlopen', side_effect=lambda req, **kw: io.BytesIO(m.IDENTITY[req.full_url.split('/v1/')[1]].encode())):",
    '    try:',
    `        value = m.collect({'episode': ${JSON.stringify(episode)}, 'air_date': ${JSON.stringify(airDate)}, 'slot': ${JSON.stringify(slot)}, 'require_active': True})`,
    "        print(json.dumps({'files': [{'path': r['path'], 'sha256': r['sha256']} for r in value['files']], 'gaps': value['gaps']}))",
    '    except Exception as error:',
    "        import traceback; print(json.dumps({'error': str(error), 'trace': traceback.format_exc()[-1500:]}))",
  ].join('\n')
  const child = spawnSync('python3', ['-B', '-c', script], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  if (child.status !== 0) throw new Error(`formal reader 執行失敗：${child.stderr}`)
  return JSON.parse(child.stdout.trim().split('\n').at(-1))
}

// 真 check-market-pack 對 11/23 fixture 產生的 audit（PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING）。
export function realWarningAudit(t, { mode = 'standard', packFile = null, auditFile = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp104-audit-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const pack = packFile ?? path.join(dir, 'pack.json')
  const audit = auditFile ?? path.join(dir, 'audit.json')
  if (!packFile) fs.writeFileSync(pack, `${JSON.stringify(buildPack(t, loadParts(), { mode }), null, 2)}\n`)
  const child = spawnSync(process.execPath, [
    path.resolve(import.meta.dirname, '../check-market-pack.mjs'), '--pack', pack, '--audit-out', audit,
    ...(mode === 'standard' ? [] : ['--profile', 'recording']),
  ], { cwd: path.resolve(import.meta.dirname, '../..'), encoding: 'utf8' })
  if (child.status !== 0) throw new Error(`check-market-pack exit ${child.status}：${child.stdout}${child.stderr}`)
  return JSON.parse(fs.readFileSync(audit, 'utf8'))
}

// 週三 fixture 用：回放真 audit 的 checker stub（pack SHA 依實際 --pack bytes 重算）。
export function replayAuditChecker(audit, override = {}) {
  return [
    "import crypto from 'node:crypto'",
    "import fs from 'node:fs'",
    'const arg = (name) => process.argv[process.argv.indexOf(name) + 1]',
    "const bytes = fs.readFileSync(arg('--pack'))",
    `const audit = ${JSON.stringify(audit)}`,
    "audit.pack = { ...audit.pack, sha256: crypto.createHash('sha256').update(bytes).digest('hex') }",
    `Object.assign(audit, ${JSON.stringify(override)})`,
    "if (process.argv.includes('--audit-out')) fs.writeFileSync(arg('--audit-out'), `${JSON.stringify(audit, null, 2)}\\n`)",
    'process.exit(0)',
  ].join('\n')
}
