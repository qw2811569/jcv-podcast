#!/usr/bin/env node
// Offline observations, never a producer, transport or model launcher.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import os from 'node:os'
import { isDeepStrictEqual } from 'node:util'
import { fileURLToPath } from 'node:url'

export const defaultFixture = fileURLToPath(new URL('../tests/fixtures/friday-cards-ep64-timeline.json', import.meta.url))
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const runtimeFiles = ['run-friday-cards-job.mjs', 'lib/friday-cards-policy.mjs', 'lib/friday-cards-deadline.mjs',
  'lib/episode-contract.mjs', 'send-ops-alert.mjs', 'lib/telegram-channel-config.mjs', 'lib/telegram-transport.mjs', 'episode-types.json']
const runtimePins = () => Object.fromEntries(runtimeFiles.map(file => [file, sha(fs.readFileSync(new URL(file, import.meta.url)))]))
let loadedRuntimePins = null

export function formatTaipei(value) {
  const d = new Date(value)
  if (!Number.isFinite(d.getTime())) throw new Error('Invalid date')
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).filter(p => p.type !== 'literal').map(p => [p.type, p.value]))
  return `${parts.year}-${parts.month}-${parts.day}(${parts.weekday}) ${parts.hour}:${parts.minute}:${parts.second} +0800`
}

export function parseTimelineTime(value) {
  const m = /^(\d{4}-\d{2}-\d{2})\((Sun|Mon|Tue|Wed|Thu|Fri|Sat)\) (\d{2}:\d{2}:\d{2}) \+0800$/u.exec(value)
  if (!m) throw new Error(`Full year, weekday and Taipei offset required: ${value}`)
  const iso = `${m[1]}T${m[3]}+08:00`
  if (formatTaipei(iso) !== value) throw new Error(`Invalid calendar date or weekday: ${value}`)
  return new Date(iso)
}

function pointer(doc, p) {
  if (p === '') return doc
  if (!p.startsWith('/')) throw new Error('Invalid JSON pointer')
  return p.slice(1).split('/').reduce((v, key) => {
    key = key.replace(/~1/gu, '/').replace(/~0/gu, '~')
    if (v == null || !Object.hasOwn(v, key)) throw new Error(`Missing JSON pointer ${p}`)
    return v[key]
  }, doc)
}

export function verifySources(timeline, sourceRoot) {
  const root = fs.realpathSync(sourceRoot)
  const cache = new Map()
  let anchors = 0
  for (const event of timeline.events) for (const evidence of event.evidence) {
    if (path.isAbsolute(evidence.source) || evidence.source.split('/').includes('..')) throw new Error('Source escapes review root')
    const source = fs.realpathSync(path.join(root, evidence.source))
    if (!source.startsWith(`${root}${path.sep}`)) throw new Error('Source escapes review root')
    if (!cache.has(source)) cache.set(source, fs.readFileSync(source))
    const bytes = cache.get(source)
    if (sha(bytes) !== evidence.sha256) throw new Error(`Source SHA mismatch: ${evidence.source}`)
    const value = Object.hasOwn(evidence, 'pointer')
      ? pointer(JSON.parse(bytes.toString()), evidence.pointer)
      : bytes.toString().split('\n').slice(evidence.lineStart - 1, evidence.lineEnd).join('\n')
    if (!isDeepStrictEqual(value, evidence.value)) throw new Error(`Source anchor mismatch: ${event.id}`)
    anchors++
  }
  return { files: cache.size, anchors, status: 'EXACT_SHA_AND_ANCHORS' }
}

