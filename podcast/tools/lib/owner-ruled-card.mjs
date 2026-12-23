import { assertPublicationNotBeforeData, assertUniquePublicationShortcode, igShortcode, publicationDigest, verifyPublicationEvidence } from './instagram-publication.mjs'
// R075 的 Claude app 原卡入帳；不宣稱舊 scanner／事前契約曾通過。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { checkStoredRevealScan } from '../collect-reveal-scan.mjs'
import { loadQuadrantContractProfiles, UNIFIED_RULER_FROM_EPISODE } from './quadrant-contract-profiles.mjs'
import { IMPLEMENTED_STEPS } from './evaluation-plan.mjs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { parse } from 'parse5'
import { extractForecastRoleStockCodes } from './forecast-role-stock-codes.mjs'
import { confirmedDualMarketClosure, WINDOW_CALENDAR_VERSION } from './market-closure.mjs'
import { hasFridayCopy } from './friday-copy-amendment.mjs'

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
// JP-59 前的 R075 快照無版本欄。保留當時四筆休市資料，不能以新年表倒改已釘住的窗口。
const originalClosures = new Set(['2026-09-25', '2026-09-28', '2026-10-09', '2026-10-23'])
const originalClosure = day => originalClosures.has(day) ? confirmedDualMarketClosure(day) : null

function previousSession(day, closureFor) {
  let date = day
  while (true) {
    const closure = closureFor(date)
    if (closure) { date = closure.last_complete_session; continue }
    if (![0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) return date
    date = shift(date, -1)
  }
}
function nextSession(day, closureFor) {
  let date = day
  while (closureFor(date) || [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) date = shift(date, 1)
  return date
}
function windows(registry, ep, ruling, closureFor = confirmedDualMarketClosure) {
  const previous = day => previousSession(day, closureFor)
  const entry = registry.episodes?.[ep]
  requireThat(entry?.episode === Number(ep.slice(2)) && entry.slot_type === 'fri' && entry.status !== 'cancelled', 'registry 缺同集 friday 身分')
  const air = shift(entry.air_date, 0)
  requireThat(new Date(`${air}T00:00:00Z`).getUTCDay() === 5, 'registry friday 日期不是星期五')
  const nextAir = shift(air, 7)
  const nextEp = `ep${entry.episode + 2}`
  const next = registry.episodes?.[nextEp]
  requireThat(!next || (next.air_date === nextAir && next.slot_type === 'fri'), 'registry 下一週 friday 不連續')
  if (ruling) requireThat(ruling.ruling_id === 'R075' && ruling.episode === ep.toUpperCase() && ruling.reveal_episode === nextEp.toUpperCase()
    && Number.isInteger(ruling.cutoff_offset_days) && ruling.cutoff_offset_days >= -6 && ruling.cutoff_offset_days <= 0
    && typeof ruling.source === 'string' && ruling.source.trim(), 'recording-window ruling 與 registry 身分／截止 offset 不符')
  return {
    issued_at: air,
    selection_week_end: previous(air),
    window: { start: nextSession(shift(air, 3), closureFor), end: previous(nextAir), source: 'episode-registry/market-closure' },
    recording_close_window: ruling
      ? { start: previous(air), end: previous(shift(nextAir, ruling.cutoff_offset_days)), source: `${ruling.ruling_id} recording cutoff / registry` }
      : { start: previous(air), end: previous(nextAir), source: 'registry complete-session close-to-close' },
    reveal_episode: nextEp.toUpperCase(),
  }
}
function attribute(node, name) { return node.attrs?.find(a => a.name === name)?.value }
function descendants(node, predicate) {
  return (node.childNodes ?? []).flatMap(child => [...(predicate(child) ? [child] : []), ...descendants(child, predicate)])
}
function validateForecastCard(card, roster) {
  const doc = parse(card.toString('utf8'))
  const roles = descendants(doc, n => ['quadrants', 'ranking'].includes(attribute(n, 'data-role')))
  requireThat(roles.length > 0, '卡面缺 forecast role')
  const allowed = new Set(roster.calls.map(row => row.code))
  // Keep adjacent inline spans joined; block boundaries must not invent tickers.
  function visible(n) {
    if (['script', 'style', 'template'].includes(n.tagName)) return ''
    const body = n.nodeName === '#text' ? n.value : (n.childNodes ?? []).map(visible).join('')
    return ['section', 'article', 'div', 'p', 'tr', 'td', 'h2', 'h3', 'br'].includes(n.tagName) ? ` ${body} ` : body
  }
  const text = roles.map(visible).join(' ')
  const extra = extractForecastRoleStockCodes(text).filter(code => !allowed.has(code))
  requireThat(extra.length === 0, `forecast role 額外代號 ${extra.join(',')}`)
  const nodes = roles.flatMap(role => descendants(role, n => (attribute(n, 'class') ?? '').split(/\s+/u).some(c => ['q-stock', 'q-peer'].includes(c))))
  requireThat(!nodes.some(n => (attribute(n, 'class') ?? '').split(/\s+/u).includes('q-peer')), 'q-peer 未在本模式宣告 comparison，不得略過 parity')
  const stocks = nodes.filter(n => (attribute(n, 'class') ?? '').split(/\s+/u).includes('q-stock'))
  const actual = stocks.map(n => {
    let parent = n.parentNode
    while (parent && attribute(parent, 'data-quadrant') == null) parent = parent.parentNode
    return { code: attribute(n, 'data-stock-code'), quadrant: Number(attribute(parent ?? {}, 'data-quadrant')) }
  })
  requireThat(isDeepStrictEqual(actual, roster.calls.map(({ code, quadrant }) => ({ code, quadrant }))), 'q-stock 代號／象限／順序須 exact 等於 roster')
  return text
}
function officialCompanies(payload) {
  requireThat(Array.isArray(payload.sources) && payload.sources.length === 2, '官方清單必須同時具 TWSE／TPEx 原表')
  const companies = new Map()
  const markets = new Set()
  for (const source of payload.sources) {
    requireThat(OFFICIAL[source.market] === source.url && !markets.has(source.market), '官方清單來源不是唯一的官方 URL')
    markets.add(source.market)
    requireThat(typeof source.fetch_receipt_base64 === 'string' && /^[0-9a-f]{64}$/u.test(source.fetch_receipt_sha256 ?? ''), '官方清單須具已存檔且附 SHA 的 fetch 收據，不能用本機 rows')
    const raw = Buffer.from(source.fetch_receipt_base64, 'base64')
    requireThat(sha(raw) === source.fetch_receipt_sha256, '官方 fetch 收據 SHA 不符')
    const receipt = JSON.parse(raw)
    requireThat(receipt.status === 200 && receipt.final_url === source.url && typeof receipt.body_base64 === 'string' && (receipt.redirect_chain ?? []).length === 0, '官方 fetch 收據 HTTP／URL／原始 body 不符')
    const rows = JSON.parse(Buffer.from(receipt.body_base64, 'base64'))
    requireThat(Array.isArray(rows) && rows.length > 0, '官方清單原表不得為空')
    for (const row of rows) {
      const code = String(source.market === 'twse' ? row['公司代號'] : row.SecuritiesCompanyCode)
      if (!/^\d{4}$/u.test(code)) continue
      requireThat(!companies.has(code), `官方清單代號重複 ${code}`)
      companies.set(code, { market: source.market, official_name: row['公司簡稱'] ?? row.CompanyName })
    }
  }
  return companies
}
function validateRoster(roster, ep, card, manifest, official, attestation) {
  requireThat(roster.episode === ep.toUpperCase() && Array.isArray(roster.calls) && roster.calls.length > 0, 'roster 缺同集非空 calls')
  const companies = officialCompanies(official)
  const seen = new Set()
  const text = validateForecastCard(attestation ? Buffer.from(attestation.forecast_role_html) : card, roster)
  if (manifest) requireThat(manifest.episode === roster.episode && manifest.card_sha256 === sha(card) && Array.isArray(manifest.calls), 'manifest 必須綁同集原卡 SHA 與 calls')
  return roster.calls.map((row, i) => {
    requireThat(/^\d{4}$/u.test(row.code ?? '') && typeof row.name === 'string' && row.name.trim() && row.order === i + 1 && !seen.has(row.code), 'roster 代號／名稱／排序非法或重複')
    seen.add(row.code)
    requireThat(companies.has(row.code), `官方清單不存在代號 ${row.code}`)
    requireThat(text.includes(row.code) && text.includes(row.name), `原卡卡面文字缺 ${row.code} ${row.name}`)
    requireThat(row.quadrant == null || [1, 2, 3, 4].includes(row.quadrant), 'roster quadrant 非法')
    return { call_id: `${ep.toUpperCase()}-${row.code}`, code: row.code, name: row.name, order: row.order, card_role: 'quadrants', quadrant: row.quadrant ?? null, scored: true, price_at_issue: null, ...companies.get(row.code) }
  })
}
function validateCard(card, file, manifest, attestation, ep) {
  requireThat(card.length > 0, '原卡不得為空')
  if (file.endsWith('.png')) {
    requireThat(card.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')), '原卡不是 PNG')
    requireThat(manifest, 'PNG 必須帶已綁 SHA 的文字 manifest')
    requireThat(attestation?.episode === ep.toUpperCase() && attestation.card_sha256 === sha(card)
      && typeof attestation.reviewer === 'string' && attestation.reviewer.trim()
      && Number.isFinite(Date.parse(attestation.reviewed_at)) && Date.parse(attestation.reviewed_at) <= Date.now()
      && attestation.statement === 'I inspected the PNG and transcribed every forecast-role stock code and name'
      && typeof attestation.forecast_role_html === 'string' && attestation.forecast_role_html.includes('data-role="quadrants"'), 'PNG 須獨立 reviewer attestation 綁原卡 SHA／逐檔轉錄／實際審閱時間')
  }
}
// Prospective selection shares the renderer authority; settlement reads frozen bytes.
function buildContracts(roster, scan, profiles, dates, frozenAt) {
  requireThat(scan?.episode === roster.episode, 'scan-roster episode 不符')
  const selected = profiles.quadrants.flatMap(({ quadrant, scan_key: key, contract_profile: profile }) => {
    if (quadrant === 1 && !Object.hasOwn(scan, key)) return []
    requireThat(Array.isArray(scan[key]), `scan-roster 缺 ${key}`)
    return scan[key].map(row => ({ code: String(row.stock_id), name: row.name, quadrant, profile, status: row.status }))
  })
  requireThat(isDeepStrictEqual(selected.map(({ code, name, quadrant }) => ({ code, name, quadrant })), roster.calls.map(({ code, name, quadrant }) => ({ code, name, quadrant }))), 'scan-roster 與原卡 roster 象限／順序不符')
  requireThat(!selected.some(row => /衰退/u.test(row.status ?? '')), '衰退 qualifier 須獨立契約，不得凍結成純方向 profile')
  requireThat(Number.isFinite(Date.parse(frozenAt)) && Date.parse(frozenAt) < Date.parse(`${dates.window.start}T09:00:00+08:00`), '契約須於觀察窗首交易日開盤前凍結')
  const ids = [...new Set(selected.map(row => row.profile))]
  for (const id of ids) requireThat(profiles.profile_snapshots?.[id], `既有 profile 缺 ${id}`)
  return {
    schema_version: 'forecast-contracts-v2', episode: roster.episode, parent_population: 'published-calls.json',
    window: { start: dates.window.start, end: dates.window.end },
    benchmark: profiles.benchmark ?? 'profile_specific: Q2-Q3 excess return vs TAIEX total return; Q4 individual adjusted total return',
    evaluation_order: [...IMPLEMENTED_STEPS], large_hit_rule: profiles.large_hit_rule, profile_source: profiles.profile_source,
    profile_snapshots: Object.fromEntries(ids.map(id => [id, profiles.profile_snapshots[id]])),
    contracts: selected.map(row => ({ call_id: `${roster.episode}-${row.code}`, contract_profile: row.profile })),
    post_result_adjudication: null, reveal_episode: dates.reveal_episode, frozen_at: frozenAt,
  }
}
function checkProspective(snapshot, contracts, frozen) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-contract-check-'))
  try {
    const ep = snapshot.episode.toLowerCase()
    fs.mkdirSync(path.join(temp, ep))
    fs.mkdirSync(path.join(temp, 'tools'))
    fs.copyFileSync(path.resolve(import.meta.dirname, '../check-forecast-contracts.mjs'), path.join(temp, 'tools/check-forecast-contracts.mjs'))
    fs.symlinkSync(import.meta.dirname, path.join(temp, 'tools/lib'))
    for (const [file, value] of Object.entries({ 'published-calls.json': snapshot, 'forecast-contracts.json': contracts, 'frozen-calls.json': frozen })) fs.writeFileSync(path.join(temp, ep, file), encode(value))
    const checked = spawnSync(process.execPath, [path.join(temp, 'tools/check-forecast-contracts.mjs'), ep], { encoding: 'utf8' })
    requireThat(checked.status === 0, `forecast contracts gate: ${checked.stderr || checked.error?.message}`)
  } finally { fs.rmSync(temp, { recursive: true }) }
}
function checkRecordedPopulation(root, snapshot, result) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-scoring-check-'))
  try {
    const ep = snapshot.episode.toLowerCase()
    const reveal = snapshot.reveal_episode.toLowerCase()
    fs.mkdirSync(path.join(temp, ep, MODE), { recursive: true })
    fs.mkdirSync(path.join(temp, reveal))
    fs.mkdirSync(path.join(temp, 'tools'))
    fs.copyFileSync(path.resolve(import.meta.dirname, '../check-scoring-population.mjs'), path.join(temp, 'tools/check-scoring-population.mjs'))
    fs.symlinkSync(import.meta.dirname, path.join(temp, 'tools/lib'))
    const evidence = snapshot.card_source.endsWith('.png') ? `${ep}/${MODE}/card-evidence.html` : snapshot.card_source
    fs.writeFileSync(path.join(temp, evidence), regular(root, evidence))
    fs.writeFileSync(path.join(temp, ep, 'published-calls.json'), encode(snapshot))
    const target = path.join(temp, reveal, 'scoring-population.json')
    fs.writeFileSync(target, encode(result))
    const checked = spawnSync(process.execPath, [path.join(temp, 'tools/check-scoring-population.mjs'), target], { encoding: 'utf8' })
    requireThat(checked.status === 0, `scoring population gate: ${checked.stderr || checked.error?.message}`)
  } finally { fs.rmSync(temp, { recursive: true }) }
}
const RETRO_EPISODES = new Set(['EP70', 'EP72', 'EP74', 'EP76', 'EP78', 'EP80'])
const RETRO_REVIEWERS = new Set(['reviewer-a'])

function requireNoRetroCopy(root, ep) {
  requireThat(!hasFridayCopy(root, ep), 'retro 補帳不支援已有 Friday copy 修訂鏈的集數，請主控另案')
}

function checkRetroOperator(reviewer) {
  let username
  try {
    username = os.userInfo().username.normalize('NFKC').trim().toLowerCase()
  } catch {
    // Some containers have no passwd entry for the effective uid.
  }
  requireThat(username, '補帳無法取得作業系統帳號，不能確認獨立審閱者')
  requireThat(username !== reviewer, '卡②須獨立審閱者，不得自行簽核')
}

function validateReviewTime(value, airDate, label) {
  requireThat(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value.slice(0, 10)).toISOString().slice(0, 10) === value.slice(0, 10),
    `${label}時間須為含時區的 ISO 日期時間`)
  const reviewed = Date.parse(value)
  requireThat(reviewed >= Date.parse(`${airDate}T00:00:00+08:00`), `${label}缺開獎集 air_date 或時間早於開獎集 air_date`)
  requireThat(reviewed <= Date.now(), `${label}時間不得晚於現在`)
}

