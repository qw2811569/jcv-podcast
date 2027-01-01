// Record & offline-verify Friday carousel posts using the published image+caption payloads.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { collectLockedScan, validateRevealScanContract } from '../collect-reveal-scan.mjs'
import { regularBytes } from './friday-release-route.mjs'
import { hitRateExcludingTies } from './hit-rate.mjs'
import { confirmedDualMarketClosure } from './market-closure.mjs'
import { fetchOfficial, podcastDir as defaultPodcastDir } from './market-fetch.mjs'
import { OFFICIAL, commitTransaction, finishTransaction, officialCompanies, windows } from './owner-ruled-card.mjs'
import { loadQuadrantContractProfiles } from './quadrant-contract-profiles.mjs'
import { tryRuntimeFlock } from './runtime-flock.mjs'
import { cmpHolds, parseCmp } from './threshold-grammar.mjs'

export const SCHEMA = 'friday-published/v1'
export const SOURCE_NAME = 'friday-published'
export const HISTORY_KEY = 'friday_published_results'
export const POSITIONS = Object.freeze(['偷偷埋伏', '追高別上', '流出要避', '看戲別當佈局'])
export const POSITION_TO_QUADRANT = Object.freeze({ 偷偷埋伏: 1, 追高別上: 2, 流出要避: 3, 看戲別當佈局: 4 })

const VERDICTS = ['大中', '中', '失準', '平手']
const VERDICT_ALIASES = new Map([['沒中', '失準']])
const UNKNOWN_VERDICTS = ['沒有中', '不中', '未中', '沒準', '不準', '輸', '贏', '錯']
const UNKNOWN_VERDICT_PAT = [...UNKNOWN_VERDICTS]
  .sort((a, b) => b.length - a.length)
  .join('|')
const UNKNOWN_VERDICT_TOKEN = `(?:${UNKNOWN_VERDICT_PAT})(?:了|(?![\\p{Script=Han}]))`
const MULTI_CHAR_VERDICTS = [...VERDICTS, ...VERDICT_ALIASES.keys()]
  .filter(v => v.length > 1)
  .sort((a, b) => b.length - a.length)
  .join('|')
const FILE_RE = /^friday-published(?:-([2-9]|[1-9]\d+))?\.json$/u
const TZ_ISO_RE = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u
const FETCH_GRACE_MS = 24 * 3600_000
const VERDICT_TOKEN_RE = new RegExp(
  `(?:${MULTI_CHAR_VERDICTS}|(?<![\\p{Script=Han}])中(?![\\p{Script=Han}])|(?<=[算判是開全都部])中(?!(?!的)\\p{Script=Han}))`,
  'gu',
)
const ANY_VERDICT_PAT = `${MULTI_CHAR_VERDICTS}|${UNKNOWN_VERDICT_TOKEN}|中(?!(?!的)\\p{Script=Han})`
const VERDICT_COUNT_RE = new RegExp(
  `(?<![\\d./%])(\\d{1,2})(?!\\d)\\s*(?:檔\\s*)?(${ANY_VERDICT_PAT})`,
  'gu',
)
const VERDICT_AFTER_STOCK_RE = new RegExp(
  `^[\\s,，:：、()（）]*(${ANY_VERDICT_PAT})(?!\\s*[:：])`,
  'u',
)
const POS_RE = new RegExp(POSITIONS.join('|'), 'gu')
const HEX64_RE = /^[0-9a-f]{64}$/u

/**
 * @param {unknown} value
 * @returns {string | null}
 */
export function canonicalFridayVerdict(value) {
  if (typeof value !== 'string') return null
  const mapped = VERDICT_ALIASES.get(value) ?? value
  return VERDICTS.includes(mapped) ? mapped : null
}

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const encode = value => `${JSON.stringify(value, null, 2)}\n`
const r4 = value => Number(Number(value).toFixed(4))
const nonEmpty = value => typeof value === 'string' && value.trim().length > 0

