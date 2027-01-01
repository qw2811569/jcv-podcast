// 每週對帳單窗口與無交易週判定（單一規則來源）。
// 標稱週二（播出日減一天）用於排程、時間門與批次資料夾；
// 實際期末（僅依官方休市表往前退到最後完整交易日）用於行情、卡面與檔名。
import fs from 'node:fs'
import path from 'node:path'
import { addCalendarDays, assertIsoDate } from './calendar-date.mjs'
import { loadScorecardData, scorecardDataFiles } from './episode-artifacts.mjs'
import { confirmedDualMarketClosure } from './market-closure.mjs'
import { sha256 } from './sha256.mjs'

export const SCORECARD_NO_TRADING_WEEK = 'NO_TRADING_WEEK'
export const NO_TRADING_WEEK_COPY = '本週沒有交易日，沒有新的對帳單'

/** @param {string} value */
export function isIsoDate(value) {
  if (typeof value !== 'string') return false
  try {
    assertIsoDate(value, '日期')
    return true
  } catch {
    return false
  }
}

/**
 * 比較兩個有效期末日：倒退一律拋錯，相等才回傳 'same'。
 * @param {string} laterEnd
 * @param {string} earlierEnd
 * @param {string} contextLabel
 * @returns {'advance' | 'same'}
 */
function compareEffectiveEndProgression(laterEnd, earlierEnd, contextLabel) {
  if (laterEnd < earlierEnd) {
    throw new Error(`休市表期末倒退：${contextLabel} 實際期末 ${laterEnd} 早於前一期期末 ${earlierEnd}`)
  }
  return laterEnd === earlierEnd ? 'same' : 'advance'
}

/** @param {string} airDate */
export function nominalTuesdayFor(airDate) {
  return addCalendarDays(airDate, -1)
}

/**
 * @param {string} nominalTuesday
 * @param {(day: string) => { last_complete_session: string, reason?: string } | null} [closureFor]
 */
export function effectiveScorecardEnd(nominalTuesday, closureFor = confirmedDualMarketClosure) {
  if (!isIsoDate(nominalTuesday)) {
    throw new Error(`標稱週二不是有效日期：${JSON.stringify(nominalTuesday)}`)
  }
  const closure = closureFor(nominalTuesday)
  if (!closure) return { end: nominalTuesday, closure: null }
  if (!isIsoDate(closure.last_complete_session) || !(closure.last_complete_session < nominalTuesday)) {
    throw new Error(
      `休市表 ${nominalTuesday} 的 last_complete_session 無效：${JSON.stringify(closure.last_complete_session)}`,
    )
  }
  return { end: closure.last_complete_session, closure }
}

/**
 * 從下一個標稱週二起算，跳過整段沒有交易日的週（實際期末未晚於本期期末），
 * 以及 registry 已明確標記 cancelled、或後續已登錄週三集而中間確定缺集的週次，
 * 回傳第一個真的會出卡的實際期末日。
 * @param {string} nominalTuesday
 * @param {string} currentEnd
 * @param {(day: string) => { last_complete_session: string, reason?: string } | null} [closureFor]
 * @param {{ registry?: any, root?: string | null }} [options]
 */