const ALIAS_WINDOW_SECONDS = 10
const RECORDED_VERDICTS = ['中', '失準', '平手']
const RECORDED_VERDICTS_EP84 = ['大中', '中', '失準', '平手']
const isUnifiedRulerEpisode = episode => Number(String(episode).slice(2)) >= UNIFIED_RULER_FROM_EPISODE
const allowedRecordedVerdicts = episode => isUnifiedRulerEpisode(episode) ? RECORDED_VERDICTS_EP84 : RECORDED_VERDICTS
const hasText = value => typeof value === 'string' && value.trim().length > 0

function validateRetroReview(doc, packet, airDate, label, statement) {
  requireThat(doc?.episode === packet.episode && doc.reveal_episode === packet.reveal_episode, `${label}集數不符`)
  requireThat(RETRO_REVIEWERS.has(doc.reviewer), `${label}須使用已登錄的獨立審閱者代號`)
  validateReviewTime(doc.reviewed_at, airDate, `${label}審閱`)
  requireThat(doc.statement === statement, `${label}須使用固定的獨立審閱聲明`)
}

function transcriptLines(text) {
  const lines = []
  for (const line of text.split(/\r?\n/u)) {
    const match = /^\s*(\[(\d{2}):([0-5]\d)\])\s*(.*)$/u.exec(line)
    if (match) lines.push({ at: match[1], seconds: Number(match[2]) * 60 + Number(match[3]), text: match[4] })
  }
  return lines
}

// Compare signed percentages only. A spoken 成 is ten percentage points.
function evidenceMatches(lines, evidence, item) {
  if (!hasText(evidence) || evidence !== evidence.trim()) return false
  const digits = '零一二三四五六七八九'
  const spoken = /^[漲跌]了?\s*([一二兩三四五六七八九])成([一二三四五六七八九]?)$/u.exec(evidence)
  const numeric = /^(?:[漲跌]了?|[+＋−-])\s*(\d+(?:\.\d+)?)\s*[%％]$/u.exec(evidence)
  if (!spoken && !numeric) {
    const role = evidence.normalize('NFKC')
    return evidence === item.role && /\p{Script=Han}{2}/u.test(role) && !/[\p{N}零一二兩三四五六七八九十百千萬成趴%]/u.test(role)
  }
  const card = typeof item.return_pct === 'string' && /^([+−-]?\d+(?:\.\d+)?)%$/u.exec(item.return_pct)
  const expected = card ? Number(card[1].replace('−', '-')) : item.return_pct
  const magnitude = spoken ? digits.indexOf(spoken[1].replace('兩', '二')) * 10 + digits.indexOf(spoken[2]) : Number(numeric[1])
  const signed = /[跌−-]/u.test(evidence[0]) ? -magnitude : magnitude
  if (!Number.isFinite(expected) || signed !== expected) return false
  // Do not accept a prefix such as 漲兩成 from 漲兩成四.
  const token = new RegExp(evidence.replace(/[+.]/gu, '\\$&') + '(?!\\s*[零一二兩三四五六七八九十0-9０-９半點多.．])', 'u')
  return lines.some(line => token.test(line.text))
}