function shiftDay(day, n) {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function fail(code, message) {
  throw Object.assign(new Error(message), { code })
}

function readJson(file, label) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    fail('INVALID_JSON', `${label} JSON 格式無法解析`)
  }
}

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
  const normNames = allNames.map(n => n.normalize('NFKC'))
  const fileCounts = Object.fromEntries(VERDICTS.map(v => [v, 0]))
  for (const row of reveal.last) {
    const canonical = canonicalFridayVerdict(row.verdict)
    if (canonical !== null) fileCounts[canonical] += 1
  }
  const byName = new Map(calls.map(c => {
    const rawVerdict = reveal.last.find(r => r.code === c.code).verdict
    return [
      c.name.normalize('NFKC'),
      { call: c, rawVerdict, verdict: canonicalFridayVerdict(rawVerdict) },
    ]
  }))
  const matchedCodes = new Set()
  for (const alt of reveal.alt_texts) {
    const normAlt = alt.normalize('NFKC')
    const { masked: altMasked, hits: altHits } = maskStockNames(normAlt, normNames)
    for (const m of altMasked.matchAll(VERDICT_COUNT_RE)) {
      const canonical = canonicalFridayVerdict(m[2])
      if (canonical === null) {
        fail('TEXT', `開獎篇替代文字統計「${m[1]} ${m[2]}」使用了不認得的判定「${m[2]}」`)
      }
      if (Number(m[1]) !== fileCounts[canonical]) {
        fail('TEXT', `開獎篇替代文字統計「${m[1]} ${m[2]}」與檔案（${fileCounts[canonical]}）不符`)
      }
    }
    /** @type {Set<number>} */
    const directHitStarts = new Set()
    for (const hit of altHits) {
      const entry = byName.get(hit.name)
      if (!entry) continue
      const direct = VERDICT_AFTER_STOCK_RE.exec(altMasked.slice(hit.end))
      if (!direct) continue
      const found = direct[1]
      const canonical = canonicalFridayVerdict(found)
      if (canonical === null) {
        fail('TEXT', `開獎篇替代文字 ${entry.call.name} 寫了不認得的判定「${found}」`)
      }
      if (canonical !== entry.verdict) {
        fail('TEXT', `開獎篇替代文字 ${entry.call.name} 寫「${found}」，與檔案「${entry.rawVerdict}」不符`)
      }
      matchedCodes.add(entry.call.code)
      directHitStarts.add(hit.start)
    }
    for (const cm of normAlt.matchAll(/[^\n。；;]+/gu)) {
      const clause = cm[0]
      const clauseStart = cm.index ?? 0
      const { masked, hits } = maskStockNames(clause, normNames)
      const tokens = hits.length
        ? [...masked.matchAll(VERDICT_TOKEN_RE)].map(m => ({
          start: m.index,
          end: m.index + m[0].length,
          verdict: m[0],
        }))
        : []
      for (const hit of hits) {
        if (directHitStarts.has(clauseStart + hit.start)) continue
        const entry = tokens.length ? byName.get(hit.name) : null
        if (!entry) continue
        const after = tokens.find(t => t.start >= hit.end)
        const found = after ? after.verdict : tokens.filter(t => t.end <= hit.start).at(-1)?.verdict ?? null
        if (found === null) continue
        if (canonicalFridayVerdict(found) !== entry.verdict) {
          fail('TEXT', `開獎篇替代文字 ${entry.call.name} 寫「${found}」，與檔案「${entry.rawVerdict}」不符`)
        }
        matchedCodes.add(entry.call.code)
      }
    }
  }
  for (const call of calls) {
    if (!matchedCodes.has(call.code)) {
      fail('TEXT', `開獎篇替代文字找不到 ${call.name} 對應判定「${reveal.last.find(r => r.code === call.code).verdict}」`)
    }
  }
}

export function latestPublishedFile(receivedRoot, episode) {
  const dir = path.join(receivedRoot, episode, 'cards', 'published')
  if (!fs.existsSync(dir)) return null
  const found = fs.readdirSync(dir)
    .map(name => ({ name, m: FILE_RE.exec(name), path: path.join(dir, name) }))
    .filter(x => x.m && fs.statSync(x.path).isFile())
    .map(x => ({ name: x.name, path: x.path, rev: x.m[1] ? Number(x.m[1]) : 1 }))
  return found.length ? found.sort((a, b) => a.rev - b.rev).at(-1) : null
}

