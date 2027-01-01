// market-fetch.mjs — 兩支 collector 共用的官方資料抓取層（R31 §A1）
//
// 為什麼抽出來：`collect-market-pack` 與 `collect-sector-board` 需要同一批東西——
// 兩市 master、當日行情、法人、content-addressed 落盤。每集自己寫一份的結果是
// `ep39/collect-weekly-scorecard-data.mjs:18-23` 日期寫死、複製整支改日期，
// 而全市場掃描腳本乾脆放在 `.tmp/`（已消失）。
//
// 兩個不可妥協的性質：
//   1. **raw 是 content-addressed，HTTP cache 不是事實來源**：
//      raw 存 `data/raw/<sha256>.json`，pack 只存 sha——路徑欄位可以被改，內容雜湊不行。
//      官方同一交易日仍可能盤後修訂；需要新鮮值的 collector 必須用 forceRefresh，
//      不能把「cache key 有日期」誤當成「內容永遠不變」。
//   2. **欄名定位，禁位置 fallback**：EP36 事故就是 `row[2]` 這種位置取值。
//      官方改欄序時位置取值會靜默拿到別欄，欄名找不到則是明確失敗。
import { sha256 } from './sha256.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { supportsOfficialRelay, fetchViaOfficialRelay, officialRelayEnabled } from './official-vm-transport.mjs'
import { recordPostcloseStepResult } from './postclose-step-result.mjs'
import { parseOfficialNumber, parseTwseDetailCorporateAction, strictPositive, validateCorporateActionNumbers } from './strict-number.mjs'
import { readTpexLedger, selectTpexEvents } from './tpex-corporate-actions.mjs'

export const TWSE_NO_DATA_STATUS = '很抱歉，沒有符合條件的資料!'

const HERE = path.dirname(new URL(import.meta.url).pathname)
export const podcastDir = path.resolve(HERE, '../..')
const RAW_DIR = path.join(podcastDir, 'data/raw')
const HTTP_CACHE = path.join(podcastDir, '.cache/official')

const UA = { 'User-Agent': 'Mozilla/5.0 (podcast-market-collector; official-data)' }

export { sha256 }

const canonicalJsonValue = (value) => {
  if (Array.isArray(value)) return value.map(canonicalJsonValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonicalJsonValue(value[key])]),
    )
  }
  return value
}

/** 把任意 payload 凍結成 content-addressed raw，回傳 sha。同內容只會存一份。 */
export function freezeRaw(payload) {
  fs.mkdirSync(RAW_DIR, { recursive: true })
  // JSON.stringify 的 array-replacer 會套到所有巢狀 object。舊寫法只傳
  // Object.keys(payload)，拿 MI_INDEX 這類巢狀 response 來凍結時，tables 內
  // 的 fields/data 會被整批刪掉，最後留下「有 hash、沒 raw」的空殼。
  // 遞迴排序 object key，但保留 array 順序與所有巢狀欄位。
  const canonical = JSON.stringify(canonicalJsonValue(payload))
  const sha = sha256(canonical)
  const dest = path.join(RAW_DIR, `${sha}.json`)
  if (fs.existsSync(dest) && sha256(fs.readFileSync(dest)) === sha) return sha

  // raw 是後續 checker 重播的 authority，不能在 ENOSPC／kill 時先把
  // 最終檔 truncate 成半截。若同 hash 路徑已有損壞檔，用本次已重算出
  // 同 SHA 的 canonical bytes 原子修復；不信任「檔名存在」。
  const temporary = `${dest}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`
  try {
    fs.writeFileSync(temporary, canonical, { flag: 'wx', mode: 0o600 })
    fs.renameSync(temporary, dest)
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary)
  }
  if (sha256(fs.readFileSync(dest)) !== sha) throw new Error(`raw freeze SHA 重驗失敗：${sha}`)
  return sha
}

// 官方站偶發在 HTTP 200 的情況下把 body 送到一半就斷（read ECONNRESET），
// 或整條連線卡到逾時。舊版是裸 fetch 沒有重試，一次抓十幾個交易日只要中一次
// 就整批判 INCOMPLETE；而且 `res.json()` 對半截 body 拋的是 SyntaxError，
// 被上層歸因成「欄名找不到」——2026-08-19 盤後 producer 就是這樣誤診的。
//
// ⚠ timeout 這個值目前**沒有充分量測依據**：只有 n=1 的 40,014ms 觀測，
// 而複審獨立量到成功完成時間可達 233,005ms（慢在 origin 的 TTFB，不在本機）。
// 90 秒會砍掉一部分本來等得到的請求。要調整前請先補量測，不要把這行當成已驗結論。
const FETCH_TIMEOUT_MS = 90_000
const FETCH_ATTEMPTS = 3
const BACKOFF_MS = [1_000, 3_000]
// Once the alternate route succeeds, reuse it within this collector process.
// Otherwise a broken Mac route would cost 90 seconds again for every TPEx URL.
let preferOfficialRelay = false
let officialRelayUnavailable = false

// 4xx 是真的錯（日期沒資料、參數打錯），重試只是白跑並打擾官方站；
// 5xx／408／425／429 與連線層錯誤才值得再試一次。
const isRetriableStatus = (status) => status >= 500 || status === 408 || status === 425 || status === 429