function validateAliases(bytes, packet, airDate, transcript, cardItems) {
  const aliases = JSON.parse(bytes)
  validateRetroReview(aliases, packet, airDate, '聽寫錯字對照',
    'I independently checked each transcript alias against the recording transcript and reveal card')
  requireThat(aliases.transcript_sha256 === packet.recording.sha256, '對照逐字稿 SHA 不符')
  requireThat(Array.isArray(aliases.items) && aliases.items.length, '聽寫錯字對照缺列')
  const lines = transcriptLines(transcript)
  const matched = new Map()
  for (const { code, name, at, heard, evidence, reviewer } of aliases.items) {
    requireThat(reviewer === aliases.reviewer, '聽寫錯字對照缺逐檔簽名')
    const item = cardItems.find(row => row.code === code)
    requireThat(item && item.name === name && hasText(name), '對照代號／姓名與卡②不符')
    requireThat(!matched.has(code), '對照代號重複')
    const anchors = lines.filter(line => line.at === at)
    requireThat(anchors.length === 1, '對照時間點須唯一存在於逐字稿')
    const [anchor] = anchors
    requireThat(hasText(heard) && heard === heard.trim() && anchor.text.includes(heard)
      && heard.match(/[\p{L}\p{N}]/gu)?.length >= 2, 'heard 必須出現在指定行且至少有兩個文字字元')
    const window = lines.filter(line => Math.abs(line.seconds - anchor.seconds) <= ALIAS_WINDOW_SECONDS)
    requireThat(hasText(evidence) && window.some(line => line.text.includes(evidence)), '佐證不在時間窗內')
    requireThat(evidenceMatches(window, evidence, item), '佐證與卡②數字或角色不符')
    const key = heard.normalize('NFKC')
    const text = anchor.text.normalize('NFKC')
    const start = text.indexOf(key)
    const end = start + key.length
    requireThat(start >= 0 && start === text.lastIndexOf(key), 'heard 必須能定位到行內唯一一處')
    const span = { heard, key, seconds: anchor.seconds, text, start, end }
    for (const other of cardItems) {
      if (other.code !== code) requireThat(!overlapsHeard(span, other.name.normalize('NFKC')), 'heard 與別檔正名重疊')
    }
    for (const prior of matched.values()) {
      if (Math.abs(prior.seconds - anchor.seconds) > 2 * ALIAS_WINDOW_SECONDS) continue
      requireThat(!overlapsHeard(span, prior.key) && !overlapsHeard(prior, key), '同窗同一聽寫字不得對應兩檔')
    }
    matched.set(code, span)
  }
  return matched
}

function overlapsHeard({ text, start, end }, key) {
  for (let i = text.indexOf(key); i >= 0; i = text.indexOf(key, i + 1)) {
    if (i < end && i + key.length > start) return true
  }
  return false
}

// One span per quote, shared only by the rows signed for that group.
// The reviewer owns the meaning and declares the count, including across lines.
function validateQuotes({ items, quotes, reviewer }, body, aliases) {
  requireThat(Array.isArray(quotes) && quotes.length, '內文缺引句')
  const spans = []
  for (const [index, { text, count }] of quotes.entries()) {
    const start = hasText(text) ? body.indexOf(text) : -1
    requireThat(start >= 0 && start === body.lastIndexOf(text), '內文引句須逐字對到唯一位置')
    const end = start + Buffer.byteLength(text)
    requireThat(spans.every(([a, b]) => end <= a || start >= b), '內文引句位置重疊')
    spans.push([start, end])
    const named = []
    for (const row of items) {
      const alias = aliases?.get(row.code)
      const label = [row.name, alias?.heard].find(word => word && text.includes(word))
      requireThat(Boolean(label) === (row.quote_index === index), '內文引句名稱與簽名列不符')
      if (!label) continue
      if (label !== row.name) alias.quoted = true
      const pos = text.indexOf(label)
      requireThat(named.every(([a, b]) => pos + label.length <= a || pos >= b), '內文名稱位置重疊')
      named.push([pos, pos + label.length])
    }
    requireThat(named.length && named.length === count, '內文引句檔數不符')
  }
  requireThat(items.every(row => row.reviewer === reviewer && Number.isInteger(row.quote_index)
    && row.quote_index >= 0 && row.quote_index < quotes.length), '內文逐檔簽名或引句索引不符')
}

function validatePublished(bytes, body, packet, airDate, calls, aliases) {
  const doc = JSON.parse(bytes)
  validateRetroReview(doc, packet, airDate, '已發布內文',
    'I independently inspected the published text and transcribed every reveal verdict')
  requireThat(hasText(doc.platform) && hasText(doc.publication_id), '內文缺平台或發布識別碼')
  validateReviewTime(doc.published_at, airDate, '內文發布')
  requireThat(Date.parse(doc.reviewed_at) >= Date.parse(doc.published_at), '內文審閱時間早於發布時間')
  requireThat(hasText(doc.body?.file) && body && hasText(body.toString('utf8')) && sha(body) === doc.body.sha256,
    '已發布內文原件或 SHA 不符')
  requireThat(Array.isArray(doc.items) && isDeepStrictEqual(doc.items.map(row => row.code), calls.map(row => row.code)),
    '內文判定名單／排序必須 exact 等於 roster')
  const allowed = allowedRecordedVerdicts(packet.episode)
  const publishedVerdictError = isUnifiedRulerEpisode(packet.episode)
    ? '已發布內文判定只認四詞（大中、中、失準、平手）'
    : '已發布內文判定只認三詞（中、失準、平手）'
  for (const [i, { code, name, verdict }] of doc.items.entries()) {
    requireThat(name === calls[i].name, `內文轉錄姓名不符 ${code}`)
    requireThat(allowed.includes(verdict), publishedVerdictError)
  }
  validateQuotes(doc, body, aliases)
  return doc.items.map(({ code, verdict }) => ({ code, verdict }))
}

