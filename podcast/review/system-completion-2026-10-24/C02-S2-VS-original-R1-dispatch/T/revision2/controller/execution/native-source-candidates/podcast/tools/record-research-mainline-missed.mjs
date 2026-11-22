#!/usr/bin/env node
// Record a missed deadline, never manufacture a retrospective STOCK/CASH call.
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { CALENDAR_SOURCE_PROFILE, readCalendarSourceBinding, readCalendarSourceBindingPin, consumeCalendarSourceBindingLeaf } from './lib/calendar-source-binding.mjs'
import {
  CANONICAL_RESEARCH_MAINLINE_INDEX,
  RESEARCH_MAINLINE_SETTLEMENT_CONTRACT, RESEARCH_MAINLINE_STRATEGY_ID,
  RESEARCH_MAINLINE_POLICY_CONTRACT_V2,
  RESEARCH_MAINLINE_POLICY_CONTRACT_V3,
  normalizeResearchMainlineEpisode, researchMainlineWeekday,
  parseResearchMainlineTradingCalendar, resolveResearchMainlineExecutionWindow,
  validateResearchMainlineIndex,
  validateResearchMainlineSettlement,
} from './lib/research-mainline-strategy.mjs'
import { expectedResearchMainlinePolicyEntry, loadResearchMainlinePolicyLineage } from './lib/research-mainline-lineage.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const bytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
function contained(root, relative) {
  const resolved = path.resolve(root, relative)
  if (!resolved.startsWith(`${root}${path.sep}`)) throw new Error('path escapes root')
  let current = root
  for (const part of path.relative(root, resolved).split(path.sep)) {
    current = path.join(current, part)
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new Error(`symlink rejected: ${relative}`)
  }
  return resolved
}
function sourceHandle({ podcastDir, episode, selectionDate, calendarSource }) {
  const pin = readCalendarSourceBindingPin({ podcastDir, episode })
  if (calendarSource == null) {
    if (pin) readCalendarSourceBindingPin({ podcastDir, episode, required: true })
    if (pin) throw new Error('calendar source context required for bound episode')
    return null
  }
  if (calendarSource.profile !== CALENDAR_SOURCE_PROFILE || typeof calendarSource.view_generation !== 'string') throw new Error('invalid calendar source descriptor')
  const handle = readCalendarSourceBinding({ podcastDir, bindingRef: calendarSource.binding_ref, episode })
  if (handle.view_generation !== calendarSource.view_generation || handle.data.B.selection_date !== selectionDate
      || handle.data.B.purpose !== 'FORWARD_ISSUANCE'
      || (pin && JSON.stringify(pin.binding_ref) !== JSON.stringify(calendarSource.binding_ref))) throw new Error('calendar source context mismatch')
  return handle
}
function parseSourceDescriptor(raw) {
  const keys=[...String(raw).matchAll(/"((?:\\.|[^"\\])*)"\s*:/gu)].map(match=>JSON.parse(`"${match[1]}"`))
  if(new Set(keys).size!==keys.length)throw new Error('duplicate calendar source JSON key')
  const value=JSON.parse(raw), exact=(object,expected)=>object&&typeof object==='object'&&!Array.isArray(object)&&Object.keys(object).length===expected.length&&expected.every(key=>Object.hasOwn(object,key))
  if(!exact(value,['profile','binding_ref','view_generation'])||!exact(value.binding_ref,['path','bytes','sha256']))throw new Error('calendar source descriptor keys must be closed')
  return value
}

