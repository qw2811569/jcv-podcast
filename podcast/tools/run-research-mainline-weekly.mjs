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

function readJson(root, relative) {
  const file = path.join(root, relative)
  if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw Error('INVALID_FILE')
  return JSON.parse(fs.readFileSync(file, 'utf8'))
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
  const timeout = 10 * 60_000
  const result = spawnSync(process.execPath, [path.join(root, 'tools', script), ...args],
    { cwd: root, stdio: 'ignore', timeout })
  if (result.error || result.status !== 0) {
    throw Object.assign(Error('COMMAND_FAILED'), { exitCode: result.status ?? 1 })
  }
}

export function runWeekly({ podcastDir = path.resolve(import.meta.dirname, '..'), now = new Date(),
  run = execute } = {}) {
  let step = 'scan'
  let source
  const deferred = []
  try {
    const root = fs.realpathSync(podcastDir)
    const invoke = (script, ...args) => {
      step = script
      run(root, script, ...args)
    }
    const index = validateResearchMainlineIndex(readJson(root, CANONICAL_RESEARCH_MAINLINE_INDEX))
    loadMainlineCorrections(root, index)
    const { unsettledEpisodes } = fourWeekReviewDebt(index)
    for (const entry of effectiveMainlineEntries(index)) {
      if (entry.issuance_ref === null || entry.settlement_ref !== null) continue
      step = 'scan'
      source = entry.episode
      const { issuance } = loadFrozenIssuance(root, entry)
      const friday = researchMainlineWeekFriday(issuance.execution.entry_date)
      const exit = issuance.execution.exit_date ?? friday
      if (now.getTime() < Date.parse(`${exit}T14:00:00+08:00`)) continue
      step = 'reveal'
      const { reveal, independent } = revealFor(root, friday, source)
      if (independent !== hasIndependentMainline({ slot_type: 'fri', air_date: entry.selection_date })) {
        throw Error('SOURCE_REGISTRY_MISMATCH')
      }
      try {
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
      } catch (error) {
        // Defer only missing evidence or a failed settlement in an overdue
        // block. Never skip a broken index, frozen issuance or mismatched lock.
        if (!unsettledEpisodes.has(source) || (error.code !== 'ENOENT'
          && step !== 'mainline-evidence' && step !== 'settle-research-mainline.mjs')) throw error
        deferred.push(failure(step, source, error))
        continue
      }
      invoke('check-research-mainline-strategy.mjs', independent ? '--weekly-reveal' : '--reveal', reveal)
    }
    source = undefined
    invoke('prepare-research-mainline-calendar.mjs', '--write')
    const activeRef = index.active_policy_ref
    const isV4 = /policy-v4\.json$/u.test(String(activeRef?.path ?? '')) || /-v4$/u.test(String(activeRef?.version ?? ''))
    let writerError = null
    if (isV4) {
      try {
        invoke('run-research-mainline-writer-picks.mjs', '--scheduled')
      } catch (error) {
        writerError = error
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
    if (deferred.length) return { ...deferred[0], deferred, issuance_steps_completed: true }
    return { status: 'COMMAND_COMPLETED' }
  } catch (error) {
    return { ...failure(step, source, error), ...(deferred.length ? { deferred } : {}) }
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
  return { status: ['scan', 'reveal', 'definition-lock'].includes(step) ? 'BLOCKED' : 'COMMAND_FAILED',
    step, source, reason, exit_code: error.exitCode }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = process.argv.length === 2 ? runWeekly() : { status: 'BLOCKED', step: 'arguments' }
  console.log(JSON.stringify(result))
  process.exitCode = result.status === 'COMMAND_COMPLETED' ? 0 : result.status === 'BLOCKED' ? 78 : 1
}