// **opt-in**：只有顯式標記 retriable === true 的錯誤才重試。
// 舊版寫成 opt-out（`retriable === false` 才 break），結果任何沒標記的錯誤
// ——程式 bug、EACCES、EISDIR、stub 缺方法——都會白白重抓三次網路。
const isRetriable = (error) => error?.retriable === true

// Pass bounded machine codes up to the post-close supervisor. Never classify
// diagnostic text (e.g. a JSON parse error containing the digits 503).
export function postcloseTransportKind(error) {
  if (error?.status >= 500 && error.status < 600) return 'HTTP_5XX'
  for (const reason of [error, error?.cause, error?.cause?.cause]) {
    if (reason?.name === 'TimeoutError' || ['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT',
      'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'].includes(reason?.code)) return 'TIMEOUT'
  }
  return null
}

async function fetchOfficialOnce(url, cacheKey) {
  let res
  try {
    res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  } catch (cause) {
    // 連線層失敗：ECONNRESET／DNS／TLS／AbortSignal.timeout。這些才是重試有意義的情況。
    const error = new Error(`${cacheKey} 連線失敗：${cause?.message ?? cause}`)
    error.retriable = true
    error.cause = cause
    throw error
  }
  if (!res.ok) {
    const error = new Error(`${cacheKey} HTTP ${res.status}`)
    error.status = res.status
    error.retriable = isRetriableStatus(res.status)
    throw error
  }
  // 先收成 text 再自己 parse。用 res.json() 的話，半截 body 與「回了一份合法但
  // 不是我們要的 JSON」會拋出同一種錯，診斷時分不出來。
  let text
  try {
    text = await res.text()
  } catch (cause) {
    const message = String(cause?.message ?? cause)
    const error = new Error(`${cacheKey} 回應 body 讀取失敗：${message}`)
    error.retriable = /terminated|ECONNRESET|ETIMEDOUT|fetch failed|timeout|aborted/i.test(message)
    error.cause = cause
    throw error
  }
  try {
    return JSON.parse(text)
  } catch (cause) {
    // 官方站對壞參數／未知路徑會回 200＋text/html，長得跟真截斷一模一樣。
    // 把 content-type 與開頭字元帶進訊息，讓兩者在 log 上分得開。
    const contentType = res.headers?.get?.('content-type') ?? '未知'
    const head = text.slice(0, 80).replace(/\s+/g, ' ')
    const error = new Error(
      `${cacheKey} 回應不是完整 JSON（${Buffer.byteLength(text)} bytes｜content-type ${contentType}｜開頭「${head}」）`,
    )
    error.retriable = true
    error.cause = cause
    throw error
  }
}

/**
 * 日期型 cacheKey 是不是「已經過去的交易日」（過去的官方檔內容不再變，可以重用 cache）。
 *
 * 「今天」必須用 Asia/Taipei 算。整條 pipeline 的交易日基準都是台北時間
 * （collect-market-pack.mjs 的 todayTaipei）；這裡若用 toISOString()（UTC），
 * 台北 00:00–08:00 之間 UTC 還停在昨天，當天的 cacheKey 就會被判成 historical，
 * 於是直接吃舊 cache、完全不重抓——盤前補跑最容易中。
 *
 * `now` 可注入，否則這個分支只有在台北凌晨那 8 小時才驗得到，測試等於沒有牙。
 */
export function isHistoricalCacheKey(cacheKey, now = new Date()) {
  if (!/\d{8}/.test(cacheKey)) return false
  const todayTaipeiCompact = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' })
    .format(now)
    .replace(/-/g, '')
  return !cacheKey.includes(todayTaipeiCompact)
}

/**
 * 官方「查無資料」回應：TWSE `stat` 不是 OK（例如「很抱歉，沒有符合條件的資料!」）、
 * total 為 0、或所有資料表都沒有列。盤後提早抓常常拿到它——不是「真的沒有」，
 * 是「還沒公布」：EP60 在 16:02 抓到 T86 的空回應寫進 cache，之後每一輪都讀回
 * 同一份空檔，研究交接連續卡 2 小時 44 分；隔天這個日期 key 變成 historical，
 * 更會永遠不再重抓。所以查無資料一律不寫 cache；當天 key 在 cache 裡讀到也當沒命中重抓。
 * 寧可多打一次官方站（休市日每次都重抓），也不要把空結果凍結下來。
 */
export function isOfficialNoDataResponse(json) {
  if (Array.isArray(json)) return json.length === 0
  if (json === null || typeof json !== 'object') return false
  if (typeof json.stat === 'string' && json.stat.trim().toUpperCase() !== 'OK') return true
  if (json.total === 0 || json.totalCount === 0 || json.iTotalRecords === 0) return true
  if (Array.isArray(json.tables)) {
    return json.tables.every((table) => !Array.isArray(table?.data) || table.data.length === 0)
  }
  if (Array.isArray(json.data)) return json.data.length === 0
  if (Array.isArray(json.aaData)) return json.aaData.length === 0
  return false
}

