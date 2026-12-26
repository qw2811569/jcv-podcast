// Record & offline-verify Friday carousel posts using the published image+caption payloads.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { collectLockedScan, validateRevealScanContract } from '../collect-reveal-scan.mjs'
import { regularBytes } from './friday-release-route.mjs'
import { confirmedDualMarketClosure } from './market-closure.mjs'
import { fetchOfficial } from './market-fetch.mjs'
import { OFFICIAL, commitTransaction, officialCompanies, resumeTransaction, windows } from './owner-ruled-card.mjs'
import { loadQuadrantContractProfiles } from './quadrant-contract-profiles.mjs'
import { tryRuntimeFlock } from './runtime-flock.mjs'
import { cmpHolds, parseCmp } from './threshold-grammar.mjs'

export const SCHEMA = 'friday-published/v1'
export const SOURCE_NAME = 'friday-published'
export const HISTORY_KEY = 'friday_published_results'
export const POSITIONS = Object.freeze(['偷偷埋伏', '追高別上', '流出要避', '看戲別當佈局'])
export const POSITION_TO_QUADRANT = Object.freeze({ 偷偷埋伏: 1, 追高別上: 2, 流出要避: 3, 看戲別當佈局: 4 })
const VERDICTS = ['大中', '中', '失準', '平手']
const FILE_RE = /^friday-published(?:-([2-9]|[1-9]\d+))?\.json$/u
const TZ_ISO_RE = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u
const FETCH_GRACE_MS = 24 * 3600_000
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const encode = value => `${JSON.stringify(value, null, 2)}\n`
const r4 = value => Number(Number(value).toFixed(4))
const nonEmpty = value => typeof value === 'string' && value.trim().length > 0
const shiftDay = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const DEFAULT_FETCH_TIMEOUT_MS = 150_000
const VERDICT_TOKEN_RE = /(?:大中|失準|平手|(?<![\p{Script=Han}])中(?![\p{Script=Han}])|(?<=[算判是開全都部])中(?!(?!的)\p{Script=Han}))/gu
const VERDICT_COUNT_RE = /(?<![\d./%])(\d{1,2})(?!\d)\s*(大中|失準|平手|中(?!(?!的)\p{Script=Han}))/gu
const fail = (code, message) => { throw Object.assign(new Error(message), { code }) }

function maskStockNames(text, allNames) {
  const sorted = [...new Set(allNames)].sort((a, b) => b.length - a.length)
  const hits = []
  let masked = ''
  for (let i = 0; i < text.length; ) {
    const m = sorted.find(n => text.startsWith(n, i))
    if (m) {
      hits.push({ name: m, start: i, end: i + m.length })
      masked += '\0'.repeat(m.length)
      i += m.length
    } else {
      masked += text[i]
      i += 1
    }
  }
  return { masked, hits }
}

function validateRevealAltVerdicts(reveal, calls, allNames) {
  const fileCounts = Object.fromEntries(VERDICTS.map(v => [v, 0]))
  for (const row of reveal.last) fileCounts[row.verdict] += 1
  const byName = new Map(calls.map(c => [c.name, { call: c, verdict: reveal.last.find(r => r.code === c.code).verdict }]))
  const matchedCodes = new Set()
  for (const alt of reveal.alt_texts) {
    const altMasked = maskStockNames(alt, allNames).masked
    for (const m of altMasked.matchAll(VERDICT_COUNT_RE)) {
      const n = Number(m[1]), v = m[2]
      if (n !== fileCounts[v]) fail('TEXT', `開獎篇替代文字統計「${n} ${v}」與檔案（${fileCounts[v]}）不符`)
    }
    for (const clause of alt.split(/[\n。；;]+/u)) {
      const { masked, hits } = maskStockNames(clause, allNames)
      if (!hits.length) continue
      const tokens = [...masked.matchAll(VERDICT_TOKEN_RE)].map(m => ({ start: m.index, end: m.index + m[0].length, verdict: m[0] }))
      if (!tokens.length) continue
      for (const hit of hits) {
        const entry = byName.get(hit.name)
        if (!entry) continue
        const after = tokens.find(t => t.start >= hit.end)
        const found = after ? after.verdict : tokens.filter(t => t.end <= hit.start).at(-1)?.verdict ?? null
        if (found === null) continue
        if (found !== entry.verdict) fail('TEXT', `開獎篇替代文字 ${entry.call.name} 寫「${found}」，與檔案「${entry.verdict}」不符`)
        matchedCodes.add(entry.call.code)
      }
    }
  }
  for (const call of calls) {
    if (!matchedCodes.has(call.code)) {
      const expected = reveal.last.find(r => r.code === call.code).verdict
      fail('TEXT', `開獎篇替代文字找不到 ${call.name} 對應判定「${expected}」`)
    }
  }
}

