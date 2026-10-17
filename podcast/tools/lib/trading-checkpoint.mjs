import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  parseResearchMainlineTradingCalendar, isResearchMainlineTradingDay,
  RESEARCH_MAINLINE_V2_CALENDAR_CONTRACT,
} from './research-mainline-strategy.mjs'

export const CHECKPOINT_CALENDAR_SINCE = '2026-10-18'
export const CHECKPOINT_RULE = 'checkpoint-policy/v1: 交易觀察 checkpoint 只用已綁 path／SHA／year 的 TWSE CALENDAR 原始 holidaySchedule；非開市日先 BLOCK，只提供下一開市候選，確認語意後重新交 staged，禁止自動移動事件日。公布／公告／舉行等 calendar date 只驗有效日期與星期、保留原日，不要求同年交易日曆。每個日期與動作以逗號或句號等標點分句、每句自帶 YYYY-MM-DD(Ddd)，不可借獨立 checkpoint 補日期；除完整日期外不得另藏時間單位或序數，財務期間與指標除外。交易觀察必須明寫台股或 TWSE；多對象比較只接受可辨識的台股市場與財務指標，未知／混合市場須拆成各自明確日期與市場的分句，其他市場或市場不明不提供 TWSE 候選。混寫、相對日期、缺年、跨年未知、來源缺失或 invalid 一律 BLOCK。audience 升格保持 staged exact bytes，不重排 JSON。'
const PIN_PREFIX = 'checkpoint CALENDAR 原件：'
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const TRADING = /收盤|開盤|交易|股價|量價|價量|市場反應|觀察|比較|反映|領先|落後|漲|跌|相對強弱|走勢|外資|投信|法人|買賣超|量能|成交|驗證|追蹤/u
const ANNOUNCEMENT = /公布|發布|發佈|公告|舉行|召開|演說|投票|生效|到期|休市|補假|放假/u
const EVENT = /公布|發布|發佈|公告|法說|財報|PMI|PPI|GDP|CPI|PCE|FOMC|非農|利率決議|演說|會議|選舉/u
const FOREIGN_MARKET = /美股|美債|港股|日股|歐股|陸股|A股|ADR|美國市場/u
const TAIWAN_MARKET = /台股|\bTWSE\b/u

export function checkpointDateLabel(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(String(value))) throw Error(`checkpoint 日期必須含完整年份：${String(value)}`)
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw Error(`checkpoint invalid date：${value}`)
  return `${value}(${DAYS[date.getUTCDay()]})`
}