export function replayHistory(timeline) {
  if (timeline.schema !== 'friday-cards-ep64-timeline/v1' || timeline.episode !== 'ep64'
    || timeline.air_date !== '2026-10-16' || !timeline.events?.length) throw new Error('Invalid EP64 timeline')
  let previous = -Infinity
  const ids = new Set()
  const runs = new Set()
  const events = timeline.events.map(event => {
    const at = parseTimelineTime(event.at).getTime()
    if (at < previous || ids.has(event.id)) throw new Error('Timeline must be ordered with unique IDs')
    previous = at
    ids.add(event.id)
    if (!event.evidence?.length || event.evidence.some(e => !/^[a-f0-9]{64}$/u.test(e.sha256)
      || !Object.hasOwn(e, 'value') || !(Object.hasOwn(e, 'pointer')
        || (Number.isSafeInteger(e.lineStart) && e.lineStart > 0 && Number.isSafeInteger(e.lineEnd) && e.lineEnd >= e.lineStart)))) {
      throw new Error(`Unbound evidence: ${event.id}`)
    }
    const base = { id: event.id, at: event.at, kind: event.kind }
    if (event.kind === 'execution') {
      const receipt = event.evidence[0].value.record
      const run = `${receipt.lane}:${receipt.started_at}`
      if (runs.has(run)) throw new Error('Duplicate execution receipt (latest alias is not another attempt)')
      runs.add(run)
      if (formatTaipei(receipt.finished_at) !== event.at || receipt.lane !== event.lane) throw new Error('Execution time/lane mismatch')
      const fields = event.evidence[1].value.split('|').map(s => s.trim())
      if (fields[1] !== event.lane || fields[2] !== formatTaipei(receipt.started_at)
        || fields[3] !== event.at || fields[4] !== `${receipt.status}／${receipt.exit_code}`) throw new Error('Receipt/table mismatch')
      return { ...base, lane: receipt.lane, status: receipt.status, exit_code: receipt.exit_code, classification: fields[5] }
    }
    if (event.kind === 'notification') {
      const record = JSON.parse(event.evidence[0].value)
      if (formatTaipei(record.at) !== event.at) throw new Error('Notification time mismatch')
      return { ...base, lane: record.lane, outcome: record.outcome, error: record.error, failed_sends: record.failed_sends,
        semantics: record.semantics }
    }
    if (event.kind === 'preview_snapshot') {
      const [observed, marker, verified, generated, files] = event.evidence.map(e => e.value)
      if (observed !== event.at || !isDeepStrictEqual(marker.json, { path: marker.json.path, ...verified.json })
        || !isDeepStrictEqual(marker.md, { path: marker.md.path, ...verified.md })) throw new Error('Preview exact-byte proof mismatch')
      if (new Date(generated).getTime() > at) throw new Error('Preview observed before generated')
      return { ...base, preview: 'COMPLETE_BYTES_VERIFIED', generated_at: formatTaipei(generated),
        observed_absent_paths: Object.keys(files).filter(key => files[key].exists === false),
        // Native snapshot also observes recording/draft markers. Their absence
        // is not a Friday renderer dependency (see the source-backed report).
        formal_inputs_missing: ['ep64/biaotai-scan.json', 'ep64/selection-preflight.json',
          'ep64/selection-first-pass.json', 'ep64/selection-finalization.json',
          'ep64/下週族群風向/card-data.json', 'ep64/下週族群風向/draft-roster-projection.json',
          'ep64/下週族群風向/render-options.json'].filter(key => files[key]?.exists === false),
        author_transaction_present: files['ep64/cowork/author-transaction.json'].exists === true,
        // Complete private preview bytes do not imply official selection or reviewed cards.
        formal: false }
    }
    if (event.kind === 'closeout') {
      const record = event.evidence[0].value
      if (record.at !== event.at || record.formal !== false || record.status !== 'CARDS_BLOCKED') throw new Error('Invalid closeout observation')
      return { ...base, status: record.status, formal: record.formal, scope: record.schema_version }
    }
    throw new Error(`Unknown observation kind: ${event.kind}`)
  })
  return {
    schema: 'friday-cards-offline-replay/v1', episode: timeline.episode,
    scope: 'OFFLINE_CAPTURED_OBSERVATIONS', events,
    latest_observed_at: events.at(-1).at,
    preview_failed_attempts: events.filter(e => e.lane === 'biaotai-preview' && e.exit_code === 3).length,
    formal_completion_observed: false,
    deadline_22_completion: 'NOT_PROVEN',
    historical_21_alert: 'NO_RECEIPT_IN_CAPTURE_BEFORE_21_COVERAGE_UNKNOWN',
    telegram_delivered: false,
    review_duration_estimated: false,
    limits: timeline.limits,
  }
}