function hasWellFormedEmptyRows(json) {
  if (json.tables !== undefined) {
    if (!Array.isArray(json.tables)) return false
    if (json.tables.length > 0) {
      let validTables = 0
      for (const table of json.tables) {
        if (table === null || typeof table !== 'object' || Array.isArray(table)) return false
        if (Object.keys(table).length === 0) continue
        if (!Array.isArray(table.data) || table.data.length !== 0) return false
        validTables += 1
      }
      if (validTables === 0) return false
    }
  }
  if (json.data !== undefined && (!Array.isArray(json.data) || json.data.length !== 0)) return false
  if (json.aaData !== undefined && (!Array.isArray(json.aaData) || json.aaData.length !== 0)) return false
  return true
}

function parseOfficialDateToIso(dateValue, { allowRoc = false } = {}) {
  if (typeof dateValue !== 'string') return null
  const text = dateValue.trim()
  let y, m, d
  let match = text.match(/^(\d{4})(\d{2})(\d{2})$/u) || text.match(/^(\d{4})-(\d{2})-(\d{2})$/u)
  if (match) {
    y = Number(match[1])
    m = Number(match[2])
    d = Number(match[3])
  } else if (allowRoc && (match = text.match(/^(\d{2,3})\/(\d{2})\/(\d{2})$/u))) {
    y = Number(match[1]) + 1911
    m = Number(match[2])
    d = Number(match[3])
  } else {
    return null
  }
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return null
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function officialDateMatches(dateValue, iso, { allowRoc = false, sameMonth = false } = {}) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(iso)) return false
  if (dateValue == null) return true
  const parsed = parseOfficialDateToIso(dateValue, { allowRoc })
  if (!parsed) return false
  return sameMonth ? parsed.slice(0, 7) === iso.slice(0, 7) : parsed === iso
}

/**
 * 嚴格判定上櫃當日「尚未公布」回應（僅用於同輪重試分類，比 cache 層的 isOfficialNoDataResponse 嚴格）：
 * 必要條件為 isOfficialNoDataResponse(json)；此外日期（含 table.date）必須是 null 或等於 iso
 * （月表傳入 sameMonth: true 時比同年同月），所有存在的資料列陣列都必須格式合法且為空
 * （無任何欄位的占位空物件 {} 略過，但至少須剩一張格式合法的空表），且 stat 必須是「查無資料…」或 ok/缺少。
 * 系統錯誤、欄位消失、格式損壞、tables: [] 無查無資料訊息、或日期不符一律回 false。
 */
export function isTpexNotPublishedResponse(json, iso, { sameMonth = false } = {}) {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return false
  if (!isOfficialNoDataResponse(json)) return false
  if (!hasWellFormedEmptyRows(json)) return false
  if (!officialDateMatches(json.date, iso, { allowRoc: true, sameMonth })) return false
  if (Array.isArray(json.tables) && !json.tables.every((table) => officialDateMatches(table.date, iso, { allowRoc: true, sameMonth }))) {
    return false
  }
  if (json.stat != null && typeof json.stat !== 'string') return false
  const stat = json.stat != null ? json.stat.trim() : ''
  const statNoData = json.stat != null && stat.startsWith('查無資料')
  const statOk = json.stat == null || stat.toLowerCase() === 'ok'
  if (!statNoData && !statOk) return false
  const explicitEmptyTables = Array.isArray(json.tables) && json.tables.length > 0
  const explicitZeroCount = json.total === 0 || json.totalCount === 0 || json.iTotalRecords === 0
  return statNoData || explicitEmptyTables || explicitZeroCount
}

/**
 * 嚴格判定上市當日「尚未公布」回應（僅用於同輪重試分類）：
 * 必要條件為 isOfficialNoDataResponse(json)；日期必須是 null 或等於 iso（西元），
 * stat 必須是「很抱歉，沒有符合條件的資料」系列（容許全/半形標點與句尾變化）。
 * 「查詢日期大於今日／大於可查詢最大日期」等未來日期訊息與系統錯誤一律回 false。
 */
export function isTwseNotPublishedResponse(json, iso) {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return false
  if (!isOfficialNoDataResponse(json)) return false
  if (!hasWellFormedEmptyRows(json)) return false
  if (!officialDateMatches(json.date, iso)) return false
  return typeof json.stat === 'string' && /^很抱歉[，,]?\s*沒有符合條件的資料[!！。.]?$/u.test(json.stat.trim())
}

// 測試／重放用的明確離線開關：不打官方站，cache 沒有就失敗；cache 裡的查無資料照用。
export const officialOffline = () => process.env.PODCAST_OFFICIAL_OFFLINE === '1'

// cacheKey 裡的日期是週六或週日（台北日期）：官方查無資料就是沒開盤，可信。
export function isWeekendCacheKey(cacheKey) {
  const m = String(cacheKey).match(/(\d{4})(\d{2})(\d{2})/)
  if (!m) return false
  const day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()
  return day === 0 || day === 6
}

