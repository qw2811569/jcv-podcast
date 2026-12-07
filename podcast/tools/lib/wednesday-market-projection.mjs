// R059（2026-10-07 本人裁示）：週三 EP62 起公開市場回顧與候選事前性分開。
// 唯讀：不抓行情、不改 intake、不產收據；選定的來源指紋由既有 brief 綁定。
// 唯一例外（JP-104 第 3 輪）：market pack 帶 TWSE 估算口徑警示時，把 checker audit 原件
// 落在同集 `<pack>.check-audit.json`，列為投影來源，讓 brief／Drive 綁同一份 bytes。
// 只有 producer（build-cowork-brief --write 首次綁定）可以落檔；驗收與已綁後一律只比對，
// 缺檔或 bytes 不同就報錯，不補寫（JP-104 三審 major 2）。沒有警示時完全不寫檔。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { confirmedDualMarketClosure } from './market-closure.mjs'
import { colIndex, num, rocToIso } from './market-fetch.mjs'
import { validateRecordingBinding } from './audience-tone-contract.mjs'
import { createWednesdayCheckerBoundary } from './recording-checker-boundaries.mjs'
import { TWSE_FLOW_ESTIMATE_WARNING_PASS_STATUSES } from './twse-flow-estimate-basis.mjs'

export const WEDNESDAY_MARKET_PROJECTION_FIRST_EPISODE = 62
const POLICY = 'wednesday-market-projection/v1'
const MARKETS = ['twse', 'tpex']
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const fail = message => { throw Error(`R059 ${message}`) }

export function usesWednesdayMarketProjection(contract) {
  return contract.slotType === 'wed' && contract.episode >= WEDNESDAY_MARKET_PROJECTION_FIRST_EPISODE
    && !['recorded', 'published'].includes(contract.registry?.status)
}

function regularFile(root, relative) {
  if (!relative || path.isAbsolute(relative) || relative.split(/[\\/]/u).includes('..')) fail(`非法來源 path ${relative}`)
  let current = root
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    if (fs.lstatSync(current).isSymbolicLink()) fail(`來源不得是 symlink：${relative}`)
  }
  if (!fs.statSync(current).isFile()) fail(`來源不是 regular file：${relative}`)
  return current
}

function readSource(root, relative, role) {
  const bytes = fs.readFileSync(regularFile(root, relative))
  return { value: JSON.parse(bytes.toString('utf8')), receipt: { role, path: relative, sha256: sha(bytes), bytes: bytes.length } }
}

