import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'

const rootSource = '/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-prior-debt-r1-review-20261023'
const tools = path.join(rootSource, 'podcast/tools')
const load = relative => import(pathToFileURL(path.join(tools, relative)))
const { preparePriorDebt, renderPriorDebt, readBoundPriorDebt } = await load('prepare-prior-debt.mjs')
const { authorContext } = await load('lib/podcast-author-context.mjs')
const { inspectFridayFixedUnits } = await load('lib/friday-fixed-units.mjs')
const { buildCoworkHandoffPlan, executeCoworkHandoffPlan } = await load('run-cowork-handoff.mjs')
const sha = value => crypto.createHash('sha256').update(value).digest('hex')
const out = import.meta.dirname
const base = 'review/ep66-recording-2026-10-23'
const source = path.join(rootSource, 'podcast')
const originalManifest = JSON.parse(fs.readFileSync(path.join(source, base, 'packet/source-manifest.json')))
const originPaths = ['published-calls.json', 'frozen-calls.json', 'forecast-contracts.json', 'research-mainline-shadow-issuance.json'].map(n => `ep64/${n}`)
const manifest = { ...originalManifest, files: originalManifest.files.filter(r => originPaths.includes(r.path)) }
assert.equal(manifest.files.length, 4)
const files = Object.fromEntries(manifest.files.map(row => [row.packet_path.replace(/^podcast\//u, ''), fs.readFileSync(path.join(source, row.packet_path.replace(/^podcast\//u, '')), 'utf8')]))
files[`${base}/packet/source-manifest.json`] = JSON.stringify(manifest, null, 2) + '\n'
files['episode-registry.json'] = JSON.stringify({ active_episode: 'ep66', episodes: {
  ep64: { episode: 64, air_date: '2026-10-16', slot_type: 'fri', status: 'published' },
  ep65: { episode: 65, air_date: '2026-10-21', slot_type: 'wed', status: 'published' },
  ep66: { episode: 66, air_date: '2026-10-23', slot_type: 'fri', status: 'in_production' },
} })
files[`${base}/prior-debt.md`] = 'manual owner text: DO NOT CHANGE\n'
fs.writeFileSync(path.join(out, 'fixture-seed.json'), JSON.stringify(files, null, 2) + '\n')
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'c06-pi-bounded-'))
const results = []
const write = (root, rel, content) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), typeof content === 'string' ? content : JSON.stringify(content)) }
const fixture = label => { const root = path.join(workspace, 'current'); fs.rmSync(root, { recursive: true, force: true }); for (const [rel, text] of Object.entries(files)) write(root, rel, text); return root }
const make = root => preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'research', write: true })
const canonical = (root, empty = false) => {
  for (const rel of originPaths) {
    const row = manifest.files.find(r => r.path === rel)
    const text = files[row.packet_path.replace(/^podcast\//u, '')]
    const value = JSON.parse(text)
    const changePopulation = empty && !rel.endsWith('research-mainline-shadow-issuance.json')
    if (changePopulation) { if (value.calls) value.calls = []; if (value.contracts) value.contracts = [] }
    write(root, rel, changePopulation ? value : text)
  }
}
const contract = { slotType: 'fri', episode: 66, episodeArg: 'ep66', registry: { air_date: '2026-10-23' }, type: { segment_roles: [
  { n: 1, heading_lint_any_of: ['大盤週報'] }, { n: 2, heading_lint_any_of: ['開獎'] }, { n: 3, heading_lint_any_of: ['持倉'] },
] } }
const script = names => `## 大盤週報\n下週法說週一，營收週二，除權息沒有，美國 CPI 週三。\n## 開獎\n${names.join('、')}逐筆回顧。誰先表態，目前沒有股票入榜。\n## 持倉\n沒有動作。`
const stockNames = ['台表科', '勤誠', '弘塑', '達發', '至上']
function bind(root, made, value = made.value) {
  const text = renderPriorDebt(value)
  write(root, made.path, text)
  const input = { role: 'previous_review_context_generated', path: made.path, bytes: Buffer.byteLength(text), sha256: sha(text) }
  write(root, 'ep66/cowork/brief.writing.json', { episode: 'ep66', phase: 'writing', required_inputs: [input, ...value.source_receipts] })
  write(root, 'ep64/event-forward-register.json', { events: [] })
  write(root, 'ep66/biaotai-scan.json', { episode_contract: { episode: 'ep66' }, market_calendar: { selection_slot_date: '2026-10-23' }, main_ranking: [], expressed_ranking: [], flow_out_ranking: [], divergence_ranking: [] })
  return input
}
function probe(id, requirement, fn) {
  try { const detail = fn(fixture(id)); results.push({ id, requirement, pass: true, detail }); console.log(`PASS ${id} ${JSON.stringify(detail)}`) }
  catch (error) { results.push({ id, requirement, pass: false, error: error.stack }); console.error(`FAIL ${id} ${error.stack}`) }
}
probe('positive', 'five calls + separate CASH, missing optional proof, idempotence/manual preservation, true consumers', root => {
  const first = make(root); const target = path.join(root, first.path); const mtime = fs.statSync(target).mtimeMs
  assert.deepEqual(first.value.calls.map(c => c.name), stockNames); assert.ok(first.value.cash)
  assert.equal(make(root).status, 'UNCHANGED'); assert.equal(fs.statSync(target).mtimeMs, mtime)
  assert.equal(preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'writing' }).status, 'UNCHANGED')
  assert.equal(fs.readFileSync(path.join(root, base, 'prior-debt.md'), 'utf8'), files[`${base}/prior-debt.md`])
  bind(root, first)
  assert.equal(authorContext(root, 'ep66', 'writing').prior_review_index.calls.length, 5)
  const full = inspectFridayFixedUnits({ script: script(stockNames), contract, podcastDir: root }); assert.deepEqual(full.issues, [])
  for (const name of stockNames) assert.ok(inspectFridayFixedUnits({ script: script(stockNames.filter(n => n !== name)), contract, podcastDir: root }).issues.some(i => i.includes('漏開獎') && i.includes(name)))
  return { calls: 5, cash: first.value.cash, full, eachOmissionDetected: true }
})
probe('canonical-empty', 'canonical empty must retain five reviewed packet obligations', root => {
  canonical(root, true); const made = make(root)
  console.log(`OBSERVE canonical-empty ${JSON.stringify(made.value)}`)
  assert.equal(made.value.calls.length, 5)
})
probe('canonical-disclosure', 'canonical disclosure-only cannot erase contextual packet responsibilities', root => {
  canonical(root, true)
  const pubPath = 'ep64/published-calls.json'; const pub = JSON.parse(fs.readFileSync(path.join(root, pubPath))); pub.calls = [{ call_id: 'EP64-DISCLOSURE', name: '風險揭露', scored: false }]; write(root, pubPath, pub)
  const made = make(root); assert.equal(made.value.calls.length, 5)
})
probe('deleted-call', 'bound author + fixed-unit reader must reject one deleted call even when document receipt is fresh', root => {
  const made = make(root); const value = structuredClone(made.value); value.calls.pop(); bind(root, made, value)
  try {
  const context = authorContext(root, 'ep66', 'writing')
  const fixed = inspectFridayFixedUnits({ script: script(stockNames.slice(0, 4)), contract, podcastDir: root })
  console.log(`OBSERVE deleted-call ${JSON.stringify({ projectedNames: context.prior_review_index.calls.map(c => c.name), fixed })}`)
  assert.ok(fixed.issues.some(i => i.includes('至上')) || fixed.inputIssues.length > 0, 'missing original EP64-8112 must not pass with zero issues')
  } catch (error) {
    if (!/PRIOR_DEBT_BLOCKED generated projection semantic drift/u.test(error.message)) throw error
    console.log(`EARLY_REJECTION deleted-call ${error.message}`)
  }
})
probe('duplicate-call', 'duplicate ID is rejected', root => {
  const made = make(root); const value = structuredClone(made.value); value.calls[1].call_id = value.calls[0].call_id; bind(root, made, value)
  assert.throws(() => authorContext(root, 'ep66', 'writing'), /population invalid/u)
})
probe('parent-wednesday', 'generated parent metadata must match resolver; author context must not accept Wednesday parent', root => {
  const made = make(root); const value = structuredClone(made.value); value.parent_friday = 'ep65'; bind(root, made, value)
  assert.throws(() => authorContext(root, 'ep66', 'writing'), /parent|identity|Friday/u)
})
probe('semantic-drift', 'original direction/profile/name and window must recompute from source bytes', root => {
  const made = make(root); const value = structuredClone(made.value); value.calls[0].name = '捏造新名稱'; value.calls[0].direction = 'buy'; value.calls[0].window = { start: '2099-01-01', end: '2099-01-07' }; bind(root, made, value)
  assert.throws(() => authorContext(root, 'ep66', 'writing'), /projection|identity|drift|window/u)
})
probe('missing-receipts', 'generated source receipts cannot be omitted', root => {
  const made = make(root); const value = structuredClone(made.value); value.source_receipts = []; bind(root, made, value)
  assert.throws(() => authorContext(root, 'ep66', 'writing'), /source|receipt|projection/u)
})
probe('raw-drift', 'bound raw SHA drift is rejected', root => {
  const made = make(root); bind(root, made); fs.appendFileSync(path.join(root, base, 'packet/sources/formal-native/ep64/published-calls.json'), ' ')
  assert.throws(() => authorContext(root, 'ep66', 'writing'), /drift/u)
})
probe('manifest-drift', 'manifest SHA drift is rejected', root => {
  const made = make(root); bind(root, made); fs.appendFileSync(path.join(root, base, 'packet/source-manifest.json'), ' ')
  assert.throws(() => authorContext(root, 'ep66', 'writing'), /drift/u)
})
probe('missing-source', 'missing selected raw is rejected', root => {
  const made = make(root); bind(root, made); fs.unlinkSync(path.join(root, base, 'packet/sources/formal-native/ep64/frozen-calls.json'))
  assert.throws(() => authorContext(root, 'ep66', 'writing'), /missing/u)
})
probe('source-symlink', 'source symlink is rejected', root => {
  const target = path.join(root, base, 'packet/sources/formal-native/ep64/frozen-calls.json'); const text = fs.readFileSync(target); write(root, 'copy.json', text.toString()); fs.unlinkSync(target); fs.symlinkSync(path.join(root, 'copy.json'), target)
  assert.throws(() => make(root), /symlink/u)
})
probe('late-canonical', 'writing only revalidates frozen research source, not newly arrived canonical', root => {
  const made = make(root); bind(root, made); const before = sha(fs.readFileSync(path.join(root, made.path))); canonical(root)
  const written = preparePriorDebt({ podcastDir: root, episodeArg: 'ep66', phase: 'writing' })
  assert.equal(written.status, 'UNCHANGED'); assert.equal(sha(fs.readFileSync(path.join(root, made.path))), before)
})
probe('historical-opt-in', 'no new hard gate for historical legal EP66 brief without explicit new reference', root => {
  const registry = JSON.parse(files['episode-registry.json'])
  const plan = buildCoworkHandoffPlan({ registry, episodeArg: 'ep66', phase: 'writing', mode: 'prepare' })
  console.log(`OBSERVE historical-opt-in ${JSON.stringify(plan)}`)
  assert.ok(!plan.steps.some(s => s.tool === 'prepare-prior-debt.mjs'), 'no explicit production ref was supplied')
})
const summary = { node: process.version, argv: process.argv, workspace, fixture_sha256: sha(fs.readFileSync(path.join(out, 'fixture-seed.json'))), results, pass: results.filter(r => r.pass).length, fail: results.filter(r => !r.pass).length, limitations: 'Consumer-shaped direct producer/author/fixed-unit probes; not full handoff/builder/checker/staged/recording/delivery acceptance. No helper injection, model, network, or source edits.' }
fs.writeFileSync(path.join(out, 'probe-results.json'), JSON.stringify(summary, null, 2) + '\n')
console.log(`SUMMARY ${summary.pass} pass ${summary.fail} fail workspace=${workspace}`)
fs.rmSync(path.join(workspace, 'current'), { recursive: true, force: true })
process.exitCode = summary.fail ? 1 : 0