/** 官方 GET。回傳 { json, fromCache }；forceRefresh 仍會把新版寫回 cache 並凍結 raw。 */
// `now` 只影響「這個 key 是不是今天」的判斷，預設真實時間；測試注入固定日期，免得週末跑測試變成另一條規則。
export async function fetchOfficial(url, cacheKey, { maxAgeMs = 6 * 3600_000, forceRefresh = false, now = new Date(), logNoDataStat = true, recordPostcloseFailure = true } = {}) {
  fs.mkdirSync(HTTP_CACHE, { recursive: true })
  const cached = path.join(HTTP_CACHE, `${cacheKey}.json`)
  if (!forceRefresh && fs.existsSync(cached)) {
    const age = Date.now() - fs.statSync(cached).mtimeMs
    // 這層只按 key 判斷 cache；需要防盤後／回溯修訂的 caller 必須用 forceRefresh。
    // 未強制刷新時，日期型歷史 key 視為可重用，非日期型 key 才看 maxAge。
    const isHistorical = isHistoricalCacheKey(cacheKey, now)
    if (isHistorical || age < maxAgeMs) {
      try {
        const json = JSON.parse(fs.readFileSync(cached, 'utf8'))
        // 查無資料只在「週末」或「離線模式」才信任 cache：當天 key 是還沒公布（EP60 16:02 的空 T86），
        // 平日的歷史 key 也可能是舊版在公布前寫下的毒檔，不能用「多半是休市」永久信任——重抓一次確認。
        // 重抓仍是查無資料（真休市）也不寫 cache，所以每次讀都會再確認；成本是休市日多一次請求。
        if (!isOfficialNoDataResponse(json) || isWeekendCacheKey(cacheKey) || officialOffline()) {
          return { json, fromCache: true, raw_sha256: freezeRaw(json) }
        }
      } catch { /* 壞檔就重抓 */ }
    }
  }
  if (officialOffline()) {
    const error = new Error(`${cacheKey} 離線模式（PODCAST_OFFICIAL_OFFLINE=1）不打官方站，cache 也沒有可用檔`)
    error.retriable = false
    throw error
  }
  let json
  let lastError
  let fetched = false
  let transport
  // A timeout/5xx restarts the collector, so its local attempt counter resets.
  // Keep direct → relay → direct across supervisor attempts. The URL allowlist
  // and relay opt-in below still apply, including on the second attempt.
  const relayFirst = preferOfficialRelay || process.env.PODCAST_OFFICIAL_TRANSPORT === 'jcv-dev'
    || process.env.JCV_POSTCLOSE_ATTEMPT === '2'
  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt += 1) {
    try {
      const relayAttempt = relayFirst ? attempt !== 2 : attempt === 2
      if (supportsOfficialRelay(url) && relayAttempt && !officialRelayUnavailable && officialRelayEnabled()) {
        let relayed
        try { relayed = await fetchViaOfficialRelay(url) }
        catch (cause) {
          preferOfficialRelay = false
          const error = new Error(`${cacheKey} 官方 VM 代取失敗：${cause.message}`)
          // HTTP parameter/auth errors remain terminal; connection/body failures
          // get the next bounded attempt on the other transport.
          const status = String(cause.message).match(/HTTP (\d{3})/)
          const unavailable = /Permission denied|Host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED|node:.*not found|spawn.*ssh.*ENOENT/i.test(String(cause.message)) || cause.code === 'ENOENT'
          // Infrastructure failure disables this optional route, not the direct
          // official source. Never accept a changed host key or bypass SSH auth.
          if (unavailable) officialRelayUnavailable = true
          error.retriable = status ? isRetriableStatus(Number(status[1]))
            : unavailable || /timeout|timed out|terminated|aborted|fetch failed|ECONN|ETIMEDOUT|Connection refused|Connection reset by peer|Could not resolve hostname|killed|Unexpected.*JSON|JSON.*position/i.test(String(cause.message)) || cause.killed === true
          error.cause = cause
          throw error
        }
        json = relayed.json
        preferOfficialRelay = true
        transport = relayed.provenance
        console.error(`[official-fetch] ${cacheKey} ${JSON.stringify(transport)}`)
      } else {
        json = await fetchOfficialOnce(url, cacheKey)
        transport = { transport: 'direct', official_url: url, fetched_at: new Date().toISOString() }
        console.error(`[official-fetch] ${cacheKey} ${JSON.stringify(transport)}`)
      }
      fetched = true
      break
    } catch (error) {
      lastError = error
      console.error(`[official-fetch] ${cacheKey} attempt=${attempt}/${FETCH_ATTEMPTS} failed: ${error.message}`)
      // Only one retry owner for these failures. Outside postclose the
      // existing per-request retry/relay policy is unchanged.
      if (process.env.JCV_POSTCLOSE_ATTEMPT && postcloseTransportKind(error)) break
      if (!isRetriable(error)) break
      if (attempt < FETCH_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, BACKOFF_MS[attempt - 1] ?? 3_000))
      }
    }
  }
  if (!fetched) {
    const kind = postcloseTransportKind(lastError)
    if (recordPostcloseFailure && process.env.JCV_POSTCLOSE_ATTEMPT && kind) {
      recordPostcloseStepResult({ failures: [{ emitter: 'POSTCLOSE_FAILURE', code: kind }] })
      console.error(`POSTCLOSE_FAILURE ${kind}`)
    }
    throw lastError
  }

  // 持久化留在 retry loop **外**。寫檔失敗（EACCES／ENOSPC／EISDIR）是本機問題，
  // 網路那邊已經成功了，回頭重抓一次官方站毫無意義。
  if (isOfficialNoDataResponse(json)) {
    if (logNoDataStat) {
      const statNote = json && typeof json === 'object' && !Array.isArray(json) && json.stat != null
        ? `（stat=${JSON.stringify(String(json.stat).slice(0, 80))}）`
        : ''
      console.error(`[official-fetch] ${cacheKey} 官方回查無資料${statNote}，不寫 cache（可能尚未公布，下一輪重抓）`)
    } else {
      console.error(`[official-fetch] ${cacheKey} 官方回空資料，不寫 cache（由上層判定，下一輪重抓）`)
    }
  } else {
    fs.writeFileSync(cached, JSON.stringify(json))
  }
  await new Promise((r) => setTimeout(r, 1200)) // 官方站禮貌間隔
  return { json, fromCache: false, raw_sha256: freezeRaw(json), ...(transport ? { transport } : {}) }
}

