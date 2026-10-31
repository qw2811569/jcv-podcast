// R075 的 Claude app 原卡入帳；不宣稱舊 scanner／事前契約曾通過。
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { parse } from 'parse5'
import { confirmedDualMarketClosure } from './market-closure.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'))
const encode = value => `${JSON.stringify(value, null, 2)}\n`
const MODE = 'owner-ruled-card'
const GATES = ['card-qa.config', 'card_observation_week_marker', 'card_finalization_gap_marker', 'scan_week_window_validator']
const OFFICIAL = {
  twse: 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L',
  tpex: 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O',
}
function requireThat(condition, message) { if (!condition) throw new Error(message) }
function regular(root, relative) {
  requireThat(typeof relative === 'string' && !path.isAbsolute(relative) && !relative.split('/').some(part => !part || part === '.' || part === '..'), '原件路徑非法')
  let cursor = root
  for (const part of relative.split('/')) {
    cursor = path.join(cursor, part)
    requireThat(!fs.lstatSync(cursor).isSymbolicLink(), `原件不得經 symlink ${relative}`)
  }
  requireThat(fs.statSync(cursor).isFile(), '原件必須為一般檔案')
  return fs.readFileSync(cursor)
}
function option(args, flag) {
  const i = args.indexOf(flag)
  requireThat(i < 0 || (args[i + 1] && !args[i + 1].startsWith('--') && args.lastIndexOf(flag) === i), `${flag} 必須有唯一明確值`)
  return i < 0 ? null : args[i + 1]
}
function episodeId(value) {
  requireThat(/^ep[1-9]\d*$/u.test(value ?? ''), 'episode 必須是 ep<正整數>')
  return value
}
function shift(day, n) {
  requireThat(/^\d{4}-\d{2}-\d{2}$/u.test(day ?? ''), 'registry air_date 必須為 YYYY-MM-DD')
  const date = new Date(`${day}T00:00:00Z`)
  requireThat(Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === day, 'registry air_date 非有效日期')
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}
function previousSession(day) {
  let date = day
  while (true) {
    const closure = confirmedDualMarketClosure(date)
    if (closure) { date = closure.last_complete_session; continue }
    if (![0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) return date
    date = shift(date, -1)
  }
}
function nextSession(day) {
  let date = day
  while (confirmedDualMarketClosure(date) || [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) date = shift(date, 1)
  return date
}
function windows(registry, ep) {
  const entry = registry.episodes?.[ep]
  requireThat(entry?.episode === Number(ep.slice(2)) && entry.slot_type === 'fri' && entry.status !== 'cancelled', 'registry 缺同集 friday 身分')
  const air = shift(entry.air_date, 0)
  requireThat(new Date(`${air}T00:00:00Z`).getUTCDay() === 5, 'registry friday 日期不是星期五')
  const nextAir = shift(air, 7)
  const nextEp = `ep${entry.episode + 2}`
  const next = registry.episodes?.[nextEp]
  requireThat(!next || (next.air_date === nextAir && next.slot_type === 'fri'), 'registry 下一週 friday 不連續')
  return {
    issued_at: air,
    selection_week_end: previousSession(air),
    window: { start: nextSession(shift(air, 3)), end: previousSession(nextAir), source: 'episode-registry/market-closure' },
    recording_close_window: ep === 'ep66'
      ? { start: previousSession(air), end: previousSession(shift(nextAir, -1)), source: 'R075 EP68 r3 S12 recording cutoff / registry' }
      : { start: previousSession(air), end: previousSession(nextAir), source: 'registry complete-session close-to-close' },
    reveal_episode: nextEp.toUpperCase(),
  }
}
function cardText(bytes) {
  function text(node) {
    if (['script', 'style', 'template'].includes(node.tagName)) return ''
    return node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(text).join('')
  }
  return text(parse(bytes.toString('utf8')))
}
function officialCompanies(payload) {
  requireThat(Array.isArray(payload.sources) && payload.sources.length === 2, '官方清單必須同時具 TWSE／TPEx 原表')
  const companies = new Map()
  const markets = new Set()
  for (const source of payload.sources) {
    requireThat(OFFICIAL[source.market] === source.url && !markets.has(source.market), '官方清單來源不是唯一的官方 URL')
    markets.add(source.market)
    requireThat(Array.isArray(source.rows) && source.rows.length > 0, '官方清單原表不得為空')
    for (const row of source.rows) {
      const code = String(source.market === 'twse' ? row['公司代號'] : row.SecuritiesCompanyCode)
      if (!/^\d{4}$/u.test(code)) continue
      requireThat(!companies.has(code), `官方清單代號重複 ${code}`)
      companies.set(code, { market: source.market, official_name: row['公司簡稱'] ?? row.CompanyName })
    }
  }
  return companies
}
function validateRoster(roster, ep, card, manifest, official) {
  requireThat(roster.episode === ep.toUpperCase() && Array.isArray(roster.calls) && roster.calls.length > 0, 'roster 缺同集非空 calls')
  const companies = officialCompanies(official)
  const seen = new Set()
  const text = cardText(card)
  if (manifest) requireThat(manifest.episode === roster.episode && manifest.card_sha256 === sha(card) && Array.isArray(manifest.calls), 'manifest 必須綁同集原卡 SHA 與 calls')
  return roster.calls.map((row, i) => {
    requireThat(/^\d{4}$/u.test(row.code ?? '') && typeof row.name === 'string' && row.name.trim() && row.order === i + 1 && !seen.has(row.code), 'roster 代號／名稱／排序非法或重複')
    seen.add(row.code)
    requireThat(companies.has(row.code), `官方清單不存在代號 ${row.code}`)
    requireThat((text.includes(row.code) && text.includes(row.name)) || manifest?.calls.some(c => c.code === row.code && c.name === row.name && c.order === row.order), `原卡文字或已綁 manifest 缺 ${row.code} ${row.name}`)
    requireThat(row.quadrant == null || [1, 2, 3, 4].includes(row.quadrant), 'roster quadrant 非法')
    return { call_id: `${ep.toUpperCase()}-${row.code}`, code: row.code, name: row.name, order: row.order, card_role: 'quadrants', quadrant: row.quadrant ?? null, scored: true, price_at_issue: null, ...companies.get(row.code) }
  })
}
function validateCard(card, file, manifest) {
  requireThat(card.length > 0, '原卡不得為空')
  if (file.endsWith('.png')) {
    requireThat(card.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')), '原卡不是 PNG')
    requireThat(manifest, 'PNG 必須帶已綁 SHA 的文字 manifest')
  }
}
function historyEntry(root, key, entry, { preview = false } = {}) {
  const file = path.join(root, 'tools', 'biaotai-history.json')
  const history = fs.existsSync(file) ? json(file) : { schema_version: 1, weeks: [] }
  requireThat(Array.isArray(history.weeks) && (!history[key] || Array.isArray(history[key])), 'history schema 非法')
  const rows = history[key] ?? []
  const prior = rows.find(row => row.episode === entry.episode)
  requireThat(!prior || isDeepStrictEqual(prior, entry), 'history 已有不同版本；不覆寫原帳')
  if (!prior) rows.push(entry)
  history[key] = rows
  if (preview) return
  const temporary = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temporary, encode(history), { flag: 'wx' })
  fs.renameSync(temporary, file)
}

export async function freezeOwnerRuledCard(root, args) {
  const ep = episodeId(args[0])
  requireThat(option(args, '--source') === MODE, '未知 --source')
  if (args.includes('--settle')) {
    const snapshot = verifyOwnerRuledCard(root, [ep])
    settleOwnerRuledCard(root, ep, snapshot, option(args, '--official-prices'))
    return
  }
  requireThat(option(args, '--owner-ruling') === 'R075', '本模式須明示 --owner-ruling R075')
  requireThat(!args.includes('--force'), '本人裁示模式為 append-only，不接受 --force')
  const out = path.join(root, ep, 'published-calls.json')
  requireThat(fs.lstatSync(path.join(root, ep)).isDirectory() && !fs.lstatSync(path.join(root, ep)).isSymbolicLink(), 'episode 目錄不得為 symlink')
  requireThat(!fs.existsSync(out), 'published-calls 已存在，不得覆寫')
  const cardFile = option(args, '--card')
  const hash = option(args, '--card-sha256')
  const rosterFile = option(args, '--roster')
  requireThat(cardFile && rosterFile && /^[0-9a-f]{64}$/u.test(hash ?? ''), '缺原卡／SHA／roster 必要輸入')
  requireThat(/\.(html|png)$/u.test(cardFile), '原卡只收 HTML 或 PNG')
  const card = fs.readFileSync(cardFile)
  requireThat(sha(card) === hash, '原卡 SHA 不符')
  const roster = json(rosterFile)
  const registry = json(path.join(root, 'episode-registry.json'))
  const manifestFile = option(args, '--manifest')
  const manifest = manifestFile ? json(manifestFile) : null
  const list = option(args, '--official-list')
  const official = list ? json(list) : { sources: await Promise.all(Object.entries(OFFICIAL).map(async ([market, url]) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
    requireThat(response.ok && response.url === url, '官方清單 HTTP／redirect 失敗')
    return { market, url, rows: await response.json() }
  })) }
  validateCard(card, cardFile, manifest)
  const calls = validateRoster(roster, ep, card, manifest, official)
  const sourceDir = path.join(root, ep, MODE)
  requireThat(!fs.existsSync(sourceDir), '入帳原件目錄已存在，先核既有收據')
  const files = { [`card${path.extname(cardFile)}`]: card, 'roster.json': encode(roster), 'registry.json': encode(registry), 'official-list.json': encode(official), ...(manifest ? { 'manifest.json': encode(manifest) } : {}) }
  const refs = Object.entries(files).map(([file, bytes]) => ({ path: `${ep}/${MODE}/${file}`, sha256: sha(bytes) }))
  const snapshot = {
    episode: ep.toUpperCase(), source: MODE, owner_ruling_id: 'R075',
    ...windows(registry, ep), card_source: refs[0].path, card_sha256: hash,
    forecast_role_policy: MODE, scoring_basis: '本人 R075 名單入帳；非舊正式出卡／事前模型驗收',
    recorded_at: new Date().toISOString(), published_at: null, published_urls: [], published_versions: [],
    publication_evidence: 'owner-ruling', excluded_from_formal_model_alpha: true,
    waived_gates: GATES.map(gate => ({ gate, waived_by: 'R075' })),
    source_refs: refs, calls, disclosure: [], assets: [],
  }
  const entry = { episode: snapshot.episode, source: MODE, owner_ruling_id: 'R075', snapshot_sha256: sha(encode(snapshot)), recorded_at: snapshot.recorded_at, calls: calls.map(c => c.call_id) }
  historyEntry(root, 'owner_ruled_cards', entry, { preview: true })
  fs.mkdirSync(sourceDir)
  for (const [file, bytes] of Object.entries(files)) fs.writeFileSync(path.join(sourceDir, file), bytes, { flag: 'wx' })
  fs.writeFileSync(out, encode(snapshot), { flag: 'wx' })
  historyEntry(root, 'owner_ruled_cards', entry)
  console.log(`FROZEN: ${snapshot.episode} ${MODE} ${calls.length} calls; waived_by=R075`)
}

export function verifyOwnerRuledCard(root, args) {
  const ep = episodeId(args[0])
  const source = option(args, '--source')
  requireThat(source == null || source === MODE, '未知 --source')
  const snapshot = json(path.join(root, ep, 'published-calls.json'))
  requireThat(snapshot.source === MODE && snapshot.owner_ruling_id === 'R075' && snapshot.episode === ep.toUpperCase(), '本人裁示模式身分不符')
  requireThat([`${ep}/${MODE}/card.html`, `${ep}/${MODE}/card.png`].includes(snapshot.card_source), 'card_source 必須綁本集封存原卡')
  const files = new Map()
  for (const ref of snapshot.source_refs ?? []) {
    requireThat(ref.path.startsWith(`${ep}/${MODE}/`) && !ref.path.split('/').includes('..'), 'source_refs 超出本集原件目錄')
    const bytes = regular(root, ref.path)
    requireThat(sha(bytes) === ref.sha256, `原件 SHA 不符 ${ref.path}`)
    requireThat(!files.has(path.basename(ref.path)), 'source_refs 重複')
    files.set(path.basename(ref.path), bytes)
  }
  const decode = name => JSON.parse(files.get(name)?.toString('utf8') ?? 'null')
  const card = files.get(path.basename(snapshot.card_source))
  requireThat(card && sha(card) === snapshot.card_sha256, '原卡 SHA 不符')
  validateCard(card, snapshot.card_source, decode('manifest.json'))
  const calls = validateRoster(decode('roster.json'), ep, card, decode('manifest.json'), decode('official-list.json'))
  requireThat(isDeepStrictEqual(snapshot.calls, calls), 'calls 與原件 roster 不符')
  const expected = windows(decode('registry.json'), ep)
  for (const [key, value] of Object.entries(expected)) requireThat(isDeepStrictEqual(snapshot[key], value), `registry 推導欄位不符 ${key}`)
  requireThat(isDeepStrictEqual(snapshot.waived_gates, GATES.map(gate => ({ gate, waived_by: 'R075' }))), 'waived_gates 必須逐條綁 R075')
  requireThat(snapshot.excluded_from_formal_model_alpha === true && snapshot.published_at === null, '不得冒稱事前模型或平台發布時間')
  requireThat(snapshot.forecast_role_policy === MODE && snapshot.publication_evidence === 'owner-ruling', '模式標記不符')
  const history = json(path.join(root, 'tools', 'biaotai-history.json'))
  const cardHistory = (history.owner_ruled_cards ?? []).filter(row => row.episode === snapshot.episode)
  requireThat(cardHistory.length === 1 && cardHistory[0].snapshot_sha256 === sha(regular(root, `${ep}/published-calls.json`)), 'history 與 canonical snapshot pin 不符')
  const settlement = path.join(root, ep, 'owner-ruled-result.json')
  if (fs.existsSync(settlement)) {
    const saved = json(settlement)
    requireThat(saved.source_snapshot_sha256 === cardHistory[0].snapshot_sha256, '開獎來源 snapshot pin 不符')
    const packetFile = path.join(root, ep, MODE, 'official-prices.json')
    requireThat(sha(fs.readFileSync(packetFile)) === saved.official_prices_sha256, '官方價格原件 SHA 不符')
    const expected = ownerRecordedResult(snapshot, json(packetFile))
    requireThat(isDeepStrictEqual(saved.result, expected), '開獎結果與官方原件不符')
    requireThat(isDeepStrictEqual(json(path.join(root, snapshot.reveal_episode.toLowerCase(), 'scoring-population.json')), expected), 'scoring-population 與開獎原件不符')
    const resultHistory = (history.owner_ruled_results ?? []).filter(row => row.episode === snapshot.episode)
    requireThat(resultHistory.length === 1 && resultHistory[0].result_sha256 === sha(fs.readFileSync(settlement)) && resultHistory[0].scoring_sha256 === sha(regular(root, `${snapshot.reveal_episode.toLowerCase()}/scoring-population.json`)), 'history 開獎 pin 不符')
  }
  console.log(`PASS: ${snapshot.episode} ${MODE} ${calls.length} calls; waived_by=R075`)
  return snapshot
}

function positive(value, label) {
  requireThat(typeof value === 'number' || typeof value === 'string', `${label} 不是數值`)
  const number = Number(String(value).replaceAll(',', '').trim())
  requireThat(Number.isFinite(number) && number > 0, `${label} 必須為有限正數`)
  return number
}
function officialPriceMaps(packet, expectedDates) {
  requireThat(Array.isArray(packet?.quotes) && packet.quotes.length > 0, '缺官方 quotes 原表')
  const markets = new Map()
  const benchmarks = new Map()
  for (const quote of packet.quotes) {
    const payload = quote.payload
    const rawDate = String(payload?.date ?? '')
    const day = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
    requireThat(/^\d{8}$/u.test(rawDate) && expectedDates.includes(day) && /^(ok)$/iu.test(payload.stat), '官方價格年份／交易日／stat 不符')
    const url = new URL(quote.url)
    const twse = quote.market === 'twse'
    requireThat(url.protocol === 'https:' && !url.username && !url.password && !url.hash &&
      (twse ? url.origin === 'https://www.twse.com.tw' && url.pathname === '/rwd/zh/afterTrading/MI_INDEX' && url.searchParams.get('type') === 'ALLBUT0999'
        : quote.market === 'tpex' && url.origin === 'https://www.tpex.org.tw' && url.pathname === '/www/zh-tw/afterTrading/dailyQuotes'), '價格只接受官方 MI_INDEX／dailyQuotes 原表')
    const requested = twse ? rawDate : `${Number(day.slice(0, 4)) - 1911}/${day.slice(5, 7)}/${day.slice(8, 10)}`
    requireThat(url.searchParams.get('date') === requested && url.searchParams.get('response') === 'json' && [...url.searchParams.keys()].every(k => ['date', 'response', ...(twse ? ['type'] : [])].includes(k)), '官方 URL 日期／參數不符')
    const key = `${quote.market}:${day}`
    requireThat(!markets.has(key) && Array.isArray(payload.tables), '官方價格 market/day 重複或缺 tables')
    const rows = new Map()
    for (const table of payload.tables) {
      const fields = table.fields ?? []
      const codeIndex = fields.indexOf(twse ? '證券代號' : '代號')
      const closeIndex = fields.indexOf(twse ? '收盤價' : '收盤')
      if (codeIndex >= 0 && closeIndex >= 0) for (const row of table.data ?? []) {
        const code = String(row[codeIndex])
        requireThat(!rows.has(code), `官方價格代號重複 ${code}`)
        rows.set(code, row[closeIndex])
      }
      if (twse && fields.includes('指數') && fields.includes('收盤指數')) {
        for (const row of table.data ?? []) if (row[fields.indexOf('指數')] === '發行量加權股價指數') {
          requireThat(!benchmarks.has(day), '官方加權價指數重複')
          benchmarks.set(day, positive(row[fields.indexOf('收盤指數')], 'TAIEX close'))
        }
      }
    }
    markets.set(key, rows)
  }
  return { markets, benchmarks }
}
function ownerRecordedResult(snapshot, packet) {
  const { start, end } = snapshot.recording_close_window
  const { markets, benchmarks } = officialPriceMaps(packet, [start, end])
  requireThat(benchmarks.has(start) && benchmarks.has(end), '缺官方同窗 TAIEX 價指數')
  const benchmarkReturn = (benchmarks.get(end) / benchmarks.get(start) - 1) * 100
  const items = snapshot.calls.map(call => {
    requireThat([1, 2, 3, 4].includes(call.quadrant), `${call.code} 開獎須明示 quadrant`)
    const from = positive(markets.get(`${call.market}:${start}`)?.get(call.code), `${call.code} start`)
    const to = positive(markets.get(`${call.market}:${end}`)?.get(call.code), `${call.code} end`)
    const raw = (to / from - 1) * 100
    const excess = raw - benchmarkReturn
    requireThat(Number.isFinite(raw) && Number.isFinite(excess), '開獎報酬非有限數')
    const verdict = call.quadrant === 2 ? (excess <= 0 ? '中' : '失準')
      : call.quadrant === 4 ? (raw < 5 ? '中' : raw <= 10 ? '平手' : '失準')
        : call.quadrant === 3 ? (excess < -2 ? '中' : excess > 2 ? '失準' : '平手')
          : (excess > 2 ? '中' : excess < -2 ? '失準' : '平手')
    return { stock: `${call.name} ${call.code}`, call_id: call.call_id, quadrant: call.quadrant, verdict, price_start: from, price_end: to, return_pct: raw, excess_pp: excess, case_status: 'closed' }
  })
  return {
    episode: snapshot.reveal_episode, call_episode: snapshot.episode,
    reveal_date: shift(snapshot.issued_at, 7), source: MODE, owner_ruling_id: 'R075',
    return_basis: 'owner-recorded-close-to-close', price_window: snapshot.recording_close_window,
    benchmark: 'TAIEX 發行量加權股價指數（價指數），同錄音口徑；非總報酬指數',
    benchmark_return_pct: benchmarkReturn, excluded_from_formal_model_alpha: true,
    note: 'R075 按錄音收盤價口徑入帳；不補造事前 forecast contract，不冒稱除權息還原總報酬或舊模型驗收。',
    items,
  }
}
function settleOwnerRuledCard(root, ep, snapshot, priceFile) {
  requireThat(priceFile, '開獎須 --official-prices 官方原表封包')
  const reveal = snapshot.reveal_episode.toLowerCase()
  const registry = json(path.join(root, 'episode-registry.json'))
  requireThat(registry.episodes?.[reveal]?.air_date === shift(snapshot.issued_at, 7), '等正常 registry rollover 後才可開獎')
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date())
  requireThat(today >= snapshot.recording_close_window.end, '開獎窗未結束')
  const raw = fs.readFileSync(priceFile)
  const result = ownerRecordedResult(snapshot, JSON.parse(raw))
  const packet = path.join(root, ep, MODE, 'official-prices.json')
  const receipt = path.join(root, ep, 'owner-ruled-result.json')
  const scoring = path.join(root, reveal, 'scoring-population.json')
  requireThat([packet, receipt, scoring].every(file => !fs.existsSync(file)), '開獎結果或 scoring-population 已存在，不覆寫')
  requireThat(fs.statSync(path.join(root, reveal)).isDirectory(), '缺 reveal episode 目錄')
  const saved = { source_snapshot_sha256: sha(fs.readFileSync(path.join(root, ep, 'published-calls.json'))), official_prices_sha256: sha(raw), recorded_at: new Date().toISOString(), result }
  const entry = { episode: snapshot.episode, reveal_episode: snapshot.reveal_episode, source: MODE, owner_ruling_id: 'R075', result_sha256: sha(encode(saved)), scoring_sha256: sha(encode(result)) }
  historyEntry(root, 'owner_ruled_results', entry, { preview: true })
  fs.writeFileSync(packet, raw, { flag: 'wx' })
  fs.writeFileSync(receipt, encode(saved), { flag: 'wx' })
  fs.writeFileSync(scoring, encode(result), { flag: 'wx' })
  historyEntry(root, 'owner_ruled_results', entry)
  console.log(`SETTLED: ${snapshot.episode} → ${snapshot.reveal_episode}; ${result.items.length} calls; owner-recorded-close-to-close`)
}
