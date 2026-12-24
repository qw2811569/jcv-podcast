// Read-only gate for research-mainline issuance lanes (v1–v4).
// Zero model-runner, launcher, or child-process imports so scheduled lanes
// (calendar, preflight, review, writer-picks) never pull model code into memory.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

import {
  CANONICAL_RESEARCH_MAINLINE_INDEX,
  RESEARCH_MAINLINE_ISSUANCE_BASENAME,
  RESEARCH_MAINLINE_POLICY_CONTRACT_V2,
  RESEARCH_MAINLINE_POLICY_CONTRACT_V3,
  RESEARCH_MAINLINE_POLICY_CONTRACT_V4,
  fourWeekReviewDebt,
  normalizeResearchMainlineEpisode,
  parseResearchMainlineTradingCalendar,
  researchMainlineWeekday,
  resolveResearchMainlineExecutionWindow,
  validateResearchMainlineIndex,
} from './research-mainline-strategy.mjs'
import {
  expectedResearchMainlinePolicyEntry,
  loadResearchMainlinePolicyLineage,
} from './research-mainline-lineage.mjs'
import { checkResearchMainlineStrategyState } from '../check-research-mainline-strategy.mjs'

export const JOB_STATE_CONTRACT = 'research-mainline-job-state-v0'
export const SETTLEMENT_LOCK = 'data/strategy-evaluation/.process-settlement-lock'
export const JOB_ROOT = 'data/mainline-jobs'
export const WRITER_PICKS_ROOT = 'data/mainline-writer-picks'
const MODEL_SPAWN_START_MINUTE = 16 * 60 + 30
const MODEL_SPAWN_END_MINUTE = 23 * 60 // last hour: assemble only, never buy

const sha = raw => createHash('sha256').update(raw).digest('hex')

