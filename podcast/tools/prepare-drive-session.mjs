// Local packet builder. Never connects to Drive, runs a lane, or changes registry.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { mainlineReceipt, MAINLINE_GAP, MAINLINE_ISSUANCE, MAINLINE_SETTLEMENT } from './lib/friday-release-route.mjs'
import { confirmedDualMarketClosure, requiredClosureRecheck } from './lib/market-closure.mjs'
import { resolvePriorFriday, ambiguousPriorFridayMessage } from './lib/previous-friday.mjs'
import { compatibleFridayPublishOnlyRegistrySha } from './lib/card-registry-source.mjs'
import { planCardDelivery, buildCardMaterials, isFormalIdentity, assertOutsideFormalRuntime, MAC_LOCAL_SOURCE, MAC_FORMAL_ROOT, SLOT_ORIGINALS } from './lib/drive-session/card-materials.mjs'
import { isNoTradingWeekReceipt, nominalTuesdayFor } from './lib/scorecard-window.mjs'
import { formatFirstScreenGaps } from './lib/drive-session/start-here-gaps.mjs'

const NO_TRADING_WEEK_START_HERE_COPY = '這一週沒有開盤，沒有對帳單'

export const INBOX = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
export const DRYRUN = '1lxGit_nmxJlCJLGUStGBbEFN8jRNrMDF'
export const METHOD = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
export const PACKET_ID = '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt'
export const METHOD_FILES = ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md', 'audience-and-tone.md', 'pre-write-transcript-review.md']
export const APP_METHOD_FILES = ['app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md']
export const METHOD_SOURCES = [...METHOD_FILES, ...APP_METHOD_FILES.map(name => 'method/' + name)]
export const AMBUSH_FEED_MIMES = Object.freeze({
  '6-選股料-0-先看說明.md': 'text/markdown',
  '6-選股料-0-資料說明.json': 'application/json',
  '6-選股料-1-全市場.csv': 'text/csv',
  '6-選股料-2-下週事件.csv': 'text/csv',
  '6-選股料-3-財報.csv': 'text/csv',
  '6-選股料-4-重大公告.csv': 'text/csv',
  '6-選股料-5-備用輕量.csv': 'text/csv',
})
const fullDate = value => `${value}(${new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'))})`
const fixedTypes = JSON.parse(fs.readFileSync(new URL('./episode-types.json', import.meta.url)))
const FIELDS = ['episode', 'air_date', 'slot', 'data_as_of', 'phase']
// 每日產業地圖評分底稿有效期限；續簽恢復當日供應後移除此常數與說明。
const INDUSTRY_MAP_LAST_DATE = '2026-12-31'
// 2027-01-08 (EP88) 起 brief.research.json 照產照讀，但不再上傳到寫稿端 inbox。
export const NO_BRIEF_UPLOAD_FROM = '2027-01-08'
export const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
// The formal reader routes these brief inputs by a separate method/code boundary, not through the raw packet.
export const routedOutsidePacket = (relative, episode, slot) => METHOD_FILES.includes(relative)
  || relative.startsWith('tools/') || relative.startsWith('vendor/') || relative.startsWith('.')
  || (slot === 'fri' && relative === `${episode}/sector-board.json`)
// Binary/templates retain their original paths and MIME in the materials tree only.
export const keptOutOfInbox = relative => relative.startsWith('vendor/fonts/')
  || ['.html', '.png', '.jpg', '.jpeg', '.ttf', '.woff2', '.mjs'].includes(path.extname(relative))
// The one inbox file name for a source file; drive-batch-receipt locates arrivals by it.
export const inboxName = (episode, relative, digest) =>
  `${episode.toUpperCase()}-${relative.replace(/[^\p{L}\p{N}._-]/gu, '__').slice(0, 145).replace(/\.[^.]+$/, '')}-${digest.slice(0, 16)}${path.extname(relative)}`
export function validatePacket(packet) {
  if (Object.keys(packet).some(key => ![...FIELDS, 'feed_number'].includes(key)) || (packet.feed_number !== undefined && (packet.slot !== 'fri' || ![1, 2].includes(packet.feed_number))) || FIELDS.some(key => typeof packet[key] !== 'string' || !packet[key].trim())) throw Error('PACKET_MUST_HAVE_EXACTLY_FIVE_NONEMPTY_FIELDS')
  if (!/^ep[1-9]\d*$/.test(packet.episode) || !['wed', 'fri'].includes(packet.slot)) throw Error('PACKET_IDENTITY_INVALID')
  for (const value of [packet.air_date, packet.data_as_of]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value) throw Error('INVALID_DATE')
  }
  if (packet.data_as_of > packet.air_date || new Date(packet.air_date + 'T00:00:00Z').getUTCDay() !== ({ wed: 3, fri: 5 })[packet.slot]) throw Error('PACKET_DATE_OR_WEEKDAY_MISMATCH')
  return packet
}
export function safeRelative(relative) {
  if (typeof relative !== 'string' || relative.includes('\\') || path.posix.isAbsolute(relative) || relative.split('/').some(x => !x || x === '.' || x === '..')) throw Error('UNSAFE_SOURCE_PATH')
  return relative
}
const FILTERABLE_MISSING_REASONS = new Set(['missing', 'missing/empty original'])

const taipeiTimestampFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function isValidCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false
  const ms = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value
}

function isValidClockTime(hh, mm, ss = '00') {
  const h = Number(hh), m = Number(mm), s = Number(ss)
  return Number.isInteger(h) && h >= 0 && h <= 23
    && Number.isInteger(m) && m >= 0 && m <= 59
    && Number.isInteger(s) && s >= 0 && s <= 59
}

function normalizeTaipeiTimestamp(value) {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text) return null
  const localMatch = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/u.exec(text)
  if (localMatch) {
    const [, day, hh, mm, ss = '00', frac = ''] = localMatch
    if (!isValidCalendarDate(day) || !isValidClockTime(hh, mm, ss)) return null
    const ms3 = frac.slice(0, 3).padEnd(3, '0')
    return { display: `${day} ${hh}:${mm}`, comparable: `${day} ${hh}:${mm}:${ss}.${ms3}` }
  }
  const isoMatch = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|([+-])(\d{2}):(\d{2}))$/u.exec(text)
  if (isoMatch) {
    const [, day, hh, mm, ss = '00', tz, , offH, offM] = isoMatch
    if (!isValidCalendarDate(day) || !isValidClockTime(hh, mm, ss)) return null
    if (tz !== 'Z' && (Number(offH) > 23 || Number(offM) > 59)) return null
    const ms = Date.parse(text)
    if (!Number.isFinite(ms)) return null
    const formatted = taipeiTimestampFormatter.format(new Date(ms))
    const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}):(\d{2})$/u.exec(formatted)
    if (!match) return null
    const [, outDay, hm, sec] = match
    const ms3 = String(((ms % 1000) + 1000) % 1000).padStart(3, '0')
    return { display: `${outDay} ${hm}`, comparable: `${outDay} ${hm}:${sec}.${ms3}` }
  }
  return null
}

function formatFlowYi(flow) {
  if (!flow || flow.data_status !== 'published' || typeof flow.net_ntd !== 'number' || !Number.isFinite(flow.net_ntd)) {
    return '還沒公布'
  }
  const rounded = Math.round((flow.net_ntd / 1e8) * 10) / 10
  const value = Object.is(rounded, -0) ? 0 : rounded
  return `${value > 0 ? '+' : ''}${value.toFixed(1)} 億`
}

function formatTurnoverYi(turnoverNtd) {
  if (typeof turnoverNtd !== 'number' || !Number.isFinite(turnoverNtd) || turnoverNtd <= 0) {
    return '沒有'
  }
  const rounded = Math.round((turnoverNtd / 1e8) * 10) / 10
  if (rounded <= 0) return '沒有'
  return `${rounded.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} 億`
}

function flowFreshnessTag(tradeDate, fetched) {
  if (!fetched || !isValidCalendarDate(tradeDate)) return '抓取時間不明'
  return fetched.comparable < `${tradeDate} 21:30:00.000` ? '當天版，證交所晚上會修正' : '已是修正後'
}

function isValidFlowEntry(flow) {
  if (!flow || typeof flow !== 'object' || Array.isArray(flow)) return false
  if (!Number.isSafeInteger(flow.buy_ntd) || !Number.isSafeInteger(flow.sell_ntd) || !Number.isSafeInteger(flow.net_ntd)) {
    return false
  }
  if (flow.buy_ntd < 0 || flow.sell_ntd < 0) return false
  if (flow.data_status === 'not_published') {
    return flow.buy_ntd === 0 && flow.sell_ntd === 0 && flow.net_ntd === 0
  }
  if (flow.data_status === 'published') {
    return flow.net_ntd === flow.buy_ntd - flow.sell_ntd
  }
  return false
}