function validateRetroReveal({ ruling, attestation, registry, aliases, published, body }, packet, roster, recording, revealCard) {
  // 裁示出處：tools/handoff/HA-inbox.md 第 1228 行（2026-12-18 13:2x，A／B／G 三項補帳）。
  requireThat(RETRO_EPISODES.has(packet.episode) && ruling?.ruling_id === 'OWNER-20261218-ABG'
    && ruling.episode === packet.episode && typeof ruling.reason === 'string' && ruling.reason.trim(), 'retro-ruling 裁示／集數／原因不符')
  requireThat(revealCard.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')), '補帳卡②必須是 PNG')
  const airDate = registry.episodes?.[packet.reveal_episode.toLowerCase()]?.air_date
  validateRetroReview(attestation, packet, airDate, '卡②轉錄',
    'I independently inspected the PNG and transcribed every reveal code, name and verdict')
  requireThat(attestation.reveal_card_sha256 === sha(revealCard), '卡②轉錄 SHA 不符')
  requireThat(Array.isArray(attestation.items) && isDeepStrictEqual(attestation.items.map(row => row.code), roster.calls.map(row => row.code)),
    '卡②轉錄名單／排序必須 exact 等於 roster')
  for (const [i, call] of roster.calls.entries()) {
    requireThat(attestation.items[i].name === call.name && hasText(call.name), `卡②轉錄姓名不符 ${call.code}`)
  }
  const transcript = recording.toString('utf8')
  const matched = aliases && validateAliases(aliases, packet, airDate, transcript, attestation.items)
  const items = published ? validatePublished(published, body, packet, airDate, roster.calls, matched) : packet.items
  const inferred = []
  const namesNotInRecording = []
  const allowed = allowedRecordedVerdicts(packet.episode)
  const retroVerdictError = isUnifiedRulerEpisode(packet.episode)
    ? 'recorded 結算只認四詞（大中、中、失準、平手）'
    : 'recorded 結算目前只認三詞（中、失準、平手），不接受大中或其他判定'
  for (const [i, item] of attestation.items.entries()) {
    const call = roster.calls[i]
    const blank = item.verdict == null || item.verdict === ''
    requireThat(((published && blank) || allowed.includes(item.verdict)) && allowed.includes(items[i].verdict),
      retroVerdictError)
    if (!published) requireThat(item.verdict === items[i].verdict, `卡②轉錄與 recorded 判定不符 ${call.code}`)
    else if (!blank) requireThat(item.verdict === items[i].verdict, `卡②轉錄與已發布內文判定不符 ${call.code} ${call.name}`)
    const alias = matched?.get(call.code)
    const missing = !transcript.includes(call.name)
    requireThat(!missing || alias || published, `錄音缺 ${call.name}`)
    if (alias && (missing || alias.quoted)) inferred.push(call.code)
    else if (missing && published) namesNotInRecording.push(call.code)
  }
  const receipt = {}
  if (aliases) receipt.transcript_aliases = { source: '依聽寫錯字對照推定', codes: inferred, window_seconds: ALIAS_WINDOW_SECONDS, sha256: sha(aliases) }
  if (published) receipt.published_verdicts = { source: '已發布內文（推定）', body_sha256: sha(body), sha256: sha(published), names_not_in_recording: namesNotInRecording }
  return { marker: { ruling_id: ruling.ruling_id, attested_by: attestation.reviewer }, items, receipt }
}

function recordedEvidence(packet, roster, ep, recording, revealCard, retro) {
  requireThat(packet?.episode === ep.toUpperCase() && packet.reveal_episode === `EP${Number(ep.slice(2)) + 2}` && typeof packet.section === 'string' && packet.section.trim(), 'recorded verdicts 缺錄音段落／同集身分')
  requireThat(sha(recording) === packet.recording.sha256 && sha(revealCard) === packet.reveal_card.sha256, '錄音／卡②原件 SHA 不符')
  requireThat(isDeepStrictEqual(packet.items?.map(row => row.code), roster.calls.map(row => row.code)), 'recorded verdicts 名單／排序必須 exact 等於 roster')
  const { marker, items, receipt } = retro ? validateRetroReveal(retro, packet, roster, recording, revealCard)
    : { marker: null, items: packet.items }
  if (!retro) validateRecordedHtml(packet, roster, recording, revealCard)
  return {
    marker,
    recorded: { episode: packet.episode, reveal_episode: packet.reveal_episode, section: packet.section,
      items, ...receipt, recording: { sha256: sha(recording) }, reveal_card: { sha256: sha(revealCard) } },
  }
}
function validateRecordedHtml(packet, roster, recording, revealCard) {
  const doc = parse(revealCard.toString('utf8'))
  const roles = descendants(doc, n => attribute(n, 'data-role') === 'reveal')
  const rows = roles.flatMap(role => descendants(role, n => n.tagName === 'tr'))
  const allowed = allowedRecordedVerdicts(packet.episode)
  for (const item of packet.items) {
    requireThat(allowed.includes(item.verdict), 'recorded verdict 非公開四詞')
    const call = roster.calls.find(row => row.code === item.code)
    const matches = rows.filter(row => {
      const identity = row.childNodes?.find(n => n.tagName === 'td')
      const codes = nodeText(identity ?? {}).match(/(?<!\d)\d{4,}(?!\d)/gu) ?? []
      return codes.length === 1 && codes[0] === item.code
    })
    requireThat(matches.length === 1, `卡②須唯一點名 ${item.code}`)
    const cells = descendants(matches[0], n => (attribute(n, 'class') ?? '').split(/\s+/u).includes('verdict'))
    requireThat(cells.length === 1 && nodeText(cells[0]).trim() === item.verdict && nodeText(matches[0]).includes(call.name), `卡②判定／姓名不符 ${item.code}`)
    requireThat(recording.toString('utf8').includes(call.name), `錄音缺 ${call.name}`)
  }
}
function nodeText(n) { return n.nodeName === '#text' ? n.value : (n.childNodes ?? []).map(nodeText).join('') }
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

// A durable intent is sealed with one directory rename before publishing anything.
// Existing identical bytes are accepted on recovery; foreign bytes are never replaced.
function requestFingerprint(args) {
  return sha(encode(args.map(value => fs.existsSync(value) && fs.statSync(value).isFile()
    ? { argument: value, sha256: sha(fs.readFileSync(value)) } : value)))
}
function installFile(root, relative, bytes) {
  requireThat(!path.isAbsolute(relative) && !relative.split('/').includes('..'), 'transaction 路徑非法')
  const file = path.join(root, relative)
  if (fs.existsSync(file)) {
    requireThat(regular(root, relative).equals(Buffer.from(bytes)), `transaction 既有檔不同，不覆寫 ${relative}`)
    return
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  try {
    fs.writeFileSync(temp, bytes, { flag: 'wx' })
    fs.renameSync(temp, file)
  } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp) }
}
function finishTransaction(root, directory, fingerprint) {
  const plan = json(path.join(directory, 'plan.json'))
  requireThat(plan.request_sha256 === fingerprint, '重跑輸入與已封存 transaction 不同')
  historyEntry(root, plan.history_key, plan.history_entry, { preview: true })
  if (plan.source_dir) {
    const staged = path.join(directory, 'sources')
    const target = path.join(root, plan.source_dir)
    if (!fs.existsSync(target)) fs.renameSync(staged, target)
    for (const [file, b64] of Object.entries(plan.source_files)) requireThat(regular(root, `${plan.source_dir}/${file}`).equals(Buffer.from(b64, 'base64')), 'transaction 原件 bytes 不符')
  }
  for (const [file, b64] of Object.entries(plan.writes)) installFile(root, file, Buffer.from(b64, 'base64'))
  historyEntry(root, plan.history_key, plan.history_entry)
}
function commitTransaction(root, ep, kind, args, { sourceFiles, writes, historyKey, historyEntry: entry }) {
  const directory = path.join(root, ep, `.owner-ruled-${kind}`)
  const fingerprint = requestFingerprint(args)
  if (!fs.existsSync(directory)) {
    const stage = fs.mkdtempSync(path.join(root, ep, `.owner-ruled-${kind}-tmp-`))
    try {
      const sourceDir = sourceFiles ? `${ep}/${MODE}` : null
      const base64Files = Object.fromEntries(Object.entries(sourceFiles ?? {}).map(([file, bytes]) => [file, Buffer.from(bytes).toString('base64')]))
      const plan = { request_sha256: fingerprint, source_dir: sourceDir, source_files: base64Files,
        writes: Object.fromEntries(Object.entries(writes).map(([file, bytes]) => [file, Buffer.from(bytes).toString('base64')])), history_key: historyKey, history_entry: entry }
      if (sourceFiles) {
        fs.mkdirSync(path.join(stage, 'sources'))
        for (const [file, bytes] of Object.entries(sourceFiles)) fs.writeFileSync(path.join(stage, 'sources', file), bytes)
      }
      fs.writeFileSync(path.join(stage, 'plan.json'), encode(plan), { flag: 'wx' })
      fs.renameSync(stage, directory)
    } finally { if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true }) }
  }
  finishTransaction(root, directory, fingerprint)
}
function resumeTransaction(root, ep, kind, args) {
  const directory = path.join(root, ep, `.owner-ruled-${kind}`)
  if (!fs.existsSync(directory)) return false
  // A pending settlement can write before normal verification runs.
  if (kind === 'settle' && Object.hasOwn(json(path.join(root, ep, 'published-calls.json')), 'retro')) requireNoRetroCopy(root, ep)
  finishTransaction(root, directory, requestFingerprint(args))
  return true
}