const rocDotToIso = (value) => {
  const m = String(value ?? '').trim().match(/^(\d{3})[./](\d{2})[./](\d{2})$/)
  return m ? `${Number(m[1]) + 1911}-${m[2]}-${m[3]}` : null
}

const rocChineseToIso = (value) => {
  const m = String(value ?? '').trim().match(/^(\d{3})年(\d{2})月(\d{2})日$/)
  return m ? `${Number(m[1]) + 1911}-${m[2]}-${m[3]}` : null
}

/**
 * 除權息還原總報酬（R01 正本）。多事件按日期序處理，股利與認購款都依事件發生前持股數計。
 *
 * 單一純現金事件退化為 (P1 + cash) / P0 - 1；
 * 含配股事件退化為 (P1 * (1 + stockRatio) + cash) / P0 - 1。
 * @param {number} startClose
 * @param {number} endClose
 * @param {Array<{ date?: string, cash_dividend?: unknown, stock_dividend_ratio?: unknown, subscription_ratio?: unknown, subscription_price?: unknown }>} [events]
 * @param {{ accumulateShareDeltas?: boolean }} [options] 開獎沿用逐筆加股數的順序，避免改變四位公布值。
 * @returns {{ returnPct: number, cashflow: number, cashPerInitialShare: number, stockSharesPerInitialShare: number, subscriptionSharesPerInitialShare: number, subscriptionCostPerInitialShare: number, endingSharesPerInitialShare: number }}
 */
export function computeAdjustedTotalReturn(startClose, endClose, events = [], { accumulateShareDeltas = false } = {}) {
  const start = strictPositive(startClose)
  const end = strictPositive(endClose)
  if (start === null || end === null) {
    throw new Error('報酬起訖收盤必須是正數')
  }
  let shares = 1
  let cashflow = 0
  let stockShares = 0
  let subscriptionShares = 0
  let subscriptionCost = 0
  for (const event of [...events].sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')))) {
    const heldBefore = shares
    const validated = validateCorporateActionNumbers(
      {
        cash_dividend: parseOfficialNumber(event.cash_dividend, { table: 'corporate_action_event', field: 'cash_dividend', strictNumericType: true }),
        stock_dividend_ratio: parseOfficialNumber(event.stock_dividend_ratio, { table: 'corporate_action_event', field: 'stock_dividend_ratio', strictNumericType: true }),
        subscription_ratio: parseOfficialNumber(event.subscription_ratio, { table: 'corporate_action_event', field: 'subscription_ratio', strictNumericType: true }),
        subscription_price: parseOfficialNumber(event.subscription_price, { table: 'corporate_action_event', field: 'subscription_price', strictNumericType: true }),
      },
      { table: 'corporate_action_event', rawValues: event },
    )
    cashflow += heldBefore * validated.cash_dividend
    const currentSubscriptionCost = heldBefore * validated.subscription_ratio * validated.subscription_price
    cashflow -= currentSubscriptionCost
    const currentStockShares = heldBefore * validated.stock_dividend_ratio
    const currentSubscriptionShares = heldBefore * validated.subscription_ratio
    stockShares += currentStockShares
    subscriptionShares += currentSubscriptionShares
    subscriptionCost += currentSubscriptionCost
    if (accumulateShareDeltas) shares += currentStockShares + currentSubscriptionShares
    else shares = heldBefore * (1 + validated.stock_dividend_ratio + validated.subscription_ratio)
  }
  return {
    returnPct: ((end * shares + cashflow) / start - 1) * 100,
    cashflow,
    cashPerInitialShare: cashflow + subscriptionCost,
    stockSharesPerInitialShare: stockShares,
    subscriptionSharesPerInitialShare: subscriptionShares,
    subscriptionCostPerInitialShare: subscriptionCost,
    endingSharesPerInitialShare: shares,
  }
}

export function adjustedTotalReturnPct(startClose, endClose, events = []) {
  return computeAdjustedTotalReturn(startClose, endClose, events).returnPct
}

/**
 * 大盤指數區間漲跌幅百分比（R10 正本，不提前取位；顯示取位由各呼叫端決定）。
 * @param {unknown} startValue
 * @param {unknown} endValue
 * @returns {number}
 */
export function indexChangePct(startValue, endValue) {
  const start = strictPositive(startValue)
  const end = strictPositive(endValue)
  if (start === null || end === null) {
    throw new Error('指數起訖點位必須是正數')
  }
  return ((end / start) - 1) * 100
}