function withTimeout(promise, ms) {
  if (!(ms > 0)) return promise
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`官方資料抓取逾時（${ms}ms）`)), ms)
    timer.unref?.()
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

function readJson(file, label) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) }
  catch { fail('INVALID_JSON', `${label} JSON 格式無法解析`) }
}

export function latestPublishedFile(receivedRoot, episode) {
  const dir = path.join(receivedRoot, episode, 'cards', 'published')
  if (!fs.existsSync(dir)) return null
  const found = fs.readdirSync(dir).map(name => ({ name, m: FILE_RE.exec(name), path: path.join(dir, name) }))
    .filter(x => x.m && fs.statSync(x.path).isFile()).map(x => ({ name: x.name, path: x.path, rev: x.m[1] ? Number(x.m[1]) : 1 }))
  return found.length ? found.sort((a, b) => a.rev - b.rev).at(-1) : null
}

function validatePost(doc, expectedEp, nowMs, label) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) fail('SCHEMA', `${label} 根節點必須是物件`)
  for (const [k, v] of [['schema', SCHEMA], ['episode', expectedEp.toUpperCase()], ['platform', 'instagram']]) {
    if (doc[k] !== v) fail('SCHEMA', `${label} ${k} 必須是 ${v}`)
  }
  if (!nonEmpty(doc.publication_id)) fail('SCHEMA', `${label} 缺 publication_id`)
  const p = doc.published_at
  const validCal = nonEmpty(p) && TZ_ISO_RE.test(p) && Number.isFinite(Date.parse(p))
    && new Date(`${p.slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10) === p.slice(0, 10)
  if (!validCal) fail('SCHEMA', `${label} published_at 須為有效且含時區的 ISO 時間`)
  if (Date.parse(p) > nowMs) fail('SCHEMA', `${label} published_at 不可在未來`)
  if (!nonEmpty(doc.caption)) fail('SCHEMA', `${label} 缺 caption`)
  if (!Array.isArray(doc.alt_texts) || !doc.alt_texts.length || !doc.alt_texts.every(x => typeof x === 'string')) fail('SCHEMA', `${label} 缺 alt_texts 或型別錯誤`)
  if (!Array.isArray(doc.last) || !Array.isArray(doc.next)) fail('SCHEMA', `${label} last/next 必須是陣列`)
}

function validatePairAndText(source, reveal, ep, revealEp, nowMs) {
  validatePost(source, ep, nowMs, '名單篇')
  validatePost(reveal, revealEp, nowMs, '開獎篇')
  const seenPos = new Map(), seenCodes = new Set(), calls = []
  for (const row of source.next) {
    if (!row || typeof row !== 'object' || !POSITIONS.includes(row.pos) || !nonEmpty(row.name)) fail('ROSTER', '名單篇 next 位置或名稱無效')
    if (!Object.hasOwn(row, 'code')) fail('ROSTER', '名單篇 next 缺 code 欄位')
    ;(seenPos.get(row.pos) ?? seenPos.set(row.pos, []).get(row.pos)).push(row)
    const isEmpty = row.name === '空手'
    if (row.code === null) {
      if (!isEmpty) fail('ROSTER', `名單篇 code 為 null 時名稱必須是「空手」，不可為「${row.name}」`)
      continue
    }
    if (isEmpty) fail('ROSTER', '名單篇「空手」列的 code 必須是 null')
    if (typeof row.code !== 'string' || !/^\d{4}$/u.test(row.code)) fail('ROSTER', `名單篇代號無效：${String(row.code)}`)
    if (seenCodes.has(row.code)) fail('ROSTER', `名單篇代號重複：${row.code}`)
    seenCodes.add(row.code); calls.push({ pos: row.pos, quadrant: POSITION_TO_QUADRANT[row.pos], code: row.code, name: row.name })
  }
  for (const pos of POSITIONS) {
    const entries = seenPos.get(pos)
    if (!entries?.length) fail('ROSTER', `名單篇 next 缺位置：${pos}`)
    if (entries.length > 1 && entries.some(r => r.code === null)) fail('ROSTER', `名單篇 next 位置 ${pos} 混用空手與個股`)
  }
  const key = r => `${r.pos}|${r.code}|${r.name}`
  const expectedKeys = new Set(calls.map(key)), lastKeys = new Set()
  for (const row of reveal.last) {
    if (!row || !POSITIONS.includes(row.pos) || typeof row.code !== 'string' || !/^\d{4}$/u.test(row.code) || !nonEmpty(row.name) || !VERDICTS.includes(row.verdict)) {
      fail('ROSTER', `開獎篇 last 欄位無效：${JSON.stringify(row)}`)
    }
    const k = key(row); if (lastKeys.has(k)) fail('ROSTER', `開獎篇 last 重複：${row.code} ${row.name}`)
    lastKeys.add(k)
  }
  const missing = [...expectedKeys].filter(k => !lastKeys.has(k)), extra = [...lastKeys].filter(k => !expectedKeys.has(k))
  if (missing.length || extra.length) fail('ROSTER', `名單與開獎篇不一致（缺：${missing.join('、') || '無'}；多：${extra.join('、') || '無'}）`)
  const srcText = [source.caption, ...source.alt_texts].join('\n'), revText = [reveal.caption, ...reveal.alt_texts].join('\n')
  const allNames = [...new Set([...calls.map(c => c.name), ...reveal.next.filter(r => r && nonEmpty(r.name) && r.code !== null).map(r => r.name)])]
  for (const call of calls) {
    if (!srcText.includes(call.name) || !srcText.includes(call.pos)) fail('TEXT', `名單篇內文或替代文字缺 ${call.pos} ${call.name}`)
    if (!revText.includes(call.name) || !revText.includes(call.pos)) fail('TEXT', `開獎篇內文或替代文字缺 ${call.pos} ${call.name}`)
  }
  validateRevealAltVerdicts(reveal, calls, allNames)
  return calls
}

function validateOfficialNames(calls, officialList) {
  const companies = officialCompanies(officialList)
  const tpexAbbr = new Map()
  const tpex = officialList.sources?.find(s => s.market === 'tpex')
  if (tpex) {
    const rows = JSON.parse(Buffer.from(JSON.parse(Buffer.from(tpex.fetch_receipt_base64, 'base64')).body_base64, 'base64'))
    for (const r of rows) {
      const code = String(r.SecuritiesCompanyCode ?? ''), abbr = nonEmpty(r.CompanyAbbreviation) ? r.CompanyAbbreviation.trim() : null
      if (/^\d{4}$/u.test(code) && abbr) tpexAbbr.set(code, abbr)
    }
  }
  return calls.map(call => {
    const official = companies.get(call.code)
    if (!official) fail('OFFICIAL', `官方清單查無代號 ${call.code} ${call.name}`)
    const accepted = [official.official_name, official.market === 'tpex' ? tpexAbbr.get(call.code) : null].filter(Boolean)
    if (!accepted.includes(call.name)) fail('OFFICIAL', `官方名單名稱不符：${call.code} 貼文「${call.name}」官方「${accepted.join('／')}」`)
    return { ...call, market: official.market }
  })
}

export function evaluateFridayPublishedVerdict({ episodeNumber, quadrant, excessPp, profiles = null }) {
  const excess = r4(excessPp)
  if (!Number.isFinite(excess)) throw new Error('excessPp 非有限數')
  if (episodeNumber === 82) return Math.abs(excess) <= 10 ? '平手' : (quadrant === 1 ? (excess > 10 ? '中' : '失準') : (excess < -10 ? '中' : '失準'))
  if (episodeNumber < 84) throw new Error(`EP${episodeNumber} 不在 friday-published 適用範圍（僅 EP82 與 EP84 起）`)
  const loaded = profiles ?? loadQuadrantContractProfiles(episodeNumber)
  const snap = loaded.profile_snapshots?.[loaded.quadrants.find(q => q.quadrant === quadrant)?.contract_profile]
  if (!snap?.threshold) throw new Error(`缺 EP${episodeNumber} Q${quadrant} 契約尺`)
  if (cmpHolds(parseCmp(snap.threshold.partial), excess)) return '平手'
  if (cmpHolds(parseCmp(snap.threshold.miss), excess)) return '失準'
  if (cmpHolds(parseCmp(snap.threshold.hit), excess)) return Math.abs(excess) >= 10 ? '大中' : '中'
  throw new Error(`超額報酬 ${excess} 無法對應 EP${episodeNumber} 門檻`)
}

function resolveRevealEpisode(registry, sourceEntry) {
  const targetAir = shiftDay(sourceEntry.air_date, 7)
  const later = Object.entries(registry.episodes ?? {})
    .filter(([k, r]) => /^ep[1-9]\d*$/u.test(k) && r?.slot_type === 'fri' && Number(r.episode) > sourceEntry.episode)
    .sort((a, b) => Number(a[1].episode) - Number(b[1].episode))
  if (!later.length) return { status: 'WAITING', reason: 'REVEAL_EPISODE_NOT_REGISTERED' }
  const exact = later.filter(([, r]) => r.air_date === targetAir && r.status !== 'cancelled')
  return exact.length === 1 ? { status: 'OK', revealEp: exact[0][0], revealEntry: exact[0][1] }
    : { status: 'NON_CONSECUTIVE_FRIDAY', reason: `EP${sourceEntry.episode} 後的週五集取消或不是差 7 天（預期 ${targetAir}）` }
}

function extractPriceIndexClose(json, targetDate) {
  if (String(json?.date ?? '') !== targetDate.replaceAll('-', '') || !Array.isArray(json?.tables)) return null
  for (const table of json.tables) {
    const fields = table?.fields ?? [], ni = fields.indexOf('指數'), ci = fields.indexOf('收盤指數')
    if (ni < 0 || ci < 0) continue
    for (const row of table.data ?? []) {
      if (String(row[ni] ?? '').trim() !== '發行量加權股價指數') continue
      const num = Number(String(row[ci] ?? '').replaceAll(',', '').trim())
      if (Number.isFinite(num) && num > 0) return num
    }
  }
  return null
}

function computeJudgedItems(epNum, calls, scan, reveal, priceBenchmark) {
  const profiles = epNum >= 84 ? loadQuadrantContractProfiles(epNum) : null
  const byCode = new Map(scan.rows.map(row => [String(row.id), row]))
  const mismatches = []
  const items = calls.map(call => {
    const row = byCode.get(call.code), posted = reveal.last.find(r => r.code === call.code)
    const excessTotal = r4(row.excess_pp_vs_taiex_total_return)
    const computed = evaluateFridayPublishedVerdict({ episodeNumber: epNum, quadrant: call.quadrant, excessPp: excessTotal, profiles })
    if (epNum === 82) {
      if (!priceBenchmark || !Number.isFinite(priceBenchmark.return_pct)) fail('EP82_PRICE_INDEX', 'EP82 缺官方加權價指數，無法做雙口徑核對')
      const excessPrice = r4(r4(row.raw_pct) - priceBenchmark.return_pct)
      const priceVerdict = evaluateFridayPublishedVerdict({ episodeNumber: 82, quadrant: call.quadrant, excessPp: excessPrice })
      if (priceVerdict !== computed) mismatches.push(`${call.code} ${call.name}：總報酬算「${computed}」（${excessTotal}pp）與價指數算「${priceVerdict}」（${excessPrice}pp）不一致`)
    }
    if (posted.verdict !== computed) mismatches.push(`${call.code} ${call.name}：貼文寫「${posted.verdict}」、程式算「${computed}」（超額 ${excessTotal >= 0 ? '+' : ''}${excessTotal} 個百分點）`)
    return {
      stock: `${call.name} ${call.code}`, call_id: `EP${epNum}-${call.code}`, pos: call.pos, quadrant: call.quadrant,
      verdict: computed, verdict_source: SOURCE_NAME, price_start: row.close_start, price_end: row.close_end,
      raw_return_pct: row.raw_pct, return_pct: row.published_return_pct, excess_pp: excessTotal, case_status: 'closed',
    }
  })
  return { items, mismatches }
}

async function emitAlert(sendAlert, podcastDir, title, body, now) {
  if (!sendAlert) return { action: 'no_channel' }
  return sendAlert({ podcastDir, title, body, now, once: true })
}

async function withLedgerLock(podcastDir, fn) {
  const lockPath = path.join(podcastDir, 'data', '.friday-published.lock')
  fs.mkdirSync(path.dirname(lockPath), { recursive: true })
  const fd = fs.openSync(lockPath, 'a')
  try {
    const deadline = Date.now() + 10_000
    for (;;) {
      const res = tryRuntimeFlock(fd)
      if (res.locked) return await fn()
      if (!res.busy) throw new Error(`FRIDAY_PUBLISHED_LOCK_ERROR:${res.error}`)
      if (Date.now() >= deadline) throw new Error('FRIDAY_PUBLISHED_LOCK_BUSY')
      await new Promise(resolve => setTimeout(resolve, 25))
    }
  } finally { fs.closeSync(fd) }
}

const defaultFetchOfficialList = () => Promise.all(Object.entries(OFFICIAL).map(async ([market, url]) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok || res.url !== url) throw new Error(`官方清單 HTTP／redirect 失敗：${market}`)
  const receipt = encode({ status: res.status, final_url: res.url, redirect_chain: [], body_base64: Buffer.from(await res.arrayBuffer()).toString('base64'), fetched_at: new Date().toISOString() })
  return { market, url, fetch_receipt_base64: Buffer.from(receipt).toString('base64'), fetch_receipt_sha256: sha(receipt) }
})).then(sources => ({ sources }))

const readHistory = dir => {
  const file = path.join(dir, 'tools', 'biaotai-history.json')
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { schema_version: 1, weeks: [] }
}

async function handleFetchError(stateFile, epUpper, error, podcastDir, sendAlert, now, write) {
  let firstMs = now.getTime()
  if (fs.existsSync(stateFile)) {
    try { const t = Date.parse(JSON.parse(fs.readFileSync(stateFile, 'utf8')).first_failed_at); if (Number.isFinite(t)) firstMs = Math.min(firstMs, t) }
    catch { /* corrupted tracker resets gracefully */ }
  } else if (write) {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true })
    fs.writeFileSync(stateFile, encode({ first_failed_at: now.toISOString() }))
  }
  if (now.getTime() - firstMs < FETCH_GRACE_MS) return { status: 'FETCH_PENDING', episode: epUpper, error: error.message }
  if (write) await emitAlert(sendAlert, podcastDir, '週五圖卡官方價格抓取逾時', `${epUpper} 連續超過 24 小時抓不到官方價格：${error.message}`, now)
  return { status: 'FETCH_FAILED', episode: epUpper, error: error.message }
}

export async function recordFridayPublished({
  podcastDir, receivedRoot = path.join(podcastDir, 'data', 'drive-received'), episodeArg,
  write = false, now = new Date(), officialListPath = null, fetchOfficialList = defaultFetchOfficialList,
  fetcher = fetchOfficial, sendAlert = null, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
}) {
  if (!/^ep[1-9]\d*$/u.test(episodeArg ?? '')) throw new Error('episode 必須是 ep<正整數>')
  const ep = episodeArg, epNum = Number(ep.slice(2)), epUpper = ep.toUpperCase()
  const reject = async (status, title, reason, extra = {}) => {
    if (write) await emitAlert(sendAlert, podcastDir, title, reason, now)
    return { status, episode: epUpper, reason, ...extra }
  }
  const registryRaw = fs.readFileSync(path.join(podcastDir, 'episode-registry.json'))
  const registry = JSON.parse(registryRaw), sourceEntry = registry.episodes?.[ep]
  if (sourceEntry?.slot_type !== 'fri' || sourceEntry.status === 'cancelled') return { status: 'NOT_APPLICABLE', episode: epUpper, reason: 'SOURCE_NOT_ACTIVE_FRIDAY' }
  const revealInfo = resolveRevealEpisode(registry, sourceEntry)
  if (revealInfo.status === 'WAITING') return revealInfo
  if (revealInfo.status !== 'OK') return reject(revealInfo.status, '週五圖卡入帳暫停', `${epUpper}：${revealInfo.reason}`)
  const { revealEp, revealEntry } = revealInfo
  const sourceFile = latestPublishedFile(receivedRoot, ep), revealFile = latestPublishedFile(receivedRoot, revealEp)
  if (!sourceFile || !revealFile) return { status: 'WAITING', episode: epUpper, reason: 'MISSING_PUBLISHED_FILE' }
  const dates = windows({ episodes: { [ep]: sourceEntry } }, ep, null, confirmedDualMarketClosure)
  dates.reveal_episode = revealEp.toUpperCase()
  if (now.getTime() < Date.parse(`${dates.recording_close_window.end}T13:30:00+08:00`)) return { status: 'WAITING', episode: epUpper, reason: 'WINDOW_NOT_CLOSED' }

  const run = async () => {
    const txArgs = [ep, sourceFile.path, revealFile.path]
    const sourceRaw = fs.readFileSync(sourceFile.path), revealRaw = fs.readFileSync(revealFile.path)
    const prior = (readHistory(podcastDir)[HISTORY_KEY] ?? []).find(row => row.episode === epUpper)
    const resultFile = path.join(podcastDir, ep, SOURCE_NAME, 'result.json'), scoringFile = path.join(podcastDir, revealEp, 'scoring-population.json')
    if (prior && fs.existsSync(resultFile) && fs.existsSync(scoringFile)) {
      const savedResult = readJson(resultFile, 'result.json')
      if (savedResult.source_sha256 === sha(sourceRaw) && savedResult.reveal_sha256 === sha(revealRaw)) return { status: 'ALREADY_RECORDED', episode: epUpper }
      let same = false
      try {
        const s = JSON.parse(sourceRaw), r = JSON.parse(revealRaw)
        const sCalls = validatePairAndText(s, r, ep, revealEp, now.getTime())
        const oldSet = savedResult.items.map(i => `${i.pos}|${i.call_id.split('-')[1]}|${i.stock.replace(/\s+\d{4}$/u, '')}|${i.verdict}`).sort()
        const newSet = sCalls.map(c => `${c.pos}|${c.code}|${c.name}|${r.last.find(x => x.code === c.code)?.verdict}`).sort()
        same = isDeepStrictEqual(oldSet, newSet)
      } catch { same = false }
      return same ? { status: 'ALREADY_RECORDED', episode: epUpper }
        : reject('POST_LEDGER_DRIFT', '週五圖卡入帳後異動', `${epUpper} 已入帳後收到新檔（${sourceFile.name}／${revealFile.name}），名單或判定與原帳不同；帳本未動，請人工確認。`)
    }
    if (write && resumeTransaction(podcastDir, ep, SOURCE_NAME, txArgs)) return { status: 'RECORDED', episode: epUpper, reveal_episode: dates.reveal_episode, resumed: true }

    let source, reveal, calls
    try {
      source = JSON.parse(sourceRaw.toString('utf8')); reveal = JSON.parse(revealRaw.toString('utf8'))
      calls = validatePairAndText(source, reveal, ep, revealEp, now.getTime())
    } catch (error) { return reject('INVALID', '週五圖卡核對未過', `${epUpper}：${error.message}`) }

    const fetchStateFile = path.join(podcastDir, 'data', 'production-notify', 'friday-published-fetch', `${ep}.json`)
    const fetchDeadline = timeoutMs > 0 ? Date.now() + timeoutMs : null
    const remMs = () => fetchDeadline === null ? null : Math.max(1, fetchDeadline - Date.now())
    let officialList, scan, priceBenchmark = null
    try {
      officialList = officialListPath ? readJson(officialListPath, 'official-list') : await withTimeout(fetchOfficialList(), remMs())
      calls = validateOfficialNames(calls, officialList)
    } catch (error) {
      if (['OFFICIAL', 'INVALID_JSON'].includes(error.code)) return reject('INVALID', '週五圖卡核對未過', `${epUpper}：${error.message}`)
      return handleFetchError(fetchStateFile, epUpper, error, podcastDir, sendAlert, now, write)
    }

    const lock = {
      episode: dates.reveal_episode, scoring_population: { codes: calls.map(c => c.code) },
      evaluation_window: { start: dates.window.start, end: dates.window.end },
      price_window: { start_rule: 'previous_trading_session(evaluation_window.start)', start_expected: dates.recording_close_window.start, end: dates.recording_close_window.end },
    }
    const priceCloses = {}
    const wrappedFetcher = async (url, key, opts) => {
      const res = await fetcher(url, key, opts)
      if (epNum === 82 && url.includes('/rwd/zh/afterTrading/MI_INDEX')) {
        for (const d of [dates.recording_close_window.start, dates.recording_close_window.end]) {
          const val = extractPriceIndexClose(res.json, d); if (val !== null) priceCloses[d] = val
        }
      }
      return res
    }
    if (calls.length > 0) {
      try {
        scan = await withTimeout(collectLockedScan({ episodeArg: revealEp, lock, sourceCalls: calls.map(c => ({ code: c.code, name: c.name, market: c.market === 'twse' ? 'TWSE' : 'TPEx' })), fetcher: wrappedFetcher, podcastDir, mainline: true }), remMs())
        const ps = priceCloses[dates.recording_close_window.start], pe = priceCloses[dates.recording_close_window.end]
        if (epNum === 82 && ps && pe) priceBenchmark = { name: '發行量加權股價指數', start_date: dates.recording_close_window.start, start_value: ps, end_date: dates.recording_close_window.end, end_value: pe, return_pct: r4(((pe / ps) - 1) * 100) }
      } catch (error) { return handleFetchError(fetchStateFile, epUpper, error, podcastDir, sendAlert, now, write) }
    } else scan = { meta: { price_window: { start: dates.recording_close_window.start, end: dates.recording_close_window.end }, benchmark: null }, rows: [] }
    if (write && fs.existsSync(fetchStateFile)) fs.unlinkSync(fetchStateFile)

    let judged
    try { judged = computeJudgedItems(epNum, calls, scan, reveal, priceBenchmark) }
    catch (error) { return reject('INVALID', '週五圖卡核對未過', `${epUpper}：${error.message}`) }
    if (judged.mismatches.length) return reject('MISMATCH', '週五圖卡核對未過', `${epUpper} 核對不符：${judged.mismatches.join('；')}`, { mismatches: judged.mismatches })

    const expectedStrip = Object.fromEntries(VERDICTS.map(v => [v, judged.items.filter(i => i.verdict === v).length]))
    const denom = expectedStrip['大中'] + expectedStrip['中'] + expectedStrip['失準']
    const scoring = {
      episode: dates.reveal_episode, call_episode: epUpper, reveal_date: revealEntry.air_date,
      source: SOURCE_NAME, forecast_role_policy: 'quadrants-v2', expected_strip: expectedStrip,
      hit_rate_pct: denom ? Number(((expectedStrip['大中'] + expectedStrip['中']) / denom * 100).toFixed(1)) : null,
      price_window: dates.recording_close_window, benchmark_return_pct: scan.meta?.benchmark?.return_pct ?? null,
      benchmark: epNum === 82 ? 'TAIEX 發行量加權股價報酬指數與價指數雙口徑一致' : 'TAIEX 發行量加權股價報酬指數（含股利）',
      items: judged.items,
    }
    if (!write) return { status: 'PREVIEW_PASS', episode: epUpper, reveal_episode: dates.reveal_episode, scoring_population: scoring }
    const officialListBytes = encode(officialList), scoringBytes = encode(scoring)
    const officialPricesBytes = encode({ lock, reveal_scan: scan, ...(priceBenchmark ? { price_index_benchmark: priceBenchmark } : {}) })
    const resultDoc = {
      schema: 'friday-published-result/v1', episode: epUpper, reveal_episode: dates.reveal_episode, source: SOURCE_NAME, recorded_at: now.toISOString(),
      source_file: sourceFile.name, source_sha256: sha(sourceRaw), reveal_file: revealFile.name, reveal_sha256: sha(revealRaw),
      registry_sha256: sha(registryRaw), official_list_sha256: sha(officialListBytes),
      official_prices_sha256: sha(officialPricesBytes), scoring_sha256: sha(scoringBytes), items: judged.items,
    }
    const resultBytes = encode(resultDoc)
    const historyRow = { episode: epUpper, reveal_episode: dates.reveal_episode, source: SOURCE_NAME, source_sha256: resultDoc.source_sha256, reveal_sha256: resultDoc.reveal_sha256, result_sha256: sha(resultBytes), scoring_sha256: resultDoc.scoring_sha256 }
    fs.mkdirSync(path.join(podcastDir, ep), { recursive: true }); fs.mkdirSync(path.join(podcastDir, revealEp), { recursive: true })
    commitTransaction(podcastDir, ep, SOURCE_NAME, txArgs, {
      writes: {
        [`${ep}/${SOURCE_NAME}/source.json`]: sourceRaw, [`${ep}/${SOURCE_NAME}/reveal.json`]: revealRaw,
        [`${ep}/${SOURCE_NAME}/registry.json`]: registryRaw, [`${ep}/${SOURCE_NAME}/official-list.json`]: officialListBytes,
        [`${ep}/${SOURCE_NAME}/official-prices.json`]: officialPricesBytes, [`${ep}/${SOURCE_NAME}/result.json`]: resultBytes,
        [`${revealEp}/scoring-population.json`]: scoringBytes,
      },
      historyKey: HISTORY_KEY, historyEntry: historyRow,
    })
    return { status: 'RECORDED', episode: epUpper, reveal_episode: dates.reveal_episode, items: judged.items.length }
  }
  return write ? withLedgerLock(podcastDir, run) : run()
}

export function verifyFridayPublishedLedger({ podcastDir, episode }) {
  const ep = episode.toLowerCase(), epUpper = ep.toUpperCase(), epNum = Number(ep.slice(2))
  const rows = (JSON.parse(regularBytes(podcastDir, 'tools/biaotai-history.json'))[HISTORY_KEY] ?? []).filter(r => r.episode === epUpper)
  if (rows.length !== 1) fail('HISTORY', `${epUpper} friday_published_results 筆數非 1`)
  const entry = rows[0], revealEp = String(entry.reveal_episode).toLowerCase()
  const read = rel => regularBytes(podcastDir, rel)
  const resultRaw = read(`${ep}/${SOURCE_NAME}/result.json`), sourceRaw = read(`${ep}/${SOURCE_NAME}/source.json`)
  const revealRaw = read(`${ep}/${SOURCE_NAME}/reveal.json`), officialRaw = read(`${ep}/${SOURCE_NAME}/official-list.json`)
  const pricesRaw = read(`${ep}/${SOURCE_NAME}/official-prices.json`), regRaw = read(`${ep}/${SOURCE_NAME}/registry.json`)
  const scoringRaw = read(`${revealEp}/scoring-population.json`)
  const result = JSON.parse(resultRaw)
  for (const [actual, expected, name] of [
    [sha(resultRaw), entry.result_sha256, 'result.json'], [sha(sourceRaw), entry.source_sha256, 'source.json'], [sha(sourceRaw), result.source_sha256, 'source.json'],
    [sha(revealRaw), entry.reveal_sha256, 'reveal.json'], [sha(revealRaw), result.reveal_sha256, 'reveal.json'], [sha(regRaw), result.registry_sha256, 'registry.json'],
    [sha(officialRaw), result.official_list_sha256, 'official-list.json'], [sha(pricesRaw), result.official_prices_sha256, 'official-prices.json'],
    [sha(scoringRaw), entry.scoring_sha256, 'scoring-population.json'], [sha(scoringRaw), result.scoring_sha256, 'scoring-population.json'],
  ]) if (actual !== expected) fail('PIN', `${name} SHA 不符`)
  const source = JSON.parse(sourceRaw), reveal = JSON.parse(revealRaw), prices = JSON.parse(pricesRaw)
  const calls = validateOfficialNames(validatePairAndText(source, reveal, ep, revealEp, Date.parse(result.recorded_at)), JSON.parse(officialRaw))
  if (calls.length > 0) validateRevealScanContract(prices.reveal_scan, prices.lock)
  const judged = computeJudgedItems(epNum, calls, prices.reveal_scan, reveal, prices.price_index_benchmark ?? null)
  if (judged.mismatches.length) fail('MISMATCH', judged.mismatches.join('；'))
  const scoring = JSON.parse(scoringRaw)
  if (!isDeepStrictEqual(result.items, judged.items) || scoring.source !== SOURCE_NAME || !isDeepStrictEqual(scoring.items, judged.items)) fail('PIN', '結果與離線重算不符')
  return { episode: ep, reveal_episode: entry.reveal_episode, status: 'VERIFIED', items: judged.items.length }
}