export async function freezeOwnerRuledCard(root, args) {
  const ep = episodeId(args[0])
  requireThat(option(args, '--source') === MODE, '未知 --source')
  requireThat(!args.includes('--force'), '本人裁示模式為 append-only，不接受 --force')
  const retroFile = option(args, '--retro-ruling')
  const revealFile = option(args, '--reveal-attestation')
  const aliasFile = option(args, '--transcript-aliases')
  const publishedFile = option(args, '--published-verdicts')
  requireThat(!args.some(arg => /^--(?:transcript-aliases|published-verdicts)=/u.test(arg)), 'retro 補充參數須另給檔名')
  if (aliasFile || publishedFile) requireThat(retroFile && revealFile && RETRO_EPISODES.has(ep.toUpperCase()), '補充原件只限 retro 補帳')
  let attestationBytes, revealAttestation
  let aliases, published, body
  if (retroFile || revealFile) {
    requireThat(retroFile && revealFile, '補帳須同時提供 --retro-ruling 與 --reveal-attestation')
    requireThat(!args.includes('--settle') && option(args, '--verdict-source') === 'recorded', '補帳只限 recorded 入帳')
    requireThat(option(args, '--official-list'), '補帳須 --official-list 離線封包')
    requireNoRetroCopy(root, ep)
    // Completed retro freezes are create-only. Keep interrupted transaction recovery.
    const history = path.join(root, 'tools/biaotai-history.json')
    requireThat(!fs.existsSync(history) || !json(history).owner_ruled_cards?.some(row => row.episode === ep.toUpperCase()),
      '補帳 history 已存在，不得重跑')
    // Compare only in memory, including on recovery. Never persist an account identifier.
    attestationBytes = fs.readFileSync(revealFile)
    revealAttestation = JSON.parse(attestationBytes)
    checkRetroOperator(revealAttestation?.reviewer)
    if (aliasFile) {
      aliases = fs.readFileSync(aliasFile)
      checkRetroOperator(JSON.parse(aliases)?.reviewer)
    }
    if (publishedFile) {
      published = fs.readFileSync(publishedFile)
      const doc = JSON.parse(published)
      checkRetroOperator(doc?.reviewer)
      body = regular(path.dirname(publishedFile), doc?.body?.file)
    }
  }
  if (args.includes('--settle')) {
    if (resumeTransaction(root, ep, 'settle', args)) { verifyOwnerRuledCard(root, [ep, '--source', MODE]); return }
    const snapshot = verifyOwnerRuledCard(root, [ep, '--source', MODE])
    settleOwnerRuledCard(root, ep, snapshot, option(args, '--official-prices'), args)
    return
  }
  requireThat(option(args, '--owner-ruling') === 'R075', '本模式須明示 --owner-ruling R075')
  if (resumeTransaction(root, ep, 'freeze', args)) { verifyOwnerRuledCard(root, [ep, '--source', MODE]); return }
  const out = path.join(root, ep, 'published-calls.json')
  requireThat(fs.lstatSync(path.join(root, ep)).isDirectory() && !fs.lstatSync(path.join(root, ep)).isSymbolicLink(), 'episode 目錄不得為 symlink')
  requireThat(!fs.existsSync(out) || !fs.statSync(out).isFile(), 'published-calls 已存在，不得覆寫')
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
  const attestationFile = option(args, '--reviewer-attestation')
  const attestation = attestationFile ? json(attestationFile) : null
  const list = option(args, '--official-list')
  const official = list ? json(list) : { sources: await Promise.all(Object.entries(OFFICIAL).map(async ([market, url]) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
    requireThat(response.ok && response.url === url, '官方清單 HTTP／redirect 失敗')
    const receipt = encode({ status: response.status, final_url: response.url, redirect_chain: [], body_base64: Buffer.from(await response.arrayBuffer()).toString('base64'), fetched_at: new Date().toISOString() })
    return { market, url, fetch_receipt_base64: Buffer.from(receipt).toString('base64'), fetch_receipt_sha256: sha(receipt) }
  })) }
  validateCard(card, cardFile, manifest, attestation, ep)
  const calls = validateRoster(roster, ep, card, manifest, official, attestation)
  const verdictSource = option(args, '--verdict-source')
  requireThat(['recorded', 'contract'].includes(verdictSource), '須明示 --verdict-source recorded 或 contract')
  const recordedFile = option(args, '--recorded-verdicts')
  let marker
  const recordedFiles = {}
  if (verdictSource === 'recorded') {
    requireThat(recordedFile, 'recorded 模式須 --recorded-verdicts')
    const input = json(recordedFile)
    const recording = fs.readFileSync(input.recording.file)
    const revealCard = fs.readFileSync(input.reveal_card.file)
    const rulingBytes = retroFile && fs.readFileSync(retroFile)
    const retro = retroFile && { ruling: JSON.parse(rulingBytes), attestation: revealAttestation, registry, aliases, published, body }
    const evidence = recordedEvidence(input, roster, ep, recording, revealCard, retro)
    marker = evidence.marker
    recordedFiles['recorded-verdicts.json'] = encode(evidence.recorded)
    recordedFiles['recording.md'] = recording
    if (retro) {
      recordedFiles['recorded-card.png'] = revealCard
      recordedFiles['retro-ruling.json'] = rulingBytes
      recordedFiles['reveal-attestation.json'] = attestationBytes
      if (aliases) recordedFiles['transcript-aliases.json'] = aliases
      if (published) {
        recordedFiles['published-verdicts.json'] = published
        recordedFiles['published-body.txt'] = body
      }
    } else recordedFiles['recorded-card.html'] = revealCard
  }
  const rulingFile = option(args, '--recording-window-ruling')
  const ruling = rulingFile ? json(rulingFile) : null
  const sourceDir = path.join(root, ep, MODE)
  requireThat(!fs.existsSync(sourceDir), '入帳原件目錄已存在，先核既有收據')
  const recordedAt = new Date().toISOString()
  const dates = windows(registry, ep, ruling)
  let contracts = null
  let frozen = null
  let scan, profiles, contractBytes
  if (verdictSource === 'contract') {
    requireThat(!ruling && !recordedFile, 'contract 模式不接受錄音截止／判定輸入')
    const scanFile = option(args, '--scan-roster')
    requireThat(!args.includes('--contract-profiles'), 'profile 只讀 repo 來源，不接受 --contract-profiles')
    requireThat(scanFile, 'contract 模式須 --scan-roster')
    scan = json(scanFile); profiles = loadQuadrantContractProfiles(ep)
    const importedFile = option(args, '--frozen-contracts')
    if (importedFile) {
      contractBytes = fs.readFileSync(importedFile)
      requireThat(sha(contractBytes) === option(args, '--frozen-contracts-sha256'), '匯入凍結契約 SHA 不符')
      contracts = JSON.parse(contractBytes)
      const expected = buildContracts(roster, scan, profiles, dates, contracts.frozen_at)
      requireThat(isDeepStrictEqual(contracts, expected), '匯入契約與 repo profile／scan-roster／窗口不符')
    } else {
      requireThat(!args.includes('--frozen-contracts-sha256'), '缺 --frozen-contracts')
      contracts = buildContracts(roster, scan, profiles, dates, recordedAt)
      contractBytes = encode(contracts)
    }
    frozen = { episode: roster.episode, calls: calls.map(({ call_id }) => ({ call_id })), window: contracts.window, frozen_at: contracts.frozen_at }
  }
  const files = {
    ...(contracts ? { 'scan-roster.json': encode(scan), 'contract-profiles.json': encode(profiles), 'forecast-contracts.json': contractBytes, 'frozen-calls.json': encode(frozen) } : {}),
    ...recordedFiles,
    ...(ruling ? { 'recording-window-ruling.json': encode(ruling) } : {}),
    [`card${path.extname(cardFile)}`]: card, 'roster.json': encode(roster), 'registry.json': encode(registry), 'official-list.json': encode(official),
    ...(manifest ? { 'manifest.json': encode(manifest) } : {}),
    ...(attestation ? { 'reviewer-attestation.json': encode(attestation), 'card-evidence.html': attestation.forecast_role_html } : {}),
  }
  const refs = Object.entries(files).map(([file, bytes]) => ({ path: `${ep}/${MODE}/${file}`, sha256: sha(bytes) }))
  const snapshot = {
    episode: ep.toUpperCase(), source: MODE, owner_ruling_id: 'R075', verdict_source: verdictSource,
    ...(marker ? { retro: marker } : {}),
    window_calendar_version: WINDOW_CALENDAR_VERSION,
    ...dates, card_source: `${ep}/${MODE}/card${path.extname(cardFile)}`, card_sha256: hash,
    forecast_role_policy: 'quadrants-v2', scoring_basis: published ? '已發布內文（推定）'
      : verdictSource === 'recorded' ? 'recorded verdicts from recording and published reveal card' : 'frozen typed issuance contracts; settlement uses source contract_profile',
    recorded_at: recordedAt, published_at: null, published_urls: [], published_versions: [],
    publication_evidence: 'owner-ruling', excluded_from_formal_model_alpha: true,
    waived_gates: GATES.map(gate => ({ gate, waived_by: 'R075' })),
    source_refs: refs, calls, disclosure: [], assets: [],
  }
  if (contracts) checkProspective(snapshot, contracts, frozen)
  const entry = { episode: snapshot.episode, source: MODE, owner_ruling_id: 'R075', snapshot_sha256: sha(encode(snapshot)), recorded_at: snapshot.recorded_at, calls: calls.map(c => c.call_id) }
  historyEntry(root, 'owner_ruled_cards', entry, { preview: true })
  commitTransaction(root, ep, 'freeze', args, { sourceFiles: files, writes: { [`${ep}/published-calls.json`]: encode(snapshot), ...(contracts ? { [`${ep}/forecast-contracts.json`]: contractBytes, [`${ep}/frozen-calls.json`]: encode(frozen) } : {}) }, historyKey: 'owner_ruled_cards', historyEntry: entry })
  console.log(`FROZEN: ${snapshot.episode} ${MODE} ${calls.length} calls; waived_by=R075`)
}

// Publication metadata may grow; history continues to pin the original freeze bytes.
function frozenSnapshotSha(snapshot) {
  const frozen = structuredClone(snapshot)
  frozen.published_at = null
  frozen.published_urls = []
  frozen.published_versions = []
  delete frozen.scored_population_union
  return sha(encode(frozen))
}
function verifyPublicationMetadata(snapshot) {
  const versions = snapshot.published_versions
  requireThat(Array.isArray(versions), 'published_versions 必須為陣列')
  if (!versions.length) {
    requireThat(snapshot.published_at === null && isDeepStrictEqual(snapshot.published_urls, [])
      && !Object.hasOwn(snapshot, 'scored_population_union'), '未發布 metadata 不符凍結原件')
    return
  }
  for (const [i, version] of versions.entries()) {
    requireThat(version.version === i + 1 && version.card_html_sha256 === snapshot.card_sha256
      && isDeepStrictEqual(version.calls, snapshot.calls.map(call => call.code)), '公開版本未綁凍結卡／名單')
    igShortcode(version.url)
    assertPublicationNotBeforeData(snapshot, version.posted_at)
    requireThat(Number.isFinite(Date.parse(version.published_at)) && (i === 0 || typeof version.correction === 'string' && version.correction.trim()), '公開版本時間／更正紀錄不完整')
    requireThat(version.proof?.type === 'url_verified' && /^[a-f0-9]{64}$/u.test(version.proof.receipt_sha256 ?? '')
      && typeof version.proof.method === 'string' && version.proof.method.trim(), '公開版本缺已核內容收據 proof')
    requireThat(Number.isFinite(Date.parse(version.posted_at)) && Date.parse(version.posted_at) <= Date.now()
      && /^\d{4}-\d{2}-\d{2}$/u.test(version.first_observation_session ?? '')
      && version.first_observation_session >= snapshot.window.start && version.first_observation_session <= snapshot.window.end
      && /^[a-f0-9]{64}$/u.test(version.proof.calendar_sha256 ?? '')
      && version.posted_before_first_session === (Date.parse(version.posted_at) < Date.parse(`${version.first_observation_session}T09:00:00+08:00`))
      && version.timing_ruling === 'R075', '公開版本時間記錄／R075 不符')
  }
  requireThat(snapshot.published_at === versions[0].published_at
    && isDeepStrictEqual(snapshot.published_urls, versions.map(version => version.url))
    && isDeepStrictEqual(snapshot.scored_population_union, [...new Set(versions.flatMap(version => version.calls))]), '公開 metadata 與版本鏈不同')
}

