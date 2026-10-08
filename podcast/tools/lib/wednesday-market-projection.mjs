// R059（2026-10-07 本人裁示）：週三 EP62 起公開市場回顧與候選事前性分開。
// 唯讀：不抓行情、不改 intake、不產收據；選定的來源指紋由既有 brief 綁定。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { confirmedDualMarketClosure } from './market-closure.mjs'
import { colIndex, num, rocToIso } from './market-fetch.mjs'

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
  const script = regularFile(root, `tools/${name}`)
  const child = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', timeout: 30_000, maxBuffer: 8 * 1024 * 1024 })
  if (child.error || child.status !== 0) {
    fail(`${name} 未通過（${child.error?.code ?? child.status}）：${String(child.stderr || child.stdout || child.error?.message).trim().slice(-1500)}`)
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
    if (!fs.existsSync(path.join(root, relative))) continue
    const brief = readSource(root, relative, 'brief').value
    if (brief.wednesday_market_projection !== undefined) {
      if (brief.episode !== contract.episodeArg || brief.air_date !== contract.registry.air_date) fail('已綁投影 brief 身分錯誤')
      projections.push(brief.wednesday_market_projection)
    }
  }
  return projections
}

export function resolveWednesdayMarketProjection({ contract, podcastDir, boundProjection = null }) {
  if (!usesWednesdayMarketProjection(contract)) return { status: 'NOT_APPLICABLE', issues: [] }
  const root = path.resolve(podcastDir)
  try {
    for (const relative of [`${contract.episodeArg}/cowork/recording-completed.json`, `${contract.episodeArg}/recording-binding.json`]) {
      if (!fs.existsSync(path.join(root, relative))) continue
      const marker = readSource(root, relative, 'recording_marker').value
      if (relative.endsWith('recording-completed.json') && (marker.schema_version !== 'host-recording-completed/v1'
        || marker.episode !== contract.episodeArg || marker.air_date !== contract.registry.air_date
        || marker.source !== 'direct-user-message' || typeof marker.owner_words !== 'string' || !marker.owner_words.trim()
        || !Number.isFinite(Date.parse(marker.observed_at)) || Date.parse(marker.observed_at) > Date.now())) fail('錄完聲明無法確認，保留已錄稿件，不重投影')
      return { status: 'NOT_APPLICABLE', reason: 'recorded_protected', issues: [] }
    }
    const airDate = contract.registry?.air_date
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(airDate ?? '') || addDays(airDate, 0) !== airDate) fail('缺合法 air_date')
    const closure = confirmedDualMarketClosure(airDate)
    const asOf = closure?.last_complete_session ?? airDate
    const window = expectedWindow(asOf)
    const bound = boundProjection ? [boundProjection] : boundFromBriefs(root, contract)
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
    for (const input of [full, recording].filter(Boolean)) {
      checkPackIdentity(input.value, contract, window, input === recording)
      check(root, 'check-market-pack.mjs', ['--pack', path.join(root, input.receipt.path), ...(input === recording ? ['--profile', 'recording'] : [])])
    }
    if (full && recording && !isDeepStrictEqual(priceView(full.value), priceView(recording.value))) fail('full 與 recording 同日價格／廣度衝突')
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
    const sources = [selected.receipt, formal.receipt, ...(full && recording ? [recording.receipt] : [])]
    // 防 checker 執行期間 source drift；不以新 bytes 覆蓋選定指紋。
    for (const source of [...sources, ...rawSources]) if (!isDeepStrictEqual(readSource(root, source.path, source.role).receipt, source)) fail(`來源在驗證期間漂移：${source.path}`)
    const projection = { status: 'READY', policy: POLICY, mode: closure ? 'closed_air_date' : full ? 'full_air_date' : 'recording_air_date', episode: contract.episodeArg, air_date: airDate, air_date_session: closure ? 'N/A' : airDate, closure: closure ?? null, window, price_as_of: asOf, institutional_as_of: selected.value.extensions?.recording_freshness?.institutional_as_of ?? asOf, sources, raw_sources: rawSources, issues: [] }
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
const numberWord = '[零〇一二兩三四五六七八九十百千萬點\\d,.]+'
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
  for (const match of text.matchAll(new RegExp(`(?:百分之(${numberWord})|(${numberWord})\\s*(%|％|趴|成|點|元|塊|億|家|檔))(半)?`, 'gu'))) {
    const unit = match[1] ? '%' : match[3]
    let value = cnNumber(match[1] ?? match[2])
    if (unit === '成') value *= 10
    if (match[4]) value += unit === '成' ? 5 : 0.5
    claims.push({ value, unit, percent: ['%', '％', '趴', '成'].includes(unit) })
  }
  return claims
}
function near(a, b) { return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 0.11 }
function returnMatches(clause, claim, expected) {
  const down = /跌|下跌|負|減少/u.test(clause), up = /漲|上漲|增加/u.test(clause)
  return near(Math.abs(expected), claim.value) && !(down && expected > 0) && !(up && expected < 0)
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
  for (const [market, label] of [['twse', /加權|台股指數/u], ['tpex', /櫃買(?:指數)?/u]]) {
    const first = pack.rows.find(row => row.market === market && row.date === projection.window.session_dates[0])
    const last = pack.rows.find(row => row.market === market && row.date === projection.price_as_of)
    const weeklyReturn = (last.index_close / (first.index_close - first.index_change_pts) - 1) * 100
    const ownClauses = clauses.flatMap(text => text.split(/(?=加權|台股指數|櫃買)/u)).filter(text => label.test(text))
    for (const clause of ownClauses) {
      for (const claim of dataClaims(clause).filter(claim => claim.percent || claim.unit === '點')) {
        const expected = claim.percent ? weeklyReturn : last.index_close
        if (claim.percent ? returnMatches(clause, claim, expected) : near(claim.value, expected)) verifiedIndex = true
        else issues.push(`R059 第一段 ${market} 指數數字與本週市場窗口不符`)
      }
    }
  }
  if (!verifiedIndex) issues.push('R059 第一段須有可對上當期 pack 的大盤指數數字；當日廣度不能代替整份週報')
  for (const [side, ids] of [['強勢', board.board.strong_row_ids], ['弱勢', board.board.weak_row_ids]]) {
    let verified = false
    for (const row of board.rows.filter(row => ids.includes(row.security.stock_id))) {
      const names = board.rows.map(row => row.security.name).filter(Boolean).sort((a, b) => b.length - a.length)
      const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
      const matches = clauses.flatMap(text => text.split(new RegExp(`(?=${names.map(escapeRegex).join('|')})`, 'u'))).filter(text => text.startsWith(row.security.name))
      for (const clause of matches) for (const claim of dataClaims(clause)) {
        if (claim.percent) {
          if (returnMatches(clause, claim, row.measures.published_return_pct)) verified = true
          else issues.push(`R059 第一段 ${row.security.name} 漲跌數字／方向與當期正式榜不符`)
        } else if (['元', '塊'].includes(claim.unit)) {
          if (near(claim.value, row.measures.end_close)) verified = true
          else issues.push(`R059 第一段 ${row.security.name} 收盤價與當期正式榜不符`)
        } else if (claim.unit === '億' && /成交|量/u.test(clause)) {
          if (near(claim.value, row.measures.turnover_ntd / 1e8)) verified = true
          else issues.push(`R059 第一段 ${row.security.name} 成交值與當期正式榜不符`)
        }
      }
    }
    if (!verified && !/沒有(?:一個|明確的?|清楚的?|足夠的?)?主軸|證據不足/u.test(speech)) issues.push(`R059 第一段 ${side}代表須有可對上當期正式榜的數字；不能只改日期標籤`)
  }
  for (const source of [...projection.sources, ...projection.raw_sources]) if (!isDeepStrictEqual(readSource(podcastDir, source.path, source.role).receipt, source)) fail(`第一段來源在正文檢查期間漂移：${source.path}`)
  return [...new Set(issues)]
}

export function inspectWednesdayMarketSpeech(options) {
  try { return inspectMarketSpeech(options) }
  catch (error) { return [`R059 第一段來源漂移或無法驗證：${error.message}`] }
}