function readRegular(root, relative) {
  let cursor = root
  for (const part of relative.split('/')) {
    if (!part || part === '.' || part === '..') throw Error('checkpoint calendar path invalid')
    cursor = path.join(cursor, part)
    let stat
    try { stat = fs.lstatSync(cursor) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
    if (stat.isSymbolicLink()) throw Error(`checkpoint calendar 不接受 symlink：${relative}`)
  }
  if (!fs.statSync(cursor).isFile()) throw Error(`checkpoint calendar 必須是一般檔案：${relative}`)
  return fs.readFileSync(cursor)
}

function researchBrief(root, episodeArg) {
  if (!/^ep[1-9]\d*$/u.test(episodeArg)) throw Error('checkpoint episode invalid')
  const bytes = readRegular(root, `${episodeArg}/cowork/brief.research.json`)
  return bytes ? JSON.parse(bytes) : null
}

export function checkpointBriefPolicy({ podcastDir, episodeArg }) {
  const brief = researchBrief(fs.realpathSync(podcastDir), episodeArg)
  return brief ? brief.guardrails?.source_policy?.some(line => line.startsWith('checkpoint-policy/v1:')) === true : null
}

export function checkpointCalendarApplies(airDate, context) {
  checkpointDateLabel(airDate)
  // 既有 consumed legacy brief 必須能重建原 contract，不追改歷史原件。
  const policy = checkpointBriefPolicy(context)
  return policy === true || (policy === null && airDate >= CHECKPOINT_CALENDAR_SINCE)
}

export function loadCheckpointCalendar({ podcastDir, episodeArg, airDate, required = true }) {
  checkpointDateLabel(airDate)
  const root = fs.realpathSync(podcastDir)
  const brief = researchBrief(root, episodeArg)
  const lines = (brief?.guardrails?.source_policy ?? []).filter(line => line.startsWith(PIN_PREFIX))
  if (lines.length > 1) throw Error('checkpoint CALENDAR pin 不得重複')
  const pinned = lines.length ? JSON.parse(lines[0].slice(PIN_PREFIX.length).split('；')[0]) : null
  let candidates = [`${episodeArg}/research-mainline-trading-calendar-${airDate}.json`]
  if (pinned) {
    if (pinned.role !== 'CALENDAR' || pinned.source !== RESEARCH_MAINLINE_V2_CALENDAR_CONTRACT.source
      || !/^[a-f0-9]{64}$/u.test(pinned.sha256) || pinned.year !== Number(airDate.slice(0, 4))
      || !/^ep[1-9]\d*\/research-mainline-trading-calendar-\d{4}-\d{2}-\d{2}\.json$/u.test(pinned.path)) throw Error('checkpoint pinned CALENDAR ref invalid')
    const inputs = (brief.required_inputs ?? []).filter(input => input.path === pinned.path)
    if (inputs.length !== 1 || inputs[0].sha256 !== pinned.sha256) throw Error('checkpoint CALENDAR pin 與 required_inputs SHA 不一致')
    candidates = [pinned.path]
  } else {
    if (brief?.guardrails?.source_policy?.some(line => line.startsWith('checkpoint-policy/v1:'))) throw Error('checkpoint brief 缺 CALENDAR pin，不重新換綁')
    if (new Date(`${airDate}T00:00:00Z`).getUTCDay() !== 5) {
      const registry = readRegular(root, 'episode-registry.json')
      const nearest = registry ? Object.entries(JSON.parse(registry).episodes ?? {})
        .filter(([ep, row]) => /^ep[1-9]\d*$/u.test(ep) && row.slot_type === 'fri' && row.status !== 'cancelled'
          && /^\d{4}-\d{2}-\d{2}$/u.test(row.air_date) && row.air_date < airDate && row.air_date.slice(0, 4) === airDate.slice(0, 4))
        .sort((a, b) => b[1].air_date.localeCompare(a[1].air_date))[0] : null
      if (nearest) candidates.push(`${nearest[0]}/research-mainline-trading-calendar-${nearest[1].air_date}.json`)
    }
  }
  for (const relative of candidates) {
    const bytes = readRegular(root, relative)
    if (!bytes) { if (pinned) throw Error('checkpoint pinned calendar 原件缺失'); continue }
    const calendar = parseResearchMainlineTradingCalendar(bytes)
    if (calendar.year !== Number(airDate.slice(0, 4))) throw Error(`checkpoint calendar year ${calendar.year} != ${airDate.slice(0, 4)}`)
    if (pinned && calendar.sha256 !== pinned.sha256) throw Error('checkpoint pinned calendar SHA drift')
    return { calendar, ref: { role: 'CALENDAR', source: RESEARCH_MAINLINE_V2_CALENDAR_CONTRACT.source, path: relative, sha256: calendar.sha256, year: calendar.year } }
  }
  if (required) throw Error(`checkpoint 缺 TWSE calendar 原件（${checkpointDateLabel(airDate)}）`)
  return null
}

export function nextCheckpointTradingDay(calendar, value) {
  checkpointDateLabel(value)
  let current = value
  for (let count = 0; count < 370; count += 1) {
    if (isResearchMainlineTradingDay(calendar, current)) return current
    const date = new Date(`${current}T00:00:00Z`)
    date.setUTCDate(date.getUTCDate() + 1)
    current = date.toISOString().slice(0, 10)
  }
  throw Error('checkpoint calendar 找不到下一開市日')
}

// 只遮掉明確的財務期間／量測，不遮動作或時間連接詞。
// 時間驗證看剩餘的維度／序數，避免用相對日期短語清單猜語意。
const FULL_DATE = /\d{4}-\d{2}-\d{2}(?:\([A-Za-z]{3}\))?/gu
function withoutFinancialMeasures(text) {
  return text
    .replace(/\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?\s*[%％]/gu, '')
    .replace(/[一二三四五六七八九十百兩\d]+\s*日(?:均線|移動平均線|平均線)/gu, '')
    .replace(/[一二三四五六七八九十兩\d、]+月(?:營收|平均|拉貨)/gu, '')
    .replace(/庫存週轉(?:周期)?/gu, '')
    .replace(/\d+\.\d+\s*(?:[%％]|億元|百萬元|萬元|元|億|萬|倍|趴)/gu, '')
}

function dateMentions(text) {
  if (typeof text !== 'string') throw Error('checkpoint 文字必須是 string')
  const matches = [...text.matchAll(FULL_DATE)]
  const remainder = withoutFinancialMeasures(text.replace(FULL_DATE, ''))
  const missing = remainder.match(/\d{1,2}\s*[\/月-]\s*\d{1,2}|(?:0?[1-9]|1[0-2])\.(?:0?[1-9]|[12]\d|3[01])|[０-９]{4}[－-]|[一二三四五六七八九十百兩半\d]+\s*(?:個)?\s*[日號月年時分秒]|交易日|工作日|工作天|營業日|開市日|星期|禮拜|小時|分鐘|秒鐘|天|週|周|假[前後]|第|首個|最後|(?:下|隔|本|上|次|當|翌|明|今|昨|後|前)(?:個)?[日月年晚]|月[底末初中]/u)
  if (missing) throw Error(`checkpoint 日期缺年份或額外時間單位／序數不明：「${missing[0]}」，每個日期與動作須分句並自帶 YYYY-MM-DD(Ddd)`)
  return matches.map(match => {
    const date = match[0].slice(0, 10)
    const label = checkpointDateLabel(date)
    if (match[0] !== label) throw Error(`checkpoint 日期星期格式不一致：${match[0]} 應為 ${label}`)
    if (/^\s*[（(]/u.test(text.slice(match.index + match[0].length))) throw Error('checkpoint 日期星期格式不支援')
    return { date, label }
  })
}

// 多對象／市場比較採保守契約：去除日期、台股名稱、已知量測與連接詞後，
// 仍有未辨識對象就要求重交，不能靠 FOREIGN_MARKET 清單推定它屬於台股。
function assertSingleTaiwanMarket(text, field) {
  if (!TAIWAN_MARKET.test(text)) throw Error(`${field} 交易觀察必須明寫台股或 TWSE，其他市場或市場不明不可套 TWSE calendar`)
  const body = text.replace(FULL_DATE, '')
  if (!/比|較|與|和|及|跟|對|相對|強於|弱於|領先|落後|[、/&]|\bvs\b|指數|市場|[A-Za-z]{2,}/iu.test(body.replace(/TWSE|EPS/gu, ''))) return
  const unknown = withoutFinancialMeasures(body)
    .replace(/台股(?:指數)?|TWSE|加權(?:指數)?|櫃買(?:指數)?/gu, '')
    .replace(/先前事件|收盤|開盤|交易|股價|量價|價量|市場反應|觀察|比較|反映|相對強弱|強弱|走勢|外資|投信|法人|買賣超|量能|成交(?:額|量)?|驗證|追蹤|對帳|回補|供應商|是否|續強|轉正|EPS|毛利率|本益比|營收|平均|拉貨|成長區間/gu, '')
    .replace(/與|和|及|跟|對照|對比|對|相對|強於|弱於|領先|落後|vs|再|以|於|後|前|能否|[\s、/&%％\d.元億萬倍趴]/giu, '')
  if (unknown) throw Error(`${field} 跨市場或多對象比較無法確認排他台股契約，請分開市場與完整日期；未知對象不可取得 TWSE 候選`)
}

function intent(text, field) {
  // 已發生事件可以作為交易觀察的背景，不能因此把公布日移到交易日。
  const classified = text.replace(/(?:法說(?:會)?|財報|營收|演說|公告)(?:之)?後/gu, '先前事件')
  if (TRADING.test(classified) && FOREIGN_MARKET.test(classified)) throw Error(`${field} 跨市場交易觀察不可套 TWSE calendar，請分開市場與日期`)
  if (TRADING.test(classified) && EVENT.test(classified)) throw Error(`${field} 混寫 calendar date 與交易觀察，請分開日期與動作`)
  if (TRADING.test(classified)) {
    assertSingleTaiwanMarket(classified, field)
    return 'trading'
  }
  if (ANNOUNCEMENT.test(classified)) return 'calendar'
  throw Error(`${field} 無法區分交易觀察與 calendar date，請明寫交易動作或公布事件`)
}

// 只驗不改：自然語言無法安全推斷日期歸屬，非開市日僅給條件式候選。
export function normalizeCheckpointDocument(bytes, { kind, podcastDir, episodeArg, airDate }) {
  const original = Buffer.from(bytes)
  const document = JSON.parse(original.toString('utf8'))
  if (!checkpointCalendarApplies(airDate, { podcastDir, episodeArg })) return { bytes: original, document, provenance: null }
  const { calendar, ref } = loadCheckpointCalendar({ podcastDir, episodeArg, airDate })
  const rejectClosed = (field, date) => {
    const candidate = nextCheckpointTradingDay(calendar, date)
    const proof = { schema_version: 'trading-checkpoint-proposal/v1', original_sha256: sha(original), original_base64: original.toString('base64'), calendar: ref, requires_confirmation: true,
      candidates: [{ field, original: date, if_trading_observation: candidate, if_calendar_event: date }] }
    const error = Error(`checkpoint BLOCK：${field} ${checkpointDateLabel(date)} 非開市日；若是交易觀察候選為 ${checkpointDateLabel(candidate)}，若是 calendar event 保留原日並分開描述；original SHA=${proof.original_sha256}；calendar=${JSON.stringify(ref)}`)
    error.checkpoint_normalization = proof
    throw error
  }
  const validateDate = (date, type, field) => {
    checkpointDateLabel(date)
    // event.date／純公告是 Gregorian 日期；只有交易觀察需同年 TWSE 原件。
    if (type === 'trading' && !isResearchMainlineTradingDay(calendar, date)) rejectClosed(field, date)
  }
  const inspectText = (text, field, { checkpoint = null } = {}) => {
    const mentions = dateMentions(text)
    if (!mentions.length) throw Error(`${field} checkpoint 每個動作須自帶完整日期年份，不可借獨立 checkpoint 補日期`)
    let targetSeen = false
    const actions = []
    // 頓號／斜線後若有日期或動作，也必須獨立驗；純財務指標列舉仍屬同一動作。
    const listAction = new RegExp(`[、/／](?=[^、/／]*(?:${TRADING.source}|${ANNOUNCEMENT.source}|[0-9]{4}-))`, 'u')
    const clauses = text.split(/[，,；;。！？!?：:\n]/u).flatMap(clause => clause.split(listAction))
    for (const clause of clauses.filter(x => x.trim())) {
      const dates = dateMentions(clause)
      if (dates.length !== 1) throw Error(`${field} checkpoint 每個日期與動作須分句並附完整日期，不能混寫`)
      const type = intent(clause, field)
      actions.push({ date: dates[0].date, type })
      if (dates[0].date === checkpoint) targetSeen = true
    }
    if (checkpoint && !targetSeen) throw Error(`${field} 必須明寫 checkpoint ${checkpointDateLabel(checkpoint)} 的動作，不從另一事件日推斷`)
    // 全部分句先證明日期歸屬與市場，才可回傳任何 TWSE 休市候選。
    for (const { date, type } of actions) validateDate(date, type, field)
  }
  if (kind === 'audience') {
    inspectText(document.next_public_checkpoint, 'next_public_checkpoint')
    for (const [index, scope] of (document.carousel_scopes ?? []).entries()) {
      if (Object.hasOwn(scope ?? {}, 'next_public_checkpoint')) inspectText(scope.next_public_checkpoint, `carousel_scopes[${index}].next_public_checkpoint`)
    }
  } else if (kind === 'events') {
    if (!Array.isArray(document.events)) throw Error('checkpoint events 必須是 array')
    if (Object.hasOwn(document, 'checkpoint_normalization')) throw Error('staged 不得自填 checkpoint_normalization')
    for (const [index, event] of document.events.entries()) {
      const field = `events[${index}]`
      // event.date 是公布日，僅驗有效 Gregorian 日期，回顧跨年亦不順延。
      validateDate(event.date, 'calendar', `${field}.date`)
      checkpointDateLabel(event.checkpoint)
      const key = document.schema_version === 'friday-event-review/v3' ? 'updated_view' : 'stance'
      inspectText(event[key], `${field}.${key}`, { checkpoint: event.checkpoint })
    }
  } else throw Error('checkpoint document kind invalid')
  const provenance = { schema_version: 'trading-checkpoint-normalization/v1', original_sha256: sha(original), original_base64: original.toString('base64'), calendar: ref, changes: [] }
  if (kind === 'events') document.checkpoint_normalization = provenance
  return { document, provenance, bytes: kind === 'audience' ? original : Buffer.from(`${JSON.stringify(document, null, 2)}\n`) }
}

export function inspectCheckpointDocument(document, options) {
  try {
    if (!checkpointCalendarApplies(options.airDate, options) || !document) return []
    const proof = document.checkpoint_normalization
    if (!proof) {
      // 先回傳實際日期問題，正確但未經升格的 canonical 才報缺來源。
      normalizeCheckpointDocument(Buffer.from(JSON.stringify(document)), { ...options, kind: 'events' })
      throw Error('checkpoint 缺 original／SHA provenance，須經 staged promotion')
    }
    const original = Buffer.from(proof.original_base64, 'base64')
    if (sha(original) !== proof.original_sha256) throw Error('checkpoint original SHA drift')
    const name = document.schema_version === 'friday-event-review/v3' ? 'event-review-verdicts.json' : 'event-forward-register.json'
    const staged = readRegular(fs.realpathSync(options.podcastDir), `${options.episodeArg}/cowork/staged/${name}`)
    if (staged && sha(staged) !== proof.original_sha256) throw Error('checkpoint staged original SHA drift')
    const expected = normalizeCheckpointDocument(original, { ...options, kind: 'events' })
    if (!isDeepStrictEqual(expected.document, document)) throw Error('checkpoint calendar／original provenance drift')
    return []
  } catch (error) { return [error.message] }
}