// Store the append intent before replacing either mutable file. A partial write fails
// verification until the exact intent/history pair can finish the pending snapshot.
export function appendOwnerRuledPublication(root, snapshot, evidenceFiles) {
  const file = path.join(root, 'tools/biaotai-history.json')
  const history = json(file)
  const rows = history.owner_ruled_publications ?? []
  const prior = rows.filter(row => row.episode === snapshot.episode)
  const versions = snapshot.published_versions
  requireThat(prior.length === versions.length - 1, 'owner-ruled-card history 只能追加下一版')
  requireThat(Array.isArray(evidenceFiles) && evidenceFiles.length > 0, '缺 publication-evidence 原件')
  for (const ref of evidenceFiles) {
    const target = path.join(root, ref.path)
    requireThat(target.startsWith(path.join(root, snapshot.episode.toLowerCase(), 'publication-evidence/'))
      && !ref.path.split('/').includes('..') && ref.data.length === ref.bytes && sha(ref.data) === ref.sha256, 'publication-evidence 寫入原件不符')
    fs.mkdirSync(path.dirname(target), { recursive: true })
    if (fs.existsSync(target)) requireThat(regular(root, ref.path).equals(ref.data), 'publication-evidence 已存在且不同')
    else fs.writeFileSync(target, ref.data, { flag: 'wx' })
  }
  const evidence = evidenceFiles.map(({ data, ...ref }) => ref)
  verifyPublicationEvidence(root, evidence, versions.at(-1).proof.receipt_sha256)
  rows.push({ episode: snapshot.episode, version: versions.length,
    published_versions_sha256: publicationDigest(versions), receipt_sha256: versions.at(-1).proof.receipt_sha256,
    evidence, previous_sha256: prior.length ? publicationDigest(prior.at(-1)) : null })
  history.owner_ruled_publications = rows
  const ep = snapshot.episode.toLowerCase()
  const directory = path.join(root, ep, '.owner-ruled-publications')
  fs.mkdirSync(directory, { recursive: true })
  const intent = path.join(directory, `v${versions.length}.json`)
  fs.writeFileSync(intent, encode({ snapshot, history, previous_snapshot_sha256: sha(regular(root, `${ep}/published-calls.json`)) }), { flag: 'wx' })
  for (const [target, value] of [[file, history], [path.join(root, ep, 'published-calls.json'), snapshot]]) {
    const temporary = `${target}.${process.pid}.tmp`
    fs.writeFileSync(temporary, encode(value), { flag: 'wx' })
    fs.renameSync(temporary, target)
  }
  fs.renameSync(intent, intent.replace(/\.json$/u, '.completed.json'))
}

// Recover only our exact durable transaction; arbitrary drift is never overwritten.
export function resumeOwnerRuledPublication(root, episode) {
  const ep = episodeId(episode)
  const directory = path.join(root, ep, '.owner-ruled-publications')
  if (!fs.existsSync(directory)) return
  const intents = fs.readdirSync(directory).filter(name => /^v[1-9]\d*\.json$/u.test(name)).sort((a, b) => Number(a.slice(1, -5)) - Number(b.slice(1, -5)))
  const historyFile = path.join(root, 'tools/biaotai-history.json')
  const snapshotFile = path.join(root, ep, 'published-calls.json')
  for (const name of intents) {
    const intent = json(path.join(directory, name))
    const snapshot = json(snapshotFile)
    const expectedRows = intent.history.owner_ruled_publications.filter(row => row.episode === ep.toUpperCase())
    const row = expectedRows.at(-1)
    const actualRows = (json(historyFile).owner_ruled_publications ?? []).filter(r => r.episode === ep.toUpperCase())
    const completed = path.join(directory, name.replace(/\.json$/u, '.completed.json'))
    if ((snapshot.published_versions?.length ?? 0) >= row.version) {
      requireThat(publicationDigest(snapshot.published_versions.slice(0, row.version)) === row.published_versions_sha256
        && isDeepStrictEqual(actualRows[row.version - 1], row), 'owner-ruled-card intent 已寫版本與 history 不符')
      fs.renameSync(path.join(directory, name), completed)
      continue
    }
    const actual = actualRows.find(r => r.version === row.version)
    if (!actual) {
      requireThat(intent.snapshot.episode === ep.toUpperCase() && row.version === snapshot.published_versions.length + 1
        && sha(fs.readFileSync(snapshotFile)) === intent.previous_snapshot_sha256
        && isDeepStrictEqual(actualRows, expectedRows.slice(0, -1)), 'owner-ruled-card intent-only 舊 snapshot／history 不符')
      const evidenceDir = `${ep}/publication-evidence/${igShortcode(intent.snapshot.published_versions.at(-1).url)}/v${row.version}`
      requireThat(row.evidence.every(ref => path.posix.dirname(ref.path) === evidenceDir), 'owner-ruled-card intent-only 證據目錄不符')
      const target = path.join(root, evidenceDir)
      if (fs.existsSync(target)) {
        let cursor = root
        for (const part of evidenceDir.split('/')) {
          cursor = path.join(cursor, part)
          requireThat(!fs.lstatSync(cursor).isSymbolicLink(), 'owner-ruled-card intent-only 證據目錄不可經 symlink')
        }
        fs.rmSync(target, { recursive: true })
      }
      fs.unlinkSync(path.join(directory, name))
      continue
    }
    requireThat(intent.snapshot.episode === ep.toUpperCase() && isDeepStrictEqual(actualRows, expectedRows)
      && isDeepStrictEqual(actual, row) && sha(fs.readFileSync(snapshotFile)) === intent.previous_snapshot_sha256,
      'owner-ruled-card intent／history／舊 snapshot 不一致，不能接續')
    verifyPublicationMetadata(snapshot)
    verifyPublicationMetadata(intent.snapshot)
    requireThat(frozenSnapshotSha(intent.snapshot) === frozenSnapshotSha(snapshot)
      && intent.snapshot.published_versions.length === snapshot.published_versions.length + 1
      && isDeepStrictEqual(intent.snapshot.published_versions.slice(0, -1), snapshot.published_versions),
      'owner-ruled-card intent 不得改凍結母體或既有版本')
    requireThat(publicationDigest(intent.snapshot.published_versions) === row.published_versions_sha256, 'intent 發布 digest 不符')
    verifyPublicationEvidence(root, row.evidence, row.receipt_sha256)
    const temporary = `${snapshotFile}.${process.pid}.resume.tmp`
    fs.writeFileSync(temporary, encode(intent.snapshot), { flag: 'wx' })
    fs.renameSync(temporary, snapshotFile)
    fs.renameSync(path.join(directory, name), completed)
  }
}

export function ownerPublicationTiming(snapshot, postedAt, first) {
  return { posted_at: postedAt, first_observation_session: first,
    posted_before_first_session: Date.parse(postedAt) < Date.parse(`${first}T09:00:00+08:00`), timing_ruling: 'R075' }
}

// JP-80 前入帳的收據沒有 names_not_in_recording 欄位；只有重播結果也為空陣列時才接受缺欄。
function matchesPublishedReceipt(saved, replay) {
  if (isDeepStrictEqual(saved, replay)) return true
  if (!saved || !replay || typeof saved !== 'object' || Object.hasOwn(saved, 'names_not_in_recording')) return false
  if (replay.names_not_in_recording.length > 0) return false
  const { names_not_in_recording: _, ...legacyReplay } = replay
  return isDeepStrictEqual(saved, legacyReplay)
}