// TWT49U 查無事件時可能只回 stat。不能套用 cache 層較寬的「查無資料」判定。
export function twseCorporateActionTable(json, label = 'TWSE TWT49U') {
  if (json?.stat === TWSE_NO_DATA_STATUS) {
    if (json.data !== undefined && (!Array.isArray(json.data) || json.data.length)) {
      throw new Error(`${label} stat=NO_DATA 卻有 data 或格式不合法`)
    }
    return { noData: true, data: [], indexes: null }
  }
  if (json?.stat !== 'OK') throw new Error(`${label} stat=${json?.stat ?? '缺值'} 不在允許狀態`)
  const fields = json.fields ?? []
  if (!Array.isArray(fields) || !Array.isArray(json.data)) throw new Error(`${label} stat=OK 但 fields/data 不合法`)
  const indexes = {
    date: colIndex(fields, '資料日期'),
    code: colIndex(fields, '股票代號'),
    value: colIndex(fields, '權值+息值'),
    kind: colIndex(fields, '權/息'),
    detail: colIndex(fields, '詳細資料'),
  }
  return { noData: false, data: json.data, indexes }
}

/**
 * 取「基期收盤之後、期末收盤之前（含）」的兩市公司行動。
 *
 * TWSE 必須走歷史 TWT49U；MI_INDEX 的 X 只代表「無比較」，不能當除權息事件。
 * 含權事件再走 TWT49UDetail 拆出現金、配股與現增。TPEx 以 live openapi
 * 為主，累積帳本只補 live 滾動窗之外的事件。
 */
