#!/usr/bin/env node
// R066 background-only EP64 research. Never writes public verdicts or card inputs.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { resolveEP62ResearchSources } from './lib/friday-copy-amendment.mjs'
import { readR066Bytes, readR066Json, hashR066File, sha, json } from './lib/ep62-reselection.mjs'
import { collectRevealScan, validateRevealScanContract } from './collect-reveal-scan.mjs'
import { dateLabel, outcomeBaselineFromSelectionScan } from './selection-validation.mjs'
import { scoreQ3 } from './q3-confirmation-shadow.mjs'
import { evaluateQ4ReturnBand } from './lib/q4-return-band.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
export const BACKGROUND_PATH = 'data/strategy-evaluation/ep62-r066-background-settlements.jsonl'
const CODES = ['2449', '6805', '8021']
const fail = message => { throw Error(`R066_BACKGROUND BLOCK: ${message}`) }
const equal = (a, b, message) => { if (!isDeepStrictEqual(a, b)) fail(message) }
const ref = (root, rel) => ({ path: rel, sha256: hashR066File(root, rel) })
function context(root) {
  const view = resolveEP62ResearchSources(root, 'ep62')
  if (!view?.promotion) fail('completed R066 promotion required')
  equal(view.reselection.background_only_codes, CODES, 'background roster drift')
  const old = rel => view.reselection.original_files[rel]
  const published = readR066Json(root, old('ep62/published-calls.json'))
  const contracts = readR066Json(root, old('ep62/forecast-contracts.json'))
  const scan = readR066Json(root, old('ep62/biaotai-scan.json'))
  equal({start:dateLabel(published.window.start),end:dateLabel(published.window.end)}, {start:dateLabel(contracts.window.start),end:dateLabel(contracts.window.end)}, 'original window drift')
  const calls = CODES.map(code => {
    const call = published.calls.find(c => c.code === code), evidence = scan.evidence.find(e => e.stock_id === code)
    const matching = contracts.contracts.filter(c => c.call_id === call?.call_id)
    if (!call || !evidence || matching.length !== 1 || ![3, 4].includes(call.quadrant) || matching[0].overrides || call.issuance_qualifiers?.length) fail(`unsupported background contract ${code}`)
    return { ...call, market: evidence.market, contract_profile: matching[0].contract_profile }
  })
  if (view.snapshot.calls.some(c => CODES.includes(c.code))) fail('background leaked into public population')
  const population = { calls: calls.map(c => ({ code: c.code, name: c.name, market: c.market, scored: true })) }
  // Only the private, disposable collector input uses scoring_population; no
  // canonical scoring-population.json or public definition-lock is created.
  const lock = { episode: 'EP64', scoring_population: { codes: CODES,
    source_published_snapshot: { path: 'research-population.json', sha256: sha(json(population)) } },
    evaluation_window: { start: dateLabel(published.window.start).slice(0, 10), end: dateLabel(published.window.end).slice(0, 10) },
    price_window: { start_rule: 'previous_trading_session(evaluation_window.start)',
      start_expected: outcomeBaselineFromSelectionScan(scan, 62), end: dateLabel(published.window.end).slice(0, 10) } }
  const match = String(contracts.large_hit_rule ?? '').match(/>=\s*(\d+(?:\.\d+)?)\s*pp/)
  return { view, calls, population, lock, contracts, large_hit_pp: match ? Number(match[1]) : 10,
    source_refs: ['ep62/published-calls.json', 'ep62/forecast-contracts.json', 'ep62/biaotai-scan.json'].map(rel => ref(root, old(rel))) }
}
function workspace(c, task) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ep62-background-'))
  fs.mkdirSync(path.join(temp, 'ep64'))
  fs.writeFileSync(path.join(temp, 'research-population.json'), json(c.population))
  fs.writeFileSync(path.join(temp, 'ep64/definition-lock.json'), json(c.lock))
  return Promise.resolve().then(() => task(temp)).finally(() => fs.rmSync(temp, { recursive: true, force: true }))
}
export function backgroundRawHashes(outcome) {
  const hashes = new Set()
  const visit = value => {
    if (!value || typeof value !== 'object') return
    for (const [key, child] of Object.entries(value)) {
      if (['raw_sha256', 'twse_source_sha256', 'tpex_source_sha256'].includes(key)) {
        for (const hash of Array.isArray(child) ? child : [child]) {
          if (!/^[a-f0-9]{64}$/u.test(hash)) fail('invalid raw SHA')
          hashes.add(hash)
        }
      } else visit(child)
    }
  }
  visit(outcome); return [...hashes].sort()
}
async function verifyRaw(root, c, outcome) {
  await workspace(c, async temp => {
    fs.mkdirSync(path.join(temp, 'data/raw'), { recursive: true })
    for (const hash of backgroundRawHashes(outcome)) {
      const raw = readR066Bytes(root, `data/raw/${hash}.json`)
      if (sha(raw) !== hash) fail(`raw SHA drift ${hash}`)
      fs.writeFileSync(path.join(temp, `data/raw/${hash}.json`), raw)
    }
    validateRevealScanContract(outcome, c.lock, { podcastDir: temp })
  })
}
const collect = (_root, c) => workspace(c, temp => collectRevealScan({ podcastDir: temp, episodeArg: 'ep64' }))
export function scoreBackground(c, outcome) {
  validateRevealScanContract(outcome, c.lock)
  return c.calls.map(call => {
    const row = outcome.rows.find(r => r.id === call.code)
    if (!row || row.name !== call.name || row.market !== call.market || row.return_status !== 'ok' || row.return_basis !== 'total_return_adjusted') fail(`unresolved background outcome ${call.code}`)
    const profile = c.contracts.profile_snapshots[call.contract_profile]
    const verdict = call.quadrant === 3 ? scoreQ3(row, profile, c.large_hit_pp).verdict : evaluateQ4ReturnBand(profile, row.adj_pct)
    return { code: call.code, name: call.name, quadrant: call.quadrant, profile: call.contract_profile,
      background_only: true, scored: false, verdict, individual_total_return_adjusted_pct: row.adj_pct,
      excess_pp_vs_taiex_total_return: row.excess_pp_vs_taiex_total_return,
      observation_window: { start: dateLabel(c.lock.evaluation_window.start), end: dateLabel(c.lock.evaluation_window.end) },
      price_window: { start: dateLabel(c.lock.price_window.start_expected), end: dateLabel(c.lock.price_window.end) } }
  })
}
export async function settleEP62Background({ podcastDir = ROOT, now = new Date(), collector = collect, rawVerifier = verifyRaw } = {}) {
  const time = new Date(now)
  if (!Number.isFinite(time.getTime())) fail('invalid clock')
  const c = context(podcastDir), due = new Date(`${c.lock.evaluation_window.end}T13:30:00+08:00`)
  if (time < due) return { status: 'NOT_DUE', codes: CODES, due_after: `${dateLabel(c.lock.evaluation_window.end)} 13:30 Asia/Taipei`, entry_sha256: c.view.reselection.sha256 }
  const target = path.join(podcastDir, BACKGROUND_PATH)
  if (fs.existsSync(target)) {
    const raw = readR066Bytes(podcastDir, BACKGROUND_PATH).toString()
    if (!raw.endsWith('\n')) fail('truncated append-only background log')
    const rows = raw.trimEnd().split('\n').map(JSON.parse), record = rows[0]
    for (const row of rows) equal(row, record, 'conflicting background entries')
    const { sha256, ...body } = record
    if (sha256 !== sha(JSON.stringify(body)) || record.schema_version !== 'ep62-r066-background-settlement/v1'
      || record.entry_sha256 !== c.view.reselection.sha256 || record.promotion_sha256 !== c.view.promotion.sha256
      || record.source_episode !== 'ep62' || record.outcome_episode !== 'ep64'
      || record.purpose !== 'background_only_research; excluded from public verdicts, scoring population and cards' || record.status !== 'SETTLED' || !Number.isFinite(Date.parse(record.settled_at)) || new Date(record.settled_at) < due) fail('background record integrity')
    equal(record.source_refs, c.source_refs, 'background sources drift')
    equal(record.lock, c.lock, 'background window/population drift')
    await rawVerifier(podcastDir, c, record.outcome)
    equal(record.results, scoreBackground(c, record.outcome), 'background score drift')
    equal(record.raw_sha256, backgroundRawHashes(record.outcome), 'background raw manifest drift')
    return { status: 'VERIFIED', path: BACKGROUND_PATH, record }
  }
  const outcome = await collector(podcastDir, c)
  await rawVerifier(podcastDir, c, outcome)
  const results = scoreBackground(c, outcome)
  const fresh = context(podcastDir)
  equal(fresh.view.reselection.sha256, c.view.reselection.sha256, 'registration changed during collection')
  equal(fresh.source_refs, c.source_refs, 'sources changed during collection')
  const body = { schema_version: 'ep62-r066-background-settlement/v1', status: 'SETTLED', source_episode: 'ep62', outcome_episode: 'ep64',
    settled_at: time.toISOString(), entry_sha256: c.view.reselection.sha256, promotion_sha256: c.view.promotion.sha256,
    purpose: 'background_only_research; excluded from public verdicts, scoring population and cards',
    source_refs: c.source_refs, lock: c.lock, results, outcome, raw_sha256: backgroundRawHashes(outcome) }
  const record = { ...body, sha256: sha(JSON.stringify(body)) }
  fs.mkdirSync(path.dirname(target), { recursive: true })
  // wx refuses a competing first settlement; retries verify the append-only file.
  const fd = fs.openSync(target, 'wx', 0o600)
  try { fs.writeSync(fd, JSON.stringify(record) + '\n'); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  return { status: 'SETTLED', path: BACKGROUND_PATH, record }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.slice(2).join(' ') !== '--episode ep64') fail('usage: --episode ep64')
    console.log(JSON.stringify(await settleEP62Background(), null, 2))
  } catch (error) { console.error(error.message); process.exitCode = 2 }
}