function marketPackCandidates(episode) {
  return [
    `${episode}/recording-market-pack.json`,
    `${episode}/market-pack.json`,
    `${episode}/editorial-intake-sources/postclose/market-pack.postclose.json`,
    `${episode}/editorial-intake-sources/preclose/market-pack.provisional.json`,
  ]
}

function evaluateMarketPackCandidate(rawOrPack) {
  try {
    const pack = (Buffer.isBuffer(rawOrPack) || typeof rawOrPack === 'string')
      ? JSON.parse(rawOrPack.toString('utf8'))
      : rawOrPack
    if (!pack || typeof pack !== 'object' || Array.isArray(pack) || !Array.isArray(pack.rows) || !pack.rows.length) {
      return { ok: false }
    }
    if (!Array.isArray(pack.session_dates) || !pack.session_dates.length) {
      return { ok: false }
    }
    if (!pack.session_dates.every(isValidCalendarDate) || new Set(pack.session_dates).size !== pack.session_dates.length) {
      return { ok: false }
    }
    const sortedDates = [...pack.session_dates].sort()
    if (pack.session_dates.some((d, i) => d !== sortedDates[i])) {
      return { ok: false }
    }
    if (typeof pack.as_of !== 'string' || pack.as_of !== sortedDates.at(-1)) {
      return { ok: false }
    }
    const sessionSet = new Set(sortedDates)
    const byKey = new Map()
    for (const row of pack.rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return { ok: false }
      if (!sessionSet.has(row.date) || (row.market !== 'twse' && row.market !== 'tpex')) return { ok: false }
      const flows = row.institutional_flows
      if (!flows || typeof flows !== 'object' || Array.isArray(flows)) return { ok: false }
      if (!isValidFlowEntry(flows.investment_trust) || !isValidFlowEntry(flows.three_major_total)) {
        return { ok: false }
      }
      const key = `${row.market}:${row.date}`
      if (byKey.has(key)) return { ok: false }
      byKey.set(key, row)
    }
    for (const d of sortedDates) {
      if (!byKey.has(`twse:${d}`) || !byKey.has(`tpex:${d}`)) return { ok: false }
    }
    const evidenceFetched = new Map()
    const turnoverMetricFetched = new Map()
    const recordFetched = (map, key, parsed) => {
      if (!map.has(key)) map.set(key, parsed)
      else if (parsed === null || map.get(key) === null) map.set(key, null)
      else map.set(key, parsed)
    }
    if (Array.isArray(pack.source_evidence)) {
      for (const item of pack.source_evidence) {
        if (!item?.market || !item?.returned_date) continue
        const key = `${item.market}:${item.returned_date}`
        const parsed = normalizeTaipeiTimestamp(item.fetched_at)
        if (item.role === 'flow_primary') {
          recordFetched(evidenceFetched, key, parsed)
        }
        if (Array.isArray(item.metric_paths) && item.metric_paths.includes(`rows[date=${item.returned_date},market=${item.market}].turnover_ntd`)) {
          recordFetched(turnoverMetricFetched, key, parsed)
        }
      }
    }
    const fallbackFetched = normalizeTaipeiTimestamp(pack.fetched_at)
    const twseRows = sortedDates.map(d => byKey.get(`twse:${d}`))
    const tpexRows = sortedDates.map(d => byKey.get(`tpex:${d}`))
    const lines = []
    for (const [label, shortLabel, rows] of [['上市（TWSE）', '上市投信', twseRows], ['上櫃（TPEx）', '上櫃投信', tpexRows]]) {
      lines.push(`  - ${label}法人淨額（億元）：`)
      for (const row of rows) {
        const evKey = `${row.market}:${row.date}`
        const flowFetched = evidenceFetched.has(evKey) ? evidenceFetched.get(evKey) : fallbackFetched
        const turnoverFetched = turnoverMetricFetched.has(evKey) ? turnoverMetricFetched.get(evKey) : null
        const it = formatFlowYi(row.institutional_flows.investment_trust)
        const total = formatFlowYi(row.institutional_flows.three_major_total)
        const turnover = formatTurnoverYi(row.turnover_ntd)
        const flowTag = flowFreshnessTag(row.date, flowFetched)
        const turnoverTag = flowFreshnessTag(row.date, turnoverFetched)
        const flowDisplay = flowFetched ? flowFetched.display : '不明'
        const turnoverDisplay = turnoverFetched ? turnoverFetched.display : '不明'
        const flowPart = `${row.date}：${shortLabel} ${it}｜三大法人合計 ${total}（抓取 ${flowDisplay}，${flowTag}）`
        if (turnover === '沒有') {
          lines.push(`    - ${flowPart}｜成交值 沒有`)
        } else {
          lines.push(`    - ${flowPart}｜成交值 ${turnover}（抓取 ${turnoverDisplay}，${turnoverTag}）`)
        }
      }
    }
    lines.push('  - 這週合計用這張表加，不要拿上一集口播的數字加。')
    return { ok: true, fetched: fallbackFetched, lines }
  } catch {
    return { ok: false }
  }
}

export function formatInstitutionalFlowsSummary(rawOrPack) {
  const result = evaluateMarketPackCandidate(rawOrPack)
  return result.ok ? result.lines : ['  - 這次沒有法人總額']
}

export function selectBestInstitutionalPack(shippedCandidateRows, episode) {
  try {
    const order = marketPackCandidates(episode)
    const byPath = new Map()
    for (const row of shippedCandidateRows ?? []) {
      if (row && typeof row.relative === 'string' && order.includes(row.relative)) {
        byPath.set(row.relative, row)
      }
    }
    const shippedCount = byPath.size
    let winner = null
    for (let priority = 0; priority < order.length; priority += 1) {
      const relative = order[priority]
      const row = byPath.get(relative)
      if (!row) continue
      const evaluated = evaluateMarketPackCandidate(row.raw)
      if (!evaluated.ok) continue
      if (!winner) {
        winner = { winnerRelative: relative, lines: evaluated.lines, fetched: evaluated.fetched, priority }
        continue
      }
      const curTime = evaluated.fetched?.comparable ?? null
      const bestTime = winner.fetched?.comparable ?? null
      // Valid fetched_at beats null; newer comparable beats older; ties keep earlier priority index.
      if (curTime !== null && (bestTime === null || curTime > bestTime)) {
        winner = { winnerRelative: relative, lines: evaluated.lines, fetched: evaluated.fetched, priority }
      }
    }
    return winner
      ? { winnerRelative: winner.winnerRelative, lines: winner.lines, shippedCount }
      : { winnerRelative: null, lines: null, shippedCount }
  } catch {
    return { winnerRelative: null, lines: null, shippedCount: 0 }
  }
}

