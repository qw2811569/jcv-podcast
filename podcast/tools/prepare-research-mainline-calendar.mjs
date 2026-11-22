#!/usr/bin/env node
// Fetch only the TWSE holidaySchedule raw bytes for the current Friday cohort.
// This is source preparation, not a STOCK/CASH decision or a calendar ruling.
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { inspectResearchMainlineJob, JOB_STATE_CONTRACT } from './lib/research-mainline-job.mjs'
import { parseResearchMainlineTradingCalendar, RESEARCH_MAINLINE_V2_CALENDAR_CONTRACT, validateResearchMainlineIndex } from './lib/research-mainline-strategy.mjs'
import { notifyLaneResult } from './lib/production-notify.mjs'
import { appendClosureBundle } from './lib/closure-witness.mjs'
import { CALENDAR_SOURCE_PROFILE, readCalendarSourceBinding, withFreshCalendarSourceLeaf,
  writeImmutableJson, episodePinPath, EPISODE_PIN_CONTRACT, CALENDAR_BINDING_CONTRACT } from './lib/calendar-source-binding.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const SOURCE = RESEARCH_MAINLINE_V2_CALENDAR_CONTRACT.source
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
function taipei(now) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
  return { date: `${values.year}-${values.month}-${values.day}`, weekday: values.weekday,
    minute: Number(values.hour) * 60 + Number(values.minute) }
}

function nextDate(value) {
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime())) throw Error(`invalid date: ${value}`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

function safeFile(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.split('/').includes('..')) throw Error('calendar path escaped podcast root')
  let current = root
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw Error(`calendar path is symlink: ${relative}`)
  }
  return current
}

function inspectBytes(bytes, selectionDate) {
  if (!bytes.length || bytes.length > 256_000) throw Error(`TWSE calendar bytes out of bounds: ${bytes.length}`)
  const calendar = parseResearchMainlineTradingCalendar(bytes)
  if (calendar.year !== Number(selectionDate.slice(0, 4))) throw Error(`TWSE calendar year ${calendar.year} != selection year ${selectionDate.slice(0, 4)}`)
  return { sha256: sha(bytes), bytes: bytes.length, year: calendar.year }
}

function registryStillTargets(root, episode, selectionDate) {
  try {
    const registry = JSON.parse(fs.readFileSync(safeFile(root, 'episode-registry.json'), 'utf8'))
    const row = registry.episodes?.[episode]
    return registry.active_episode === episode && row?.slot_type === 'fri' && row.air_date === selectionDate
  } catch { return false }
}

const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).sort().join('\0') === [...keys].sort().join('\0')

function validateControl(control, currentSha) {
  if (control?.source_type === 'EXTERNAL_MARKET_CLOSURE_NOTICE') {
    const keys = ['source_type', 'source_url', 'retrieved_at', 'sha256', 'affected_date', 'markets']
    if (!exactKeys(control, keys)
      || !/^https:\/\//u.test(control.source_url)
      || !/^\d{4}-\d{2}-\d{2}T/u.test(control.retrieved_at)
      || !/^[a-f0-9]{64}$/u.test(control.sha256)
      || !/^\d{4}-\d{2}-\d{2}$/u.test(control.affected_date)
      || !Array.isArray(control.markets) || !control.markets.length) {
      throw Error('external closure notice control is invalid')
    }
    return { kind: 'unsupported_notice', control }
  }
  const keys = ['source_type', 'revision', 'reason', 'expected_current_sha256']
  if (!exactKeys(control, keys)
    || control.source_type !== 'TWSE_HOLIDAY_SCHEDULE_REFRESH'
    || typeof control.revision !== 'string' || !control.revision.trim()
    || typeof control.reason !== 'string' || !control.reason.trim()
    || !/^[a-f0-9]{64}$/u.test(control.expected_current_sha256)) {
    throw Error('TWSE refresh control is invalid')
  }
  if (currentSha !== null && control.expected_current_sha256 !== currentSha) throw Error('refresh expected_current_sha256 does not match current bytes')
  return { kind: 'official_refresh', control }
}