// The new policy is future-only. EP64 stays on its real date; a separate,
// clearly named sandbox scenario carries forward its last Friday observation.
// Only the real coordinator/watchdog functions run. Their read-only source
// observer and transport are injected; this never executes a card producer.
export async function replayWatchdog(timeline) {
  const history = replayHistory(timeline)
  const captured = history.events.find(e => e.kind === 'preview_snapshot')
  if (!captured || !captured.formal_inputs_missing.length) throw new Error('Missing source-backed pending observation')
  const pins = runtimePins()
  if (loadedRuntimePins && !isDeepStrictEqual(loadedRuntimePins, pins)) throw new Error('Runtime source changed since module import; restart replay')
  loadedRuntimePins = pins
  const { runFridayCardsJob } = await import('./run-friday-cards-job.mjs')
  const { runFridayCardsDeadline } = await import('./lib/friday-cards-deadline.mjs')
  const { FRIDAY_CARD_ROLES } = await import('./lib/friday-cards-policy.mjs')
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-cards-offline-replay-'))
  const episode = 'ep900064', airDate = '2026-10-23'
  const attempts = [], frames = [], scopeInspections = []
  let producerCalls = 0
  try {
    fs.mkdirSync(path.join(root, 'tools'))
    fs.copyFileSync(new URL('./episode-types.json', import.meta.url), path.join(root, 'tools/episode-types.json'))
    fs.mkdirSync(path.join(root, episode, 'cowork'), { recursive: true })
    fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ schema_version: 1, active_episode: episode,
      episodes: { [episode]: { episode: 900064, air_date: airDate, weekday: 'fri', slot_type: 'fri',
        status: 'in_production', previous_published_episode: 'ep64', exception: null } } }))
    // Dummy sandbox markers prove notifications do not depend on script state.
    // These are never written to EP64 or offered as recording/transaction facts.
    fs.writeFileSync(path.join(root, episode, 'cowork/author-transaction.json'), '{"scope":"offline-dummy"}\n')
    fs.writeFileSync(path.join(root, episode, 'cowork/recording-completed.json'), '{"scope":"offline-dummy"}\n')
    fs.mkdirSync(path.join(root, 'data/production-notify'), { recursive: true })
    fs.writeFileSync(path.join(root, 'data/production-notify/telegram-channel.json'), JSON.stringify({ enabled: true, env_file: '/offline-replay/no-credentials' }))
    const worker = {
      inspect: async ({ role }) => {
        scopeInspections.push(role)
        return { friday_scope_api: 'friday-card-scope/v1', role, status: 'WAITING_CARD_INPUT', formal: false, verified: false,
          missing: role === 'friday_carousel' ? captured.formal_inputs_missing
            : ['本次歷史快照未提供此組當版來源／雙簽／gate的完成證據'],
          step: role === 'friday_carousel' ? '正式 selection／render inputs 未齊' : '查核本組正式來源與雙審 gate',
          owner: role === 'friday_carousel' ? 'Code（資料／圖卡）' : '內容／圖卡 owner' }
      },
      run: async () => { producerCalls++; throw new Error('OFFLINE_REPLAY_PRODUCER_FORBIDDEN') },
    }
    const inspect = ({ now }) => runFridayCardsJob({ podcastDir: root, workspaceRoot: root, episodeArg: episode, now, check: true, worker })
    // Fail the harness if the real coordinator never reaches its observers.
    // A generic status-read failure alert alone is insufficient replay proof.
    const preflight = await inspect({ now: new Date(`${airDate}T20:59:00+08:00`) })
    if (preflight.groups.length !== 3 || preflight.groups.some(g => g.status !== 'WAITING_CARD_INPUT')) {
      throw new Error('Actual lane did not inspect the captured pending observations')
    }
    let checkpoint = ''
    // This is the actual ops-alert consumer with a mandatory local fake
    // transport; neither credentials nor Telegram/network are accessed.
    const transport = async message => {
      const fail = attempts.length === 0
      attempts.push({ at: checkpoint, title: message.title, body: message.body,
        outcome: fail ? 'SIMULATED_FAILURE' : 'SIMULATED_TRANSPORT_ACCEPTED' })
      return fail ? { outcome: 'failed', error: 'NETWORK_ERROR' } : { outcome: 'sent' }
    }
    const legacy = await runFridayCardsDeadline({ podcastDir: root,
      now: new Date(`${timeline.air_date}T21:00:00+08:00`), inspect, transport, env: {} })
    for (const clock of ['20:59:00', '21:00:00', '21:01:00', '21:02:00', '22:00:00', '22:01:00']) {
      const now = new Date(`${airDate}T${clock}+08:00`)
      checkpoint = formatTaipei(now)
      const result = await runFridayCardsDeadline({ podcastDir: root, now, inspect, transport, env: {} })
      frames.push({ at: checkpoint, status: result.status, formal: result.formal ?? false,
        alerts: (result.alerts ?? []).map(a => ({ checkpoint: a.checkpoint ?? a.key.split('-').at(-1) + ':00',
          outcome: a.outcome === 'sent' ? 'SIMULATED_TRANSPORT_ACCEPTED' : 'SIMULATED_FAILURE',
          action: a.action, attempts: a.attempts ?? null })) })
    }
    if (producerCalls || FRIDAY_CARD_ROLES.some(role => !scopeInspections.includes(role))
      || fs.existsSync(path.join(root, 'data/friday-card-jobs'))) throw new Error('Read-only replay did not inspect all roles or dispatched/wrote lane state')
    if (!isDeepStrictEqual(pins, runtimePins())) throw new Error('Runtime source changed during replay')
    return { schema: 'friday-cards-watchdog-offline-replay/v1', scope: 'COUNTERFACTUAL_FUTURE_POLICY_WITH_CAPTURED_PENDING_INPUTS',
      historical_episode: timeline.episode, historical_air_date: `${timeline.air_date}(Fri)`,
      source_observed_at: captured.at, original_date_policy_status: legacy.status,
      scenario_episode: episode, scenario_date: `${airDate}(Fri)`,
      assumptions: ['Carry forward the captured Friday pending inputs; no later readiness inferred.',
        'Synthetic registry and recording/transaction markers exist only in a temporary sandbox.',
        'Actual lane coordinator uses an injected source observer; native card worker is not executed.'],
      actual_functions: ['runFridayCardsJob(check:true)', 'runFridayCardsDeadline', 'sendOpsAlert(fake transport)'],
      runtime_sha256: pins,
      frames, simulated_transport_attempts: attempts, inspected_roles: [...new Set(scopeInspections)],
      producer_calls: producerCalls, model_calls: 0, market_calls: 0, network_calls: 0,
      telegram_delivered: false, formal_completion_observed: false, deadline_22_completion: 'NOT_PROVEN',
      runtime_native_acceptance: 'PENDING',
      retained_original_events: history.events.length }
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
}

async function main() {
  const args = process.argv.slice(2)
  const value = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined
  const timeline = JSON.parse(fs.readFileSync(value('--fixture') ?? defaultFixture, 'utf8'))
  const result = replayHistory(timeline)
  result.source_verification = value('--source-root') ? verifySources(timeline, value('--source-root')) : 'NOT_PERFORMED_EMBEDDED_EXCERPTS_ONLY'
  if (args.includes('--watchdog')) result.watchdog = await replayWatchdog(timeline)
  console.log(JSON.stringify(result, null, 2))
  if (args.includes('--require-target')) process.exitCode = 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 2 })
}