export function verifyOwnerRuledCard(root, args) {
  const ep = episodeId(args[0])
  const source = option(args, '--source')
  requireThat(source === MODE, '須明示 --source owner-ruled-card')
  const pending = path.join(root, ep, '.owner-ruled-publications')
  requireThat(!fs.existsSync(pending) || !fs.readdirSync(pending).some(name => /^v[1-9]\d*\.json$/u.test(name)),
    'owner-ruled-card 有未完成 intent；請明確執行 mark-published --resume')
  const snapshot = json(path.join(root, ep, 'published-calls.json'))
  requireThat(snapshot.source === MODE && snapshot.owner_ruling_id === 'R075' && snapshot.episode === ep.toUpperCase(), '本人裁示模式身分不符')
  const retro = Object.hasOwn(snapshot, 'retro')
  if (retro) requireNoRetroCopy(root, ep)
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
  validateCard(card, snapshot.card_source, decode('manifest.json'), decode('reviewer-attestation.json'), ep)
  const calls = validateRoster(decode('roster.json'), ep, card, decode('manifest.json'), decode('official-list.json'), decode('reviewer-attestation.json'))
  requireThat(isDeepStrictEqual(snapshot.calls, calls), 'calls 與原件 roster 不符')
  const retroFiles = ['recorded-card.png', 'retro-ruling.json', 'reveal-attestation.json']
  const aliases = files.get('transcript-aliases.json')
  const published = files.get('published-verdicts.json')
  const body = files.get('published-body.txt')
  requireThat(Boolean(published) === Boolean(body) && (retro || (!aliases && !published)), 'retro 補充原件與模式不符')
  requireThat(retro ? snapshot.verdict_source === 'recorded' && retroFiles.every(name => files.has(name)) && !files.has('recorded-card.html')
    : !retroFiles.some(name => files.has(name)), 'retro 標記與補帳原件／模式不符')
  const registry = decode('registry.json')
  const currentRegistry = json(path.join(root, 'episode-registry.json'))
  if (snapshot.verdict_source === 'recorded') {
    const recorded = decode('recorded-verdicts.json')
    const revealCard = files.get(retro ? 'recorded-card.png' : 'recorded-card.html')
    requireThat(recorded && files.has('recording.md') && revealCard, '缺 recorded 原件')
    const { marker, recorded: replay } = recordedEvidence(recorded, decode('roster.json'), ep, files.get('recording.md'), revealCard, retro && {
      ruling: decode('retro-ruling.json'), attestation: decode('reveal-attestation.json'), registry, aliases, published, body,
    })
    requireThat(isDeepStrictEqual(recorded.items, replay.items), '已發布內文與封存判定不符')
    requireThat(isDeepStrictEqual(recorded.transcript_aliases, replay.transcript_aliases)
      && matchesPublishedReceipt(recorded.published_verdicts, replay.published_verdicts), 'retro 推定收據不符')
    if (retro) {
      requireThat(isDeepStrictEqual(snapshot.retro, marker), 'retro 與補帳裁示／審閱者不符')
      const reveal = recorded.reveal_episode.toLowerCase()
      requireThat(currentRegistry.episodes?.[reveal]?.air_date === registry.episodes[reveal].air_date,
        '開獎集 air_date 與封存 registry 不符')
    }
  }
  const legacy = !Object.hasOwn(snapshot, 'window_calendar_version')
  requireThat(legacy || snapshot.window_calendar_version === WINDOW_CALENDAR_VERSION, '未知 window_calendar_version')
  const closureFor = legacy ? originalClosure : confirmedDualMarketClosure
  const expected = windows(registry, ep, decode('recording-window-ruling.json'), closureFor)
  const canonical = windows(currentRegistry, ep, decode('recording-window-ruling.json'), closureFor)
  requireThat(isDeepStrictEqual(expected, canonical), 'canonical registry / market-closure 與封存窗口不符')
  for (const [key, value] of Object.entries(expected)) requireThat(isDeepStrictEqual(snapshot[key], value), `registry 推導欄位不符 ${key}`)
  requireThat(['recorded', 'contract'].includes(snapshot.verdict_source), 'verdict_source 非法')
  if (snapshot.verdict_source === 'contract') {
    const profiles = loadQuadrantContractProfiles(ep)
    requireThat(isDeepStrictEqual(decode('contract-profiles.json'), profiles), 'repo profile source 與封存來源不符')
    const contracts = decode('forecast-contracts.json')
    const expectedContract = buildContracts(decode('roster.json'), decode('scan-roster.json'), profiles, expected, contracts?.frozen_at)
    const frozen = decode('frozen-calls.json')
    requireThat(isDeepStrictEqual(contracts, expectedContract) && regular(root, `${ep}/forecast-contracts.json`).equals(files.get('forecast-contracts.json')), '凍結契約 contract 與原件／canonical 不符')
    requireThat(regular(root, `${ep}/frozen-calls.json`).equals(files.get('frozen-calls.json')), 'frozen calls 與凍結原件不符')
    checkProspective(snapshot, contracts, frozen)
  }
  requireThat(isDeepStrictEqual(snapshot.waived_gates, GATES.map(gate => ({ gate, waived_by: 'R075' }))), 'waived_gates 必須逐條綁 R075')
  requireThat(snapshot.excluded_from_formal_model_alpha === true, '不得冒稱事前模型')
  requireThat(snapshot.forecast_role_policy === 'quadrants-v2' && snapshot.publication_evidence === 'owner-ruling', '模式標記不符')
  verifyPublicationMetadata(snapshot)
  // Check raw shortcode hits before parsing the authoritative history chain.
  // A no-hit binding gap never waives the separate canonical-history integrity checks.
  for (const version of snapshot.published_versions) assertUniquePublicationShortcode(root, snapshot.episode, version.url)
  const history = json(path.join(root, 'tools', 'biaotai-history.json'))
  const publicationHistory = (history.owner_ruled_publications ?? []).filter(row => row.episode === snapshot.episode)
  requireThat(publicationHistory.length === snapshot.published_versions.length, 'owner-ruled-card history 發布版本鏈長度不符')
  for (const [i, row] of publicationHistory.entries()) {
    const versions = snapshot.published_versions.slice(0, i + 1)
    verifyPublicationEvidence(root, row.evidence, row.receipt_sha256)
    requireThat(row.version === i + 1 && row.published_versions_sha256 === publicationDigest(versions)
      && row.receipt_sha256 === versions[i].proof.receipt_sha256
      && row.previous_sha256 === (i ? publicationDigest(publicationHistory[i - 1]) : null), 'owner-ruled-card history 發布版本 digest 鏈不符')
  }
  const cardHistory = (history.owner_ruled_cards ?? []).filter(row => row.episode === snapshot.episode)
  requireThat(cardHistory.length === 1 && cardHistory[0].snapshot_sha256 === (snapshot.published_versions.length ? frozenSnapshotSha(snapshot) : sha(regular(root, `${ep}/published-calls.json`))), 'history 與 canonical snapshot pin 不符')
  const settlement = path.join(root, ep, 'owner-ruled-result.json')
  if (fs.existsSync(settlement)) {
    const saved = json(settlement)
    requireThat(saved.source_snapshot_sha256 === cardHistory[0].snapshot_sha256, '開獎來源 snapshot pin 不符')
    let expected
    if (snapshot.verdict_source === 'contract') {
      const computed = computeContractResult(root, snapshot)
      requireThat(saved.engine === 'compute-verdicts' && isDeepStrictEqual(saved.computation_inputs, computed.inputs), 'compute-verdicts 輸入 pin 不符')
      requireThat(regular(root, `${snapshot.reveal_episode.toLowerCase()}/verdicts.computed.json`).equals(computed.verdicts), 'computed verdicts 與凍結契約重算不符')
      expected = JSON.parse(computed.scoring)
    } else {
      const packetFile = path.join(root, ep, MODE, 'official-prices.json')
      requireThat(sha(fs.readFileSync(packetFile)) === saved.official_prices_sha256, '官方價格原件 SHA 不符')
      // 舊結算沒有等級宣告，照原樣重驗。
      let grade
      if (Object.hasOwn(saved, 'reveal_card_grade_source')) {
        const declaration = regular(root, `${ep}/${MODE}/${GRADE_DECLARATION}`)
        requireThat(isDeepStrictEqual(saved.reveal_card_grade_source, { sha256: sha(declaration) }), '開獎卡等級宣告 SHA 不符')
        grade = revealCardGrade(declaration)
      }
      expected = ownerRecordedResult(snapshot, json(packetFile), json(path.join(root, ep, MODE, 'recorded-verdicts.json')), grade)
    }
    checkRecordedPopulation(root, snapshot, expected)
    requireThat(isDeepStrictEqual(saved.result, expected), '開獎結果與官方原件／凍結契約不符')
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
// 開獎卡等級只讀入帳包 CARD.md 的宣告，不在程式裡推定。
// 全檔去掉零寬字元後只能有一行提到 reveal_card_grade，且不得位於 code fence 或 HTML 註解內；行首可有 "- "，前後空白不計。
const GRADE_DECLARATION = 'card-grade-declaration.md'
function revealCardGrade(declaration) {
  const mentions = []
  let fence = null
  let inComment = false
  for (const rawLine of declaration.toString('utf8').split(/\r\n|\r|\n/u)) {
    const clean = rawLine.replace(/\p{Cf}/gu, '')
    let ignored = Boolean(fence || inComment)
    if (fence) {
      const close = /^\s*(`{3,}|~{3,})\s*$/u.exec(clean)
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null
    } else {
      const open = !inComment && /^\s*(?:[-*+]|\d+[.)])?\s*(?:(`{3,})[^`]*$|(~{3,}))/u.exec(clean)
      if (open) {
        const marker = open[1] ?? open[2]
        fence = { char: marker[0], length: marker.length }
        ignored = true
      } else {
        for (let pos = 0; pos < clean.length;) {
          if (inComment) {
            const end = clean.indexOf('-->', pos)
            if (end < 0) break
            inComment = false
            pos = end + 3
          } else {
            const start = clean.indexOf('<!--', pos)
            if (start < 0) break
            ignored = true
            inComment = true
            pos = start + 4
          }
        }
      }
    }
    if (/reveal_card_grade/iu.test(clean)) mentions.push({ rawLine, ignored })
  }
  const grade = mentions.length === 1 && !mentions[0].ignored
    && /^(?:- )?reveal_card_grade: (confirmed|inferred)$/u.exec(mentions[0].rawLine.trim())?.[1]
  requireThat(grade, 'CARD.md 須恰好一行 reveal_card_grade: confirmed 或 reveal_card_grade: inferred')
  return grade
}
function ownerRecordedResult(snapshot, packet, recorded, grade) {
  requireThat(snapshot.verdict_source === 'recorded', 'contract 模式須走既有 compute-verdicts，禁止按象限結算')
  const { start, end } = snapshot.recording_close_window
  const { markets, benchmarks } = officialPriceMaps(packet, [start, end])
  requireThat(benchmarks.has(start) && benchmarks.has(end), '缺官方同窗 TAIEX 價指數')
  const benchmarkReturn = (benchmarks.get(end) / benchmarks.get(start) - 1) * 100
  const { transcript_aliases: aliases, published_verdicts: published } = recorded
  const inference = usedAlias => {
    const levels = []
    if (usedAlias) levels.push('依聽寫錯字對照推定')
    if (published) levels.push('依已發布內文推定')
    return levels.length ? { inference_levels: levels } : {}
  }
  const items = snapshot.calls.map(call => {
    requireThat([1, 2, 3, 4].includes(call.quadrant), `${call.code} 開獎須明示 quadrant`)
    const from = positive(markets.get(`${call.market}:${start}`)?.get(call.code), `${call.code} start`)
    const to = positive(markets.get(`${call.market}:${end}`)?.get(call.code), `${call.code} end`)
    const raw = (to / from - 1) * 100
    const excess = raw - benchmarkReturn
    requireThat(Number.isFinite(raw) && Number.isFinite(excess), '開獎報酬非有限數')
    const verdict = recorded.items.find(row => row.code === call.code)?.verdict
    requireThat(allowedRecordedVerdicts(snapshot.episode).includes(verdict), '缺 recorded verdict')
    return { stock: `${call.name} ${call.code}`, call_id: call.call_id, quadrant: call.quadrant, verdict, verdict_source: 'recorded',
      ...inference(aliases?.codes.includes(call.code)),
      card_evidence: snapshot.card_source.endsWith('.png') ? `${snapshot.episode.toLowerCase()}/${MODE}/card-evidence.html` : snapshot.card_source, price_start: from, price_end: to, return_pct: raw, excess_pp: excess, case_status: 'closed' }
  })
  const expectedStrip = Object.fromEntries(['大中', '中', '失準', '平手'].map(verdict => [verdict, items.filter(item => item.verdict === verdict).length]))
  const denominator = expectedStrip['大中'] + expectedStrip['中'] + expectedStrip['失準']
  return {
    forecast_role_policy: 'quadrants-v2', expected_strip: expectedStrip, hit_rate_pct: denominator ? Number(((expectedStrip['大中'] + expectedStrip['中']) / denominator * 100).toFixed(1)) : null,
    episode: snapshot.reveal_episode, call_episode: snapshot.episode,
    reveal_date: shift(snapshot.issued_at, 7), source: MODE, owner_ruling_id: 'R075',
    verdict_source: 'recorded', recorded_evidence: {
      recording_sha256: recorded.recording.sha256, reveal_card_sha256: recorded.reveal_card.sha256, section: recorded.section,
      ...inference(aliases?.codes.length),
      ...(aliases && { transcript_aliases: aliases }),
      ...(published && { published_verdicts: published }),
      ...(grade && { reveal_card_grade: grade }),
    },
    return_basis: 'owner-recorded-close-to-close', price_window: snapshot.recording_close_window,
    benchmark: 'TAIEX 發行量加權股價指數（價指數），同錄音口徑；非總報酬指數',
    benchmark_return_pct: benchmarkReturn, excluded_from_formal_model_alpha: true,
    note: 'R075 按錄音收盤價口徑入帳；不補造事前 forecast contract，不冒稱除權息還原總報酬或舊模型驗收。',
    items,
  }
}
function settleOwnerRuledCard(root, ep, snapshot, priceFile, args) {
  if (snapshot.verdict_source === 'contract') { settleContractResult(root, ep, snapshot, args); return }
  requireThat(priceFile, '開獎須 --official-prices 官方原表封包')
  const gradeFile = option(args, '--card-grade-declaration')
  requireThat(gradeFile, '開獎須 --card-grade-declaration 指向入帳包 CARD.md')
  const reveal = snapshot.reveal_episode.toLowerCase()
  const registry = json(path.join(root, 'episode-registry.json'))
  requireThat(registry.episodes?.[reveal]?.air_date === shift(snapshot.issued_at, 7), '等正常 registry rollover 後才可開獎')
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date())
  requireThat(today >= snapshot.recording_close_window.end, '開獎窗未結束')
  const raw = fs.readFileSync(priceFile)
  const declaration = fs.readFileSync(gradeFile)
  const grade = revealCardGrade(declaration)
  const result = ownerRecordedResult(snapshot, JSON.parse(raw), json(path.join(root, ep, MODE, 'recorded-verdicts.json')), grade)
  checkRecordedPopulation(root, snapshot, result)
  const packet = path.join(root, ep, MODE, 'official-prices.json')
  const archivedDeclaration = path.join(root, ep, MODE, GRADE_DECLARATION)
  const receipt = path.join(root, ep, 'owner-ruled-result.json')
  const scoring = path.join(root, reveal, 'scoring-population.json')
  requireThat([packet, archivedDeclaration, receipt, scoring].every(file => !fs.existsSync(file) || !fs.statSync(file).isFile()), '開獎結果或 scoring-population 已存在，不覆寫')
  requireThat(fs.statSync(path.join(root, reveal)).isDirectory(), '缺 reveal episode 目錄')
  const saved = { source_snapshot_sha256: frozenSnapshotSha(snapshot), official_prices_sha256: sha(raw), reveal_card_grade_source: { sha256: sha(declaration) }, recorded_at: new Date().toISOString(), result }
  const entry = { episode: snapshot.episode, reveal_episode: snapshot.reveal_episode, source: MODE, owner_ruling_id: 'R075', result_sha256: sha(encode(saved)), scoring_sha256: sha(encode(result)) }
  historyEntry(root, 'owner_ruled_results', entry, { preview: true })
  commitTransaction(root, ep, 'settle', args, { writes: { [`${ep}/${MODE}/official-prices.json`]: raw, [`${ep}/${MODE}/${GRADE_DECLARATION}`]: declaration, [`${ep}/owner-ruled-result.json`]: encode(saved), [`${reveal}/scoring-population.json`]: encode(result) }, historyKey: 'owner_ruled_results', historyEntry: entry })
  console.log(`SETTLED: ${snapshot.episode} → ${snapshot.reveal_episode}; ${result.items.length} calls; owner-recorded-close-to-close; reveal_card_grade=${grade}`)
}


// Use the normal reveal producer and the existing engine. No quadrant-based settlement,
// new profiles or post-result overrides are admitted on this issuance lane.
function computeContractResult(root, snapshot) {
  const ep = snapshot.episode.toLowerCase()
  const reveal = snapshot.reveal_episode.toLowerCase()
  const lock = json(path.join(root, reveal, 'definition-lock.json'))
  const contractsPath = `${ep}/forecast-contracts.json`
  const publishedPath = `${ep}/published-calls.json`
  for (const [key, relative] of [['source_contract_snapshot', contractsPath], ['source_published_snapshot', publishedPath]]) {
    const ref = lock.scoring_population?.[key]
    requireThat(ref?.path === relative && ref.sha256 === sha(regular(root, relative)), `凍結契約／母體 pin 不符 ${key}`)
  }
  requireThat(lock.scoring_population.source_episode === snapshot.episode && lock.evaluation_window?.start === snapshot.window.start && lock.evaluation_window?.end === snapshot.window.end, 'definition-lock 與凍結 contract 來源／窗口不符')
  const adjudication = json(path.join(root, reveal, 'reveal-adjudication.json'))
  requireThat(adjudication.post_result_adjudication === null && isDeepStrictEqual(adjudication.profile_snapshots, {}), '只認凍結契約，不接受事後 adjudication／profile')
  const scan = checkStoredRevealScan({ episodeArg: reveal, podcastDir: root })
  requireThat(scan.meta.price_window.start === snapshot.selection_week_end && scan.meta.price_window.end === snapshot.window.end, '官方價格窗口與凍結 contract 不符')
  const relatives = [publishedPath, contractsPath, `${reveal}/definition-lock.json`, `${reveal}/reveal-adjudication.json`, `${reveal}/reveal-scan-contract.json`]
  const evidence = snapshot.card_source.endsWith('.png') ? `${ep}/${MODE}/card-evidence.html` : snapshot.card_source
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-compute-'))
  try {
    fs.mkdirSync(path.join(temp, 'tools'))
    fs.copyFileSync(path.resolve(import.meta.dirname, '../compute-verdicts.mjs'), path.join(temp, 'tools/compute-verdicts.mjs'))
    fs.symlinkSync(import.meta.dirname, path.join(temp, 'tools/lib'))
    const inputs = [...new Set([...relatives, snapshot.card_source])].map(relative => {
      const bytes = regular(root, relative)
      const target = path.join(temp, relative)
      fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, bytes)
      return { path: relative, sha256: sha(bytes) }
    })
    const target = path.join(temp, evidence)
    fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, regular(root, evidence))
    const result = spawnSync(process.execPath, [path.join(temp, 'tools/compute-verdicts.mjs'), reveal, '--write'], { encoding: 'utf8' })
    requireThat(result.status === 0, `compute-verdicts: ${result.stderr || result.error?.message}`)
    const verdicts = fs.readFileSync(path.join(temp, reveal, 'verdicts.computed.json'))
    requireThat(JSON.parse(verdicts).data_pending === 0, 'compute-verdicts 尚有 data_pending')
    const scoring = fs.readFileSync(path.join(temp, reveal, 'scoring-population.json'))
    checkRecordedPopulation(root, snapshot, JSON.parse(scoring))
    return { inputs, verdicts, scoring }
  } finally { fs.rmSync(temp, { recursive: true }) }
}
function settleContractResult(root, ep, snapshot, args) {
  requireThat(!option(args, '--official-prices'), 'contract 開獎只讀正常 reveal-scan 的官方 total-return 原件')
  requireThat(!option(args, '--card-grade-declaration') && !args.some(arg => arg.startsWith('--card-grade-declaration=')),
    'contract 開獎不接受 --card-grade-declaration')
  const reveal = snapshot.reveal_episode.toLowerCase()
  const registry = json(path.join(root, 'episode-registry.json'))
  requireThat(registry.episodes?.[reveal]?.air_date === shift(snapshot.issued_at, 7), '等正常 registry rollover 後才可開獎')
  requireThat(Date.now() >= Date.parse(`${snapshot.window.end}T13:30:00+08:00`), '開獎窗尚未收盤')
  const computed = computeContractResult(root, snapshot)
  const saved = { source_snapshot_sha256: frozenSnapshotSha(snapshot), engine: 'compute-verdicts', computation_inputs: computed.inputs,
    excluded_from_formal_model_alpha: true, recorded_at: new Date().toISOString(), result: JSON.parse(computed.scoring) }
  const savedBytes = encode(saved)
  const entry = { episode: snapshot.episode, reveal_episode: snapshot.reveal_episode, source: MODE, owner_ruling_id: 'R075', result_sha256: sha(savedBytes), scoring_sha256: sha(computed.scoring) }
  historyEntry(root, 'owner_ruled_results', entry, { preview: true })
  commitTransaction(root, ep, 'settle', args, { writes: { [`${ep}/owner-ruled-result.json`]: savedBytes, [`${reveal}/verdicts.computed.json`]: computed.verdicts, [`${reveal}/scoring-population.json`]: computed.scoring }, historyKey: 'owner_ruled_results', historyEntry: entry })
  console.log(`SETTLED: ${snapshot.episode} → ${snapshot.reveal_episode} compute-verdicts frozen contract`)
}