export function nextScorecardEnd(nominalTuesday, currentEnd, closureFor = confirmedDualMarketClosure, options = {}) {
  if (!isIsoDate(nominalTuesday) || !isIsoDate(currentEnd)) {
    throw new Error(`nextScorecardEnd 日期無效：nominal=${JSON.stringify(nominalTuesday)} end=${JSON.stringify(currentEnd)}`)
  }
  const resolveClosure = closureFor ?? confirmedDualMarketClosure
  const isTuesdaySchedule = new Date(`${nominalTuesday}T12:00:00Z`).getUTCDay() === 2
  let reg = options?.registry ?? null
  if (!reg && options?.root) {
    const regPath = path.join(options.root, 'episode-registry.json')
    if (fs.existsSync(regPath)) {
      reg = JSON.parse(readRegularBytes(regPath).toString('utf8'))
    }
  }
  const cancelledNominalTuesdays = new Set()
  const nonCancelledNominalTuesdays = new Set()
  /** @type {string | null} */
  let maxRegisteredAfter = null
  for (const entry of Object.values(reg?.episodes ?? {})) {
    if (entry?.slot_type !== 'wed' || !isIsoDate(entry?.air_date)) continue
    const nom = nominalTuesdayFor(entry.air_date)
    if (entry.status === 'cancelled') cancelledNominalTuesdays.add(nom)
    else nonCancelledNominalTuesdays.add(nom)
    if (nom > nominalTuesday && (!maxRegisteredAfter || nom > maxRegisteredAfter)) {
      maxRegisteredAfter = nom
    }
  }
  const futureNonCancelled = [...nonCancelledNominalTuesdays]
    .filter((nom) => nom > nominalTuesday)
    .sort()
  if (isTuesdaySchedule && futureNonCancelled.length > 0) {
    for (const nom of futureNonCancelled) {
      const { end } = effectiveScorecardEnd(nom, resolveClosure)
      if (compareEffectiveEndProgression(end, currentEnd, nom) === 'advance') return end
    }
  }
  let candidate = addCalendarDays(
    isTuesdaySchedule && maxRegisteredAfter ? maxRegisteredAfter : nominalTuesday,
    7,
  )
  for (let i = 0; i < 52; i += 1) {
    if (cancelledNominalTuesdays.has(candidate) && !nonCancelledNominalTuesdays.has(candidate)) {
      candidate = addCalendarDays(candidate, 7)
      continue
    }
    const { end } = effectiveScorecardEnd(candidate, resolveClosure)
    if (compareEffectiveEndProgression(end, currentEnd, candidate) === 'advance') return end
    candidate = addCalendarDays(candidate, 7)
  }
  throw new Error(`找不到晚於 ${currentEnd} 的下一次對帳日（起算 ${nominalTuesday}）`)
}

/** @param {string} file */
export function readRegularBytes(file) {
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0) {
    throw new Error(`缺完整一般檔案：${file}`)
  }
  return fs.readFileSync(file)
}