const addDays = (iso, days) => {
  const date = new Date(`${iso}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
const tradingDay = iso => ![0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay()) && !confirmedDualMarketClosure(iso)

function expectedWindow(asOf) {
  const weekday = new Date(`${asOf}T00:00:00Z`).getUTCDay()
  const monday = addDays(asOf, -((weekday + 6) % 7))
  const sessions = []
  for (let date = monday; date <= asOf; date = addDays(date, 1)) if (tradingDay(date)) sessions.push(date)
  let baseline = addDays(monday, -1)
  while (!tradingDay(baseline)) baseline = addDays(baseline, -1)
  return { baseline_date: baseline, session_dates: sessions, as_of: asOf }
}

export function wednesdayProjectionCommands({ podcastDir, projection }) {
  if (projection?.status !== 'READY') return []
  const market = projection.sources.find(source => ['market_pack', 'recording_market_pack'].includes(source.role))
  const board = projection.sources.find(source => source.role === 'sector_board')
  return [
    [path.join(podcastDir, 'tools/check-market-pack.mjs'), '--pack', path.join(podcastDir, market.path), ...(market.role === 'recording_market_pack' ? ['--profile', 'recording'] : [])],
    [path.join(podcastDir, 'tools/check-sector-board.mjs'), '--scan', path.join(podcastDir, board.path), '--market-pack', path.join(podcastDir, market.path)],
  ]
}

function check(root, name, args) {
  return createWednesdayCheckerBoundary({ regularFile, spawnSync, process, fail }).check(root, name, args)
}

// JP-104 首審 major 2：check-market-pack 對「採 BFI、TWSE 估算口徑警示」也回 exit 0。
// 只看 exit code 會讓投影把警示洗成一般通過，所以另要機讀 audit。audit 寫在 repo 外的
// 暫存目錄、讀完即刪，投影本身仍不寫 repo。
function checkMarketPack(root, input, recording, { bound, persist }) {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'r059-pack-audit-'))
  try {
    const auditPath = path.join(temporary, 'audit.json')
    check(root, 'check-market-pack.mjs', ['--pack', path.join(root, input.receipt.path), ...(recording ? ['--profile', 'recording'] : []), '--audit-out', auditPath])
    const bytes = fs.readFileSync(auditPath)
    const audit = JSON.parse(bytes.toString('utf8'))
    if (audit?.schema_version !== 'market-pack-check-audit/v1' || audit.passed !== true || audit.pack?.sha256 !== input.receipt.sha256) fail(`check-market-pack audit 與 ${input.receipt.path} 不符`)
    const warnings = Array.isArray(audit.flow_estimate_warnings) ? audit.flow_estimate_warnings : fail('check-market-pack audit 缺 flow_estimate_warnings')
    if (!warnings.length) return { warnings: [], source: null }
    if (!TWSE_FLOW_ESTIMATE_WARNING_PASS_STATUSES.includes(audit.status) || audit.twse_flow_dual_source_consistent !== false) fail('check-market-pack audit 警示狀態不一致')
    const relative = input.receipt.path.replace(/\.json$/u, '.check-audit.json')
    const target = path.join(root, relative)
    let existing = null
    try { existing = fs.readFileSync(regularFile(root, relative)) } catch (error) { if (error.code !== 'ENOENT') throw error }
    if (!existing || !existing.equals(bytes)) {
      if (!persist || bound.length) {
        // 驗收路徑或已綁投影：audit 原件缺檔／被換都直接報錯，不重建、不覆寫。
        fail(existing ? `${relative} 與本輪 checker audit 不同；已綁投影須受控修訂` : `${relative} 缺檔：check audit 原件不在，驗收不補寫`)
      }
      // 首次產出（尚無已綁 brief）才可原子落檔；pack 重抓後同路徑可更新。
      const staging = `${target}.tmp-${process.pid}`
      fs.writeFileSync(staging, bytes, { mode: 0o644 })
      fs.renameSync(staging, target)
    }
    const source = readSource(root, relative, `${input.receipt.role}_check_audit`).receipt
    if (source.sha256 !== sha(bytes)) fail(`${relative} 寫入後讀回不符`)
    return {
      source,
      warnings: warnings.map(warning => ({ ...warning, market_pack: { role: input.receipt.role, path: input.receipt.path, sha256: input.receipt.sha256 }, check_status: audit.status, check_audit: { path: source.path, sha256: source.sha256 } })),
    }
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true })
  }
}

function checkPackIdentity(pack, contract, window, recording) {
  if (pack.episode !== contract.episode) fail('市場 pack 跨集，不能借同日來源')
  if (!isDeepStrictEqual({ baseline_date: pack.baseline_date, session_dates: pack.session_dates, as_of: pack.as_of }, window)) fail('市場 pack sessions／baseline／as_of 不符本週完整窗口')
  for (const date of window.session_dates) for (const market of MARKETS) {
    if ((pack.rows ?? []).filter(row => row.date === date && row.market === market).length !== 1) fail(`市場 pack 缺完整且唯一的 ${date} ${market} row`)
  }
  if (recording && pack.extensions?.recording_freshness?.price_as_of !== window.as_of) fail('recording price_as_of 必須到最新 session')
}

function priceView(pack) {
  return pack.rows.map(({ date, market, index_id, index_basis, index_close, index_change_pts, turnover_ntd, turnover_scope, breadth }) => ({ date, market, index_id, index_basis, index_close, index_change_pts, turnover_ntd, turnover_scope, breadth }))
    .sort((a, b) => `${a.date}:${a.market}`.localeCompare(`${b.date}:${b.market}`))
}

// checker 核 raw hash 與報酬；這裡另把正式榜兩端 close／turnover 綁回同市場、同日 quotes。
function checkBoardQuotes(root, board, window) {
  for (const market of MARKETS) for (const [role, date, measure] of [['quotes_baseline', window.baseline_date, 'start_close'], ['quotes_end', window.as_of, 'end_close']]) {
    const evidence = (board.source_evidence ?? []).filter(item => item.role === role && item.market === market && item.returned_date === date)
    if (evidence.length !== 1) fail(`正式榜缺唯一的 ${market} ${role} ${date} 原件；不得只改 as_of 標籤`)
    const payload = readSource(root, `data/raw/${evidence[0].raw_sha256}.json`, role).value
    const payloadDate = /^\d{8}$/u.test(String(payload.date)) ? `${String(payload.date).slice(0, 4)}-${String(payload.date).slice(4, 6)}-${String(payload.date).slice(6, 8)}` : /^\d{4}-\d{2}-\d{2}$/u.test(String(payload.date)) ? payload.date : rocToIso(String(payload.date ?? ''))
    if (payloadDate !== date) fail(`正式榜 ${market} ${role} payload 日期不符 ${date}`)
    const table = (payload.tables ?? []).find(table => Array.isArray(table.fields) && (table.fields.includes('證券代號') || table.fields.includes('代號') || table.fields.includes('股票代號')))
    if (!table || !Array.isArray(table.data)) fail(`正式榜 ${market} ${role} 不是可核對的官方 quotes`)
    const codeIndex = colIndex(table.fields, '證券代號', '代號', '股票代號')
    const closeIndex = colIndex(table.fields, '收盤價', '收盤')
    const turnoverIndex = colIndex(table.fields, '成交金額', '成交金額(元)')
    const quotes = new Map(table.data.map(row => [String(row[codeIndex]).trim(), row]))
    for (const row of board.rows.filter(row => row.security?.market === market)) {
      const quote = quotes.get(row.security.stock_id)
      const close = quote ? num(quote[closeIndex]) : null
      if (row.measures?.[measure] !== close) fail(`正式榜 ${row.security.stock_id} ${measure} 與 ${date} quotes 不符`)
      if (role === 'quotes_end' && row.measures?.turnover_ntd !== Math.round(num(quote?.[turnoverIndex]) ?? 0)) fail(`正式榜 ${row.security.stock_id} turnover 與當日 quotes 不符`)
    }
  }
}

function boundFromBriefs(root, contract) {
  const projections = []
  for (const phase of ['research', 'writing']) {
    const relative = `${contract.episodeArg}/cowork/brief.${phase}.json`
    try { fs.lstatSync(path.join(root, relative)) }
    catch (error) { if (error.code === 'ENOENT') continue; throw error }
    const brief = readSource(root, relative, 'brief').value
    if (brief?.episode !== contract.episodeArg || brief.air_date !== contract.registry.air_date) fail(`已綁投影 brief 身分錯誤：${relative}`)
    if (brief.wednesday_market_projection == null) fail(`既有 brief 缺 wednesday_market_projection 投影：${relative}`)
    projections.push(brief.wednesday_market_projection)
  }
  return projections
}

export function resolveWednesdayMarketProjection({ contract, podcastDir, boundProjection = null, persistMarketCheckAudit = false }) {
  if (!usesWednesdayMarketProjection(contract)) return { status: 'NOT_APPLICABLE', issues: [] }
  const root = path.resolve(podcastDir)
  try {
    const airDate = contract.registry?.air_date
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(airDate ?? '') || addDays(airDate, 0) !== airDate) fail('缺合法 air_date')
    let recorded = false
    for (const relative of [`${contract.episodeArg}/cowork/recording-completed.json`, `${contract.episodeArg}/recording-binding.json`]) {
      try { fs.lstatSync(path.join(root, relative)) }
      catch (error) { if (error.code === 'ENOENT') continue; throw error }
      const marker = readSource(root, relative, 'recording_marker').value
      if (relative.endsWith('recording-completed.json') && (marker.schema_version !== 'host-recording-completed/v1'
        || marker.episode !== contract.episodeArg || marker.air_date !== contract.registry.air_date
        || marker.source !== 'direct-user-message' || typeof marker.owner_words !== 'string' || !marker.owner_words.trim()
        || !Number.isFinite(Date.parse(marker.observed_at)) || Date.parse(marker.observed_at) > Date.now())) fail('錄完聲明無法確認，保留已錄稿件，不重投影')
      if (relative.endsWith('recording-binding.json')) {
        // 與 card stop marker 同規則：同集、時間可解析；無 offset 是台北牆鐘。
        const boundAt = typeof marker?.bound_at !== 'string' ? NaN
          : /(?:[zZ]|[+-]\d\d:?\d\d)$/u.test(marker.bound_at) ? Date.parse(marker.bound_at)
            : Date.parse(`${marker.bound_at.replace(' ', 'T')}+08:00`)
        if (!Number.isFinite(boundAt) || boundAt > Date.now()) fail('recording-binding 錄音時間無法確認，保留已錄稿件，不重投影')
        // bind-recording 的 legacy schema 沒有 air_date；以 episode 的 registry 為 authority。
        if (marker.air_date !== undefined && marker.air_date !== contract.registry.air_date) fail('recording-binding air_date 與當集不符')
        const errors = []
        validateRecordingBinding({ episodeDir: path.join(root, contract.episodeArg), podcastDir: root, expectedEpisode: contract.episode, errors })
        if (errors.length) fail(`recording-binding 錄音綁定無法確認：${errors.join('；')}`)
      }
      recorded = true
    }
    if (recorded) return { status: 'NOT_APPLICABLE', reason: 'recorded_protected', issues: [] }
    const closure = confirmedDualMarketClosure(airDate)
    const asOf = closure?.last_complete_session ?? airDate
    const window = expectedWindow(asOf)
    const bound = boundFromBriefs(root, contract)
    if (boundProjection !== null) bound.push(boundProjection)
    const inputs = []
    for (const [role, filename] of [['market_pack', 'market-pack.json'], ['recording_market_pack', 'recording-market-pack.json'], ['sector_board', 'sector-board.json']]) {
      const relative = `${contract.episodeArg}/${filename}`
      if (!fs.existsSync(path.join(root, relative))) continue
      inputs.push(readSource(root, relative, role))
    }
    const eligible = inputs.filter(input => (input.receipt.role === 'sector_board' ? input.value?.window?.as_of : input.value?.as_of) === asOf)
    if (!eligible.length && !bound.length) return { status: 'NOT_READY', issues: [`R059 第一段市場投影未就緒：等待 ${airDate} 的完整 pack＋正式榜`] }
    const full = eligible.find(input => input.receipt.role === 'market_pack')
    const recording = eligible.find(input => input.receipt.role === 'recording_market_pack')
    const formal = eligible.find(input => input.receipt.role === 'sector_board')
    const selected = full ?? recording
    if (!selected || !formal) fail('第一段市場來源已出現或已綁定，pack／正式榜缺件或窗口較舊；不能退回昨天')
    const flowEstimateWarnings = []
    const auditSources = []
    for (const input of [full, recording].filter(Boolean)) {
      checkPackIdentity(input.value, contract, window, input === recording)
      const checked = checkMarketPack(root, input, input === recording, { bound, persist: persistMarketCheckAudit === true })
      flowEstimateWarnings.push(...checked.warnings)
      if (checked.source) auditSources.push(checked.source)
    }
    if (full && recording && !isDeepStrictEqual(priceView(full.value), priceView(recording.value))) fail('full 與 recording 同日價格／廣度衝突')
    // #206 R1 major 5：full 與 recording 都在時，任一份帶 TWSE 法人金額警示的同日同腿，兩份 pack 的 BFI 必須相同；
    // 否則主筆會同時收到兩個互斥的「採用」值。兩份 checker audit 已依原規則保留（producer 才落檔），供對帳。
    if (full && recording) {
      for (const warning of flowEstimateWarnings) {
        const [actor, leg] = String(warning.actor_leg).split('.')
        const values = [full, recording].map(input => {
          const row = (input.value.rows ?? []).find(item => item.date === warning.date && item.market === warning.market)
          const flow = row?.institutional_flows?.[actor]
          return flow?.data_status === 'published' ? flow[`${leg}_ntd`] : null
        })
        if (values.every(value => value !== null) && values[0] !== values[1]) {
          fail(`full 與 recording 的 ${warning.date} ${warning.market} ${warning.actor_leg} BFI 金額不同（${values.map(String).join(' vs ')}），不能同時給兩個採用值；保留兩份 check audit 對帳`)
        }
      }
    }
    const board = formal.value
    if (board.episode !== contract.episode || !isDeepStrictEqual({ baseline_date: board.window?.baseline_date, session_dates: board.window?.session_dates, as_of: board.window?.as_of }, window)) fail('正式榜跨集或 sessions／baseline／as_of 錯誤')
    if (!Array.isArray(board.rows) || board.rows.some(row => !/^[1-9]\d{3}$/u.test(row.security?.stock_id ?? '') || row.security?.security_type !== 'ordinary' || !MARKETS.includes(row.security?.market))) fail('正式榜必須是雙市場四碼普通股')
    checkBoardQuotes(root, board, window)
    const rawPathSet = new Set([selected, formal, ...(full && recording ? [recording] : [])].flatMap(input => (input.value.source_evidence ?? []).map(source => `data/raw/${source.raw_sha256}.json`)))
    for (const relative of rawPathSet) {
      const value = readSource(root, relative, 'raw').value
      for (const hash of Object.values(value.input_raw_sha256 ?? {})) {
        if (!/^[a-f0-9]{64}$/u.test(hash)) fail('transitive raw SHA 無效')
        rawPathSet.add(`data/raw/${hash}.json`)
      }
    }
    const rawPaths = [...rawPathSet].sort()
    const rawSources = rawPaths.map((relative, index) => readSource(root, relative, `projection_raw_${index}`).receipt)
    check(root, 'check-sector-board.mjs', ['--scan', path.join(root, formal.receipt.path), '--market-pack', path.join(root, selected.receipt.path)])
    const sources = [selected.receipt, formal.receipt, ...(full && recording ? [recording.receipt] : []), ...auditSources]
    // 防 checker 執行期間 source drift；不以新 bytes 覆蓋選定指紋。
    for (const source of [...sources, ...rawSources]) if (!isDeepStrictEqual(readSource(root, source.path, source.role).receipt, source)) fail(`來源在驗證期間漂移：${source.path}`)
    const projection = { status: 'READY', policy: POLICY, mode: closure ? 'closed_air_date' : full ? 'full_air_date' : 'recording_air_date', episode: contract.episodeArg, air_date: airDate, air_date_session: closure ? 'N/A' : airDate, closure: closure ?? null, window, price_as_of: asOf, institutional_as_of: selected.value.extensions?.recording_freshness?.institutional_as_of ?? asOf, sources, raw_sources: rawSources,
      // 只有真的有警示才加欄位；正常投影與既有已綁 brief 的 bytes 完全不變。
      ...(flowEstimateWarnings.length ? { market_check: { twse_flow_dual_source_consistent: false, flow_estimate_warnings: flowEstimateWarnings } } : {}),
      issues: [] }
    for (const prior of bound) if (!isDeepStrictEqual(prior, projection)) fail('已綁第一段市場投影漂移；須受控修訂 brief、稿件與當版互審，不得無聲刷新')
    return { ...projection, issues: [] }
  } catch (error) {
    return { status: 'BLOCKED', issues: [String(error.message).startsWith('R059') ? error.message : `R059 第一段來源驗證失敗：${error.message}`] }
  }
}

const digit = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
const cnNumber = value => {
  if (/^[\d,.]+$/u.test(value)) return Number(value.replaceAll(',', ''))
  const [whole, fraction] = value.split('點')
  let total = 0, current = 0
  for (const char of whole) {
    if (char in digit) current = digit[char]
    else if (char === '萬') { total = (total + current) * 10000; current = 0 }
    else if ('十百千'.includes(char)) { total += (current || 1) * ({ 十: 10, 百: 100, 千: 1000 }[char]); current = 0 }
    else return NaN
  }
  return total + current + (fraction ? Number(`0.${[...fraction].map(char => digit[char] ?? '').join('')}`) : 0)
}
const numberWord = '(?:[0-9]+(?:,[0-9]{3})*(?:\\.[0-9]+)?|[零〇一二兩三四五六七八九十百千萬]+(?:點[零〇一二兩三四五六七八九]+)?)'
const numeral = value => {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']
  return value < 10 ? digits[value] : `${value >= 20 ? digits[Math.floor(value / 10)] : ''}十${value % 10 ? digits[value % 10] : ''}`
}
export function marketDateSpeechForms(iso) {
  const [, month, day] = iso.split('-').map(Number)
  return [iso, `${month}月${day}日`, `${month}月${day}號`, `${month}/${day}`, `${numeral(month)}月${numeral(day)}日`, `${numeral(month)}月${numeral(day)}號`]
}
const cutoffClaim = text => /截至|算到|資料到|數據到|行情到|盤勢到|更新到|為止/u.test(text)
const marketContext = text => /市場|大盤|週報|族群|榜|籃子|行情|盤勢/u.test(text)
const institutionalContext = text => /法人|外資|投信|自營/u.test(text)

function dataClaims(text) {
  const claims = []
  // 接受 -/−/全形（NFKC）、中文負號，以及 (10%)／(10)% 的會計負數。
  const pattern = new RegExp(`(\\()?([+−\\-負正]?)(?:百分之(${numberWord})|(${numberWord})(\\))?\\s*(%|％|趴|成|點|元|塊|億|家|檔))(半)?(\\))?`, 'gu')
  let previousEnd = 0
  // 中文百分數允許符號放在「百分之」後面。
  text = text.replace(/百分之([+−\-負正])/gu, '$1百分之')
  for (const match of text.matchAll(pattern)) {
    const unit = match[3] ? '%' : match[6]
    const numericText = match[3] ?? match[4]
    const decimals = numericText.split(/[.點]/u)[1]?.length ?? 0
    const tolerance = Math.min(0.11, 0.5 * 10 ** -decimals * (unit === '成' ? 10 : 1)) + 1e-9
    let magnitude = cnNumber(numericText)
    if (unit === '成') magnitude *= 10
    if (match[7]) magnitude += unit === '成' ? 5 : 0.5
    const parentheses = Boolean(match[1])
    const malformed = parentheses !== Boolean(match[5] || match[8]) || Boolean(match[5] && match[8])
      || (parentheses && ['+', '正'].includes(match[2]))
    const explicitSign = parentheses || Boolean(match[2])
    const sign = parentheses || ['-', '−', '負'].includes(match[2]) ? -1 : 1
    claims.push({ value: magnitude * sign, explicitSign, malformed, unit, tolerance,
      percent: ['%', '％', '趴', '成'].includes(unit), prefix: text.slice(previousEnd, match.index) })
    previousEnd = match.index + match[0].length
  }
  return claims
}
function near(a, b, tolerance) { return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tolerance }
const directionOf = text => {
  const down = /跌|下降|減少|下滑/u.test(text), up = /漲|上升|增加/u.test(text)
  return down && up ? null : down ? -1 : up ? 1 : 0
}
function returnMatches(claim, expected) {
  const direction = directionOf(claim.prefix)
  if (claim.malformed || direction === null) return false
  if (claim.explicitSign && direction && Math.sign(claim.value) && Math.sign(claim.value) !== direction) return false
  const value = claim.explicitSign ? claim.value : claim.value * (direction || 1)
  return (!value || !expected || Math.sign(value) === Math.sign(expected)) && near(value, expected, claim.tolerance)
}
const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

// 逗號保留同一句的對象；句號、分號或換行結束作用域，下一個具名對象立即切換。
function scopedMarketClauses(speech, board) {
  const subjects = [
    { name: '台股指數', market: 'twse' }, { name: '加權指數', market: 'twse' }, { name: '加權', market: 'twse' },
    { name: '櫃買指數', market: 'tpex' }, { name: '櫃買', market: 'tpex' },
    ...board.rows.map(row => ({ name: row.security.name, row })),
  ].filter(subject => subject.name).sort((a, b) => b.name.length - a.name.length)
  const pattern = new RegExp(subjects.map(subject => escapeRegex(subject.name)).join('|'), 'gu')
  const result = []
  for (const sentence of speech.split(/[\n。！？；]/u)) {
    let subject = null, cursor = 0
    for (const match of sentence.matchAll(pattern)) {
      if (match.index > cursor) result.push({ subject, text: sentence.slice(cursor, match.index) })
      subject = subjects.find(subject => subject.name === match[0])
      cursor = match.index + match[0].length
    }
    if (cursor < sentence.length) result.push({ subject, text: sentence.slice(cursor) })
  }
  return result
}

function comparisonPeriod(prefix, projection, availableDates) {
  if (/從|从|自|相比|相較|比較|較|比/u.test(prefix)) {
    // 只核有原件的精確起訖；不能把去年、上月或不明日期硬套成本週。
    const years = prefix.match(/\d{4}(?=年|-)/gu) ?? []
    if (years.some(year => !availableDates.some(date => date.startsWith(year)))) return null
    const mentions = availableDates.flatMap(date => marketDateSpeechForms(date)
      .flatMap(form => [...prefix.matchAll(new RegExp(escapeRegex(form), 'gu'))].map(match => ({ date, index: match.index }))))
      .sort((a, b) => a.index - b.index)
      .filter((item, index, all) => !index || item.date !== all[index - 1].date)
    if (mentions.length !== 2 || mentions[0].date >= mentions[1].date) return null
    return { start: mentions[0].date, end: mentions[1].date }
  }
  if (/昨天|昨日|上週|上周|上個|上月|上年|去年|年初|九月|\d{4}-\d{2}-\d{2}|月.+日/u.test(prefix)) return null
  if (/今天|今日|當日/u.test(prefix)) return { daily: true, end: projection.price_as_of }
  return { start: projection.window.baseline_date, end: projection.price_as_of }
}

// 日期只認公開正文；來源數字逐對象核對。敘事、約數與因果仍須當版實質互審。
function inspectMarketSpeech({ speech, projection, podcastDir }) {
  if (projection.status === 'NOT_APPLICABLE') return []
  if (projection.status !== 'READY') return projection.issues
  const issues = []
  const clauses = String(speech).normalize('NFKC').split(/[\n。！？；，]|(?<!\d),|,(?!\d)/u).map(text => text.replace(/\s/gu, '')).filter(Boolean)
  const forms = marketDateSpeechForms(projection.price_as_of)
  if (!clauses.some(text => marketContext(text) && !institutionalContext(text) && cutoffClaim(text) && forms.some(form => text.includes(form)) && text.includes('收盤'))) {
    issues.push(`R059 第一段大盤週報＋本週族群榜正文須自然明說「算到${forms.at(-2)}收盤」；heading／comment／只講廣度不算`)
  }
  for (const text of clauses.filter(text => marketContext(text) && !/候選|事前|原凍結/u.test(text) && !institutionalContext(text))) {
    if (/(?:不含|排除|未含|不包括)(?:今天|本集播出日)/u.test(text)
      || marketDateSpeechForms(projection.air_date).some(form => text.includes(`不含${form}`) || text.includes(`排除${form}`))) {
      if (!projection.closure) issues.push('R059 第一段不可排除已就緒的錄音日市場資料')
    }
    if (cutoffClaim(text) && !forms.some(form => text.includes(form)) && /\d{1,2}月\d{1,2}日|[一二三四五六七八九十]+月[一二三四五六七八九十]+日|昨天|前一天/u.test(text)) issues.push('R059 第一段公開市場／族群窗口仍到較舊日期；只補廣度不能代替當日正式榜')
  }
  if (projection.closure && !clauses.some(text => /休市/u.test(text) && (text.includes('今天') || marketDateSpeechForms(projection.air_date).some(form => text.includes(form))))) issues.push('R059 第一段須明說錄音日休市，當日 session N/A，不捏造收盤 row')
  if (projection.institutional_as_of !== projection.price_as_of) {
    const institutional = clauses.filter(institutionalContext)
    if (institutional.length && !institutional.some(text => cutoffClaim(text) && marketDateSpeechForms(projection.institutional_as_of).some(form => text.includes(form)))) issues.push(`R059 第一段引用法人須在使用處明說法人截至 ${projection.institutional_as_of}`)
    if (institutional.some(text => cutoffClaim(text) && forms.some(form => text.includes(form)))) issues.push('R059 第一段不得把法人 fallback 宣稱為當日法人')
  }
  const marketSource = projection.sources.find(source => ['market_pack', 'recording_market_pack'].includes(source.role))
  const boardSource = projection.sources.find(source => source.role === 'sector_board')
  const marketInput = readSource(podcastDir, marketSource.path, marketSource.role)
  const boardInput = readSource(podcastDir, boardSource.path, boardSource.role)
  if (!isDeepStrictEqual(marketInput.receipt, marketSource) || !isDeepStrictEqual(boardInput.receipt, boardSource)) fail('第一段來源在正文檢查前漂移')
  const pack = marketInput.value, board = boardInput.value
  let verifiedIndex = false
  const verifiedStocks = new Set()
  const publicSpeech = String(speech).normalize('NFKC').replace(/[^\S\n]/gu, '')
  for (const { subject, text } of scopedMarketClauses(publicSpeech, board)) {
    const claims = dataClaims(text)
    for (const claim of claims) {
      const label = subject?.row?.security.name ?? subject?.market ?? '未歸屬市場數值'
      if (!subject || !Number.isFinite(claim.value) || claim.malformed) {
        issues.push(`R059 第一段 ${label} 無法核對對象／符號；請改寫`)
        continue
      }
      const prefix = claim.prefix
      // 承接的是同對象的指標，不把逗號後出現的未知股票／公司默認成前一檔。
      const localPrefix = prefix.split(/[，,]/u).at(-1)
      const residual = localPrefix.replace(/本週|本周|這週|這周|這禮拜|本禮拜|本星期|這星期|今天|今日|當日|週累計|累計|收盤|股價|價格|成交金額|成交值|成交|上漲|下跌|變動|報酬|增加|減少|上升|下降|下滑|漲|跌|收|從|从|自|相較|相比|比較|較|比|到|至|年|月|日|號|而|又|了|約|大約|快|小|微|共|合計|達|為|是/gu, '')
        .replace(/[0-9零〇一二兩三四五六七八九十百千萬\-/.():]/gu, '')
      if (residual) {
        issues.push(`R059 第一段 ${label} 承接數值含不明對象／指標；請具名改寫`)
        continue
      }
      let expected = null, change = false
      if (subject.market) {
        const rows = pack.rows.filter(row => row.market === subject.market)
        const closes = new Map(rows.map(row => [row.date, row.index_close]))
        const first = rows.find(row => row.date === projection.window.session_dates[0])
        closes.set(projection.window.baseline_date, first.index_close - first.index_change_pts)
        const period = comparisonPeriod(prefix, projection, [...closes.keys()])
        const last = rows.find(row => row.date === period?.end)
        if (period && claim.unit === '點' && /收(?:盤)?/u.test(prefix) && !directionOf(prefix) && !/從|从|自|相較|比/u.test(prefix)) {
          expected = closes.get(projection.price_as_of)
        } else if (period && (claim.percent || claim.unit === '點') && /漲|跌|變動|報酬|增加|減少/u.test(prefix)) {
          const end = closes.get(period.end)
          const start = period.daily ? end - last.index_change_pts : closes.get(period.start)
          expected = claim.percent ? (end / start - 1) * 100 : end - start
          change = true
        }
      } else {
        const row = subject.row
        const period = comparisonPeriod(prefix, projection, [projection.window.baseline_date, projection.price_as_of])
        if (claim.percent && period && !period.daily && /漲|跌|報酬/u.test(prefix)) {
          expected = row.measures.published_return_pct
          change = true
        } else if (period && ['元', '塊'].includes(claim.unit) && /收(?:盤)?|股價|價格/u.test(prefix) && !/從|从|自|比|漲|跌/u.test(prefix)) {
          expected = row.measures.end_close
        } else if (claim.unit === '億' && /成交(?:值|金額)|成交/u.test(prefix)) {
          expected = row.measures.turnover_ntd / 1e8
        }
      }
      if (expected === null) issues.push(`R059 第一段 ${label} 數值無法核對指標／比較期間／單位；請改寫`)
      else if (change ? returnMatches(claim, expected) : near(claim.value, expected, claim.tolerance)) {
        if (subject.market) verifiedIndex = true
        else verifiedStocks.add(subject.row.security.stock_id)
      } else issues.push(`R059 第一段 ${label} 數字／方向與當期來源及比較期間不符`)
    }
  }
  if (!verifiedIndex) issues.push('R059 第一段須有可對上當期 pack 的大盤指數數字；當日廣度不能代替整份週報')
  for (const [side, ids] of [['強勢', board.board.strong_row_ids], ['弱勢', board.board.weak_row_ids]]) {
    if (!ids.some(id => verifiedStocks.has(id)) && !/沒有(?:一個|明確的?|清楚的?|足夠的?)?主軸|證據不足/u.test(speech)) issues.push(`R059 第一段 ${side}代表須有可對上當期正式榜的數字；不能只改日期標籤`)
  }
  for (const source of [...projection.sources, ...projection.raw_sources]) if (!isDeepStrictEqual(readSource(podcastDir, source.path, source.role).receipt, source)) fail(`第一段來源在正文檢查期間漂移：${source.path}`)
  return [...new Set(issues)]
}

export function inspectWednesdayMarketSpeech(options) {
  try { return inspectMarketSpeech(options) }
  catch (error) { return [`R059 第一段來源漂移或無法驗證：${error.message}`] }
}