// 只允許尚無任何 consumer 原件的 refresh。既有 state／brief／receipt 即使沒有字面 SHA，也不能證明
// 未消費；解析後僅描述拒絕原因，不拿缺少某欄或空 stages 替它清除歷史／重新授權。
function inspectCalendarConsumption(root, episode, paths, calendarSha) {
  const blocked = []
  const inspectJson = (relative, kind) => {
    const file = safeFile(root, relative)
    let stat
    try { stat = fs.lstatSync(file) } catch (error) { if (error.code === 'ENOENT') return; throw error }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 2 * 1024 * 1024) throw Error(`consumer evidence is not a bounded regular JSON file: ${relative}`)
    let value
    try { value = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { throw Error(`consumer evidence cannot be parsed: ${relative}`) }
    const object = value && typeof value === 'object' && !Array.isArray(value)
    let known = false
    if (kind === 'index') {
      validateResearchMainlineIndex(value)
      if (!value.entries.some(entry => entry.episode === episode)) return
      known = true
    } else if (kind === 'state') {
      known = object && value.contract_version === JOB_STATE_CONTRACT && value.stages && typeof value.stages === 'object'
        && !Array.isArray(value.stages) && Array.isArray(value.runs)
    } else if (kind === 'brief') {
      known = object && value.schema_version === 'cowork-brief/v1' && value.episode === episode
        && Array.isArray(value.required_inputs) && value.required_inputs.every(ref => ref && typeof ref.path === 'string' && /^[a-f0-9]{64}$/u.test(ref.sha256))
    } else if (kind === 'freeze') {
      known = object && value.schema_version === 'podcast-source-freeze/v1' && value.episode === episode
        && /^[a-f0-9]{64}$/u.test(value.brief_research_sha256)
    } else if (kind === 'issuance') {
      known = object && /^research-mainline-shadow-issuance-v[123]$/u.test(value.contract_version) && value.episode === episode && Array.isArray(value.source_refs)
    }
    if (!known) throw Error(`consumer evidence has an unknown or incomplete ${kind} shape: ${relative}`)
    const refs = kind === 'brief' ? value.required_inputs : kind === 'issuance' ? value.source_refs : []
    const pinned = refs.some(ref => ref.path === paths.calendar && ref.sha256 === calendarSha)
    blocked.push({ path: relative, reason: pinned ? 'CALENDAR_ALREADY_PINNED' : 'EXISTING_CONSUMER_EVIDENCE' })
  }
  try {
    inspectJson('data/strategy-evaluation/research-mainline-shadow-index.json', 'index')
    const jsonInputs = [
      [paths.state, 'state'], [paths.journal, 'journal'], [paths.issuance, 'issuance'],
      [paths.proposal, 'proposal'], [paths.proposal_r2, 'proposal'], [paths.universe, 'universe'],
      [`${episode}/cowork/brief.research.json`, 'brief'], [`${episode}/cowork/brief.writing.json`, 'brief'],
      [`${episode}/research-brief.json`, 'brief'], [`${episode}/cowork/source-freeze.json`, 'freeze'],
      [`${episode}/production-run-receipt.json`, 'receipt'], [`${episode}/research-mainline-shadow-settlement.json`, 'receipt'],
      [`${episode}/recording-binding.json`, 'receipt'], [`${episode}/cowork/recording-completed.json`, 'receipt'],
      [`${episode}/cowork/author-transaction.json`, 'receipt'], [`${episode}/cowork/inbox-transaction.json`, 'receipt'],
    ]
    for (const [relative, kind] of jsonInputs) inspectJson(relative, kind)
    const known = new Set(jsonInputs.map(([relative]) => relative))
    for (const relative of [paths.dir, `${episode}/cowork/staged`]) {
      const directory = safeFile(root, relative)
      let stat
      try { stat = fs.lstatSync(directory) } catch (error) { if (error.code === 'ENOENT') continue; throw error }
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error(`consumer directory is unsafe: ${relative}`)
      const names = fs.readdirSync(directory)
      if (names.length > 256) throw Error(`consumer directory cannot be bounded: ${relative}`)
      for (const name of names) {
        const child = `${relative}/${name}`
        if (known.has(child)) continue
        if (name.endsWith('.json')) inspectJson(child, 'unknown')
        else blocked.push({ path: child, reason: 'EXISTING_CONSUMER_ARTIFACT' })
      }
    }
    for (const relative of [paths.codex_memo, paths.claude_memo, paths.mutual, paths.mutual_r2, paths.lock, `${episode}/cowork/review.md`]) {
      const file = safeFile(root, relative)
      try { fs.lstatSync(file); blocked.push({ path: relative, reason: 'EXISTING_CONSUMER_ARTIFACT' }) }
      catch (error) { if (error.code !== 'ENOENT') throw error }
    }
    return blocked.length
      ? { ok: false, status: 'CONSUMED_PIN_BLOCKED', pins: [...new Set(blocked.map(item => item.path))], evidence: blocked }
      : { ok: true, pins: [] }
  } catch (error) {
    return { ok: false, status: 'CONSUMPTION_STATE_UNPROVEN', pins: blocked.map(item => item.path), error: error.message }
  }
}

