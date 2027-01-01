#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CANONICAL_RESEARCH_MAINLINE_INDEX,
  fourWeekReviewDebt,
  normalizeResearchMainlineEpisode,
  researchMainlineWeekFriday,
  validateResearchMainlineIndex, effectiveMainlineEntries,
} from './lib/research-mainline-strategy.mjs'
import { hasIndependentMainline } from './lib/friday-release-route.mjs'
import { loadMainlineCorrections } from './lib/research-mainline-lineage.mjs'
import { loadFrozenIssuance, verifyMainlineLock } from './settle-research-mainline.mjs'
import {
  AMBUSH_RESULTS_DIR_REL,
  taipeiParts,
  writeAmbushResultReport,
} from './lib/research-mainline-writer-picks.mjs'

function readJson(root, relative) {
  const file = path.join(root, relative)
  if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw Error('INVALID_FILE')
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function readActiveEpisode(root) {
  try {
    const reg = readJson(root, 'episode-registry.json')
    return normalizeResearchMainlineEpisode(reg?.active_episode ?? '')
  } catch {
    return null
  }
}

function statMtimeMs(filePath) {
  try { return fs.statSync(filePath).mtimeMs } catch { return null }
}

function defaultNotify(root, title, body) {
  try {
    spawnSync(process.execPath, [path.join(root, 'tools/send-ops-alert.mjs'), title, body], {
      cwd: root, stdio: 'ignore', timeout: 30_000,
    })
  } catch { /* best-effort alert */ }
}

function timeoutForScript(script, now = new Date()) {
  if (script === 'run-research-mainline-writer-picks.mjs') {
    const local = taipeiParts(now)
    // Accommodate 21:10-21:45 in-process retries + final attempt during Fri evening issue window.
    if (local.weekday === 'Fri' && local.minute >= 21 * 60 + 5) return 50 * 60_000
    // Major 1: 15-minute outer cap for verify runs (build-ambush-data deadline 300s, inner cap 8m).
    return 15 * 60_000
  }
  return 10 * 60_000
}

function recordOuterWriterFailure(root, episode, error, now, notify) {
  const isTimeout = Boolean(error?.timedOut || error?.errorCode === 'ETIMEDOUT' || error?.exitCode === 124)
  const status = isTimeout ? 'OUTER_TIMEOUT' : (error?.signal ? 'OUTER_KILLED' : 'OUTER_FAILURE')
  const cause = isTimeout
    ? '執行逾時'
    : error?.signal
      ? `被訊號中止（${error.signal}）`
      : `結束碼 ${error?.exitCode ?? 1}`
  const isIssueWindow = taipeiParts(now).minute >= 21 * 60 + 5
  const manualFlag = isIssueWindow ? '--issue' : '--verify'
  const manualCmd = episode ? `node podcast/tools/run-research-mainline-writer-picks.mjs ${manualFlag} --episode ${episode}` : null
  const message = `程式端執行失敗（${cause}），程式端的事，不是寫稿端寫錯`
    + (manualCmd ? `；人工重跑：${manualCmd}` : '')
  if (episode) {
    try {
      writeAmbushResultReport(root, {
        status,
        episode,
        mode: isIssueWindow ? 'issue' : 'verify',
        message,
        manual_rerun_command: manualCmd,
        errors: [{
          code: status,
          field: '排程執行',
          got: cause,
          expected: '正常結束（exit 0）',
          written: cause,
          official: '程式端問題',
          message,
        }],
        unverified: [],
        reminders: [],
      }, now)
    } catch { /* best-effort report */ }
  }
  const epLabel = episode ? episode.toUpperCase() : '研究主線'
  notify(root, `韭菜之聲｜${epLabel} 偷偷埋伏執行中斷（程式端異常）`, `${epLabel}｜${message}`)
}

// A holiday can move the exit earlier. The reveal is still that week's Friday.
function revealFor(root, friday, source) {
  const { episodes } = readJson(root, 'episode-registry.json')
  const matches = Object.entries(episodes).filter(([, row]) =>
    row.slot_type === 'fri' && row.air_date === friday && row.status !== 'cancelled')
  if (matches.length !== 1) throw Error('REVEAL_NOT_UNIQUE')
  const [key, row] = matches[0]
  const reveal = normalizeResearchMainlineEpisode(key)
  if (key !== reveal || row.episode !== Number(reveal.slice(2))) throw Error('REVEAL_MISMATCH')
  return { reveal, independent: hasIndependentMainline(episodes[source]) }
}

function verifyLock(root, reveal, source) {
  const lock = readJson(root, `${reveal}/definition-lock.json`)
  if (lock.episode !== reveal.toUpperCase()
    || normalizeResearchMainlineEpisode(lock.scoring_population?.source_episode) !== source) {
    throw Error('LOCK_MISMATCH')
  }
}

function execute(root, script, ...args) {
  // Keep decisions, raw evidence and notification bodies out of the lane log.
  const timeout = timeoutForScript(script)
  const result = spawnSync(process.execPath, [path.join(root, 'tools', script), ...args],
    { cwd: root, stdio: 'ignore', timeout })
  if (result.error || result.signal || result.status !== 0) {
    const timedOut = result.error?.code === 'ETIMEDOUT'
    throw Object.assign(Error('COMMAND_FAILED'), {
      exitCode: result.status ?? (timedOut ? 124 : 1),
      signal: result.signal ?? null,
      timedOut,
      errorCode: result.error?.code ?? null,
    })
  }
}

function defaultUpdateLedger(root) {
  execute(root, 'build-corporate-action-ledger.mjs', '--update')
}

export function runWeekly({ podcastDir = path.resolve(import.meta.dirname, '..'), now: inputNow = null, clock = null,
  run = execute, notify = defaultNotify, updateLedger = defaultUpdateLedger } = {}) {
  const getNow = () => (clock ? clock() : (inputNow != null ? (inputNow instanceof Date ? inputNow : new Date(inputNow)) : new Date()))
  let step = 'scan'
  let source
  const deferred = []
  const settlementFailures = []
  let root = null
  try {
    root = fs.realpathSync(podcastDir)
    // Refresh TPEx corporate-action live ledger before mainline steps (even on Friday holidays).
    // Any failure notifies and lets the next scheduled run retry without blocking mainline issuance.
    try {
      updateLedger(root)
    } catch (ledgerUpdateError) {
      try {
        notify(
          root,
          '韭菜之聲｜上櫃除權息表更新失敗（不影響名單帳）',
          `每週更新上櫃除權息表失敗，下次排程會再試：${ledgerUpdateError?.message ?? String(ledgerUpdateError)}`,
        )
      } catch { /* best-effort alert */ }
    }
    const invoke = (script, ...args) => {
      step = script
      run(root, script, ...args)
    }
    let index
    try {
      index = validateResearchMainlineIndex(readJson(root, CANONICAL_RESEARCH_MAINLINE_INDEX))
      loadMainlineCorrections(root, index)
    } catch (ledgerError) {
      // Major 3 exception: broken ledger MUST block issuance AND notify.
      const activeEp = readActiveEpisode(root)
      const message = `正式帳本驗不過，已停止核對與入帳（程式端的事，不是寫稿端寫錯）：${ledgerError?.message ?? String(ledgerError)}`
      if (activeEp) {
        const ledgerNow = getNow()
        try {
          writeAmbushResultReport(root, {
            status: 'LEDGER_INVALID',
            episode: activeEp,
            mode: taipeiParts(ledgerNow).minute >= 21 * 60 + 5 ? 'issue' : 'verify',
            message,
            errors: [{ code: 'LEDGER_INVALID', field: '正式帳本檢查', got: '帳檔異常', expected: '完整通過 checker', written: '帳檔異常', official: '完整通過 checker', message }],
            unverified: [],
            reminders: [],
          }, ledgerNow)
        } catch { /* best-effort report */ }
      }
      notify(root, '韭菜之聲｜研究主線正式帳驗不過（已停止入帳）', message)
      step = 'ledger'
      throw ledgerError
    }
    const activeRef = index.active_policy_ref
    const isV4 = /policy-v4\.json$/u.test(String(activeRef?.path ?? '')) || /-v4$/u.test(String(activeRef?.version ?? ''))
    const { unsettledEpisodes } = fourWeekReviewDebt(index)
    for (const entry of effectiveMainlineEntries(index)) {
      if (entry.issuance_ref === null || entry.settlement_ref !== null) continue
      step = 'scan'
      source = entry.episode
      let inInnerSettle = false
      try {
        const { issuance } = loadFrozenIssuance(root, entry)
        const friday = researchMainlineWeekFriday(issuance.execution.entry_date)
        const exit = issuance.execution.exit_date ?? friday
        if (getNow().getTime() < Date.parse(`${exit}T14:00:00+08:00`)) continue
        step = 'reveal'
        const { reveal, independent } = revealFor(root, friday, source)
        if (independent !== hasIndependentMainline({ slot_type: 'fri', air_date: entry.selection_date })) {
          throw Error('SOURCE_REGISTRY_MISMATCH')
        }
        inInnerSettle = true
        if (independent) {
          if (!fs.existsSync(path.join(root, reveal, 'research-mainline'))) {
            step = 'mainline-evidence'
            run(root, 'settle-research-mainline.mjs', reveal, '--prepare', '--write')
          }
          step = 'mainline-definition-lock.json'
          if (!fs.existsSync(path.join(root, reveal, 'research-mainline/definition-lock.json'))) {
            throw Object.assign(Error('MISSING_MAINLINE_LOCK'), { code: 'ENOENT' })
          }
          const binding = verifyMainlineLock(root, reveal, index)
          if (binding.entry.episode !== source) throw Error('LOCK_MISMATCH')
          if (binding.lock.scoring_population.codes.length) {
            for (const file of ['reveal-scan-contract.json', 'reveal-daily.json']) {
              step = 'mainline-' + file
              readJson(root, reveal + '/research-mainline/' + file)
            }
          }
        } else {
          step = 'definition-lock'
          verifyLock(root, reveal, source)
        }
        invoke('settle-research-mainline.mjs', reveal, '--write')
        invoke('check-research-mainline-strategy.mjs', independent ? '--weekly-reveal' : '--reveal', reveal)
      } catch (error) {
        if (isV4) {
          // Major 3 + Review 3 Minor 2: In v4, record prior-week settlement failures
          // (including loadFrozenIssuance / revealFor / SOURCE_REGISTRY_MISMATCH / checker),
          // still run this week's calendar / verify / issue / preflight, alert once, and exit non-zero.
          const item = failure(step, source, error)
          item.message = error?.message ?? item.reason ?? '結算失敗'
          settlementFailures.push(item)
          if (unsettledEpisodes.has(source)) deferred.push(item)
          continue
        }
        if (!inInnerSettle || step === 'check-research-mainline-strategy.mjs') throw error
        // Defer only missing evidence or a failed settlement in an overdue
        // block. Never skip a broken index, frozen issuance or mismatched lock.
        if (!unsettledEpisodes.has(source) || (error.code !== 'ENOENT'
          && step !== 'mainline-evidence' && step !== 'settle-research-mainline.mjs')) throw error
        deferred.push(failure(step, source, error))
        continue
      }
    }
    source = undefined
    if (settlementFailures.length) {
      // Review 3 Minor 1: Notify prior-week settlement failures BEFORE verify/issue so
      // a later exception cannot swallow the alert (sent once per run).
      const summary = settlementFailures
        .map(item => `${String(item.source ?? '未知').toUpperCase()}（${item.step}）：${item.message ?? item.reason ?? '結算失敗'}`)
        .join('\n')
      notify(root, '韭菜之聲｜研究主線上週結算失敗', `本週核對與入帳流程已照跑，但下列舊週結算失敗，請排查：\n${summary}`)
    }
    invoke('prepare-research-mainline-calendar.mjs', '--write')
    let writerError = null
    if (isV4) {
      const activeEp = readActiveEpisode(root)
      const reportPath = activeEp ? path.join(root, `${AMBUSH_RESULTS_DIR_REL}/${activeEp}.md`) : null
      const beforeMtime = reportPath ? statMtimeMs(reportPath) : null
      try {
        invoke('run-research-mainline-writer-picks.mjs', '--scheduled')
      } catch (error) {
        writerError = error
        const afterMtime = reportPath ? statMtimeMs(reportPath) : null
        const reportUntouched = reportPath ? (afterMtime === null || afterMtime === beforeMtime) : true
        if (error?.timedOut || error?.signal || reportUntouched || (error?.exitCode != null && error.exitCode !== 1)) {
          recordOuterWriterFailure(root, activeEp, error, getNow(), notify)
        }
      }
      invoke('run-research-mainline-preflight.mjs')
      if (writerError) {
        step = 'run-research-mainline-writer-picks.mjs'
        throw writerError
      }
    } else {
      invoke('run-research-mainline-writer-picks.mjs', '--scheduled')
      invoke('run-research-mainline-preflight.mjs')
    }
    if (settlementFailures.length) {
      return {
        ...settlementFailures[0],
        settlement_failures: settlementFailures,
        ...(deferred.length ? { deferred } : {}),
        issuance_steps_completed: true,
      }
    }
    if (deferred.length) return { ...deferred[0], deferred, issuance_steps_completed: true }
    return { status: 'COMMAND_COMPLETED' }
  } catch (error) {
    return {
      ...failure(step, source, error),
      ...(settlementFailures.length ? { settlement_failures: settlementFailures } : {}),
      ...(deferred.length ? { deferred } : {}),
    }
  }
}

function failure(step, source, error) {
  if (step.startsWith('mainline-')) {
    return { status: 'BLOCKED', step, source, exit_code: error.exitCode,
      reason: step === 'mainline-evidence'
        ? 'MAINLINE_EVIDENCE_PREPARATION_FAILED: research-mainline/definition-lock.json, reveal-scan-contract.json, reveal-daily.json'
        : 'INVALID_OR_MISSING_' + step.slice('mainline-'.length) }
  }
  const reason = step === 'definition-lock' && error.code === 'ENOENT' ? 'MISSING_DEFINITION_LOCK' : undefined
  return { status: ['scan', 'ledger', 'reveal', 'definition-lock'].includes(step) ? 'BLOCKED' : 'COMMAND_FAILED',
    step, source, reason, exit_code: error.exitCode }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = process.argv.length === 2 ? runWeekly() : { status: 'BLOCKED', step: 'arguments' }
  console.log(JSON.stringify(result))
  process.exitCode = result.status === 'COMMAND_COMPLETED' ? 0 : result.status === 'BLOCKED' ? 78 : 1
}
