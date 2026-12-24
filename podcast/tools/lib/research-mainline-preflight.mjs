// Read-only early warning for Friday's separate research-mainline decision.
// The manuscript and card workers do not create this STOCK/CASH issuance.
import { APP_ROUTE, hasIndependentMainline, readFridayReleaseRoute } from './friday-release-route.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { checkResearchMainlineStrategyState } from '../check-research-mainline-strategy.mjs'
import { inspectResearchMainlineJob, JOB_STATE_CONTRACT, WRITER_PICKS_ROOT } from './research-mainline-inspect.mjs'
import {
  RESEARCH_MAINLINE_POLICY_CONTRACT_V4,
  fourWeekReviewDebt,
  validateResearchMainlineIndex,
} from './research-mainline-strategy.mjs'
import { FRIDAY_PROCESS_TERMINAL_STATUSES } from './research-mainline-statuses.mjs'

function taipeiNow(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday: parts.weekday,
    minute: Number(parts.hour) * 60 + Number(parts.minute) }
}

function nextWeeklyDate(value) {
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime())) throw new Error(`invalid selection date: ${value}`)
  date.setUTCDate(date.getUTCDate() + 7)
  return date.toISOString().slice(0, 10)
}

function nextDate(value) {
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime())) throw new Error(`invalid date: ${value}`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

// New writer stop statuses must be visible by default. Only these statuses
// have an automatic continuation; an unrecognized stop is not "still due".
const WRITER_AUTO_RETRY_STATUSES = new Set(['MODEL_STAGE_FAILED', 'MODEL_STILL_RUNNING', 'LOCKED', 'READY', 'NOT_DUE', 'ISSUED'])

function isWriterPicksPolicy(root, activeRef) {
  if (!activeRef || typeof activeRef !== 'object') return false
  if (typeof activeRef.path === 'string' && activeRef.path) {
    try {
      const policy = JSON.parse(fs.readFileSync(path.join(root, activeRef.path), 'utf8'))
      return policy?.contract_version === RESEARCH_MAINLINE_POLICY_CONTRACT_V4
    } catch {
      // Synthetic unit tests may pass a dummy active_policy_ref without policy JSON on disk.
    }
  }
  return /policy-v4\.json$/u.test(String(activeRef.path ?? ''))
    || /-v4$/u.test(String(activeRef.version ?? ''))
}

function writerPicksJournalProblem(root, episode) {
  const file = path.join(root, WRITER_PICKS_ROOT, episode, 'commit-journal.json')
  let journal
  try { journal = JSON.parse(fs.readFileSync(file, 'utf8')) }
  catch (error) {
    if (error.code === 'ENOENT') return null
    return { status: 'INPUT_BLOCKED', error: `寫稿端發行日誌無法讀取：${error.message}` }
  }
  if (!['COMMITTED', 'ROLLED_BACK'].includes(journal?.phase)) {
    return {
      status: 'INPUT_BLOCKED',
      error: `寫稿端前次發行中斷於 phase=${journal?.phase ?? 'UNKNOWN'}；請人工核對 ${WRITER_PICKS_ROOT}/${episode}/commit-journal.json，不會寫第二份`,
    }
  }
  return null
}

export function verifiedMainlineForEpisode(mainline, episode) {
  return mainline?.episode === episode && (mainline.status === 'ISSUED_VERIFIED'
    || (mainline.status === 'TERMINAL_VERIFIED'
      && (FRIDAY_PROCESS_TERMINAL_STATUSES.includes(mainline.settlement_status)
        || (mainline.owner_correction === true
          && (mainline.settlement_status === 'CLOSED_CASH' || mainline.settlement_status === 'CLOSED_POSITIONS')))))
}

function pausedWriter(root, episode) {
  const file = path.join(root, 'data/mainline-jobs', episode, 'state.json')
  let state
  try { state = JSON.parse(fs.readFileSync(file, 'utf8')) }
  catch (error) {
    if (error.code === 'ENOENT') return null
    return { status: 'INPUT_BLOCKED', error: `研究主線 writer state 無法讀取：${error.message}` }
  }
  if (!state || state.contract_version !== JOB_STATE_CONTRACT
    || !state.stages || typeof state.stages !== 'object' || Array.isArray(state.stages)) {
    return { status: 'INPUT_BLOCKED', error: `研究主線 writer state 契約不合法：${file}` }
  }
  if (state.last_status == null) return null
  if (typeof state.last_status !== 'string' || !state.last_status) {
    return { status: 'INPUT_BLOCKED', error: `研究主線 writer state last_status 不合法：${file}` }
  }
  if (WRITER_AUTO_RETRY_STATUSES.has(state.last_status)) return null
  return { status: 'WRITER_ATTENTION_REQUIRED', writer_status: state.last_status,
    writer_stage: state.last_stage ?? null,
    next_action: state.last_next_action
      ? `研究主線 writer 停在 ${state.last_status}${state.last_stage ? `/${state.last_stage}` : ''}：${state.last_next_action}`
      : `研究主線 writer 停在 ${state.last_status}${state.last_stage ? `/${state.last_stage}` : ''}；Code 應立即檢查 ${episode} 的 state／當輪 log，必要時向本人提出具體裁決，不能等待下一輪自動恢復。` }
}

// 四週規則唯一的擋點，漏發 CLI 共用。JP-69 起未結算或未簽只由 fourWeekReviewDebt 列警示，
// 已登記的回顧仍須通過完整 checker。
export function registeredReviewProblem(root, index, verify = checkResearchMainlineStrategyState) {
  const last = index.entries.findLast(entry => entry.cohort_kind === 'WEEKLY')
  if (!index.reviews.length || !last) return null
  try { verify(root, last.episode) }
  catch (error) { return `前四週 review 雖登記但未通過完整 checker：${error.message}` }
  return null
}

export function inspectResearchMainlinePreflight({ podcastDir, now = new Date(),
  verify = checkResearchMainlineStrategyState, inspectCalendar = inspectResearchMainlineJob,
  lookahead = true }) {
  const root = path.resolve(podcastDir)
  const local = taipeiNow(now)
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json'), 'utf8'))
  const episode = registry.active_episode
  const row = registry.episodes?.[episode]
  if (!/^ep[1-9]\d*$/u.test(episode ?? '') || !row) {
    return { status: 'INPUT_BLOCKED', episode: null, error: 'registry 無合法 active_episode' }
  }
  let index = null
  let indexError = null
  try {
    index = validateResearchMainlineIndex(JSON.parse(fs.readFileSync(path.join(root,
      'data/strategy-evaluation/research-mainline-shadow-index.json'), 'utf8')))
  } catch (error) {
    indexError = `研究主線 index 無法驗證：${error.message}`
  }
  const writerPicks = index ? isWriterPicksPolicy(root, index.active_policy_ref) : false
  const dueMinute = writerPicks ? 21 * 60 + 10 : 16 * 60 + 30
  const dueLabel = writerPicks ? '21:10' : '16:30'
  const issuanceDue = local.weekday === 'Fri' && local.minute >= dueMinute
  if (issuanceDue && (row.slot_type !== 'fri' || row.air_date !== local.date)) {
    return { status: 'INPUT_BLOCKED', episode, target_date: local.date,
      ...(writerPicks ? { writer_picks: true } : {}),
      error: `週五 ${local.date} 已到 ${dueLabel}，但 registry active=${episode} 的日期／型別仍是 ${row.air_date}/${row.slot_type}；請先核對本日 exact 集號，不得靜默略過研究主線。` }
  }
  const pastFridayDeadline = row.slot_type === 'fri' && row.air_date < local.date
  let route
  try { route = row.slot_type === 'fri' && !hasIndependentMainline(row)
    ? readFridayReleaseRoute({ podcastDir: root, episode, registry,
    required: issuanceDue || pastFridayDeadline }) : null }
  catch (error) { return { status: 'INPUT_BLOCKED', episode, ...(writerPicks ? { writer_picks: true } : {}), error: error.message } }
  if (indexError) {
    return { status: 'INPUT_BLOCKED', episode, error: indexError }
  }
  const prior = index.entries.filter(entry => entry.cohort_kind === 'WEEKLY')
  const lastSelection = prior.at(-1)?.selection_date
  let expectedNext = lastSelection ? nextWeeklyDate(lastSelection) : null
  // Skip only explicitly delegated historical cohorts, never missing declarations
  // or old unregistered weeks. Historical index rows remain unchanged.
  try {
    for (let n = 0; expectedNext && n <= Object.keys(registry.episodes).length; n++) {
      const matches = Object.entries(registry.episodes).filter(([, e]) => e.slot_type === 'fri' && e.air_date === expectedNext)
      if (matches.length !== 1) break
      const [ep, entry] = matches[0]
      if (hasIndependentMainline(entry)) break
      if (readFridayReleaseRoute({ podcastDir: root, episode: ep, registry, required: false })?.route !== APP_ROUTE) break
      expectedNext = nextWeeklyDate(expectedNext)
    }
  } catch (error) { return { status: 'INPUT_BLOCKED', episode, error: error.message } }
  // A settled previous Friday is still a valid historical result, but it must
  // not hide that tomorrow's exact episode has not been made active yet.
  // Check this before the current episode's terminal fast path below.
  const nextFridayWindow = (local.weekday === 'Thu' && local.minute >= 19 * 60
      && expectedNext === nextDate(local.date))
    || (local.weekday === 'Fri' && !issuanceDue && expectedNext === local.date)
  if (lookahead && nextFridayWindow && (row.slot_type !== 'fri' || row.air_date !== expectedNext)) {
    const exactExists = Object.values(registry.episodes ?? {}).some(entry =>
      entry?.slot_type === 'fri' && entry.air_date === expectedNext)
    const issue = exactExists ? '該週五集已建但未成為 active_episode' : '該週五集尚未建集'
    return { status: 'INPUT_BLOCKED', episode, target_date: expectedNext,
      error: `${expectedNext}(Fri) 應有正式研究主線，但 registry active=${episode} 的日期／型別仍是 ${row.air_date}/${row.slot_type}；${issue}，週五 writer 將無法取得 exact 集號。`,
      next_action: exactExists
        ? 'Code 核對週五 exact 集的 registry active 切換與集號身分；不得自行重編集號或改寫已凍結原料。'
        : 'Code 核對 post-close 的 ensure-production-episode 與本人是否已決定停播；未有正式例外紀錄前不得自行預建空目錄或替 registry 猜集號。' }
  }
  const overdue = expectedNext && expectedNext < local.date
    ? Object.entries(registry.episodes ?? {}).find(([, entry]) =>
      entry?.slot_type === 'fri' && entry.air_date === expectedNext) ?? []
    : null
  const matching = index.entries.filter(entry => entry.episode === episode)
  const sequence = matching[0]?.sequence ?? prior.length + 1
  const warnings = fourWeekReviewDebt(index, sequence).warnings
  if (issuanceDue || pastFridayDeadline) {
    if (matching.length > 1) return { status: 'INPUT_BLOCKED', episode, error: '同集研究主線 index 重複登記' }
    if (matching.length === 1 && route?.route !== APP_ROUTE) {
      try {
        const checked = verify(root, episode)
        return { status: matching[0].issuance_ref ? 'ISSUED_VERIFIED' : 'TERMINAL_VERIFIED', episode, sequence, warnings,
          ...(writerPicks ? { writer_picks: true } : {}),
          ...((checked?.target_terminal_status === 'CLOSED_CASH' || checked?.target_terminal_status === 'CLOSED_POSITIONS')
            && { owner_correction: true }),
          ...(!matching[0].issuance_ref ? { settlement_status: checked?.target_terminal_status ?? null,
            review_required: fourWeekReviewDebt(index, sequence + 1).warnings.length > warnings.length } : {}) }
      } catch (error) {
        return { status: 'INPUT_BLOCKED', episode, error: `研究主線登記未通過完整 checker：${error.message}` }
      }
    }
    const issuance = path.join(root, episode, 'research-mainline-shadow-issuance.json')
    if (fs.existsSync(issuance)) return { status: 'INPUT_BLOCKED', episode,
      error: 'issuance 已存在但未登記 index；不得再寫第二份或回頭改檔' }
  }
  const reviewProblem = registeredReviewProblem(root, index, verify)
  if (reviewProblem) return { status: 'INPUT_BLOCKED', episode, error: reviewProblem }
  if (overdue && overdue[0] !== episode) {
    return { status: 'INPUT_BLOCKED', episode: overdue[0] ?? null, warnings,
      error: overdue[0]
        ? `${expectedNext}(Fri) ${overdue[0]} 逾期仍無研究主線正式登記；先核對日曆，再決定 MISSED 或 VOID，不得靜默跳到下一集。`
        : `${expectedNext}(Fri) 研究主線週次已逾期，但 registry 沒有該週五集；先核對停播／集號／日曆，不得靜默跳週。` }
  }
  if (route?.route === APP_ROUTE) {
    if (matching.length || fs.existsSync(path.join(root, episode, 'research-mainline-shadow-issuance.json')))
      return { status: 'INPUT_BLOCKED', episode, error: 'delegated app route conflicts with legacy mainline issuance/index' }
    return { status: 'APP_DELEGATED', episode, route: route.route,
      next_action: 'Claude app 製作原卡；沿 R075 入帳／開獎，不寫 legacy MISSED。' }
  }
  if (issuanceDue || pastFridayDeadline) {
    // Use the writer's read-only calendar gate, so preflight cannot instruct a
    // STOCK/CASH issuance or MISSED recording that the writer itself forbids.
    let writer
    try { writer = inspectCalendar({ podcastDir: root, episode, now }) }
    catch (error) { return { status: 'INPUT_BLOCKED', episode,
      error: `研究主線日曆預檢失敗：${error.message}` } }
    const calendarBlock = (writer.blockers ?? []).find(item =>
      item.code === 'CALENDAR_RULING_REQUIRED' || item.code === 'CALENDAR_EVIDENCE_REQUIRED')
    if (calendarBlock) return { status: calendarBlock.code, episode, sequence, warnings,
      error: calendarBlock.message,
      next_action: calendarBlock.code === 'CALENDAR_RULING_REQUIRED'
        ? '本人裁決本週休市處理方式；未裁決前不得發 STOCK／CASH、不得登記 MISSED，也不得把空白圖卡稱為完成。'
        : 'Code 補齊並驗證當集 TWSE 原始休市表；不得推定交易日或冒充主動 CASH。' }
    const blocker = (writer.blockers ?? []).find(item => item.code !== 'DEADLINE_PASSED')
    if (blocker) return { status: 'INPUT_BLOCKED', episode, sequence, warnings, error: blocker.message }
  }
  if (pastFridayDeadline) {
    const dispute = pausedWriter(root, episode)
    return { status: 'MISSED_RECORDING_REQUIRED', episode, sequence, warnings,
      ...(dispute?.writer_status === 'DECISION_DISPUTED'
        ? { writer_status: dispute.writer_status,
          next_action: `週五期限已過，依規登記 MISSED_ISSUANCE；但這次是雙方具名分歧，不是忘記選股。${dispute.next_action}；保留 v1／r2 證據，不回填 STOCK／CASH。` }
        : { next_action: '週五事前決策期限已過且未登記；依規登記 MISSED_ISSUANCE，不得回填 STOCK／CASH。' }) }
  }
  if (!issuanceDue) return { status: 'NOT_DUE', episode, sequence, warnings, ...(writerPicks ? { writer_picks: true } : {}) }
  if (writerPicks) {
    const journalIssue = writerPicksJournalProblem(root, episode)
    if (journalIssue) return { episode, sequence, warnings, writer_picks: true, ...journalIssue }
    return { status: 'ISSUANCE_REQUIRED', episode, sequence, warnings, writer_picks: true,
      next_action: '本集由寫稿端選股，應在當集台北 21:10 後由核對與發行流程完成可驗入帳（最遲 23:59:59.999 前）；程式不會代叫模型。' }
  }
  const paused = pausedWriter(root, episode)
  if (paused) return { episode, sequence, warnings, ...paused }
  return { status: 'ISSUANCE_REQUIRED', episode, sequence, warnings,
    next_action: '研究主線 Codex＋Claude 應在當集台北 23:59:59.999 前完成可驗的 STOCK／CASH 事前決策；稿件與圖卡流程不會代寫。' }
}