function taipei(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
    iso: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+08:00`,
  }
}

function contained(root, rel) {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.includes('\\') || rel.split('/').includes('..')) {
    throw new Error(`path must be podcast-relative POSIX: ${rel}`)
  }
  const resolved = path.resolve(root, rel)
  let current = root
  for (const part of path.relative(root, resolved).split(path.sep)) {
    current = path.join(current, part)
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new Error(`symlink rejected: ${rel}`)
  }
  return resolved
}

function readIf(root, rel) {
  const file = contained(root, rel)
  return fs.existsSync(file) ? fs.readFileSync(file) : null
}

export function jobPaths(episode, selectionDate) {
  const dir = `${JOB_ROOT}/${episode}`
  return {
    dir,
    lock: `${dir}/.lock`,
    state: `${dir}/state.json`,
    journal: `${dir}/commit-journal.json`,
    writer_picks_dir: `${WRITER_PICKS_ROOT}/${episode}`,
    writer_picks_journal: `${WRITER_PICKS_ROOT}/${episode}/commit-journal.json`,
    codex_memo: `${episode}/research-mainline-codex-${selectionDate}.md`,
    claude_memo: `${episode}/research-mainline-claude-${selectionDate}.md`,
    mutual: `${episode}/research-mainline-mutual-review-${selectionDate}.md`,
    proposal: `${episode}/research-mainline-decision-${selectionDate}.json`,
    mutual_r2: `${episode}/research-mainline-mutual-review-r2-${selectionDate}.md`,
    proposal_r2: `${episode}/research-mainline-decision-r2-${selectionDate}.json`,
    universe: `${episode}/research-mainline-candidate-universe-${selectionDate}.json`,
    calendar: `${episode}/research-mainline-trading-calendar-${selectionDate}.json`,
    issuance: `${episode}/${RESEARCH_MAINLINE_ISSUANCE_BASENAME}`,
  }
}

// Pure read. Returns everything a writer or verifier needs, or blockers. Never spawns.
export function inspectResearchMainlineJob({ podcastDir, episode: input = null, now = new Date() }) {
  const root = fs.realpathSync(podcastDir)
  const local = taipei(now)
  const blockers = []
  const block = (code, message) => { blockers.push({ code, message }) }
  const base = { episode: null, sequence: null, selection_date: null, blockers, warnings: [], model_calls: 0 }

  let registry
  try { registry = JSON.parse(fs.readFileSync(contained(root, 'episode-registry.json'), 'utf8')) }
  catch (error) { block('REGISTRY_BLOCKED', `episode-registry.json 無法讀取：${error.message}`); return finish(base) }
  let episode
  try { episode = normalizeResearchMainlineEpisode(input ?? registry.active_episode ?? '') }
  catch { block('REGISTRY_BLOCKED', `需要明確 --episode ep<N>（registry active=${registry.active_episode ?? 'none'}）`); return finish(base) }
  base.episode = episode
  const row = registry.episodes?.[episode]
  if (!row || row.slot_type !== 'fri' || typeof row.air_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(row.air_date)
    || researchMainlineWeekday(row.air_date) !== 'Fri') {
    block('REGISTRY_BLOCKED', `registry 沒有 ${episode} 的合法週五 slot（slot_type=fri、air_date 為週五）；不推定集號或日期`)
    return finish(base)
  }
  const selectionDate = row.air_date
  base.selection_date = selectionDate
  const paths = jobPaths(episode, selectionDate)
  base.paths = paths

  // index + policy lineage; active policy bytes must match the index pin.
  let indexRaw, index, lineage, effective
  try {
    indexRaw = fs.readFileSync(contained(root, CANONICAL_RESEARCH_MAINLINE_INDEX))
    index = validateResearchMainlineIndex(JSON.parse(indexRaw))
    lineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: index.active_policy_ref })
    effective = expectedResearchMainlinePolicyEntry(lineage, { episode, selection_date: selectionDate })
  } catch (error) {
    block('POLICY_BLOCKED', `index／policy lineage 未通過驗證：${error.message}`)
    return finish(base)
  }
  base.policy_ref = effective.ref

  const existing = index.entries.filter(entry => entry.episode === episode)
  const issuanceOnDisk = fs.existsSync(contained(root, paths.issuance))
  if (existing.length) {
    const entry = existing[0]
    base.sequence = entry.sequence
    base.warnings = fourWeekReviewDebt(index, entry.sequence).warnings
    for (const journalRel of [paths.journal, paths.writer_picks_journal]) {
      const journalRaw = readIf(root, journalRel)
      if (!journalRaw) continue
      let phase
      try { phase = JSON.parse(journalRaw).phase }
      catch (error) {
        block('RECOVERY_REQUIRED', `${journalRel} 無法解析：${error.message}`)
        return finish(base)
      }
      if (phase !== 'COMMITTED') {
        block('RECOVERY_REQUIRED', `${journalRel} phase=${phase ?? 'missing'}；帳本雖有本集登記，但前次寫入未完成，不能報已發行`)
        return finish(base)
      }
    }
    let checked
    try { checked = checkResearchMainlineStrategyState(root, episode) }
    catch (error) {
      block('RECOVERY_REQUIRED', `${episode} 雖在 index 登記，但完整 checker 未過：${error.message}`)
      return finish(base)
    }
    if (['CLOSED_CASH', 'CLOSED_POSITIONS'].includes(checked.target_terminal_status)) {
      return finish({ ...base, status: 'ALREADY_TERMINAL', settlement_status: checked.target_terminal_status,
        next_action: '本集依本人改判結算，保留原始漏發紀錄，不重新發行。' })
    }
    return finish({ ...base, status: entry.issuance_ref ? 'ALREADY_ISSUED' : 'ALREADY_TERMINAL',
      next_action: entry.issuance_ref ? '本集已有登記的 issuance；不重寫。'
        : `本集已登記無 issuance 的終局（settlement ${entry.settlement_ref?.path}）；lane 不轉成 STOCK／CASH。` })
  }
  if (issuanceOnDisk) {
    block('RECOVERY_REQUIRED', `${paths.issuance} 已存在但未登記 index；不寫第二份，先查 ${paths.writer_picks_journal}／${paths.journal}`)
  }

  // sequence and consecutive Friday, same rule as the MISSED recorder.
  const weekly = index.entries.filter(entry => entry.cohort_kind === 'WEEKLY')
  const sequence = weekly.length + 1
  base.sequence = sequence
  const root0 = lineage.at(-1).policy.effective_from
  const expected = new Date(`${root0.selection_date}T00:00:00Z`)
  expected.setUTCDate(expected.getUTCDate() + 7 * (sequence - 1))
  if (selectionDate !== expected.toISOString().slice(0, 10) || Number(episode.slice(2)) < Number(root0.episode.slice(2))) {
    block('SEQUENCE_BLOCKED', `第 ${sequence} 週應在 ${expected.toISOString().slice(0, 10)}(Fri) 選股，registry ${episode}=${selectionDate}；不跳號、不補前週`)
  }

  // v2/v3/v4 derive their windows from pinned TWSE bytes.
  const v4 = effective.policy.contract_version === RESEARCH_MAINLINE_POLICY_CONTRACT_V4
  const v3 = v4 || effective.policy.contract_version === RESEARCH_MAINLINE_POLICY_CONTRACT_V3
  const v2 = v3 || effective.policy.contract_version === RESEARCH_MAINLINE_POLICY_CONTRACT_V2
  let calendar = null
  let window = null
  if (v2) {
    let raw = null
    try { raw = readIf(root, paths.calendar) }
    catch (error) { block('CALENDAR_EVIDENCE_REQUIRED', error.message) }
    if (!raw) {
      if (!blockers.some(item => item.code === 'CALENDAR_EVIDENCE_REQUIRED')) block('CALENDAR_EVIDENCE_REQUIRED', `缺 ${paths.calendar}（TWSE holidaySchedule 原始 bytes）；不叫模型、不推定交易日`)
    } else {
      try {
        calendar = parseResearchMainlineTradingCalendar(raw)
        window = resolveResearchMainlineExecutionWindow({ selectionDate, entryTiming: 'FIRST_TRADING_DAY_OPEN',
          exitRule: effective.policy.calendar_contract.exit_rule, calendar })
      } catch (error) {
        if (error.code === 'CALENDAR_RULING_REQUIRED') block('CALENDAR_RULING_REQUIRED', `${error.message}；lane 不代選 VOID_CALENDAR／MISSED／CASH／出場日`)
        else block('CALENDAR_EVIDENCE_REQUIRED', `${paths.calendar} 不能當交易日證據：${error.message}`)
      }
    }
  } else {
    window = resolveResearchMainlineExecutionWindow({ selectionDate, entryTiming: 'MONDAY_OPEN' })
  }
  base.window = window
  base.calendar_sha256 = calendar?.sha256 ?? null

  base.warnings = fourWeekReviewDebt(index, sequence).warnings
  if (!blockers.length && weekly.length) {
    try { checkResearchMainlineStrategyState(root, weekly.at(-1).episode) }
    catch (error) { block('POLICY_BLOCKED', `既有帳本未通過完整 checker：${error.message}`) }
  }

  base.window_key = sha(JSON.stringify([episode, selectionDate, sequence, effective.ref, base.calendar_sha256]))
  const cutoffPassed = local.date > selectionDate
  if (cutoffPassed) {
    block('DEADLINE_PASSED', `${selectionDate}(Fri) 23:59:59.999 台北截止已過；不發 STOCK／CASH。漏發登記是 record-research-mainline-missed 的事，lane 不代記`)
  }
  const context = { root, local, registry, row, index, indexRaw, lineage, effective, calendar, window, paths, v2, v3, v4 }
  if (blockers.length) return finish(base, context)
  if (v4) {
    return finish({ ...base, status: 'WRITER_PICKS_POLICY_ACTIVE', model_calls: 0,
      next_action: '這集由寫稿端選（research-mainline-shadow-v4）；舊模型排程不得呼叫 Codex 或 Claude，請改用 run-research-mainline-writer-picks.mjs。' }, context)
  }
  if (local.date < selectionDate) {
    return finish({ ...base, status: 'NOT_DUE', next_action: `前置檢查通過；${selectionDate}(Fri) 16:30 後才可叫模型` }, context)
  }
  return finish({ ...base, status: 'READY',
    spawn_allowed: local.minute >= MODEL_SPAWN_START_MINUTE && local.minute < MODEL_SPAWN_END_MINUTE,
    next_action: '前置檢查通過；writer 模式依 state 補缺的 memo／互審，再組 issuance' }, context)

  function finish(result, ctx = null) {
    const out = { ...result }
    if (!out.status) {
      out.status = blockers[0]?.code ?? 'REGISTRY_BLOCKED'
      out.next_action = blockers.map(item => item.message).join('；')
    }
    Object.defineProperty(out, 'context', { value: ctx, enumerable: false })
    return out
  }
}