export async function loadOfficialCorporateActions(baseline, endDate, { now = new Date(), fetcher = fetchOfficial, podcastDir: customPodcastDir = podcastDir } = {}) {
  const twseHistory = await fetcher(
    `https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=${ymd(baseline)}&endDate=${ymd(endDate)}&response=json`,
    `twse_exright_${ymd(baseline)}_${ymd(endDate)}`,
    { now },
  )
  const tpexLive = await fetcher(
    'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost',
    'tpex_exright_prepost',
    { now },
  )

  const { noData, data, indexes: twseIndex } = twseCorporateActionTable(twseHistory.json)
  const { strDate, endDate: returnedEnd } = twseHistory.json
  if (noData && (strDate !== undefined || returnedEnd !== undefined)
    && (String(strDate) !== ymd(baseline) || String(returnedEnd) !== ymd(endDate))) {
    throw new Error('TWSE TWT49U stat=NO_DATA 回傳日期與查詢範圍不一致')
  }
  const events = { twse: new Map(), tpex: new Map() }
  const sources = [{
    source_id: 'twse_corporate_actions',
    market: 'twse',
    endpoint: 'TWSE TWT49U',
    row_count: data.length,
    returned_date: endDate,
    date_semantics: 'query_end_date',
    raw_sha256: twseHistory.raw_sha256,
  }, {
    source_id: 'tpex_corporate_actions',
    market: 'tpex',
    endpoint: 'TPEx tpex_exright_prepost',
    returned_date: endDate,
    date_semantics: 'request_as_of_endpoint_response_date_null',
    raw_sha256: tpexLive.raw_sha256,
  }]
  const append = (market, code, event) => {
    if (!events[market].has(code)) events[market].set(code, [])
    events[market].get(code).push(event)
  }

  for (const row of data) {
    const date = rocChineseToIso(row[twseIndex.date])
    const code = String(row[twseIndex.code] ?? '').trim()
    if (!date || date <= baseline || date > endDate || !/^[1-9]\d{3}$/.test(code)) continue
    const kind = String(row[twseIndex.kind] ?? '').trim()
    let cash = 0
    let stockRatio = 0
    let subscriptionRatio = 0
    let subscriptionPrice = 0
    let sourceEvidenceId = 'twse_corporate_actions'
    if (kind.includes('權')) {
      const detailParts = String(row[twseIndex.detail] ?? '')
        .replace(/[^\w,.-]/g, '')
        .split(',')
      if (detailParts.length !== 2 || !detailParts[0] || !detailParts[1]) {
        throw new Error(`TWSE TWT49U 詳細資料 key 不合法：${row[twseIndex.detail]}`)
      }
      const detail = await fetcher(
        `https://www.twse.com.tw/rwd/zh/exRight/TWT49UDetail?STK_NO=${detailParts[0]}&T1=${detailParts[1]}&response=json`,
        `twse_exright_detail_${detailParts[0]}_${detailParts[1]}`,
        { now },
      )
      const detailFields = detail.json.fields ?? []
      const detailRow = detail.json.data?.[0]
      if (!detailRow) throw new Error(`TWSE TWT49UDetail ${code} 無資料`)
      const detailMap = Object.fromEntries(detailFields.map((field, index) => [field, detailRow[index]]))
      const parsedDetail = parseTwseDetailCorporateAction(detailMap)
      cash = parsedDetail.cash_dividend
      stockRatio = parsedDetail.stock_dividend_ratio
      subscriptionRatio = parsedDetail.subscription_ratio
      subscriptionPrice = parsedDetail.subscription_price
      sourceEvidenceId = `twse_corporate_action_detail_${code}_${date.replaceAll('-', '')}`
      sources.push({
        source_id: sourceEvidenceId,
        market: 'twse',
        endpoint: 'TWSE TWT49UDetail',
        returned_date: date,
        raw_sha256: detail.raw_sha256,
      })
    } else {
      cash = parseOfficialNumber(row[twseIndex.value], { table: 'TWSE TWT49U', field: '權值+息值' })
      validateCorporateActionNumbers(
        { cash_dividend: cash, stock_dividend_ratio: 0, subscription_ratio: 0, subscription_price: 0 },
        { table: 'TWSE TWT49U', rawValues: { cash_dividend: row[twseIndex.value] } },
      )
    }
    append('twse', code, {
      date,
      cash_dividend: cash,
      stock_dividend_ratio: stockRatio,
      subscription_ratio: subscriptionRatio,
      subscription_price: subscriptionPrice,
      source_evidence_id: sourceEvidenceId,
    })
  }

  const liveKeys = new Set()
  for (const row of tpexLive.json ?? []) {
    const date = rocToIso(row.ExRrightsExDividendDate)
    const code = String(row.SecuritiesCompanyCode ?? '').trim()
    if (!date || date <= baseline || date > endDate || !/^[1-9]\d{3}$/.test(code)) continue
    liveKeys.add(`${code}:${date}`)
    const cashDividend = parseOfficialNumber(row.CashDividend, { table: 'TPEx tpex_exright_prepost', field: 'CashDividend' })
    const stockDividendRatio = parseOfficialNumber(row.StockDividendRatio, { table: 'TPEx tpex_exright_prepost', field: 'StockDividendRatio' })
    const subscriptionRatio = parseOfficialNumber(row.SubscriptionRatioToNewSharesIssued, { table: 'TPEx tpex_exright_prepost', field: 'SubscriptionRatioToNewSharesIssued' })
    const subscriptionPrice = parseOfficialNumber(row.SubscriptionPricePerShare, { table: 'TPEx tpex_exright_prepost', field: 'SubscriptionPricePerShare' })
    const validated = validateCorporateActionNumbers(
      {
        cash_dividend: cashDividend,
        stock_dividend_ratio: stockDividendRatio,
        subscription_ratio: subscriptionRatio,
        subscription_price: subscriptionPrice,
      },
      { table: 'TPEx tpex_exright_prepost', rawValues: { subscription_price: row.SubscriptionPricePerShare } },
    )
    append('tpex', code, {
      date,
      ...validated,
      source_evidence_id: 'tpex_corporate_actions',
    })
  }

  const excluded = { twse: new Map(), tpex: new Map() }
  const { ledger } = readTpexLedger({ podcastDir: customPodcastDir })
  const ledgerUsed = []
  if (ledger) {
    const selected = selectTpexEvents(ledger, { start: baseline, end: endDate, includeStart: false, ignoreKeys: liveKeys })
    for (const item of selected.excluded) {
      const list = excluded.tpex.get(item.stock_id) ?? []
      list.push(item)
      excluded.tpex.set(item.stock_id, list)
    }
    for (const [code, codeEvents] of selected.events.entries()) {
      if (!/^[1-9]\d{3}$/.test(code)) continue
      for (const event of codeEvents) {
        const date = String(event.date ?? '')
        const validated = validateCorporateActionNumbers(
          {
            cash_dividend: parseOfficialNumber(event.cash, { table: 'corporate_action_event', field: 'cash_dividend', strictNumericType: true }),
            stock_dividend_ratio: parseOfficialNumber(event.stock_ratio, { table: 'corporate_action_event', field: 'stock_dividend_ratio', strictNumericType: true }),
            subscription_ratio: parseOfficialNumber(event.sub_ratio, { table: 'corporate_action_event', field: 'subscription_ratio', strictNumericType: true }),
            subscription_price: parseOfficialNumber(event.sub_price, { table: 'corporate_action_event', field: 'subscription_price', strictNumericType: true }),
          },
          { table: 'tpex-corporate-actions.json', rawValues: { subscription_price: event.sub_price } },
        )
        append('tpex', code, {
          date,
          ...validated,
          source_evidence_id: 'tpex_corporate_actions_ledger',
        })
        ledgerUsed.push(`${code}:${date}`)
      }
    }
    if (ledgerUsed.length || excluded.tpex.size) {
      sources.push({
        source_id: 'tpex_corporate_actions_ledger',
        market: 'tpex',
        endpoint: 'data/tpex-corporate-actions.json',
        returned_date: ledger.covered_to ?? endDate,
        date_semantics: 'cumulative_ledger_coverage_end',
        raw_sha256: freezeRaw(ledger),
        fallback_events_used: ledgerUsed.sort(),
      })
    }
  }

  for (const market of Object.keys(events)) {
    for (const codeEvents of events[market].values()) {
      codeEvents.sort((a, b) => a.date.localeCompare(b.date))
    }
  }
  return { events, sources, excluded }
}

/**
 * 兩市公司 master，加上 TWSE「最近上市公司」的首日 fallback。
 *
 * t187ap03_L 不是逐筆即時 master。2026-07-28 新上市的 7689 大鵬科CLMX，
 * 到 2026-07-29 的出表仍停在 1150727，導致「已在 MI_INDEX 股票桶」卻被
 * must_exist_in_official_master 排掉。recent-listing endpoint 明列股票上市
 * 買賣日，所以只在 listing_date <= asOf 且 primary master 尚未出現時補入。
 */