function selectFirstScreenGaps(allGaps, { supplement, deliveredPaths, suppressedIndustryMapPath, omitBriefPath = null }) {
  return [...new Set(allGaps)].filter(gap => {
    const isCardGap = gap.startsWith('card-materials: ')
    let body = isCardGap ? gap.slice('card-materials: '.length) : gap
    if (isCardGap && body.startsWith('snapshot: ')) body = body.slice('snapshot: '.length)
    const colon = body.indexOf(':')
    if (colon <= 0) return true
    const gapPath = body.slice(0, colon)
    const reason = body.slice(colon + 1).trim()
    if (omitBriefPath && gapPath === omitBriefPath) return false
    if (!FILTERABLE_MISSING_REASONS.has(reason)) return true
    if (suppressedIndustryMapPath && gapPath === suppressedIndustryMapPath) return false
    if (supplement && isCardGap && deliveredPaths?.has(gapPath)) return false
    return true
  })
}
// `formalRoot` is an import-API test seam only (the CLI below never sets it).
export function buildSession({ snapshot, out, dataAsOf, dryrun = false, macLocal = false, replayPacket, extras = [], methodRoot, deadlineReached = false, feedNumber = 1, previousManifest, supplement = false, lateFirst = false, formalRoot = MAC_FORMAL_ROOT, firstScreenGapFormatter = formatFirstScreenGaps }) {
  if (typeof out !== 'string' || !out) throw Error('OUTPUT_REQUIRED')
  // Isolation before the first mkdir/write of any packet, diagnostics or cards.
  assertOutsideFormalRuntime(out)
  if (![1, 2].includes(feedNumber)) throw Error('INVALID_FEED_NUMBER')
  const entry = snapshot.registry_entry
  const episode = snapshot.episode
  if (!entry || !/^ep[1-9]\d*$/.test(episode)) throw Error('SNAPSHOT_IDENTITY_INVALID')
  if (supplement && (dryrun || lateFirst || feedNumber !== 1 || !previousManifest)) throw Error('SUPPLEMENT_REQUIRES_FIRST_FEED_MANIFEST')
  if (lateFirst && (dryrun || feedNumber !== 1 || entry.slot_type !== 'fri')) throw Error('LATE_FIRST_FRIDAY_FEED_1_ONLY')
  if (!dryrun) {
    if (snapshot.active_episode !== episode || !isFormalIdentity(snapshot.identity, macLocal, { formalRoot })) throw Error('CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED')
    if (entry.status === 'published') throw Error('EPISODE_ALREADY_PUBLISHED')
    if (entry.status !== 'in_production') throw Error('CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED')
  }
  const files = new Map()
  for (const row of snapshot.files) {
    safeRelative(row.path)
    const raw = Buffer.from(row.base64, 'base64')
    if (raw.length !== row.bytes || sha(raw) !== row.sha256 || files.has(row.path)) throw Error('RAW_SOURCE_BINDING_MISMATCH')
    if (snapshot.identity?.kind === MAC_LOCAL_SOURCE &&
        (row.readback?.host !== MAC_LOCAL_SOURCE || row.readback?.path !== snapshot.identity.root + '/' + row.path
          || row.readback.sha256 !== row.sha256)) throw Error('MAC_SOURCE_READBACK_BINDING_MISMATCH')
    files.set(row.path, raw)
  }
  for (const extra of extras) {
    safeRelative(extra.path)
    if (!dryrun || files.has(extra.path)) throw Error('EXTRAS_ONLY_IN_DRYRUN')
    files.set(extra.path, extra.raw)
  }
  const readJson = relative => files.has(relative) ? JSON.parse(files.get(relative)) : null
  const safeReadJson = relative => {
    if (!files.has(relative)) return null
    try {
      const value = JSON.parse(files.get(relative))
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null
    } catch { return null }
  }
  const registry = readJson('episode-registry.json')
  if (!registry || JSON.stringify(registry.episodes?.[episode]) !== JSON.stringify(entry) || registry.active_episode !== snapshot.active_episode) throw Error('REGISTRY_RAW_BINDING_MISMATCH')
  // 休市日照常錄音、照常放料；行情只到最後交易日，brief 沒寫資料日時不可拿播出日冒充。
  const closedAsOf = confirmedDualMarketClosure(entry.air_date)?.last_complete_session
  if (closedAsOf && !safeReadJson(`${episode}/cowork/brief.research.json`)?.data_as_of) dataAsOf = closedAsOf
  let previousPacket = null, previousPacketRaw = null
  if (feedNumber === 2 || supplement) {
    if ((feedNumber === 2 && entry.slot_type !== 'fri') || !previousManifest || previousManifest.episode !== episode || previousManifest.feed_number !== 1 || previousManifest.dryrun || !previousManifest.ready) throw Error('FIRST_FEED_MANIFEST_REQUIRED')
    const row = previousManifest.files.at(-1)
    const raw = fs.readFileSync(row.local_path)
    if (!row.publish_last || raw.length !== row.bytes || sha(raw) !== row.sha256) throw Error('FIRST_FEED_PACKET_DRIFT')
    previousPacket = validatePacket(JSON.parse(raw))
    previousPacketRaw = raw
    if (previousPacket.episode !== episode || previousPacket.air_date !== entry.air_date || previousPacket.slot !== entry.slot_type || previousPacket.phase !== 'writing' || (feedNumber === 2 && previousPacket.feed_number !== 1)) throw Error('SECOND_FEED_IDENTITY_CHANGED')
  }
  const packet = supplement ? previousPacket : validatePacket(replayPacket ?? { episode, air_date: entry.air_date, slot: entry.slot_type, data_as_of: dataAsOf, phase: 'writing', ...(entry.slot_type === 'fri' && !dryrun ? { feed_number: feedNumber } : {}) })
  if (replayPacket && !dryrun) throw Error('REPLAY_ONLY_IN_DRYRUN')
  if (packet.episode !== episode || packet.air_date !== entry.air_date || packet.slot !== entry.slot_type) throw Error('PACKET_REGISTRY_MISMATCH')
  if (!dryrun && packet.phase !== 'writing') throw Error('CURRENT_WRITING_PHASE_REQUIRED')
  const omitBriefUpload = packet.air_date >= NO_BRIEF_UPLOAD_FROM
  const warnings = []
  const coreGaps = [], otherGaps = []
  const brief = readJson(`${episode}/cowork/brief.research.json`)
  let mainlineSupplement = feedNumber === 2 && previousManifest.mainline_supplement
  const decisionPaths = packet.slot === 'fri' ? [MAINLINE_ISSUANCE, MAINLINE_SETTLEMENT].map(name => `${episode}/${name}`) : []
  let mainline = packet.slot === 'fri' ? mainlineReceipt(episode, packet.air_date, name => files.get(name)) : null
  const uncertain = feedNumber === 2 && (previousManifest.mainline_readback_failed || (mainlineSupplement
    && (!decisionPaths.includes(mainlineSupplement.source) || !/^[a-f0-9]{64}$/u.test(mainlineSupplement.sha256 ?? ''))))
  if (uncertain) {
    mainlineSupplement = null
    mainline = null
    otherGaps.push('研究主線補送回執無法核對，本批不重送名單')
  }
  if (mainline && Array.isArray(brief?.required_inputs) && brief.required_inputs.some(ref =>
    ref.path === mainline.path && (ref.sha256 !== mainline.sha256 || ref.bytes !== mainline.bytes))) {
    mainline = null
  }
  // A rejected decision must not leak through the ordinary file loop or the card inventory.
  for (const name of decisionPaths) {
    if (name !== mainline?.path && files.delete(name)) {
      snapshot = { ...snapshot, files: snapshot.files.filter(row => row.path !== name) }
    }
  }
  const names = [...files.keys()]
  if (!dryrun && !supplement && packet.data_as_of < entry.air_date && (brief?.data_as_of ?? closedAsOf) !== packet.data_as_of) {
    throw Error('PRECLOSE_DATA_DATE_REQUIRES_BOUND_RESEARCH_BRIEF')
  }
  const transcriptRows = []
  let previous = entry.previous_published_episode
  for (let count = 0; count < 2; count += 1) {
    if (!previous || !registry.episodes[previous]) {
      transcriptRows.push(`前第 ${count + 1} 集缺選定實錄：registry 未指向已發布集`)
      continue
    }
    const prior = registry.episodes[previous]
    if (prior.status !== 'published') throw Error(`PRIOR_TRANSCRIPT_EPISODE_NOT_PUBLISHED: ${previous}`)
    const pointer = readJson(`${previous}/transcript-authority.json`)
    if (!pointer) {
      transcriptRows.push(`${previous} 缺選定實錄：transcript-authority.json 未讀到`)
    } else {
      if (pointer.episode !== previous || !Number.isSafeInteger(pointer.generation) || pointer.generation < 1) throw Error('TRANSCRIPT_POINTER_INVALID')
      const selectionPath = `${previous}/transcript-selection.g${pointer.generation}.json`
      if (pointer.selection?.path !== selectionPath || sha(files.get(selectionPath) ?? '') !== pointer.selection.sha256) throw Error('TRANSCRIPT_SELECTION_DRIFT')
      const selection = readJson(selectionPath)
      const selected = selection?.selected
      if (selection.episode !== previous || !['human_reviewed', 'asr_draft', 'unknown'].includes(selection.review_status)
        || !selected?.path?.startsWith(`${previous}/`) || !files.has(selected.path)
        || sha(files.get(selected.path)) !== selected.sha256 || files.get(selected.path).length !== selected.bytes) throw Error('TRANSCRIPT_SELECTED_DRIFT')
      transcriptRows.push(`${selected.path} sha256=${selected.sha256} review_status=${selection.review_status}`)
    }
    previous = prior.previous_published_episode
  }
  if (!transcriptRows.some(row => row.includes('review_status='))) warnings.push('recent published actual transcripts absent; do not substitute delivered scripts')
  const selectedTranscriptPaths = new Set(transcriptRows.filter(row => row.includes('review_status=')).map(row => row.split(' ')[0]))
  for (const relative of [...files.keys()]) {
    if (/^ep\d+\/(?:draft|broadcast-script|transcript|actual-transcript|published-transcript)\.(?:md|txt)$/u.test(relative)
      && !relative.startsWith(`${episode}/`) && !selectedTranscriptPaths.has(relative)) files.delete(relative)
  }
  const episodeNum = Number(episode.slice(2))
  const isAmbushWriterEp = packet.slot === 'fri' && episodeNum >= 86
  let boundCount = 0, missingDecision = false
  const capacityGaps = new Set((snapshot.gaps ?? []).filter(gap => typeof gap === 'string' && gap.endsWith(':capacity')))
  const briefPinned = new Set()
  if (files.has(`${episode}/cowork/brief.research.json`)) {
    if (!brief || brief.episode !== episode || brief.air_date !== packet.air_date || brief.slot_type !== packet.slot || brief.phase !== 'research' || (brief.data_as_of && brief.data_as_of !== packet.data_as_of) || !Array.isArray(brief.required_inputs)) throw Error('RESEARCH_BRIEF_IDENTITY_OR_INPUTS_MISMATCH')
    briefPinned.add(`${episode}/cowork/brief.research.json`)
    if (!brief.required_inputs.length) coreGaps.push(`${episode}/cowork/brief.research.json: no required inputs`)
    const seen = new Set()
    let transportCount = 0
    for (const ref of brief.required_inputs) {
      safeRelative(ref.path)
      if (seen.has(ref.path) || !Number.isSafeInteger(ref.bytes) || ref.bytes < 1 || !/^[a-f0-9]{64}$/.test(ref.sha256)) throw Error('RESEARCH_BRIEF_INPUT_INVALID')
      seen.add(ref.path)
      if (routedOutsidePacket(ref.path, episode, packet.slot)) continue
      transportCount += 1
      const raw = files.get(ref.path)
      if (!raw?.length && decisionPaths.includes(ref.path)) {
        if (!isAmbushWriterEp) {
          missingDecision = true
          otherGaps.push(`${MAINLINE_GAP}（未取得符合研究清單的原件）`)
        }
      } else if (!raw?.length && path.extname(ref.path).toLowerCase() === '.pdf' && capacityGaps.has(`${ref.path}:capacity`)) {
        // JP-79 capacity-skipped PDF remains in snapshot.gaps -> otherGaps without blocking coreReady.
      } else if (!raw?.length) coreGaps.push(`${ref.path}: missing/empty required original`)
      else if ((sha(raw) !== ref.sha256 || raw.length !== ref.bytes)
        && !(packet.slot === 'fri' && ref.path === 'episode-registry.json'
          && compatibleFridayPublishOnlyRegistrySha(raw, episode, ref.sha256, ref.bytes))) {
        throw Error('REQUIRED_RESEARCH_RAW_BINDING_MISMATCH: ' + ref.path)
      }
      else {
        boundCount += 1
        if (sha(raw) === ref.sha256 && raw.length === ref.bytes) briefPinned.add(ref.path)
      }
    }
    if (!transportCount && brief.required_inputs.length) coreGaps.push(`${episode}/cowork/brief.research.json: no transportable required inputs`)
  } else coreGaps.push(`${episode}/cowork/brief.research.json: missing producer brief`)
  const matchesEp = value => value === episodeNum || value === episode
  const matchesEpAny = value => matchesEp(value) || value === episode.toUpperCase()
  const expectedNumbersDate = closedAsOf ?? entry.air_date
  let numbersReady = false
  if (packet.data_as_of === expectedNumbersDate && packet.slot === 'wed') {
    const board = safeReadJson(`${episode}/sector-board.json`)
    const boardOk = Boolean(board && matchesEp(board.episode) && board.window?.as_of === packet.data_as_of)
    const packOk = [`${episode}/recording-market-pack.json`, `${episode}/market-pack.json`].some(name => {
      const pack = safeReadJson(name)
      return Boolean(pack && matchesEp(pack.episode) && pack.as_of === packet.data_as_of)
    })
    const deliverables = safeReadJson(`${episode}/deliverables.json`)
    const delivOk = Boolean(deliverables && matchesEp(deliverables.episode) && deliverables.slot === 'wed')
    numbersReady = boardOk && packOk && delivOk
    if (!boardOk) otherGaps.push(`${episode}/sector-board.json: missing/same-period mismatch`)
  } else if (packet.slot === 'wed') {
    const board = safeReadJson(`${episode}/sector-board.json`)
    if (!board || !matchesEp(board.episode) || board.window?.as_of !== packet.data_as_of) otherGaps.push(`${episode}/sector-board.json: missing/same-period mismatch`)
  } else if (packet.data_as_of === expectedNumbersDate && packet.slot === 'fri') {
    const delta = safeReadJson(`${episode}/editorial-intake.postclose-delta.json`)
    const deltaOk = Boolean(delta && matchesEpAny(delta.episode) && delta.phase === 'postclose_delta'
      && typeof delta.market_delta?.after_as_of === 'string' && delta.market_delta.after_as_of.slice(0, 10) === packet.data_as_of
      && Array.isArray(delta.current_source_receipts))
    const checkReceipt = (id, dateOk) => {
      if (!deltaOk) return false
      const matches = delta.current_source_receipts.filter(row => row && row.id === id)
      if (matches.length !== 1) return false
      const ref = matches[0]
      if (typeof ref.path !== 'string' || !/^[a-f0-9]{64}$/u.test(ref.sha256 ?? '') || !files.has(ref.path)) return false
      if (sha(files.get(ref.path)) !== ref.sha256) return false
      const doc = safeReadJson(ref.path)
      return Boolean(doc && dateOk(doc) && (doc.episode === undefined || matchesEpAny(doc.episode)))
    }
    numbersReady = deltaOk
      && checkReceipt('current_market_pack', doc => doc.as_of === packet.data_as_of)
      && checkReceipt('current_sector_board', doc => doc.window?.as_of === packet.data_as_of)
  }
  const weekly = readJson(`${episode}/weekly-scorecard-delivery.json`)
  const noTradingScorecard = packet.slot === 'wed' && isNoTradingWeekReceipt(weekly, {
    episode,
    nominalTuesday: nominalTuesdayFor(packet.air_date),
  })
  if (!noTradingScorecard) {
    if (!weekly || weekly.episode !== episode || weekly.window?.end !== packet.data_as_of || weekly.status === 'NO_TRADING_WEEK') otherGaps.push(`${episode}/weekly-scorecard-delivery.json: missing/same-period mismatch`)
    if (!names.some(p => new RegExp(`^${episode}/weekly-scorecard-${packet.data_as_of}-data\\.(json|csv)$`).test(p))) otherGaps.push(`${episode}/weekly-scorecard-${packet.data_as_of}-data.json|csv: missing`)
  }
  const materialOriginals = []
  let priorEpisode = null
  if (packet.slot === 'fri') {
    const resolution = resolvePriorFriday(registry.episodes, { airDate: entry.air_date, episode: Number(episode.slice(2)) })
    if (resolution.ambiguous) throw Error(ambiguousPriorFridayMessage(resolution.ambiguous))
    const prior = resolution.prior
    if (!prior || prior.entry.status !== 'published') {
      coreGaps.push('previous Friday publication not established')
    }
    if (prior) {
      priorEpisode = prior.episodeArg
      const published = readJson(`${prior.episodeArg}/published-calls.json`)
      const required = ['published-calls.json']
      if (!published || typeof published !== 'object' || Array.isArray(published)) {
        coreGaps.push(`${prior.episodeArg}/published-calls.json: missing/invalid previous Friday snapshot`)
      }
      if (published && (published.source !== 'owner-ruled-card' || published.verdict_source !== 'recorded'))
        required.push('frozen-calls.json', 'forecast-contracts.json')
      for (const name of required) if (!files.get(`${prior.episodeArg}/${name}`)?.length) {
        coreGaps.push(`${prior.episodeArg}/${name}: missing previous Friday original`)
      }
      const priorPaths = [`${prior.episodeArg}/每週台股大小事/card-data.json`, `${prior.episodeArg}/event-forward-register.json`]
      const priorOriginals = priorPaths.filter(name => files.get(name)?.length)
      materialOriginals.push(...priorOriginals)
      if (!priorOriginals.length) otherGaps.push('上週預告清單缺件：' + priorPaths.join(' | '))
    }
  }
  if (packet.slot === 'wed') {
    const priors = Object.entries(registry.episodes).filter(([, e]) => e.slot_type === 'wed' && e.status === 'published' && e.air_date < packet.air_date).sort((a, b) => a[1].air_date.localeCompare(b[1].air_date))
    const lastPrior = priors.at(-1)
    const ambiguous = lastPrior && priors.filter(([, e]) => e.air_date === lastPrior[1].air_date).length > 1
    const prior = ambiguous ? null : lastPrior?.[0]
    priorEpisode = prior ?? null
    if (ambiguous) otherGaps.push('上一個週三預告清單缺件：同日多集歧義，不任選一集')
    const candidates = prior ? [`${prior}/event-forward-register.json`, `${prior}/每週台股大小事/card-data.json`] : []
    const found = candidates.filter(name => files.get(name)?.length)
    materialOriginals.push(...found)
    if (!found.length) otherGaps.push('上一個週三預告清單缺件：' + (candidates.join(' | ') || '無已發布同型集'))
  }
  const calendarPaths = [`${episode}/每週台股大小事/calendar-feed.json`, `${episode}/每週台股大小事/calendar.json`, `${episode}/calendar.json`, `${episode}/event-forward-register.json`]
  const nextMonday = new Date(packet.air_date + 'T00:00:00Z')
  nextMonday.setUTCDate(nextMonday.getUTCDate() + (8 - nextMonday.getUTCDay()) % 7)
  const weekStart = nextMonday.toISOString().slice(0, 10)
  nextMonday.setUTCDate(nextMonday.getUTCDate() + 6)
  const weekEnd = nextMonday.toISOString().slice(0, 10)
  const calendars = calendarPaths.filter(name => {
    const value = readJson(name)
    if (!value || !Array.isArray(value.events)) return false
    const window = value.window ?? value.target_window
    return (window?.start === weekStart && window?.end === weekEnd) || (value.events.length > 0 && value.events.every(e => {
      const day = e.local_date ?? e.date
      return typeof day === 'string' && day >= weekStart && day <= weekEnd
    }))
  })
  materialOriginals.push(...calendars)
  if (!calendars.length) otherGaps.push(`下週行事曆原件缺件：${fullDate(weekStart)}–${fullDate(weekEnd)}；` + calendarPaths.join(' | '))
  // Preserve exact collector omissions, including capacity limits and unbound context.
  for (const gap of snapshot.gaps ?? []) {
    if (packet.slot === 'fri' && gap.startsWith(`${episode}/sector-board.json:`)) continue
    if (!coreGaps.includes(gap) && !otherGaps.includes(gap)) otherGaps.push(gap)
  }
  let cardPlan = { gaps: [], resource_warnings: [] }, cardPlanFailed = false
  const cardError = error => `CARD_PLAN_ERROR: ${error.message ?? String(error)}`
  const isResolvedNoTradingCardGap = gap => {
    if (typeof gap !== 'string') return false
    const body = gap.startsWith('snapshot: ') ? gap.slice('snapshot: '.length) : gap
    const colon = body.indexOf(':')
    if (colon <= 0) return false
    const gapPath = body.slice(0, colon)
    const reason = body.slice(colon + 1).trim()
    if (gapPath === `${episode}/weekly-scorecard-delivery.json`) {
      return reason === 'missing'
        || reason === 'missing/empty original'
        || reason === 'missing/same-period mismatch'
        || reason === 'missing valid window.end'
        || reason === 'missing valid window.end for declared template'
    }
    if (gapPath.startsWith(`${episode}/weekly-scorecard-`)) {
      return reason === 'missing'
        || reason === 'missing original'
        || reason === 'missing/empty original'
        || reason === 'missing/same-period mismatch'
    }
    return false
  }
  if (supplement) {
    cardPlan = {
      gaps: structuredClone(previousManifest.card_materials_gaps ?? [])
        .filter(gap => !(noTradingScorecard && isResolvedNoTradingCardGap(gap))),
      resource_warnings: [],
    }
  } else {
    try { cardPlan = planCardDelivery({ snapshot, episode, slot: packet.slot, formalRoot }) }
    catch (error) { cardPlanFailed = true; cardPlan.gaps.push(cardError(error)) }
    if (cardPlanFailed && packet.slot === 'fri' && !mainline && !isAmbushWriterEp) cardPlan.gaps.push(MAINLINE_GAP)
  }
  if (feedNumber === 2) {
    const priorSources = new Map(previousManifest.files.map(row => [row.source, row.sha256]))
    const changedResearch = [brief && `${episode}/cowork/brief.research.json`, ...(brief?.required_inputs ?? []).map(ref => ref.path)]
      .filter(name => name && priorSources.has(name) && files.has(name) && priorSources.get(name) !== sha(files.get(name)))
    if (changedResearch.length) coreGaps.push('首批已有研究來源變更，本次不覆蓋或改名；研究狀態保留缺件：' + changedResearch.join(' | '))
  }
  const methodGaps = (feedNumber === 2 || supplement) ? structuredClone(previousManifest.method_gaps ?? []) : []
  const methodOriginals = []
  if (methodRoot && !dryrun && feedNumber === 1 && !supplement) for (const relative of METHOD_SOURCES) {
    const name = path.basename(relative), source = path.join(methodRoot, relative)
    const sourceStat = fs.lstatSync(source, { throwIfNoEntry: false })
    if (!sourceStat) {
      methodGaps.push({ file_name: name, reason: '本機 method 原件缺檔：' + relative })
      continue
    }
    if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) throw Error('METHOD_NOT_REGULAR_FILE')
    const raw = fs.readFileSync(source)
    if (APP_METHOD_FILES.includes(name)) {
      const [header] = raw.toString('utf8').split('\n')
      if (!header.startsWith('<!-- jcv-method-version: ') || !header.endsWith(' -->')) throw Error('METHOD_VERSION_HEADER_MISSING: ' + name)
      const meta = JSON.parse(header.slice('<!-- jcv-method-version: '.length, -4))
      const body = raw.subarray(raw.indexOf(10) + 1)
      if (!/^\d+\.\d+\.\d+$/.test(meta.version ?? '') || !/^[a-f0-9]{40}$/.test(meta.source_commit ?? '')
        || meta.sha256_scope !== 'body_utf8_after_header_newline' || !body.length || meta.sha256 !== sha(body)) throw Error('METHOD_VERSION_HEADER_INVALID: ' + name)
    }
    methodOriginals.push({ name, raw })
  }
  const gaps = [...coreGaps, ...otherGaps]
  const statusGaps = packet.slot === 'wed' ? [...coreGaps, ...otherGaps.filter(gap => !/^(?:上一個週三預告清單缺件|下週行事曆原件缺件)/u.test(gap))] : gaps
  const allGaps = [...gaps, ...cardPlan.gaps.map(gap => 'card-materials: ' + gap), ...methodGaps.map(gap => 'method: ' + gap.file_name + '：' + gap.reason)]
  // The other originals can ship while the research brief is still incomplete.
  const decisionDrift = mainlineSupplement && (mainlineSupplement.source !== mainline?.path || mainlineSupplement.sha256 !== mainline?.sha256)
  const coreReady = coreGaps.length === 0 && !missingDecision && !decisionDrift
  const materialCount = [...files].filter(([name, raw]) => name !== 'episode-registry.json' && !name.endsWith('/brief.research.json') && !name.startsWith('vendor/') && !name.startsWith('tools/') && raw.length).length
  const previouslyDelivered = new Map((previousManifest?.files ?? []).filter(row => row.source !== 'generated routing note' && row.source !== 'generated feed status' && !row.publish_last).map(row => [row.source, row]))
  let priorCardSources = new Set()
  if (supplement && previousManifest.card_materials?.local_path) {
    try {
      const priorCards = JSON.parse(fs.readFileSync(previousManifest.card_materials.local_path))
      if (Array.isArray(priorCards?.files)) priorCardSources = new Set(priorCards.files.map(row => row?.source).filter(Boolean))
    } catch { priorCardSources = new Set() }
  }
  const candidateFiles = [], heldChanges = [], superseded = [], skippedCardFiles = []
  for (const [relative, raw] of files) {
    if (omitBriefUpload && relative === `${episode}/cowork/brief.research.json`) continue
    if (mainlineSupplement && relative === mainline?.path) continue
    const old = previouslyDelivered.get(relative)
    if (old) {
      if (old.sha256 !== sha(raw)) {
        if (supplement && briefPinned.has(relative) && !keptOutOfInbox(relative)) {
          candidateFiles.push({ relative, raw, replaced: old })
          continue
        }
        heldChanges.push(relative + ': already delivered; changed bytes withheld, no overwrite or rename')
      }
      continue
    }
    if (keptOutOfInbox(relative)) {
      if (supplement && !relative.startsWith('vendor/fonts/') && !priorCardSources.has(relative)) skippedCardFiles.push(relative)
      continue
    }
    candidateFiles.push({ relative, raw, replaced: null })
  }
  const researchReadyCore = packet.slot === 'wed'
    ? (coreReady && boundCount > 0)
    : (coreGaps.length === 0 && (boundCount > 0 || missingDecision))
  const supplementResearchReady = packet.slot === 'fri'
    ? (coreGaps.length === 0 && boundCount > 0)
    : (coreReady && boundCount > 0)
  const ambushNote = (packet.slot === 'fri' && !dryrun)
    ? `這集的選股料收盤日是 ${expectedNumbersDate}（主包送完後另批送進 inbox）；\`6-選股料-0-先看說明.md\` 第一行的集數（${episode.toUpperCase()}）和收盤日不一樣，就是上一次的，不要用。` +
      (feedNumber === 2 ? '本批主包送完後會另批更新選股料（補齊三大法人），不影響主包。' : '') +
      '等到 16:20，或你讀到主包之後 10 分鐘，取較晚的那個；等的時候先寫別的段落，再回來看一次。那時還沒有本集的選股料，才寫空手，原因寫「選股料沒到」，不跑工具。正式帳會記漏發，這是程式端的事，不是你寫錯。'
    : ''
  const allowNumbersFirst = !supplement && feedNumber === 1 && !lateFirst
  const ready = supplement
    ? candidateFiles.length > 0 && (supplementResearchReady || deadlineReached)
    : materialCount > 0 && (feedNumber === 2 || researchReadyCore || (allowNumbersFirst && numbersReady) || deadlineReached)
  const sendReason = (!ready && !dryrun) ? null
    : supplement ? (supplementResearchReady ? 'research' : 'cutoff')
    : researchReadyCore ? 'research'
    : (allowNumbersFirst && numbersReady) ? 'numbers'
    : (deadlineReached || feedNumber === 2) ? 'cutoff' : null
  if (fs.existsSync(out)) throw Error('OUTPUT_EXISTS_USE_NEW_ATTEMPT')
  fs.mkdirSync(out, { recursive: true })
  const status = dryrun ? (gaps.length ? 'DRYRUN_INCOMPLETE' : 'DRYRUN_READY')
    : ready ? (statusGaps.length ? 'READY_PARTIAL' : 'READY')
    : supplement ? (deadlineReached ? 'NO_NEW_FILES' : 'NOT_READY')
    : deadlineReached ? 'STOPPED' : 'NOT_READY'
  const readiness = { status, episode, core_ready: coreReady, numbers_ready: numbersReady, send_reason: sendReason,
    bound_input_count: boundCount, deadline_reached: deadlineReached,
    ...(supplement ? { new_file_count: candidateFiles.length } : {}),
    research_ready: coreReady && boundCount > 0 && !cardPlan.gaps.length && !methodGaps.length, material_originals: materialOriginals, material_count: materialCount,
    core_basis: `${episode}/cowork/brief.research.json:required_inputs; material delivery is separate from research readiness`,
    core_gaps: coreGaps, other_gaps: otherGaps, gaps: allGaps, research_gaps: gaps, card_materials_gaps: cardPlan.gaps, method_gaps: methodGaps, warnings, snapshot_at_utc: snapshot.at_utc }
  fs.writeFileSync(path.join(out, 'readiness.json'), JSON.stringify(readiness, null, 2) + '\n')
  if (!ready && !dryrun) return { ...readiness, manifest: null }
  const parent = dryrun ? DRYRUN : INBOX
  const manifest = { schema: 'drive-agent-upload/v1', episode, feed_number: supplement ? 'supplement' : feedNumber, numbers_ready: numbersReady, send_reason: sendReason, bound_input_count: boundCount, research_ready: readiness.research_ready, material_originals: materialOriginals, snapshot_at_utc: snapshot.at_utc, ...(previousManifest ? { previous_feed_packet_sha256: previousManifest.files.at(-1).sha256 } : {}), dryrun, ready, status, core_ready: coreReady, deadline_reached: deadlineReached, gaps: allGaps, research_gaps: gaps, core_gaps: coreGaps, other_gaps: otherGaps, method_gaps: methodGaps, packet_rule: 'update pinned existing packet ID LAST; never create a second session-packet.json', files: [] }
  let cards = null
  if (!cardPlanFailed && feedNumber === 1 && !supplement) try {
    cards = buildCardMaterials({ snapshot, episode, slot: packet.slot, out: path.join(out, 'cards'), formalRoot })
    const cardsRaw = fs.readFileSync(cards.manifest)
    manifest.card_materials = { local_path: cards.manifest, bytes: cardsRaw.length, sha256: sha(cardsRaw), episode, slot: packet.slot,
      folder_path: `card-materials/${episode}/originals`, file_name: 'card-materials-manifest.json', mime_type: 'application/json',
      operation: 'upload_or_reuse_exact', publish_last: false }
  } catch (error) {
    cards = null
    const gap = cardError(error)
    cardPlan.gaps.push(gap)
    allGaps.push('card-materials: ' + gap)
  }
  manifest.card_materials_gaps = cardPlan.gaps
  if (cardPlan.gaps.length) manifest.research_ready = readiness.research_ready = false
  fs.writeFileSync(path.join(out, 'readiness.json'), JSON.stringify(readiness, null, 2) + '\n')
  function emit(relative, raw, mime, source, packetFile = false) {
    const target = path.join(out, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, raw, { flag: 'wx', mode: 0o600 })
    manifest.files.push({ local_path: path.resolve(target), folder_id: parent, file_name: path.basename(relative), mime_type: mime, bytes: raw.length, sha256: sha(raw), source,
      operation: packetFile && !dryrun ? 'update' : (!dryrun && source === 'generated routing note' && feedNumber === 1 && !supplement ? 'update_or_create_unique' : 'upload_or_reuse_exact'), file_id: packetFile && !dryrun ? PACKET_ID : null, publish_last: packetFile })
  }
  const index = []
  const bestInstitutionalPack = selectBestInstitutionalPack(candidateFiles, episode)
  for (const { relative, raw, replaced } of candidateFiles) {
    const extension = path.extname(relative)
    const name = inboxName(episode, relative, sha(raw))
    emit('inbox/' + name, raw, ({ '.json': 'application/json', '.md': 'text/markdown', '.csv': 'text/csv', '.pdf': 'application/pdf' })[extension] ?? 'text/plain', relative)
    if (replaced) superseded.push({ relative, oldName: replaced.file_name, newName: name })
    index.push(`- ${relative} → ${name}；來源 ${snapshot.identity?.kind ?? snapshot.identity?.['instance/name'] ?? 'snapshot'}；抓取 ${snapshot.at_utc}；bytes=${raw.length}；sha256=${sha(raw)}`)
    if (relative === bestInstitutionalPack.winnerRelative) {
      index.push(...bestInstitutionalPack.lines)
    }
  }
  if (!bestInstitutionalPack.winnerRelative && ((feedNumber === 1 && !supplement) || bestInstitutionalPack.shippedCount > 0)) {
    index.push('- 這次沒有法人總額')
  }
  let mainlineNote = ''
  if (packet.slot === 'fri') {
    if (isAmbushWriterEp) {
      mainlineNote = 'EP86 起「偷偷埋伏」由你選，照 method/app-writing-rules.md〈偷偷埋伏選股（EP86 起）〉步驟執行（先看 6-選股料-0-先看說明.md），不再等研究主線發行。'
    } else {
      const status = !mainline ? '本次尚無研究主線結果。'
        : mainline.path.endsWith(MAINLINE_SETTLEMENT) ? '研究主線已登記終局，這週沒有名單。' : '研究主線已發行，依本集原件製卡。'
      const pointer = `inbox/START-HERE-${episode.toUpperCase()}-mainline.md`
      mainlineNote = status + ((feedNumber === 1 && !lateFirst) ? `週五 17:20 補送後，請讀 ${pointer} 核對最新結果。`
        : '若 17:20 補件說明仍列缺件，請以本批為準。')
      if (mainlineSupplement) {
        mainlineNote = `研究主線已隨 17:20 批次補送，請讀 ${pointer}。` + (decisionDrift ? '本次來源有變，保留補送原件，不覆蓋。' : '')
      }
    }
  }
  // 週三 17:10 停止等待，加上傳時間約 17:30；週五補送估計會超過 17:08 就改到 18:40。
  const briefInPack = files.has(`${episode}/cowork/brief.research.json`) && boundCount > 0
  const supplementPromise = (feedNumber === 1 && !supplement && !lateFirst && !dryrun && !researchReadyCore)
    ? (briefInPack
      ? (omitBriefUpload
        ? `\n還缺的原件列在上面「本次缺件」。交件前再看一次 inbox，有 START-HERE-${episode.toUpperCase()}-supplement.md 就一起讀，兩份說法不同時以那一份為準。已經錄完就不改稿，也不換 Notion 頁。`
        : `\n研究重點已經在這一包，照它寫。還缺的原件列在上面「本次缺件」。交件前再看一次 inbox，有 START-HERE-${episode.toUpperCase()}-supplement.md 就一起讀，兩份說法不同時以那一份為準。已經錄完就不改稿，也不換 Notion 頁。`)
      : packet.slot === 'wed'
        ? (omitBriefUpload
          ? `\n有些原件還沒到。先用這一包寫，不要停下來等；交件前再看一次 inbox，有 START-HERE-${episode.toUpperCase()}-supplement.md 就讀完再交，兩份說法不同時以那一份為準。過了 17:30 還沒有，就是今天不會來了，照這一包交。已經錄完就不改稿，也不換 Notion 頁。`
          : `\n研究重點還沒到。先用這一包寫，不要停下來等；交件前再看一次 inbox，有 START-HERE-${episode.toUpperCase()}-supplement.md 就讀完再交，兩份說法不同時以那一份為準。過了 17:30 還沒有，就是今天不會來了，照這一包交，缺件寫「研究重點沒到」。已經錄完就不改稿，也不換 Notion 頁。`)
        : (omitBriefUpload
          ? `\n有些原件還沒到。先用這一包寫，不要停下來等；交件前再看一次 inbox，有 START-HERE-${episode.toUpperCase()}-supplement.md 就讀完再交，兩份說法不同時以那一份為準。過了 17:10 還沒有，就改看 18:40 的 START-HERE-${episode.toUpperCase()}-feed-2.md。已經錄完就不改稿，也不換 Notion 頁。`
          : `\n研究重點還沒到。先用這一包寫，不要停下來等；交件前再看一次 inbox，有 START-HERE-${episode.toUpperCase()}-supplement.md 就讀完再交，兩份說法不同時以那一份為準。過了 17:10 還沒有，就改看 18:40 的 START-HERE-${episode.toUpperCase()}-feed-2.md。已經錄完就不改稿，也不換 Notion 頁。`))
    : ''
  const numbersMissingNote = (!dryrun && !numbersReady)
    ? (supplement
      ? (packet.slot === 'fri'
        ? `\n${fullDate(expectedNumbersDate)} 的官方收盤數字還是沒到齊，18:40 那批再看一次。`
        : `\n${fullDate(expectedNumbersDate)} 的官方收盤數字還是沒到齊，今天放料不會再補。`)
      : (feedNumber === 1 && !lateFirst)
        ? (coreReady
          ? (packet.slot === 'fri'
            ? `\n${fullDate(expectedNumbersDate)} 的官方收盤數字還沒到齊。包裡的盤前檔是更早的數字，不要寫成當天的；18:40 那批再看一次。`
            : `\n${fullDate(expectedNumbersDate)} 的官方收盤數字還沒到齊。包裡的盤前檔是更早的數字，不要寫成當天的；今天放料不會再補。`)
          : `\n${fullDate(expectedNumbersDate)} 的官方收盤數字還沒到齊。包裡的盤前檔是更早的數字，不要寫成當天的；到了會跟補送一起來。`)
        : `\n${fullDate(expectedNumbersDate)} 的官方收盤數字到這一批還是沒到齊。`)
    : ''
  const briefInputPaths = new Set((brief?.required_inputs ?? []).map(ref => ref.path))
  const supplementHasBrief = omitBriefUpload
    ? (supplement && files.has(`${episode}/cowork/brief.research.json`) && boundCount > 0
      && candidateFiles.some(row => briefInputPaths.has(row.relative)))
    : (supplement && candidateFiles.some(row => row.relative === `${episode}/cowork/brief.research.json`))
  const supplementBroughtNumbers = !dryrun && supplement && numbersReady && previousManifest.numbers_ready !== true
  const supplementNumbersNote = supplementBroughtNumbers
    ? `\n${fullDate(expectedNumbersDate)} 的官方收盤數字在這一包，第一包沒有。`
    : ''
  const priorSupplementNote = (!dryrun && feedNumber === 2 && previousManifest?.supplement_delivered === true)
    ? `\n今天已經補送過，START-HERE-${episode.toUpperCase()}-supplement.md 沒讀過的先讀。`
    : ''
  const industryMapNote = (packet.slot === 'wed' && packet.air_date > INDUSTRY_MAP_LAST_DATE && brief?.industry_map?.state !== 'ready')
    ? `\n每日產業地圖續期中，今天沒有地圖，不算缺件。這一集不寫地圖排名，也不拿 ${fullDate(INDUSTRY_MAP_LAST_DATE)} 以前的舊圖來講。`
    : ''
  const readDeliveredJson = relative => {
    const candidate = candidateFiles.find(row => row.relative === relative)
    if (candidate) {
      try {
        const value = JSON.parse(candidate.raw)
        return value && typeof value === 'object' && !Array.isArray(value) ? value : null
      } catch { return null }
    }
    const priorRow = previouslyDelivered.get(relative)
    if (priorRow?.local_path) {
      try {
        const raw = fs.readFileSync(priorRow.local_path)
        if (raw.length !== priorRow.bytes || sha(raw) !== priorRow.sha256) return null
        const value = JSON.parse(raw)
        return value && typeof value === 'object' && !Array.isArray(value) ? value : null
      } catch { return null }
    }
    return null
  }
  const latestDeliveredBytes = new Map([
    ...[...previouslyDelivered.entries()].map(([key, row]) => [key, row?.bytes ?? 0]),
    ...candidateFiles.map(row => [row.relative, row.raw.length]),
  ])
  const actualDeliveredPaths = new Set(latestDeliveredBytes.keys())
  const nonEmptyDeliveredPaths = new Set(
    [...latestDeliveredBytes.entries()].filter(([, bytes]) => bytes > 0).map(([key]) => key),
  )
  const zeroBytePaths = new Set([
    ...[...files.entries()].filter(([, raw]) => raw.length === 0).map(([key]) => key),
    ...[...latestDeliveredBytes.entries()].filter(([, bytes]) => bytes === 0).map(([key]) => key),
  ])
  const wedValidMarketPacks = packet.slot === 'wed'
    ? new Set([`${episode}/recording-market-pack.json`, `${episode}/market-pack.json`].filter(p => {
      if (!nonEmptyDeliveredPaths.has(p)) return false
      const doc = readDeliveredJson(p)
      return Boolean(doc && matchesEp(doc.episode) && doc.as_of === packet.data_as_of)
    }))
    : null
  const supplementDeliveredPaths = supplement ? actualDeliveredPaths : null
  const willSupplement = feedNumber === 1 && !supplement && !lateFirst && !coreReady
  let firstScreenGapBlock
  try {
    firstScreenGapBlock = firstScreenGapFormatter(allGaps, {
      episode,
      priorEpisode,
      slot: packet.slot,
      dataAsOf: packet.data_as_of,
      omitBriefUpload,
      feedNumber,
      supplement,
      lateFirst,
      willSupplement,
      presentPaths: new Set(files.keys()),
      deliveredPaths: actualDeliveredPaths,
      nonEmptyDeliveredPaths,
      zeroBytePaths,
      wedValidMarketPacks,
      suppressedIndustryMapPath: industryMapNote ? `${episode}/cowork/industry-map-packet.json` : null,
      weeklyScorecardDelivery: readDeliveredJson(`${episode}/weekly-scorecard-delivery.json`),
      noTradingScorecard,
    })
  } catch {
    const firstScreenGaps = selectFirstScreenGaps(allGaps, {
      supplement,
      deliveredPaths: supplementDeliveredPaths,
      suppressedIndustryMapPath: industryMapNote ? `${episode}/cowork/industry-map-packet.json` : null,
      omitBriefPath: omitBriefUpload ? `${episode}/cowork/brief.research.json` : null,
    })
    firstScreenGapBlock = (firstScreenGaps.length ? firstScreenGaps.map(gap => '- 未讀到：' + gap).join('\n') : '- 無缺件')
      + (noTradingScorecard ? `\n${NO_TRADING_WEEK_START_HERE_COPY}` : '')
  }
  const supplementKind = (supplementHasBrief && supplementBroughtNumbers)
    ? (omitBriefUpload ? '原件和數字補送' : '研究重點和數字補送')
    : supplementHasBrief ? (omitBriefUpload ? '原件補送' : '研究重點補送')
    : supplementBroughtNumbers ? '數字補送' : '補送'
  const heading = supplement ? `# ${episode.toUpperCase()} 原料，${supplementKind}` : `# ${episode.toUpperCase()} 原料，第 ${feedNumber} 次放料`
  const supersededSection = superseded.length
    ? `\n## 取代第一包的檔案（保留舊檔，不覆蓋、不改名、不刪除）\n${superseded.map(row => `- ${row.relative}：${row.newName} 取代第一包的 ${row.oldName}`).join('\n')}\n`
    : ''
  const note = `${heading}

播出日 ${fullDate(packet.air_date)}；資料截至 ${fullDate(packet.data_as_of)}；slot=${packet.slot}。${dryrun ? 'DRYRUN ONLY。' : ''}${closedAsOf ? '\n' + requiredClosureRecheck(entry.air_date) : ''}

## 本次缺件（第一屏）
研究原料檢查時間：${fullDate(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date(snapshot.at_utc)))} ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(snapshot.at_utc))} Asia/Taipei；研究原件齊備=${coreReady && boundCount > 0}；research_ready=${readiness.research_ready}。這是原料交付狀態，${omitBriefUpload ? '缺原件' : '缺 brief '}不代表研究 READY。
${firstScreenGapBlock}${numbersMissingNote}${supplementNumbersNote}${supplementPromise}${priorSupplementNote}${mainlineNote ? '\n' + mainlineNote : ''}${ambushNote ? '\n' + ambushNote : ''}${industryMapNote}
${supersededSection}
## 本集固定單元（episode-types.json）
${fixedTypes.types[packet.slot].fixed_units.map(unit => '- ' + unit.label).join('\n')}

## 固定單元必備原件
${materialOriginals.length ? materialOriginals.map(name => '- ' + name).join('\n') : '- 預告和行事曆由寫稿端自己查，正式機不附'}

${packet.slot === 'fri' ? '本人通常 16:30–17:00 錄音；18:40 第 2 次補料多半趕不上錄音，用途是修正數字、圖卡、Notion。已錄版本不回改。第 2 次只列新增檔，不換集、不覆蓋或改名第 1 次原件。' : ''}
${feedNumber === 2 ? '本頁僅列本次新增；第 1 次 START-HERE 保留。' : ''}${supplement ? (omitBriefUpload ? '本頁為補送，僅列新增檔與更新版原件；與第一包 START-HERE 說法不同時，以本份為準。' : '本頁為補送，僅列新增檔與被研究重點釘住新 SHA 的改版檔；與第一包 START-HERE 說法不同時，以本份為準。') : ''}
${heldChanges.map(gap => '- 保留第一批：' + gap).join('\n')}

只讀本集原件；保留日期／來源口徑，舊稿不是實錄。先讀 method/app-card-rules.md、app-writing-rules.md、delivery-contract.md，再讀 editorial-method.md。缺來源不補造交易或數字。${isAmbushWriterEp ? '' : '盤後晚間正式選股尚未生成不當作已有。'}交件前用 dev-channel/tools/check-fixed-units/ 檢查 broadcast-script.md，candidate-review 列固定單元核對表，缺一段就在對話第一句講。

## 最近兩集選定實錄
${transcriptRows.map(row => '- ' + row).join('\n')}
${warnings.join('; ')}

## ${(feedNumber === 2 || supplement) ? '新增檔案' : '本次原件'}
${index.join('\n')}

${packet.air_date >= '2026-11-02' ? '2026-11-02(Mon) 起讀 inbox/market-narrative/：https://drive.google.com/drive/folders/14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz（唯讀固定 ID）；當週最新週評填原檔名與一句主命題；缺檔列 gap，不猜內容。18:10 後由 app 以當日官方資料補數，發布數字仍須雙證。' : ''}
三份原稿交 outbox/<episode>/r<N>/，回報三個檔案 ID。第 2 次放料的 rN 在 candidate-review 記本輪依據及改句。${packet.slot === 'fri' ? `\n週五圖卡實際發文後，照 method/app-card-rules.md〈週五圖卡發文後回交（friday-published.json）〉在 outbox/${episode}/cards/published/friday-published.json 補交發出去的那版（最晚週一 12:00）。` : ''}
`
  const skippedCardNote = (supplement && skippedCardFiles.length)
    ? `\n下列圖卡檔這次沒有送：\n${skippedCardFiles.map(name => '- ' + name).join('\n')}\n`
    : ''
  const fridayReturnBasisNote = (packet.slot === 'fri' && !supplement)
    ? '同一檔偷偷埋伏會看到兩個報酬率，起算日不同，四週回顧寫到時兩個都要寫明從哪天起算：成績帳從播出後第一個開盤日的**開盤價**算起，週五圖卡從選股那天的**收盤價**算起。\n'
    : ''
  const cardNote = (feedNumber === 2 || supplement) ? `\n## 圖卡材料\n本次不重交卡料，沿第 1 次 card-materials binding 與 gaps；卡料狀態未在本次重驗。\n${fridayReturnBasisNote}${skippedCardNote}` : `\n## 圖卡材料\n\n${packet.slot === 'fri' ? (isAmbushWriterEp ? '週五誰先表態：①偷偷埋伏依寫稿端工具產出的 偷偷埋伏-圖卡.json（只換 data.next 中「偷偷埋伏」那一列，另外三列保留）；②③④ 沿 manifest 中本集 ' : '週五誰先表態：沿 manifest 中本集 ') + SLOT_ORIGINALS.fri.join('／') + '；前集契約依 card-materials manifest 的 prior_episode_reference 原件；試算與正式結算分開，缺件見第一屏與 card-materials manifest，不補造。固定模板讀正式 inbox/card-kit/。\n' + fridayReturnBasisNote + '\n' : ''}${cards ? `位置：card-materials/${episode}/originals/；manifest SHA256=${manifest.card_materials.sha256}。` : '卡料規劃／建檔失敗；未附 card_materials binding。'}\n卡料完整=${cards?.complete ?? false}；與研究 ready 分帳；正式機唯讀原 bytes 附 readback 來源，不宣稱外部驗證或正式驗收完成。\n該有但未到的缺件列在第一屏，完整材料清單與原始 gaps 見 card-materials manifest。\n${cardPlan.resource_warnings.map(warning => '- 資源警告：' + warning).join('\n')}\n`
  const noteSuffix = supplement ? '-supplement' : feedNumber === 2 ? '-feed-2' : ''
  emit(`inbox/START-HERE-${episode.toUpperCase()}${noteSuffix}.md`, Buffer.from(note + cardNote), 'text/markdown', 'generated routing note')
  emit('inbox/session-packet.json', supplement ? previousPacketRaw : Buffer.from(JSON.stringify(packet, null, 2) + '\n'), 'application/json', 'registry + verified source period', true)
  manifest.method_candidates = []
  for (const { name, raw } of methodOriginals) {
    const target = path.join(out, 'method', name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, raw, { flag: 'wx', mode: 0o600 })
    manifest.method_candidates.push({ local_path: path.resolve(target), folder_id: METHOD, file_name: name,
      mime_type: 'text/markdown', bytes: raw.length, sha256: sha(raw), operation: 'update_existing_id_only_if_raw_sha_differs' })
  }
  fs.writeFileSync(path.join(out, 'upload-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  return { ...readiness, manifest: path.resolve(out, 'upload-manifest.json') }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { snapshot: { type: 'string' }, out: { type: 'string' }, 'data-as-of': { type: 'string' }, dryrun: { type: 'boolean' }, 'mac-local': { type: 'boolean' }, 'replay-packet': { type: 'string' }, 'extra-dir': { type: 'string' }, 'method-root': { type: 'string' }, 'deadline-reached': { type: 'boolean' }, 'feed-number': { type: 'string' }, 'previous-manifest': { type: 'string' }, supplement: { type: 'boolean' }, 'late-first': { type: 'boolean' } } })
  if (!values.snapshot || !values.out) throw Error('Require --snapshot --out --data-as-of YYYY-MM-DD [--dryrun]')
  const extras = values['extra-dir'] ? fs.readdirSync(values['extra-dir']).map(name => {
    const p = path.join(values['extra-dir'], name)
    if (!fs.lstatSync(p).isFile() || fs.lstatSync(p).isSymbolicLink()) throw Error('EXTRA_MUST_BE_REGULAR_FILE')
    return { path: 'archive/' + name, raw: fs.readFileSync(p) }
  }).filter(x => !x.path.endsWith('session-packet.json')) : []
  const result = buildSession({ snapshot: JSON.parse(fs.readFileSync(values.snapshot)), out: path.resolve(values.out), dataAsOf: values['data-as-of'], dryrun: !!values.dryrun, macLocal: !!values['mac-local'], replayPacket: values['replay-packet'] ? JSON.parse(fs.readFileSync(values['replay-packet'])) : undefined, extras, methodRoot: values['method-root'], deadlineReached: !!values['deadline-reached'], feedNumber: Number(values['feed-number'] ?? '1'), previousManifest: values['previous-manifest'] ? JSON.parse(fs.readFileSync(values['previous-manifest'])) : undefined, supplement: !!values.supplement, lateFirst: !!values['late-first'] })
  console.log(JSON.stringify(result))
  if (['NOT_READY', 'STOPPED', 'NO_NEW_FILES'].includes(result.status)) process.exitCode = 3
}