export function recordMissedIssuance({ podcastDir, episode: input, reason, now = new Date(), write = false, calendarSource = null, calendarSelectionDate = null }) {
  const root = fs.realpathSync(podcastDir)
  const episode = normalizeResearchMainlineEpisode(input, 'episode')
  if (typeof reason !== 'string' || !reason.trim()) throw new Error('reason required')
  const timestamp = new Date(now)
  if (!Number.isFinite(timestamp.getTime())) throw new Error('invalid now')
  const registryPath = contained(root, 'episode-registry.json')
  const registryRaw = fs.readFileSync(registryPath)
  const row = JSON.parse(registryRaw).episodes?.[episode]
  if (!row || row.slot_type !== 'fri' || researchMainlineWeekday(row.air_date) !== 'Fri') throw new Error('registered Friday required')
  if ((calendarSource === null) !== (calendarSelectionDate === null)) throw new Error('calendar source context must be complete')
  if (calendarSelectionDate !== null && calendarSelectionDate !== row.air_date) throw new Error('calendar source selection_date mismatch')
  const calendarHandle = sourceHandle({ podcastDir: root, episode, selectionDate: row.air_date, calendarSource })
  const cutoff = new Date(`${row.air_date}T23:59:59.999+08:00`)
  if (timestamp <= cutoff) throw new Error('deadline not passed; cannot declare MISSED_ISSUANCE')
  const issuancePath = contained(root, `${episode}/research-mainline-shadow-issuance.json`)
  const settlementPath = contained(root, `${episode}/research-mainline-shadow-settlement.json`)
  const indexPath = contained(root, CANONICAL_RESEARCH_MAINLINE_INDEX)
  const indexRaw = fs.readFileSync(indexPath)
  const index = validateResearchMainlineIndex(JSON.parse(indexRaw))
  // active policy 可換版（v2 起首個交易日開盤）；週次序號仍從 lineage 根部的 v1 起算，不因換版重置。
  let lineage
  try {
    lineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: index.active_policy_ref })
  } catch (error) { throw new Error(`active policy mismatch: ${error.message}`) }
  const policyPath = contained(root, index.active_policy_ref.path)
  const policyRaw = fs.readFileSync(policyPath)
  if (index.active_policy_ref.sha256 !== hash(policyRaw) || index.active_policy_ref.version !== lineage[0].policy.policy_version) throw new Error('active policy mismatch')
  const policy = lineage.at(-1).policy
  if (index.entries.some(entry => entry.episode === episode) || fs.existsSync(issuancePath) || fs.existsSync(settlementPath)) throw new Error('episode already has authority; refusing overwrite')
  const weekly = index.entries.filter(entry => entry.cohort_kind === 'WEEKLY')
  const sequence = weekly.length + 1
  const expected = new Date(`${policy.effective_from.selection_date}T00:00:00Z`)
  expected.setUTCDate(expected.getUTCDate() + 7 * (sequence - 1))
  if (row.air_date !== expected.toISOString().slice(0, 10) || Number(episode.slice(2)) < Number(policy.effective_from.episode.slice(2))) throw new Error('non-consecutive selection date/episode')
  // A holiday-blocked v2 week is not automatically a procedural miss. Only
  // record MISSED when the official calendar proves this cohort had a valid
  // entry/Friday-exit window; otherwise ask for the owner's calendar ruling.
  const effective = expectedResearchMainlinePolicyEntry(lineage, { episode, selection_date: row.air_date })
  let calendarPath = null
  let calendarRaw = null
  if ([RESEARCH_MAINLINE_POLICY_CONTRACT_V2, RESEARCH_MAINLINE_POLICY_CONTRACT_V3].includes(effective.policy.contract_version)) {
    calendarPath = contained(root, `${episode}/research-mainline-trading-calendar-${row.air_date}.json`)
    try { calendarRaw = fs.readFileSync(calendarPath) }
    catch (error) { throw new Error(`v2 official calendar required before MISSED_ISSUANCE: ${error.message}`) }
    const calendar = parseResearchMainlineTradingCalendar(calendarRaw)
    resolveResearchMainlineExecutionWindow({ selectionDate: row.air_date,
      entryTiming: 'FIRST_TRADING_DAY_OPEN', exitRule: effective.policy.calendar_contract.exit_rule, calendar })
  }
  const settlement = validateResearchMainlineSettlement({
    contract_version: RESEARCH_MAINLINE_SETTLEMENT_CONTRACT,
    strategy_id: RESEARCH_MAINLINE_STRATEGY_ID, episode, cohort_kind: 'WEEKLY', sequence,
    settled_at: timestamp.toISOString(), issuance_ref: null, price_evidence_ref: null,
    status: 'MISSED_ISSUANCE', window: null, results: [], reason: reason.trim(), source_refs: [],
  })
  const raw = bytes(settlement)
  const ref = { path: `${episode}/research-mainline-shadow-settlement.json`, sha256: hash(raw) }
  const updated = structuredClone(index)
  updated.entries.push({ episode, cohort_kind: 'WEEKLY', sequence, selection_date: row.air_date, issuance_ref: null, settlement_ref: ref })
  validateResearchMainlineIndex(updated)
  if (write) {
    const lock = contained(root, 'data/strategy-evaluation/.process-settlement-lock')
    fs.mkdirSync(lock) // No timeout-based lock stealing.
    const temporary = `${indexPath}.${randomUUID()}.tmp`
    try {
      if (fs.existsSync(issuancePath) || fs.existsSync(settlementPath)
        || !fs.readFileSync(indexPath).equals(indexRaw)
        || !fs.readFileSync(policyPath).equals(policyRaw)
        || (calendarPath && !fs.readFileSync(calendarPath).equals(calendarRaw))
        || !fs.readFileSync(registryPath).equals(registryRaw)) throw new Error('authority changed during prepare')
      const publish = () => {
        fs.writeFileSync(settlementPath, raw, { flag: 'wx' })
        fs.writeFileSync(temporary, bytes(updated), { flag: 'wx' })
        if (!fs.readFileSync(indexPath).equals(indexRaw)) throw new Error('stale index; settlement retained for recovery')
        fs.renameSync(temporary, indexPath)
      }
      if (calendarHandle) consumeCalendarSourceBindingLeaf({ podcastDir: root, handle: calendarHandle, effect: publish })
      else publish()
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary)
      fs.rmdirSync(lock)
    }
  }
  return { episode, status: settlement.status, settlement_ref: ref, settlement, written: write }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [episode, ...args] = process.argv.slice(2)
  const reasonIndex = args.indexOf('--reason')
  try {
    const value = flag => { const i = args.indexOf(flag); return i < 0 ? null : args[i + 1] }
    const sourceFlags = ['--podcast-root', '--calendar-source-episode', '--selection-date', '--calendar-source-json']
    const supplied = sourceFlags.filter(flag => args.includes(flag))
    const valued = new Set(['--reason', ...sourceFlags])
    if (!episode || reasonIndex < 0 || !args[reasonIndex + 1] || ![0,4].includes(supplied.length) || new Set(args.filter(x => valued.has(x))).size !== args.filter(x => valued.has(x)).length || args.some((arg, i) => arg.startsWith('--') ? !valued.has(arg) && arg !== '--write' : i === 0 || !valued.has(args[i - 1]))) throw new Error('Usage: node tools/record-research-mainline-missed.mjs ep<N> --reason "reason" [--write] [--podcast-root ABS --calendar-source-episode epN --selection-date DATE --calendar-source-json JSON]')
    const root = supplied.length ? fs.realpathSync(value('--podcast-root')) : fs.realpathSync(path.resolve(import.meta.dirname, '..'))
    if (supplied.length && (root !== path.normalize(value('--podcast-root')) || value('--calendar-source-episode') !== episode)) throw new Error('calendar source operation/root mismatch')
    const descriptor = supplied.length ? parseSourceDescriptor(value('--calendar-source-json')) : null
    console.log(JSON.stringify(recordMissedIssuance({ podcastDir: root, episode, reason: args[reasonIndex + 1], write: args.includes('--write'), calendarSource: descriptor, calendarSelectionDate: value('--selection-date') }), null, 2))
  } catch (error) { console.error(`BLOCK${error?.code ? ` [${error.code}] critical=${error.critical === true}` : ''}: ${error.message}`); process.exitCode = 1 }
}