export async function loadOfficialCompanyMaster(asOf, { twseCandidateCodes = null } = {}) {
  const twse = await fetchOfficial(
    'https://openapi.twse.com.tw/v1/opendata/t187ap03_L',
    'twse_master',
  )
  const tpex = await fetchOfficial(
    'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O',
    'tpex_master',
  )
  const recent = await fetchOfficial(
    'https://www.twse.com.tw/rwd/zh/company/newlisting?response=json',
    'twse_newlisting',
  )

  const master = new Map()
  const twseReturnedDate = rocToIso(twse.json.find((row) => row['出表日期'])?.['出表日期'])
  const tpexReturnedDate = rocToIso(tpex.json.find((row) => row.Date)?.Date)
  for (const row of twse.json) {
    const code = String(row['公司代號'] ?? '').trim()
    if (!code) continue
    master.set(code, {
      industry_code: String(row['產業別'] ?? '').trim(),
      name: String(row['公司簡稱'] ?? '').trim(),
      market: 'twse',
      master_source: 't187ap03_L',
    })
  }
  for (const row of tpex.json) {
    const code = String(row.SecuritiesCompanyCode ?? '').trim()
    if (!code || master.has(code)) continue
    master.set(code, {
      industry_code: String(row.SecuritiesIndustryCode ?? '').trim(),
      name: String(row.CompanyAbbreviation ?? row.CompanyName ?? '').trim(),
      market: 'tpex',
      master_source: 'mopsfin_t187ap03_O',
    })
  }

  const fields = recent.json.fields ?? recent.json.tables?.[0]?.fields ?? []
  const data = recent.json.data ?? recent.json.tables?.[0]?.data ?? []
  const codeIdx = colIndex(fields, '公司代號')
  const nameIdx = colIndex(fields, '公司簡稱')
  const dateIdx = colIndex(fields, '股票上市買賣日期')
  const fallbackCodes = []
  const candidateSet = twseCandidateCodes ? new Set(twseCandidateCodes) : null
  for (const row of data) {
    const code = String(row[codeIdx] ?? '').trim()
    const listedAt = rocDotToIso(row[dateIdx])
    if (
      !/^[1-9]\d{3}$/.test(code)
      || !listedAt
      || listedAt > asOf
      || master.has(code)
      || (candidateSet && !candidateSet.has(code))
    ) continue
    master.set(code, {
      industry_code: '',
      name: String(row[nameIdx] ?? '').trim(),
      market: 'twse',
      master_source: 'twse_company_newlisting',
      listed_at: listedAt,
    })
    fallbackCodes.push(code)
  }

  return {
    master,
    fallback_codes: fallbackCodes.sort(),
    sources: [
      {
        source_id: 'twse_master',
        market: 'twse',
        endpoint: 'TWSE t187ap03_L',
        returned_date: twseReturnedDate,
        raw_sha256: twse.raw_sha256,
      },
      {
        source_id: 'tpex_master',
        market: 'tpex',
        endpoint: 'TPEx mopsfin_t187ap03_O',
        returned_date: tpexReturnedDate,
        raw_sha256: tpex.raw_sha256,
      },
      {
        source_id: 'twse_recent_listings',
        market: 'twse',
        endpoint: 'TWSE company/newlisting',
        // 此 endpoint 的 response date 為 null；returned_date 是本次查詢的 as-of，
        // 不是偽造的來源回報日期。語意另以 date_semantics 明載。
        returned_date: asOf,
        date_semantics: 'request_as_of_endpoint_response_date_null',
        fallback_codes_used: fallbackCodes.sort(),
        raw_sha256: recent.raw_sha256,
      },
    ],
  }
}

/**
 * 用欄名取值。找不到就 throw——**禁位置 fallback**。
 * EP36 事故是 row[2] 這種位置取值：官方改欄序時會靜默拿到別欄，
 * 而欄名找不到至少是明確失敗。
 */
export function colIndex(fields, ...candidates) {
  const norm = (s) => String(s).replace(/\s|　/g, '')
  for (const c of candidates) {
    const i = fields.findIndex((f) => norm(f) === norm(c))
    if (i !== -1) return i
  }
  throw new Error(`欄名找不到：${candidates.join('／')}（實際欄：${fields.slice(0, 12).join('、')}…）`)
}

export const num = (s) => {
  const t = String(s ?? '').replace(/,/g, '').trim()
  if (t === '' || t === '--' || t === '---') return null
  const v = Number(t)
  return Number.isFinite(v) ? v : null
}

/** ROC 民國日 → ISO */
export const rocToIso = (s) => {
  const t = String(s ?? '').trim().replace(/\//g, '')
  if (!/^\d{7}$/.test(t)) return null
  return `${Number(t.slice(0, 3)) + 1911}-${t.slice(3, 5)}-${t.slice(5, 7)}`
}

export const ymd = (iso) => iso.replace(/-/g, '')
export const rocSlash = (iso) => {
  const [y, m, d] = iso.split('-')
  return `${Number(y) - 1911}/${m}/${d}`
}