/** @param {string} episodeDir */
export function readWeeklyScorecardDelivery(episodeDir) {
  const file = path.join(episodeDir, 'weekly-scorecard-delivery.json')
  if (!fs.existsSync(file)) return null
  try {
    const parsed = JSON.parse(readRegularBytes(file).toString('utf8'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * @param {any} receipt
 * @param {{ episode?: string | null, nominalTuesday?: string | null }} [expected]
 */
export function isNoTradingWeekReceipt(receipt, { episode = null, nominalTuesday = null } = {}) {
  if (!receipt || typeof receipt !== 'object' || receipt.status !== SCORECARD_NO_TRADING_WEEK) {
    return false
  }
  if (episode != null && receipt.episode !== episode) return false
  if (nominalTuesday != null && receipt.window?.nominal_tuesday !== nominalTuesday) return false
  return true
}

/**
 * 判斷某一集是否為無交易週。優先核對當集交付收據；必要時在無資料檔的情況下
 * 才依休市表與 registry 重算。
 * @param {string} root
 * @param {string} episodeArg
 * @param {{ allowWindowFallback?: boolean }} [options]
 */
export function isNoTradingWeekEpisode(root, episodeArg, { allowWindowFallback = false } = {}) {
  const epDir = path.join(root, episodeArg)
  /** @type {string | null} */
  let nominalTuesday = null
  try {
    const reg = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json'), 'utf8'))
    const airDate = reg?.episodes?.[episodeArg]?.air_date
    if (typeof airDate === 'string' && isIsoDate(airDate)) nominalTuesday = nominalTuesdayFor(airDate)
  } catch {
    nominalTuesday = null
  }
  if (isNoTradingWeekReceipt(readWeeklyScorecardDelivery(epDir), { episode: episodeArg, nominalTuesday })) {
    return true
  }
  if (!allowWindowFallback) return false
  const hasJson = scorecardDataFiles(epDir).length > 0
  if (hasJson) return false
  try {
    return resolveScorecardWindow({ root, episodeArg }).status === SCORECARD_NO_TRADING_WEEK
  } catch {
    return false
  }
}

/**
 * @param {Array<[string, any]>} nonCancelledEarlier
 * @param {number} index
 * @param {(day: string) => { last_complete_session: string, reason?: string } | null} closureFor
 */
function findTradingPredecessor(nonCancelledEarlier, index, closureFor) {
  for (let i = index; i < nonCancelledEarlier.length; i += 1) {
    const [key, entry] = nonCancelledEarlier[i]
    const nom = nominalTuesdayFor(entry.air_date)
    const { end, closure } = effectiveScorecardEnd(nom, closureFor)
    const older = nonCancelledEarlier[i + 1]
    if (older) {
      const olderEnd = effectiveScorecardEnd(nominalTuesdayFor(older[1].air_date), closureFor).end
      if (compareEffectiveEndProgression(end, olderEnd, key) === 'same') continue
    }
    return { index: i, episodeArg: key, entry, nominalTuesday: nom, end, closure }
  }
  return null
}

/**
 * 依 registry 的週三集順序解析本期對帳窗。
 * 遇到沒有對帳單的集，僅允許跨過 status=cancelled 或依休市表計算為無交易週的集；
 * 其他缺檔或窗不完整一律拋錯。
 * @param {{
 *   root: string,
 *   episodeArg: string,
 *   registry?: any,
 *   closureFor?: (day: string) => { last_complete_session: string, reason?: string } | null,
 *   allowOwnBootstrap?: boolean,
 * }} options
 */
export function resolveScorecardWindow({
  root,
  episodeArg,
  registry = null,
  closureFor = confirmedDualMarketClosure,
  allowOwnBootstrap = false,
}) {
  const reg = registry ?? JSON.parse(readRegularBytes(path.join(root, 'episode-registry.json')).toString('utf8'))
  const currentEntry = reg?.episodes?.[episodeArg]
  if (!currentEntry || currentEntry.slot_type !== 'wed') {
    throw new Error(`episode-registry 找不到週三集：${episodeArg}`)
  }
  const nominalTuesday = nominalTuesdayFor(currentEntry.air_date)
  const { end, closure } = effectiveScorecardEnd(nominalTuesday, closureFor)

  /** @type {Array<[string, any]>} */
  const nonCancelledEarlier = Object.entries(reg.episodes)
    .filter(([, entry]) => (
      entry.episode < currentEntry.episode &&
      entry.slot_type === 'wed' &&
      entry.status !== 'cancelled'
    ))
    .sort((a, b) => b[1].episode - a[1].episode)

  const pred = findTradingPredecessor(nonCancelledEarlier, 0, closureFor)
  if (!pred) {
    if (allowOwnBootstrap) {
      const ownDir = path.join(root, episodeArg)
      if (scorecardDataFiles(ownDir).length) {
        const own = loadScorecardData({ dirName: episodeArg, label: episodeArg.toUpperCase(), dir: ownDir }).data
        const ownStart = own?.window?.week_start
        return {
          status: ownStart === end ? SCORECARD_NO_TRADING_WEEK : 'TRADING_WEEK',
          nominalTuesday,
          end,
          weekStart: ownStart,
          closure,
          closureBasisDate: ownStart === end ? nominalTuesday : null,
          reason: ownStart === end ? NO_TRADING_WEEK_COPY : null,
          strictSevenDays: !closure,
          previous: null,
        }
      }
    }
    throw new Error('缺上一個週三集，不能猜對帳窗')
  }

  const prevFile = path.join(root, pred.episodeArg, `weekly-scorecard-${pred.end}-data.json`)
  let prevBytes
  try {
    prevBytes = readRegularBytes(prevFile)
  } catch (error) {
    const prevDir = path.join(root, pred.episodeArg)
    const found = scorecardDataFiles(prevDir).map((item) => item?.name)
    const hint = found.length ? `（該集實際只有：${found.join('、')}）` : ''
    throw new Error(`缺上一個應有對帳單的週三集 ${pred.episodeArg}：${path.basename(prevFile)}${hint}；${error instanceof Error ? error.message : String(error)}`)
  }
  const pinned = JSON.parse(prevBytes.toString('utf8'))
  if (
    pinned.episode !== pred.episodeArg.toUpperCase() ||
    pinned.window?.end !== pred.end ||
    !isIsoDate(pinned.window?.week_start) ||
    !(pinned.window.week_start < pred.end) ||
    pinned.window?.completeness !== 'full'
  ) {
    throw new Error(`上一期 ${pred.episodeArg} 完整對帳窗不連續；禁止跳週或沿用 partial`)
  }
  if (pinned.window.expected_full_end != null && pinned.window.expected_full_end !== pred.end) {
    throw new Error(`上一期 ${pred.episodeArg} expected_full_end=${pinned.window.expected_full_end} 與期末 ${pred.end} 不符`)
  }
  const prevPrev = findTradingPredecessor(nonCancelledEarlier, pred.index + 1, closureFor)
  if (prevPrev) {
    const prevStrict = (
      addCalendarDays(prevPrev.entry.air_date, 7) === pred.entry.air_date &&
      !pred.closure &&
      !prevPrev.closure
    )
    if (prevStrict) {
      if (addCalendarDays(pinned.window.week_start, 7) !== pred.end) {
        throw new Error(`上一期 ${pred.episodeArg} 完整對帳窗不連續（預期 7 日窗）；禁止跳週或沿用 partial`)
      }
    } else if (pinned.window.week_start !== prevPrev.end) {
      throw new Error(`上一期 ${pred.episodeArg} 期初 ${pinned.window.week_start} 與前前一期期末 ${prevPrev.end} 不符`)
    }
  } else if (!pred.closure) {
    if (addCalendarDays(pinned.window.week_start, 7) !== pred.end) {
      throw new Error(`上一期 ${pred.episodeArg} 完整對帳窗不連續；禁止跳週或沿用 partial`)
    }
  }

  const previous = {
    episodeArg: pred.episodeArg,
    entry: pred.entry,
    file: prevFile,
    sha256: sha256(prevBytes),
    data: pinned,
    nominalTuesday: pred.nominalTuesday,
    end: pred.end,
    closure: pred.closure,
  }
  const weekStart = pred.end
  if (weekStart > end) {
    throw new Error(`對帳窗起點 ${weekStart} 晚於期末 ${end}`)
  }
  if (weekStart === end) {
    return {
      status: SCORECARD_NO_TRADING_WEEK,
      nominalTuesday,
      end,
      weekStart,
      closure,
      closureBasisDate: nominalTuesday,
      reason: NO_TRADING_WEEK_COPY,
      strictSevenDays: false,
      previous,
    }
  }
  const strictSevenDays = (
    addCalendarDays(pred.entry.air_date, 7) === currentEntry.air_date &&
    !closure &&
    !pred.closure
  )
  if (strictSevenDays && addCalendarDays(weekStart, 7) !== end) {
    throw new Error(`正常相鄰週對帳窗必須剛好 7 日：${weekStart} → ${end}`)
  }
  return {
    status: 'TRADING_WEEK',
    nominalTuesday,
    end,
    weekStart,
    closure,
    closureBasisDate: null,
    reason: null,
    strictSevenDays,
    previous,
  }
}