export async function prepareResearchMainlineCalendar({ podcastDir = ROOT, episode = null, now = new Date(), write = false,
  request = globalThis.fetch, sourceControl = null } = {}) {
  const local = taipei(now)
  // Fetch source bytes after Thursday close if the exact Friday episode exists.
  // Selection, model calls and issuance remain Friday-only in the writer.
  const earlySourceWindow = local.weekday === 'Thu' && local.minute >= 19 * 60
  const fridaySourceWindow = local.weekday === 'Fri' && local.minute >= 16 * 60 + 30
  if (!earlySourceWindow && !fridaySourceWindow) return { status: 'NOT_DUE' }
  const root = fs.realpathSync(podcastDir)
  const gate = inspectResearchMainlineJob({ podcastDir: root, episode, now })
  if (['ALREADY_ISSUED', 'ALREADY_TERMINAL'].includes(gate.status)) return { status: 'NOT_APPLICABLE', episode: gate.episode, reason: gate.status }
  const ctx = gate.context
  if (!ctx) return { status: 'INPUT_BLOCKED', episode: gate.episode, errors: gate.blockers }
  if (!ctx.v2) return { status: 'NOT_APPLICABLE', episode: gate.episode, reason: 'v1 does not pin calendar' }
  const relative = ctx.paths.calendar
  const file = safeFile(root, relative)
  const base = { episode: gate.episode, selection_date: ctx.row.air_date, path: relative, source: SOURCE }
  if (!registryStillTargets(root, gate.episode, ctx.row.air_date)) return { ...base, status: 'INPUT_BLOCKED', error: 'registry active episode or Friday date changed' }
  let requestedControl = null
  if (sourceControl !== null) {
    try { requestedControl = validateControl(sourceControl, null) }
    catch (error) { return { ...base, status: 'SOURCE_INVALID', error: error.message } }
    if (requestedControl.kind === 'unsupported_notice') {
      return { ...base, status: 'SOURCE_CONFLICT_UNSUPPORTED',
        conflict: { source_type: sourceControl.source_type, affected_date: sourceControl.affected_date,
          markets: sourceControl.markets, source_url: sourceControl.source_url, sha256: sourceControl.sha256 },
        error: 'external notice is conflict evidence only; calendar contract accepts exact TWSE holidaySchedule raw bytes and cannot synthesize a closure row' }
    }
  }
  if (fs.existsSync(file)) {
    let current, currentProof
    try {
      current = fs.readFileSync(file)
      currentProof = inspectBytes(current, ctx.row.air_date)
      if (!sourceControl) return { ...base, status: 'READY', ...currentProof, source_state: 'existing' }
      validateControl(sourceControl, currentProof.sha256)
    }
    catch (error) { return { ...base, status: 'SOURCE_INVALID', error: error.message } }
    if (!write) return { ...base, status: 'REFRESH_REQUIRED', ...currentProof, revision: sourceControl.revision }
    const consumption = inspectCalendarConsumption(root, gate.episode, ctx.paths, currentProof.sha256)
    if (!consumption.ok) return { ...base, ...currentProof, ...consumption }
    let bytes, proof
    try {
      const response = await request(SOURCE, { redirect: 'error', signal: AbortSignal.timeout(15_000) })
      if (!response.ok) throw Error(`TWSE HTTP ${response.status}`)
      if (response.redirected) throw Error('TWSE redirect is not accepted')
      if (!/\bapplication\/json\b/iu.test(response.headers?.get('content-type') ?? '')) throw Error('TWSE content-type is not application/json')
      bytes = Buffer.from(await response.arrayBuffer())
      proof = inspectBytes(bytes, ctx.row.air_date)
    } catch (error) { return { ...base, status: 'SOURCE_UNAVAILABLE', ...currentProof, error: error.message } }
    let raceProof, calendarUnchanged
    try {
      raceProof = inspectCalendarConsumption(root, gate.episode, ctx.paths, currentProof.sha256)
      calendarUnchanged = fs.readFileSync(file).equals(current)
    } catch (error) {
      return { ...base, status: 'SOURCE_RACE_BLOCKED', ...currentProof, error: error.message }
    }
    if (!registryStillTargets(root, gate.episode, ctx.row.air_date) || !raceProof.ok || !calendarUnchanged) {
      return { ...base, status: 'SOURCE_RACE_BLOCKED', ...currentProof, pins: raceProof.pins,
        error: 'registry, calendar, or consumed pin changed during refresh' }
    }
    if (bytes.equals(current)) return { ...base, status: 'READY', ...currentProof, source_state: 'refresh_identical', revision: sourceControl.revision }
    const historyRelative = `${gate.episode}/.calendar-source-history/${path.basename(relative, '.json')}-${currentProof.sha256}.json`
    const history = safeFile(root, historyRelative)
    const temp = `${file}.${randomUUID()}.tmp`
    try {
      fs.mkdirSync(path.dirname(history), { recursive: true })
      if (!fs.existsSync(history)) fs.linkSync(file, history)
      else if (!fs.readFileSync(history).equals(current)) throw Error('calendar history hash path contains different bytes')
      fs.writeFileSync(temp, bytes, { flag: 'wx' })
      if (!fs.readFileSync(file).equals(current) || !inspectCalendarConsumption(root, gate.episode, ctx.paths, currentProof.sha256).ok) {
        throw Error('calendar or consumed pin changed at compare-and-swap')
      }
      fs.renameSync(temp, file)
      if (!fs.readFileSync(file).equals(bytes)) throw Error('calendar refresh readback bytes differ')
      return { ...base, status: 'REFRESHED', ...proof, previous_sha256: currentProof.sha256,
        history_path: historyRelative, revision: sourceControl.revision, source_state: 'official_refetch' }
    } catch (error) {
      return { ...base, status: 'SOURCE_RACE_BLOCKED', ...currentProof, error: error.message }
    } finally { try { fs.unlinkSync(temp) } catch (error) { if (error.code !== 'ENOENT') throw error } }
  }
  if (requestedControl) return { ...base, status: 'SOURCE_INVALID', error: 'refresh requires existing current bytes; refusing a create with an expected-current-SHA control' }
  if (local.date !== ctx.row.air_date
    && !(earlySourceWindow && nextDate(local.date) === ctx.row.air_date)) {
    return { ...base, status: 'INPUT_BLOCKED', error: 'registry Friday is neither today nor the exact next day; refusing stale episode calendar' }
  }
  if (!write) return { ...base, status: 'MISSING' }
  if (typeof request !== 'function') return { ...base, status: 'SOURCE_UNAVAILABLE', error: 'fetch unavailable' }
  let bytes, proof
  try {
    const response = await request(SOURCE, { redirect: 'error', signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw Error(`TWSE HTTP ${response.status}`)
    if (!/\bapplication\/json\b/iu.test(response.headers?.get('content-type') ?? '')) throw Error('TWSE content-type is not application/json')
    bytes = Buffer.from(await response.arrayBuffer())
    proof = inspectBytes(bytes, ctx.row.air_date)
  } catch (error) { return { ...base, status: 'SOURCE_UNAVAILABLE', error: error.message } }
  if (!registryStillTargets(root, gate.episode, ctx.row.air_date)) {
    return { ...base, status: 'SOURCE_RACE_BLOCKED', error: 'registry active episode or Friday date changed during fetch' }
  }
  const temp = `${file}.${randomUUID()}.tmp`
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    safeFile(root, relative) // reject a symlink introduced while creating the exact episode directory
    fs.writeFileSync(temp, bytes, { flag: 'wx' })
    fs.linkSync(temp, file) // create-only: a concurrent writer cannot be overwritten
    const actual = fs.readFileSync(file)
    if (!actual.equals(bytes)) throw Error('calendar readback bytes differ')
    return { ...base, status: 'WRITTEN', ...proof, source_state: 'official_fetch' }
  } catch (error) {
    if (error.code === 'EEXIST') {
      try {
        const existing = fs.readFileSync(file)
        if (existing.equals(bytes)) return { ...base, status: 'READY', ...proof, source_state: 'concurrent_identical' }
      } catch {}
    }
    return { ...base, status: 'SOURCE_RACE_BLOCKED', error: error.message }
  } finally {
    try { fs.unlinkSync(temp) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
}

// Explicit v3 forwarding path.  The import manifest is data, not authority: all
// refs are re-read by the binding reader immediately before each protected port.
export function prepareForwardCalendarSource({ root, episode, selectionDate, manifestPath, expectedManifestSha256, write = false }) {
  root = fs.realpathSync(root)
  const manifestFile = safeFile(root, manifestPath)
  const manifestBytes = fs.readFileSync(manifestFile)
  if (sha(manifestBytes) !== expectedManifestSha256) throw Error('FORWARD_MANIFEST_SHA_MISMATCH')
  const input = JSON.parse(manifestBytes)
  if (input.profile !== CALENDAR_SOURCE_PROFILE || input.episode !== episode || input.selection_date !== selectionDate
    || input.view?.profile !== CALENDAR_SOURCE_PROFILE || !Array.isArray(input.view.required_refs)) throw Error('FORWARD_MANIFEST_INVALID')
  const view = structuredClone(input.view)
  delete view.generation
  const canonical = value => Array.isArray(value) ? `[${value.map(canonical).join(',')}]`
    : value && typeof value === 'object' ? `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}` : JSON.stringify(value)
  const generation = sha(Buffer.from(`${canonical(view)}\n`))
  const viewPath = `data/calendar-source-bundles/${generation}.json`
  if (!write) return { status: fs.existsSync(safeFile(root, viewPath)) ? 'READY' : 'MISSING', view_generation: generation, path: viewPath }
  const lock = safeFile(root, 'data/calendar-source-bundles.lock')
  for (const ref of view.required_refs) { const bytes = fs.readFileSync(safeFile(root, ref.path)); if (bytes.length !== ref.bytes || sha(bytes) !== ref.sha256) throw Error(`CALENDAR_REF_DRIFT: ${ref.path}`) }
  fs.mkdirSync(path.dirname(lock), { recursive: true })
  try { fs.mkdirSync(lock) } catch (error) { if (error.code === 'EEXIST') throw Error('CALENDAR_SOURCE_BUSY'); throw error }
  let viewRef
  try {
    // Validate every source inside the physical bank lock before F01.
    for (const ref of view.required_refs) {
      const bytes = fs.readFileSync(safeFile(root, ref.path)); if (bytes.length !== ref.bytes || sha(bytes) !== ref.sha256) throw Error(`CALENDAR_REF_DRIFT: ${ref.path}`)
    }
    viewRef = writeImmutableJson({ root, relative: viewPath, value: view })
  } finally { fs.rmdirSync(lock) }
  const binding = { schema_version: CALENDAR_BINDING_CONTRACT, profile: CALENDAR_SOURCE_PROFILE, view_ref: viewRef,
    range: input.range, bound_at: input.bound_at }
  let bindingRef
  try { fs.mkdirSync(lock) } catch (error) { if (error.code === 'EEXIST') throw Error('CALENDAR_SOURCE_BUSY'); throw error }
  try {
    for (const ref of view.required_refs) { const bytes = fs.readFileSync(safeFile(root, ref.path)); if (bytes.length !== ref.bytes || sha(bytes) !== ref.sha256) throw Error(`CALENDAR_REF_DRIFT: ${ref.path}`) }
    if (sha(fs.readFileSync(safeFile(root, viewRef.path))) !== viewRef.sha256) throw Error('CALENDAR_VIEW_DRIFT')
    bindingRef = writeImmutableJson({ root, relative: input.binding_path, value: binding })
  } finally { fs.rmdirSync(lock) }
  const handle = readCalendarSourceBinding({ root, bindingPath: bindingRef.path, expectedBindingSha256: bindingRef.sha256,
    demandRange: input.demand_range, cutoff: input.cutoff })
  const pin = { schema_version: EPISODE_PIN_CONTRACT, episode, profile: CALENDAR_SOURCE_PROFILE, binding_ref: bindingRef }
  withFreshCalendarSourceLeaf(handle, () => writeImmutableJson({ root, relative: episodePinPath(episode), value: pin }))
  return { status: 'WRITTEN', view_ref: viewRef, binding_ref: bindingRef, pin_path: episodePinPath(episode) }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2)
    const forwardIndex = args.indexOf('--forward-profile')
    if (forwardIndex !== -1) {
      const flags = new Set(['--forward-profile', '--root', '--episode', '--selection-date', '--manifest', '--expected-sha256'])
      const values = {}; let write = false
      for (let index = 0; index < args.length; index += 1) {
        if (args[index] === '--write') { write = true; continue }
        if (args[index] === '--check') continue
        if (!flags.has(args[index]) || index + 1 >= args.length) throw Error('FORWARD_CLI_INVALID')
        values[args[index]] = args[++index]
      }
      if (values['--forward-profile'] !== CALENDAR_SOURCE_PROFILE || !values['--root'] || !values['--episode'] || !values['--selection-date'] || !values['--manifest'] || !values['--expected-sha256'] || write === args.includes('--check')) throw Error('FORWARD_CLI_INVALID')
      const result = prepareForwardCalendarSource({ root: values['--root'], episode: values['--episode'], selectionDate: values['--selection-date'], manifestPath: values['--manifest'], expectedManifestSha256: values['--expected-sha256'], write })
      console.log(JSON.stringify(result)); process.exit(0)
    }
    const closureIndex = args.indexOf('--closure-manifest')
    if (closureIndex !== -1) {
      const allowed = new Set(['--closure-manifest', '--expected-sha256', '--bundle-root'])
      if (args.length % 2 !== 0 || args.some((arg, index) => index % 2 === 0 && !allowed.has(arg))) throw Error('usage: prepare-research-mainline-calendar.mjs --closure-manifest RELATIVE --expected-sha256 SHA [--bundle-root RELATIVE]')
      const values = Object.fromEntries(Array.from({ length: args.length / 2 }, (_, index) => [args[index * 2], args[index * 2 + 1]]))
      if (!values['--closure-manifest'] || !values['--expected-sha256']) throw Error('closure manifest and expected SHA are required')
      const result = appendClosureBundle({ root: ROOT, manifestPath: values['--closure-manifest'], expectedSha256: values['--expected-sha256'], bundleRoot: values['--bundle-root'] })
      console.log(JSON.stringify(result))
      process.exit(0)
    }
    const write = args.includes('--write')
    if (args.some(arg => !['--write', '--check'].includes(arg)) || (write && args.includes('--check'))) throw Error('usage: prepare-research-mainline-calendar.mjs --check | --write')
    const result = await prepareResearchMainlineCalendar({ write })
    console.log(JSON.stringify(result))
    if (!['READY', 'WRITTEN', 'NOT_DUE', 'NOT_APPLICABLE'].includes(result.status)) {
      if (write) {
        const notified = await notifyLaneResult({ podcastDir: ROOT, lane: 'calendar',
          result: { episode: result.episode ?? null, status: result.status,
            error: `TWSE 休市表 ${result.status}：${result.error ?? result.errors?.map(x => x.message).join('；') ?? result.path ?? '原因未提供'}`,
            next_action: 'Code 查當集官方日曆來源與原檔；不能猜交易日，也不能把缺日曆當成主動 CASH。' },
          episodeHint: result.episode ?? null })
        console.log(JSON.stringify({ lane: 'mainline-calendar-notify', ...notified }))
      }
      process.exitCode = 1
    }
  } catch (error) {
    console.error(`MAINLINE_CALENDAR_BLOCKED ${error.message}`)
    if (process.argv.includes('--write')) {
      try {
        const notified = await notifyLaneResult({ podcastDir: ROOT, lane: 'calendar',
          result: { status: 'SOURCE_INVALID', error: `TWSE 休市表處理例外：${error.message}`,
            next_action: 'Code 查日曆原檔、路徑與寫入錯誤；不得推定交易日。' } })
        console.log(JSON.stringify({ lane: 'mainline-calendar-notify', ...notified }))
      } catch (notifyError) { console.error(`MAINLINE_CALENDAR_NOTIFY_FAILED ${notifyError.message}`) }
    }
    process.exitCode = 2
  }
}