function validatePost(doc, expectedEp, nowMs, label) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    fail('SCHEMA', `${label}根節點必須是物件`)
  }
  for (const [k, v] of [['schema', SCHEMA], ['episode', expectedEp.toUpperCase()], ['platform', 'instagram']]) {
    if (doc[k] !== v) fail('SCHEMA', `${label}${k} 必須是 ${v}`)
  }
  if (!nonEmpty(doc.publication_id)) fail('SCHEMA', `${label}缺 publication_id`)
  const p = doc.published_at
  const validCal = nonEmpty(p)
    && TZ_ISO_RE.test(p)
    && Number.isFinite(Date.parse(p))
    && new Date(`${p.slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10) === p.slice(0, 10)
  if (!validCal) fail('SCHEMA', `${label}published_at 須為有效且含時區的 ISO 時間`)
  if (Date.parse(p) > nowMs) fail('SCHEMA', `${label}published_at 不可在未來`)
  if (!nonEmpty(doc.caption)) fail('SCHEMA', `${label}缺 caption`)
  if (!Array.isArray(doc.alt_texts) || !doc.alt_texts.length || !doc.alt_texts.every(x => typeof x === 'string')) {
    fail('SCHEMA', `${label}缺 alt_texts 或型別錯誤`)
  }
  if (!Array.isArray(doc.last) || !Array.isArray(doc.next)) {
    fail('SCHEMA', `${label}last/next 必須是陣列`)
  }
}

function validateNextRows(rows, label) {
  const seenPos = new Map()
  const seenCodes = new Set()
  const calls = []
  for (const [i, row] of rows.entries()) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      fail('ROSTER', `${label}next[${i}] 必須是物件`)
    }
    if (!POSITIONS.includes(row.pos)) {
      fail('ROSTER', `${label}next[${i}].pos 無效`)
    }
    if (!nonEmpty(row.name)) {
      fail('ROSTER', `${label}next[${i}].name 缺失`)
    }
    if (!Object.hasOwn(row, 'code')) {
      fail('ROSTER', `${label}next[${i}].code 缺失`)
    }
    const list = seenPos.get(row.pos) ?? []
    list.push(row)
    seenPos.set(row.pos, list)
    const isEmpty = row.name === '空手'
    if (row.code === null) {
      if (!isEmpty) fail('ROSTER', `${label}next[${i}].code 為 null 但名稱「${row.name}」不是空手`)
      continue
    }
    if (isEmpty) fail('ROSTER', `${label}next[${i}]「空手」的 code 必須是 null`)
    if (typeof row.code !== 'string' || !/^\d{4}$/u.test(row.code)) {
      fail('ROSTER', `${label}next[${i}].code 無效：${String(row.code)}`)
    }
    if (seenCodes.has(row.code)) fail('ROSTER', `${label}next 代號重複：${row.code}`)
    seenCodes.add(row.code)
    calls.push({ pos: row.pos, quadrant: POSITION_TO_QUADRANT[row.pos], code: row.code, name: row.name })
  }
  for (const pos of POSITIONS) {
    const entries = seenPos.get(pos)
    if (!entries?.length) fail('ROSTER', `${label}next 缺位置：${pos}`)
    if (entries.length > 1 && entries.some(r => r.code === null)) {
      fail('ROSTER', `${label}next 位置 ${pos} 混用空手與個股`)
    }
  }
  return calls
}

function validateLastRows(rows, label) {
  const seen = new Set()
  for (const [i, row] of rows.entries()) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      fail('ROSTER', `${label}last[${i}] 必須是物件`)
    }
    if (!POSITIONS.includes(row.pos)) {
      fail('ROSTER', `${label}last[${i}].pos 無效`)
    }
    if (typeof row.code !== 'string' || !/^\d{4}$/u.test(row.code)) {
      fail('ROSTER', `${label}last[${i}].code 無效`)
    }
    if (!nonEmpty(row.name)) {
      fail('ROSTER', `${label}last[${i}].name 缺失`)
    }
    if (canonicalFridayVerdict(row.verdict) === null) {
      fail('ROSTER', `${label}last[${i}].verdict 無效：${String(row.verdict)}`)
    }
    const k = `${row.pos}|${row.code}|${row.name}`
    if (seen.has(k)) fail('ROSTER', `${label}last 重複：${row.code} ${row.name}`)
    seen.add(k)
  }
  return seen
}

function validateSinglePublished(raw, ep, nowMs) {
  let doc
  try {
    doc = JSON.parse(raw.toString('utf8'))
  } catch {
    fail('INVALID_JSON', 'JSON 格式無法解析')
  }
  validatePost(doc, ep, nowMs, '')
  validateNextRows(doc.next, '')
  validateLastRows(doc.last, '')
  return doc
}

function validateSourceAltPositions(source, calls) {
  if (!calls.length) return
  const rosterAlts = source.alt_texts
    .map(alt => alt.normalize('NFKC'))
    .filter(alt => POSITIONS.every(pos => alt.includes(pos)))
  if (!rosterAlts.length) {
    fail('TEXT', '名單篇替代文字看不出哪一檔在哪一格')
  }
  const byName = new Map(calls.map(c => [c.name.normalize('NFKC'), c]))
  const normNames = [
    ...new Set([
      ...calls.map(c => c.name.normalize('NFKC')),
      ...(source.last ?? []).map(r => r?.name).filter(nonEmpty).map(n => n.normalize('NFKC')),
    ]),
  ]
  const matchedCodes = new Set()
  for (const alt of rosterAlts) {
    const { hits } = maskStockNames(alt, normNames)
    const posHits = [...alt.matchAll(POS_RE)].map(m => ({ pos: m[0], start: m.index, end: m.index + m[0].length }))
    for (const hit of hits) {
      const call = byName.get(hit.name)
      if (!call) continue
      const prevPos = posHits.filter(p => p.end <= hit.start).at(-1)
      if (!prevPos) {
        fail('TEXT', `名單篇替代文字看不出哪一檔在哪一格（${call.name} 前方無位置名稱）`)
      }
      if (prevPos.pos !== call.pos) {
        fail('TEXT', `名單篇替代文字 ${call.name} 寫在「${prevPos.pos}」，與檔案「${call.pos}」不符`)
      }
      matchedCodes.add(call.code)
    }
  }
  for (const call of calls) {
    if (!matchedCodes.has(call.code)) {
      fail('TEXT', `名單篇替代文字看不出哪一檔在哪一格（缺 ${call.name}）`)
    }
  }
}

function validatePairAndText(source, reveal, ep, revealEp, nowMs) {
  validatePost(source, ep, nowMs, '名單篇 ')
  validatePost(reveal, revealEp, nowMs, '開獎篇 ')
  const calls = validateNextRows(source.next, '名單篇 ')
  const revealNextCalls = validateNextRows(reveal.next, '開獎篇 ')
  const expectedKeys = new Set(calls.map(r => `${r.pos}|${r.code}|${r.name}`))
  const lastKeys = validateLastRows(reveal.last, '開獎篇 ')
  const missing = [...expectedKeys].filter(k => !lastKeys.has(k))
  const extra = [...lastKeys].filter(k => !expectedKeys.has(k))
  if (missing.length || extra.length) {
    fail('ROSTER', `名單與開獎篇不一致（缺：${missing.join('、') || '無'}；多：${extra.join('、') || '無'}）`)
  }
  const srcText = [source.caption, ...source.alt_texts].join('\n')
  const revText = [reveal.caption, ...reveal.alt_texts].join('\n')
  for (const call of calls) {
    if (!srcText.includes(call.name) || !srcText.includes(call.pos)) {
      fail('TEXT', `名單篇內文或替代文字缺 ${call.pos} ${call.name}`)
    }
    if (!revText.includes(call.name) || !revText.includes(call.pos)) {
      fail('TEXT', `開獎篇內文或替代文字缺 ${call.pos} ${call.name}`)
    }
  }
  validateSourceAltPositions(source, calls)
  const allNames = [...new Set([...calls.map(c => c.name), ...revealNextCalls.map(c => c.name)])]
  validateRevealAltVerdicts(reveal, calls, allNames)
  return calls
}

function validateOfficialNames(calls, officialList) {
  const companies = officialCompanies(officialList)
  const tpexAbbr = new Map()
  const tpex = officialList.sources?.find(s => s.market === 'tpex')
  if (tpex) {
    const receipt = JSON.parse(Buffer.from(tpex.fetch_receipt_base64, 'base64'))
    const rows = JSON.parse(Buffer.from(receipt.body_base64, 'base64'))
    for (const r of rows) {
      const code = String(r.SecuritiesCompanyCode ?? '')
      const abbr = nonEmpty(r.CompanyAbbreviation) ? r.CompanyAbbreviation.trim() : null
      if (/^\d{4}$/u.test(code) && abbr) tpexAbbr.set(code, abbr)
    }
  }
  return calls.map(call => {
    const official = companies.get(call.code)
    if (!official) fail('OFFICIAL', `官方清單查無代號 ${call.code} ${call.name}`)
    const accepted = [official.official_name, official.market === 'tpex' ? tpexAbbr.get(call.code) : null].filter(Boolean)
    if (!accepted.includes(call.name)) {
      fail('OFFICIAL', `官方名單名稱不符：${call.code} 貼文「${call.name}」官方「${accepted.join('／')}」`)
    }
    return { ...call, market: official.market }
  })
}

export function evaluateFridayPublishedVerdict({ episodeNumber, quadrant, excessPp, profiles = null }) {
  const excess = r4(excessPp)
  if (!Number.isFinite(excess)) throw new Error('excessPp 非有限數')
  if (episodeNumber === 82) {
    if (Math.abs(excess) <= 10) return '平手'
    if (quadrant === 1) return excess > 10 ? '中' : '失準'
    return excess < -10 ? '中' : '失準'
  }
  if (episodeNumber < 84) {
    throw new Error(`EP${episodeNumber} 不在 friday-published 適用範圍（僅 EP82 與 EP84 起）`)
  }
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
  if (exact.length === 1) {
    return { status: 'OK', revealEp: exact[0][0], revealEntry: exact[0][1] }
  }
  return {
    status: 'NON_CONSECUTIVE_FRIDAY',
    reason: `EP${sourceEntry.episode} 後的週五集取消或不是差 7 天（預期 ${targetAir}）`,
  }
}

function computeJudgedItems(epNum, calls, scan, reveal) {
  const profiles = epNum >= 84 ? loadQuadrantContractProfiles(epNum) : null
  const byCode = new Map(scan.rows.map(row => [String(row.id), row]))
  const mismatches = []
  const items = calls.map(call => {
    const row = byCode.get(call.code)
    const posted = reveal.last.find(r => r.code === call.code)
    const excessTotal = r4(row.excess_pp_vs_taiex_total_return)
    const computed = evaluateFridayPublishedVerdict({
      episodeNumber: epNum,
      quadrant: call.quadrant,
      excessPp: excessTotal,
      profiles,
    })
    if (canonicalFridayVerdict(posted.verdict) !== computed) {
      const sign = excessTotal >= 0 ? '+' : ''
      mismatches.push(`${call.code} ${call.name}：貼文寫「${posted.verdict}」、程式算「${computed}」（超額 ${sign}${excessTotal} 個百分點）`)
    }
    return {
      stock: `${call.name} ${call.code}`,
      call_id: `EP${epNum}-${call.code}`,
      pos: call.pos,
      quadrant: call.quadrant,
      verdict: computed,
      verdict_source: SOURCE_NAME,
      price_start: row.close_start,
      price_end: row.close_end,
      raw_return_pct: row.raw_pct,
      return_pct: row.published_return_pct,
      excess_pp: excessTotal,
      case_status: 'closed',
    }
  })
  return { items, mismatches }
}

function scanRawHashes(scan) {
  const hashes = new Set()
  const add = h => {
    if (typeof h === 'string' && HEX64_RE.test(h)) hashes.add(h)
  }
  for (const e of scan.meta?.trading_calendar?.observations ?? []) {
    add(e.twse_source_sha256)
    add(e.tpex_source_sha256)
  }
  for (const h of scan.meta?.benchmark?.raw_sha256 ?? []) add(h)
  for (const r of scan.rows ?? []) {
    for (const s of r.source_trace ?? []) {
      const list = Array.isArray(s.raw_sha256) ? s.raw_sha256 : [s.raw_sha256]
      list.forEach(add)
    }
  }
  for (const s of scan.meta?.corporate_action_exclusion_checks?.sources ?? []) add(s.raw_sha256)
  return [...hashes].sort()
}

function emitAlert(sendAlert, podcastDir, title, body, now) {
  if (!sendAlert) return Promise.resolve({ action: 'no_channel' })
  return sendAlert({ podcastDir, title, body, now, once: true })
}

function readHistory(dir) {
  const file = path.join(dir, 'tools', 'biaotai-history.json')
  if (!fs.existsSync(file)) return { schema_version: 1, weeks: [] }
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function checkHistoryCanonical(podcastDir) {
  const histFile = path.join(podcastDir, 'tools', 'biaotai-history.json')
  if (!fs.existsSync(histFile)) return true
  const histRaw = fs.readFileSync(histFile, 'utf8')
  return encode(JSON.parse(histRaw)) === histRaw
}

async function withLedgerLock(podcastDir, fn) {
  const lockPath = path.join(podcastDir, 'data', '.friday-published.lock')
  fs.mkdirSync(path.dirname(lockPath), { recursive: true })
  const fd = fs.openSync(lockPath, 'a')
  try {
    for (const deadline = Date.now() + 10_000; ; ) {
      const res = tryRuntimeFlock(fd)
      if (res.locked) return await fn()
      if (!res.busy) throw new Error(`FRIDAY_PUBLISHED_LOCK_ERROR:${res.error}`)
      if (Date.now() >= deadline) throw new Error('FRIDAY_PUBLISHED_LOCK_BUSY')
      await new Promise(resolve => setTimeout(resolve, 25))
    }
  } finally {
    fs.closeSync(fd)
  }
}

async function defaultFetchOfficialList() {
  const sources = await Promise.all(Object.entries(OFFICIAL).map(async ([market, url]) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
    if (!res.ok || res.url !== url) throw new Error(`官方清單 HTTP／redirect 失敗：${market}`)
    const receipt = encode({
      status: res.status,
      final_url: res.url,
      redirect_chain: [],
      body_base64: Buffer.from(await res.arrayBuffer()).toString('base64'),
      fetched_at: new Date().toISOString(),
    })
    return {
      market,
      url,
      fetch_receipt_base64: Buffer.from(receipt).toString('base64'),
      fetch_receipt_sha256: sha(receipt),
    }
  }))
  return { sources }
}

/**
 * 組裝 friday-published 開獎計分物件（R02 正本，共用 lib/hit-rate.mjs）。
 * @param {{ episode: string, callEpisode: string, revealDate: string, items: Array<{ verdict: string }>, priceWindow: unknown, benchmarkReturnPct: number | null }} params
 */
export function buildFridayPublishedScoring({ episode, callEpisode, revealDate, items, priceWindow, benchmarkReturnPct }) {
  const expectedStrip = Object.fromEntries(VERDICTS.map(v => [v, items.filter(i => i.verdict === v).length]))
  const rawHitRate = hitRateExcludingTies({ hit: expectedStrip['大中'] + expectedStrip['中'], miss: expectedStrip['失準'] })
  return {
    episode,
    call_episode: callEpisode,
    reveal_date: revealDate,
    source: SOURCE_NAME,
    forecast_role_policy: 'quadrants-v2',
    expected_strip: expectedStrip,
    hit_rate_pct: rawHitRate === null ? null : Number(rawHitRate.toFixed(1)),
    price_window: priceWindow,
    benchmark_return_pct: benchmarkReturnPct,
    benchmark: 'TAIEX 發行量加權股價報酬指數（含股利）',
    items,
  }
}

export async function recordFridayPublished({
  podcastDir,
  receivedRoot = path.join(podcastDir, 'data', 'drive-received'),
  episodeArg,
  write = false,
  now = new Date(),
  officialListPath = null,
  fetchOfficialList = defaultFetchOfficialList,
  fetcher = fetchOfficial,
  sendAlert = null,
}) {
  if (!/^ep[1-9]\d*$/u.test(episodeArg ?? '')) throw new Error('episode 必須是 ep<正整數>')
  const ep = episodeArg
  const epNum = Number(ep.slice(2))
  const epUpper = ep.toUpperCase()
  const reject = async (status, title, reason, extra = {}) => {
    const alertRes = write ? await emitAlert(sendAlert, podcastDir, title, reason, now) : { action: 'preview' }
    return { status, episode: epUpper, reason, alert_action: alertRes?.action ?? 'unknown', ...extra }
  }
  const registryRaw = fs.readFileSync(path.join(podcastDir, 'episode-registry.json'))
  const registry = JSON.parse(registryRaw)
  const sourceEntry = registry.episodes?.[ep]
  if (sourceEntry?.slot_type !== 'fri' || sourceEntry.status === 'cancelled') {
    return { status: 'NOT_APPLICABLE', episode: epUpper, reason: 'SOURCE_NOT_ACTIVE_FRIDAY' }
  }
  const revealInfo = resolveRevealEpisode(registry, sourceEntry)
  if (revealInfo.status === 'WAITING') return revealInfo
  if (revealInfo.status !== 'OK') {
    return reject(revealInfo.status, '週五圖卡入帳暫停', `${epUpper}：${revealInfo.reason}`)
  }
  const { revealEp, revealEntry } = revealInfo
  const sourceFile = latestPublishedFile(receivedRoot, ep)
  const revealFile = latestPublishedFile(receivedRoot, revealEp)
  if (!sourceFile || !revealFile) {
    return { status: 'WAITING', episode: epUpper, reason: 'MISSING_PUBLISHED_FILE' }
  }
  const dates = windows({ episodes: { [ep]: sourceEntry } }, ep, null, confirmedDualMarketClosure)
  dates.reveal_episode = revealEp.toUpperCase()
  if (now.getTime() < Date.parse(`${dates.recording_close_window.end}T13:30:00+08:00`)) {
    return { status: 'WAITING', episode: epUpper, reason: 'WINDOW_NOT_CLOSED' }
  }

  const run = async () => {
    const txArgs = [ep, sourceFile.path, revealFile.path]
    const sourceRaw = fs.readFileSync(sourceFile.path)
    const revealRaw = fs.readFileSync(revealFile.path)
    const prior = (readHistory(podcastDir)[HISTORY_KEY] ?? []).find(row => row.episode === epUpper)
    const resultFile = path.join(podcastDir, ep, SOURCE_NAME, 'result.json')
    const scoringFile = path.join(podcastDir, revealEp, 'scoring-population.json')
    if (prior && fs.existsSync(resultFile) && fs.existsSync(scoringFile)) {
      const savedResult = readJson(resultFile, 'result.json')
      if (savedResult.source_sha256 === sha(sourceRaw) && savedResult.reveal_sha256 === sha(revealRaw)) {
        return { status: 'ALREADY_RECORDED', episode: epUpper }
      }
      let same = false
      /** @type {string | null} */
      let driftDetail = null
      try {
        const s = JSON.parse(sourceRaw)
        const r = JSON.parse(revealRaw)
        const sCalls = validatePairAndText(s, r, ep, revealEp, now.getTime())
        const oldSet = savedResult.items
          .map(i => `${i.pos}|${i.call_id.split('-')[1]}|${i.stock.replace(/\s+\d{4}$/u, '')}|${i.verdict}`)
          .sort()
        const newSet = sCalls
          .map(c => `${c.pos}|${c.code}|${c.name}|${canonicalFridayVerdict(r.last.find(x => x.code === c.code)?.verdict)}`)
          .sort()
        same = isDeepStrictEqual(oldSet, newSet)
      } catch (error) {
        same = false
        driftDetail = error instanceof Error ? error.message : String(error)
      }
      if (same) return { status: 'ALREADY_RECORDED', episode: epUpper }
      const detailSuffix = driftDetail ? `（${driftDetail}）` : ''
      return reject(
        'POST_LEDGER_DRIFT',
        '週五圖卡入帳後異動',
        `${epUpper} 已入帳後收到新檔（${sourceFile.name}／${revealFile.name}），名單、判定或貼文寫法與原帳不同${detailSuffix}；帳本未動，請人工確認。`,
      )
    }

    if (write && !checkHistoryCanonical(podcastDir)) {
      return reject(
        'HISTORY_FORMAT_DRIFT',
        '週五圖卡入帳暫停',
        `${epUpper}：biaotai-history.json 既有格式與重寫結果不同，為避免改動舊帳位元組已暫停入帳。`,
      )
    }

    if (write && !prior) {
      const txDir = path.join(podcastDir, ep, `.owner-ruled-${SOURCE_NAME}`)
      const planFile = path.join(txDir, 'plan.json')
      if (fs.existsSync(planFile)) {
        const plan = readJson(planFile, 'plan.json')
        finishTransaction(podcastDir, txDir, plan.request_sha256)
        return {
          status: 'RECORDED',
          episode: epUpper,
          reveal_episode: dates.reveal_episode,
          resumed: true,
        }
      }
    }

    let source
    let reveal
    let calls
    try {
      source = JSON.parse(sourceRaw.toString('utf8'))
      reveal = JSON.parse(revealRaw.toString('utf8'))
      calls = validatePairAndText(source, reveal, ep, revealEp, now.getTime())
    } catch (error) {
      return reject('INVALID', '週五圖卡核對未過', `${epUpper}：${error.message}`)
    }

    const fetchStateFile = path.join(podcastDir, 'data', 'production-notify', 'friday-published-fetch', `${ep}.json`)
    let firstMs = now.getTime()
    if (fs.existsSync(fetchStateFile)) {
      try {
        const t = Date.parse(JSON.parse(fs.readFileSync(fetchStateFile, 'utf8')).first_failed_at)
        if (Number.isFinite(t)) firstMs = Math.min(firstMs, t)
      } catch {
        // Ignore corrupted clock state and restart from now.
      }
    } else if (write) {
      fs.mkdirSync(path.dirname(fetchStateFile), { recursive: true })
      fs.writeFileSync(fetchStateFile, encode({ first_failed_at: now.toISOString() }))
    }
    const over24h = now.getTime() - firstMs >= FETCH_GRACE_MS
    if (over24h && write) {
      await emitAlert(
        sendAlert,
        podcastDir,
        '週五圖卡官方價格抓取逾時',
        `${epUpper} 連續超過 24 小時抓不到官方價格，請檢查官方網站或網路。`,
        now,
      )
    }

    let officialList
    let lock
    let scan
    try {
      officialList = officialListPath ? readJson(officialListPath, 'official-list') : await fetchOfficialList()
      calls = validateOfficialNames(calls, officialList)
      lock = {
        episode: dates.reveal_episode,
        scoring_population: { codes: calls.map(c => c.code) },
        evaluation_window: { start: dates.window.start, end: dates.window.end },
        price_window: {
          start_rule: 'previous_trading_session(evaluation_window.start)',
          start_expected: dates.recording_close_window.start,
          end: dates.recording_close_window.end,
        },
      }
      if (calls.length > 0) {
        scan = await collectLockedScan({
          episodeArg: revealEp,
          lock,
          sourceCalls: calls.map(c => ({ code: c.code, name: c.name, market: c.market === 'twse' ? 'TWSE' : 'TPEx' })),
          fetcher,
          podcastDir,
          mainline: true,
          now,
        })
      } else {
        scan = {
          meta: {
            price_window: { start: dates.recording_close_window.start, end: dates.recording_close_window.end },
            benchmark: null,
          },
          rows: [],
        }
      }
    } catch (error) {
      if (['OFFICIAL', 'INVALID_JSON'].includes(error.code)) {
        if (write && fs.existsSync(fetchStateFile)) fs.unlinkSync(fetchStateFile)
        return reject('INVALID', '週五圖卡核對未過', `${epUpper}：${error.message}`)
      }
      return { status: over24h ? 'FETCH_FAILED' : 'FETCH_PENDING', episode: epUpper, error: error.message }
    }
    if (write && fs.existsSync(fetchStateFile)) fs.unlinkSync(fetchStateFile)

    let judged
    try {
      judged = computeJudgedItems(epNum, calls, scan, reveal)
    } catch (error) {
      return reject('INVALID', '週五圖卡核對未過', `${epUpper}：${error.message}`)
    }
    if (judged.mismatches.length) {
      return reject(
        'MISMATCH',
        '週五圖卡核對未過',
        `${epUpper} 核對不符：${judged.mismatches.join('；')}`,
        { mismatches: judged.mismatches },
      )
    }

    const scoring = buildFridayPublishedScoring({
      episode: dates.reveal_episode,
      callEpisode: epUpper,
      revealDate: revealEntry.air_date,
      items: judged.items,
      priceWindow: dates.recording_close_window,
      benchmarkReturnPct: scan.meta?.benchmark?.return_pct ?? null,
    })
    if (!write) {
      return {
        status: 'PREVIEW_PASS',
        episode: epUpper,
        reveal_episode: dates.reveal_episode,
        scoring_population: scoring,
      }
    }

    const rawHashes = scanRawHashes(scan)
    if (fetcher === fetchOfficial && path.resolve(podcastDir) !== path.resolve(defaultPodcastDir)) {
      for (const h of rawHashes) {
        const dst = path.join(podcastDir, 'data', 'raw', `${h}.json`)
        const src = path.join(defaultPodcastDir, 'data', 'raw', `${h}.json`)
        if (!fs.existsSync(dst) && fs.existsSync(src)) {
          fs.mkdirSync(path.dirname(dst), { recursive: true })
          fs.copyFileSync(src, dst)
        }
      }
    }

    const officialListBytes = encode(officialList)
    const scoringBytes = encode(scoring)
    const officialPricesBytes = encode({ lock, reveal_scan: scan })
    const resultDoc = {
      schema: 'friday-published-result/v1',
      episode: epUpper,
      reveal_episode: dates.reveal_episode,
      source: SOURCE_NAME,
      recorded_at: now.toISOString(),
      source_file: sourceFile.name,
      source_sha256: sha(sourceRaw),
      reveal_file: revealFile.name,
      reveal_sha256: sha(revealRaw),
      registry_sha256: sha(registryRaw),
      official_list_sha256: sha(officialListBytes),
      official_prices_sha256: sha(officialPricesBytes),
      scoring_sha256: sha(scoringBytes),
      raw_sha256: rawHashes,
      items: judged.items,
    }
    const resultBytes = encode(resultDoc)
    const historyRow = {
      episode: epUpper,
      reveal_episode: dates.reveal_episode,
      source: SOURCE_NAME,
      source_sha256: resultDoc.source_sha256,
      reveal_sha256: resultDoc.reveal_sha256,
      result_sha256: sha(resultBytes),
      scoring_sha256: resultDoc.scoring_sha256,
    }
    fs.mkdirSync(path.join(podcastDir, ep), { recursive: true })
    fs.mkdirSync(path.join(podcastDir, revealEp), { recursive: true })
    commitTransaction(podcastDir, ep, SOURCE_NAME, txArgs, {
      writes: {
        [`${ep}/${SOURCE_NAME}/source.json`]: sourceRaw,
        [`${ep}/${SOURCE_NAME}/reveal.json`]: revealRaw,
        [`${ep}/${SOURCE_NAME}/registry.json`]: registryRaw,
        [`${ep}/${SOURCE_NAME}/official-list.json`]: officialListBytes,
        [`${ep}/${SOURCE_NAME}/official-prices.json`]: officialPricesBytes,
        [`${ep}/${SOURCE_NAME}/result.json`]: resultBytes,
        [`${revealEp}/scoring-population.json`]: scoringBytes,
      },
      historyKey: HISTORY_KEY,
      historyEntry: historyRow,
    })
    return { status: 'RECORDED', episode: epUpper, reveal_episode: dates.reveal_episode, items: judged.items.length }
  }
  return write ? withLedgerLock(podcastDir, run) : run()
}

export async function runPendingFridayPublished({
  podcastDir,
  receivedRoot = path.join(podcastDir, 'data', 'drive-received'),
  write = false,
  now = new Date(),
  officialListPath = null,
  fetchOfficialList = defaultFetchOfficialList,
  fetcher = fetchOfficial,
  sendAlert = null,
}) {
  const registry = JSON.parse(fs.readFileSync(path.join(podcastDir, 'episode-registry.json'), 'utf8'))
  const historyRows = new Set((readHistory(podcastDir)[HISTORY_KEY] ?? []).map(r => r.episode))
  const activeFris = Object.entries(registry.episodes ?? {})
    .filter(([k, r]) => /^ep[1-9]\d*$/u.test(k) && r?.slot_type === 'fri' && r.status !== 'cancelled')
    .sort((a, b) => Number(a[0].slice(2)) - Number(b[0].slice(2)))
  const receivedFris = []
  const badEps = new Set()
  const runs = []

  const attempt = async (ep, work) => {
    const epUpper = ep.toUpperCase()
    try {
      await work()
    } catch (error) {
      runs.push({ episode: epUpper, status: 'ERROR', error: error.message })
      if (write) {
        try {
          await emitAlert(
            sendAlert,
            podcastDir,
            '週五圖卡入帳異常',
            `${epUpper}：入帳程式出錯，帳本未動或只寫到一半，請看 log`,
            now,
          )
        } catch (alertError) {
          console.error(`FRIDAY_PUBLISHED_ALERT_WARN ${epUpper} ${alertError?.message ?? alertError}`)
        }
      }
    }
  }

  for (const [ep, entry] of activeFris) {
    await attempt(ep, async () => {
      const file = latestPublishedFile(receivedRoot, ep)
      if (!file) return
      receivedFris.push([ep, entry])
      const raw = fs.readFileSync(file.path)
      try {
        validateSinglePublished(raw, ep, now.getTime())
      } catch (error) {
        badEps.add(ep)
        const epUpper = ep.toUpperCase()
        const reason = `${epUpper} ${file.name}：${error.message}`
        runs.push({ episode: epUpper, status: 'FORMAT_INVALID', reason })
        if (write) {
          try {
            await emitAlert(sendAlert, podcastDir, '週五圖卡回交格式錯誤', reason, now)
          } catch (alertError) {
            console.error(`FRIDAY_PUBLISHED_ALERT_WARN ${epUpper} ${alertError?.message ?? alertError}`)
          }
        }
      }
    })
  }

  for (const [ep, entry] of receivedFris) {
    await attempt(ep, async () => {
      const epUpper = ep.toUpperCase()
      const hasPendingTx = write
        && !historyRows.has(epUpper)
        && fs.existsSync(path.join(podcastDir, ep, `.owner-ruled-${SOURCE_NAME}`, 'plan.json'))
      if (hasPendingTx) {
        runs.push(await recordFridayPublished({
          podcastDir,
          receivedRoot,
          episodeArg: ep,
          write,
          now,
          officialListPath,
          fetchOfficialList,
          fetcher,
          sendAlert,
        }))
        return
      }
      if (badEps.has(ep)) return
      const revealInfo = resolveRevealEpisode(registry, entry)
      if (revealInfo.status === 'OK' && badEps.has(revealInfo.revealEp)) return
      const resultFile = path.join(podcastDir, ep, SOURCE_NAME, 'result.json')
      if (historyRows.has(epUpper) && fs.existsSync(resultFile)) {
        if (revealInfo.status !== 'OK') return
        const sf = latestPublishedFile(receivedRoot, ep)
        const rf = latestPublishedFile(receivedRoot, revealInfo.revealEp)
        if (!sf || !rf) return
        const saved = readJson(resultFile, 'result.json')
        if (
          saved.source_sha256 === sha(fs.readFileSync(sf.path))
          && saved.reveal_sha256 === sha(fs.readFileSync(rf.path))
        ) {
          return
        }
      }
      runs.push(await recordFridayPublished({
        podcastDir,
        receivedRoot,
        episodeArg: ep,
        write,
        now,
        officialListPath,
        fetchOfficialList,
        fetcher,
        sendAlert,
      }))
    })
  }

  return { status: 'PENDING_DONE', runs }
}

export function verifyFridayPublishedLedger({ podcastDir, episode }) {
  const ep = episode.toLowerCase()
  const epUpper = ep.toUpperCase()
  const epNum = Number(ep.slice(2))
  const rows = (JSON.parse(regularBytes(podcastDir, 'tools/biaotai-history.json'))[HISTORY_KEY] ?? [])
    .filter(r => r.episode === epUpper)
  if (rows.length !== 1) fail('HISTORY', `${epUpper} friday_published_results 筆數非 1`)
  const entry = rows[0]
  const revealEp = String(entry.reveal_episode).toLowerCase()
  const read = rel => regularBytes(podcastDir, rel)
  const resultRaw = read(`${ep}/${SOURCE_NAME}/result.json`)
  const sourceRaw = read(`${ep}/${SOURCE_NAME}/source.json`)
  const revealRaw = read(`${ep}/${SOURCE_NAME}/reveal.json`)
  const officialRaw = read(`${ep}/${SOURCE_NAME}/official-list.json`)
  const pricesRaw = read(`${ep}/${SOURCE_NAME}/official-prices.json`)
  const regRaw = read(`${ep}/${SOURCE_NAME}/registry.json`)
  const scoringRaw = read(`${revealEp}/scoring-population.json`)
  const result = JSON.parse(resultRaw)
  const pinChecks = [
    [sha(resultRaw), entry.result_sha256, 'result.json'],
    [sha(sourceRaw), entry.source_sha256, 'source.json'],
    [sha(sourceRaw), result.source_sha256, 'source.json'],
    [sha(revealRaw), entry.reveal_sha256, 'reveal.json'],
    [sha(revealRaw), result.reveal_sha256, 'reveal.json'],
    [sha(regRaw), result.registry_sha256, 'registry.json'],
    [sha(officialRaw), result.official_list_sha256, 'official-list.json'],
    [sha(pricesRaw), result.official_prices_sha256, 'official-prices.json'],
    [sha(scoringRaw), entry.scoring_sha256, 'scoring-population.json'],
    [sha(scoringRaw), result.scoring_sha256, 'scoring-population.json'],
  ]
  for (const [actual, expected, name] of pinChecks) {
    if (actual !== expected) fail('PIN', `${name} SHA 不符`)
  }
  const source = JSON.parse(sourceRaw)
  const reveal = JSON.parse(revealRaw)
  const prices = JSON.parse(pricesRaw)
  const calls = validateOfficialNames(
    validatePairAndText(source, reveal, ep, revealEp, Date.parse(result.recorded_at)),
    JSON.parse(officialRaw),
  )
  if (calls.length > 0) {
    const issuanceBytes = encode({
      episode: ep,
      calls: calls.map(c => ({
        kind: 'STOCK',
        stock_id: c.code,
        name: c.name,
        market: c.market === 'twse' ? 'TWSE' : 'TPEx',
      })),
    })
    const issuanceRel = `${ep}/research-mainline-shadow-issuance.json`
    validateRevealScanContract(
      prices.reveal_scan,
      {
        ...prices.lock,
        scoring_population: { ...prices.lock.scoring_population, source_episode: epUpper },
        mainline_issuance_ref: { path: issuanceRel, sha256: sha(issuanceBytes) },
      },
      { podcastDir, mainline: true, preview: new Map([[issuanceRel, issuanceBytes]]) },
    )
  }
  const judged = computeJudgedItems(epNum, calls, prices.reveal_scan, reveal)
  if (judged.mismatches.length) fail('MISMATCH', judged.mismatches.join('；'))
  const scoring = JSON.parse(scoringRaw)
  if (!isDeepStrictEqual(result.items, judged.items) || scoring.source !== SOURCE_NAME || !isDeepStrictEqual(scoring.items, judged.items)) {
    fail('PIN', '結果與離線重算不符')
  }
  return { episode: ep, reveal_episode: entry.reveal_episode, status: 'VERIFIED', items: judged.items.length }
}
