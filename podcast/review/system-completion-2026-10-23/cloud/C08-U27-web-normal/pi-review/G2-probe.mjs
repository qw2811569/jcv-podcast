// Independent bounded Pi probes. Owner LOCAL SYNTHETIC upstream fixture reused;
// all staging/brief/checker/producer exports are real, with NO checker injection.
// No network/model/active writes. Fixtures intentionally retained under /tmp.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { spawnSync, spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
const repo = process.cwd()
const load = file => import(pathToFileURL(path.join(repo, 'podcast/tools', file)))
const api = await load('lib/podcast-web-session.mjs')
const fixtures = await load('lib/podcast-web-session.test.mjs')
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
if (process.argv[2] === '--child') {
  const ctx = JSON.parse(fs.readFileSync(process.argv[3]))
  const result = api.stageWebNormalRaw3({ ...ctx.args, raw3: ctx.raw,
    now: new Date(ctx.args.now), faults: point => {
      if (ctx.kill && point === 'reserved') process.kill(process.pid, 'SIGKILL')
      if (ctx.barrier && point === 'before-reserve') {
        fs.writeFileSync(ctx.ready, '')
        const start = Date.now()
        while (!fs.existsSync(ctx.barrier)) {
          if (Date.now() - start > 15000) throw Error('BARRIER_TIMEOUT')
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5)
        }
      }
    } })
  console.log(JSON.stringify(result)); process.exit(0)
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'c08-pi-G2-'))
const t = { after: () => {} } // retain fixtures for root; do not copy large data into ticket
const f = fixtures.genuineEpisode(t, 'wed')
const now = f.now
const rootHash = () => {
  const rows = []
  const walk = dir => { for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name), st = fs.lstatSync(p)
    if (st.isDirectory()) walk(p)
    else rows.push([path.relative(f.root, p), st.isSymbolicLink() ? fs.readlinkSync(p) : sha(fs.readFileSync(p))])
  } }
  walk(f.root); return sha(JSON.stringify(rows))
}
const initial = rootHash()
const out = name => { const p = path.join(tmp, name); fs.mkdirSync(p); return p }
const common = outputRoot => ({ enabled: true, podcastDir: f.root, outputRoot, now })
const packet = outputRoot => api.exportWebNormalPacket(common(outputRoot))
const submit = (outputRoot, id, raw, more = {}) => api.stageWebNormalRaw3({ ...common(outputRoot), packetId: id, raw3: raw, ...more })
const lineage = outputRoot => api.readNormalLineage({ stagingRoot: outputRoot, episode: f.ep, airDate: f.entry.air_date, slotType: f.slot })
const raw = suffix => fixtures.authorRaw3(f, { scriptSuffix: suffix ?? '' })
const record = (name, value) => console.log(`${name} ${JSON.stringify(value)}`)
let failed = 0
async function group(n, name, fn) {
  try { await fn(); record(`G2_${n}_PASS`, { name }) }
  catch (e) { failed++; console.error(`G2_${n}_FAIL ${name}\n${e.stack}`) }
}
record('PROVENANCE', { tmp, fixtureRoot: f.root, fixture: 'owner genuineEpisode Wed EP58 synthetic raw outputs; real producer freeze/brief/checker, no injected checkers', node: process.version })
await group(1, 'stable subject cannot buy r0 in a second root', () => {
  const a = out('budget-a'), b = out('budget-b'), pa = packet(a), pb = packet(b)
  const a0 = submit(a, pa.packet_id, raw(), { requestId: 'pi-a0' })
  const a1 = submit(a, pa.packet_id, raw('\n唯一 r1。'), { parentDigest: a0.raw3_digest, requestId: 'pi-a1' })
  const b0 = submit(b, pb.packet_id, raw('\n不同內容新 ID 新 root。'), { requestId: 'pi-new-session-root' })
  const args = { episode: f.ep, airDate: f.entry.air_date, slotType: f.slot }
  record('COUNTEREXAMPLE_ROOTS', { a0, a1, b0, a: lineage(a), b: lineage(b), planBoth: api.planCanonicalCutover({ stagingRoots: [a, b], ...args }), planOmittingA: api.planCanonicalCutover({ stagingRoots: [b], ...args }) })
  assert.equal(a1.revision, 1)
  assert.notEqual(b0.status, 'CANDIDATE_STAGED_FOR_REVIEW', 'must prevent the second counter before reservation, not discover it later')
})
await group(2, 'retry requires exact parent; valid retry/CAS/cap remain', () => {
  const o = out('parent'), p = packet(o), r0 = submit(o, p.packet_id, raw())
  const changed = raw('\n修訂一次。')
  const wrongNew = submit(o, p.packet_id, changed, { parentDigest: '0'.repeat(64) })
  const r1 = submit(o, p.packet_id, changed, { parentDigest: r0.raw3_digest })
  const retry = submit(o, p.packet_id, changed, { parentDigest: r0.raw3_digest, requestId: 'new-id' })
  const wrongRetry = submit(o, p.packet_id, changed, { parentDigest: '0'.repeat(64), requestId: 'wrong-parent' })
  const r2 = submit(o, p.packet_id, raw('\n第三次。'), { parentDigest: r1.raw3_digest })
  record('PARENT_READBACK', { wrongNew, r1, retry, wrongRetry, r2, reservations: lineage(o).reservations })
  assert.equal(wrongNew.status, 'REJECTED_STALE_PARENT'); assert.equal(retry.status, 'NOOP_SAME_INTENT'); assert.equal(r2.status, 'REJECTED_REVISION_CAP')
  assert.notEqual(wrongRetry.status, 'NOOP_SAME_INTENT', 'same bytes must not bypass incorrect parent CAS')
})
await group(3, 'foreign receipt/derived/subject mutations must fail closed', () => {
  const cases = []
  for (const kind of ['envelope', 'receipt', 'subject']) {
    const o = out(`drift-${kind}`), p = packet(o), r0 = submit(o, p.packet_id, raw())
    const dir = path.join(o, f.ep, 'normal-lineage', r0.subject_id)
    const file = kind === 'envelope' ? path.join(dir, 'revisions/r0/derived/envelope.json') : kind === 'receipt' ? path.join(dir, 'revisions/r0/receipt.json') : path.join(dir, 'subject.json')
    let v = JSON.parse(fs.readFileSync(file)); if (kind === 'receipt') v.reservation_sha256 = '0'.repeat(64)
    else if (kind === 'subject') v.cap.max_revision = 99
    else v.files['broadcast-script.md'] = 'FOREIGN MUTATION'
    fs.writeFileSync(file, JSON.stringify(v)); const before = sha(fs.readFileSync(file))
    const retry = submit(o, p.packet_id, raw(), { requestId: `drift-${kind}` })
    cases.push({ kind, retry, preserved: before === sha(fs.readFileSync(file)), lineage: lineage(o) })
  }
  record('FOREIGN_DRIFT', cases)
  assert.ok(cases.every(c => c.preserved))
  assert.ok(cases.every(c => c.retry.status !== 'NOOP_SAME_INTENT'), 'tampered receipt or derived bytes cannot retain a success receipt')
})
await group(4, 'packet/source/raw/self-review integrity positives and negatives', () => {
  const o = out('integrity'), p = packet(o), original = raw()
  const missingAnswer = raw(); missingAnswer['candidate-review.md'] = missingAnswer['candidate-review.md'].replace('"answer": "promise 主筆短答",', '')
  const badReview = submit(o, p.packet_id, missingAnswer)
  const m = JSON.parse(fs.readFileSync(p.manifest_path)), item = m.files[0], copy = path.join(path.dirname(p.manifest_path), item.packet_path)
  const bytes = fs.readFileSync(copy); fs.appendFileSync(copy, 'drift')
  const badPacket = submit(o, p.packet_id, original); fs.writeFileSync(copy, bytes)
  const ok = submit(o, p.packet_id, original)
  const rawFile = path.join(o, f.ep, 'normal-lineage', ok.subject_id, 'revisions/r0/raw/broadcast-script.md')
  fs.appendFileSync(rawFile, 'foreign'); const badRaw = submit(o, p.packet_id, original)
  record('INTEGRITY', { badReview, badPacket, ok, badRaw, packetFiles: m.files.length })
  assert.equal(badReview.status, 'REJECTED_PREFLIGHT'); assert.equal(badPacket.status, 'PACKET_READBACK_MISMATCH'); assert.equal(ok.status, 'CANDIDATE_STAGED_FOR_REVIEW'); assert.equal(badRaw.status, 'RAW3_READBACK_MISMATCH')
})
await group(5, 'guard/recorded/dangling transactions and D1-D3/comparison protection', () => {
  const o = out('protection'), rows = []
  const base = path.join(f.root, f.ep, 'cowork')
  for (const [name, kind] of [['.session-lock', 'dir'], ['recording-completed.json', 'file'], ['inbox-transaction.json', 'link'], ['author-transaction.json', 'link']]) {
    const file = path.join(base, name)
    if (kind === 'dir') fs.mkdirSync(file)
    else if (kind === 'link') fs.symlinkSync('/nonexistent-c08-pi', file)
    else fs.writeFileSync(file, '{}')
    const result = packet(o); rows.push({ name, result })
    fs.rmSync(file, { recursive: true })
  }
  const dependencies = api.classifyNativeEvidence(['artifact_demo', 'github_sync', 'cli_fixture'])
  const comparison = api.exportWebNormalPacket({ ...common(o), mode: 'comparison' })
  record('PROTECTIONS', { rows, dependencies, comparison })
  assert.ok(rows.every(x => x.result.status !== 'PACKET_STAGED'))
  assert.equal(dependencies.D1, 'WAITING_PRIVATE_DRIVE_IDENTITY'); assert.equal(dependencies.D2, 'WAITING_WEB_SOURCE_READ'); assert.equal(dependencies.D3, 'WAITING_RAW3_TRANSPORT')
  assert.equal(comparison.status, 'GAP_COMPARISON_UNSUPPORTED'); assert.deepEqual(fs.readdirSync(o), [])
})
await group(6, 'actual OS kill after durable reservation; precise recovery and partial preservation', () => {
  const o = out('kill'), p = packet(o), ctxFile = path.join(tmp, 'kill.json')
  fs.writeFileSync(ctxFile, JSON.stringify({ args: { ...common(o), packetId: p.packet_id, now: now.toISOString(), requestId: 'pi-kill' }, raw: raw(), kill: true }))
  const killed = spawnSync(process.execPath, [import.meta.filename, '--child', ctxFile], { cwd: repo, encoding: 'utf8' })
  record('KILL_CHILD', { argv: [process.execPath, import.meta.filename, '--child', ctxFile], status: killed.status, signal: killed.signal, stdout: killed.stdout, stderr: killed.stderr, beforeResume: lineage(o) })
  assert.equal(killed.signal, 'SIGKILL')
  const denied = submit(o, p.packet_id, raw('\n不能重買。'))
  const resumed = submit(o, p.packet_id, raw(), { requestId: 'pi-reconnect' })
  record('KILL_RESUME', { denied, resumed, after: lineage(o) })
  assert.equal(denied.status, 'RESERVATION_INCOMPLETE_RESUME_REQUIRED'); assert.equal(resumed.resumed, true); assert.equal(lineage(o).reservations.length, 1)
  const reservation = path.join(o, f.ep, 'normal-lineage', resumed.subject_id, 'reservations/r0.json')
  fs.writeFileSync(reservation, '{'); const partial = submit(o, p.packet_id, raw())
  record('PARTIAL', { partial, bytes: fs.readFileSync(reservation).toString() })
  assert.equal(partial.status, 'LINEAGE_UNREADABLE_PRESERVED')
})
await group(7, 'two real processes same-root reservation race', async () => {
  const o = out('race'), p = packet(o), barrier = path.join(tmp, 'release'), ready = []
  const children = [0, 1].map(i => {
    const ctxFile = path.join(tmp, `race-${i}.json`), marker = path.join(tmp, `ready-${i}`); ready.push(marker)
    fs.writeFileSync(ctxFile, JSON.stringify({ args: { ...common(o), packetId: p.packet_id, now: now.toISOString(), requestId: `pi-race-${i}` }, raw: raw(`\n競收 ${i}。`), barrier, ready: marker }))
    const child = spawn(process.execPath, [import.meta.filename, '--child', ctxFile], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = '', stderr = ''; child.stdout.on('data', x => { stdout += x }); child.stderr.on('data', x => { stderr += x })
    return new Promise(resolve => child.on('close', (code, signal) => resolve({ argv: [process.execPath, import.meta.filename, '--child', ctxFile], code, signal, stdout, stderr })))
  })
  const start = Date.now()
  while (!ready.every(p => fs.existsSync(p)) && Date.now() - start < 15000) await new Promise(r => setTimeout(r, 10))
  fs.writeFileSync(barrier, '')
  const results = await Promise.all(children)
  record('RACE_CHILDREN', { results, lineage: lineage(o) })
  assert.ok(results.every(x => x.code === 0)); const statuses = results.map(x => JSON.parse(x.stdout).status).sort()
  assert.deepEqual(statuses, ['CANDIDATE_STAGED_FOR_REVIEW', 'RACE_LOST_PRESERVED']); assert.equal(lineage(o).reservations.length, 1)
})
await group(8, 'real Friday producer/checker without stub: identify fixture gap, no native claim', async () => {
  const fri = fixtures.genuineEpisode(t, 'fri', { stopAt: 'raw' })
  const selection = await load('selection-validation.mjs')
  const { inspectFridayEventDocuments } = await load('check-friday-events.mjs')
  const { loadEpisodeContract } = await load('lib/episode-contract.mjs')
  const contract = loadEpisodeContract({ podcastDir: fri.root, episodeArg: fri.ep })
  const pair = Object.fromEntries(['review', 'forward'].map((key, i) => [key, JSON.parse(fs.readFileSync(path.join(fri.root, fri.ep, ['event-review-verdicts.json', 'event-forward-register.json'][i])))]))
  const issues = inspectFridayEventDocuments({ ...pair, contract, podcastDir: fri.root, draft: null })
  let report
  try { report = { status: 'PRODUCED', value: selection.buildSelectionValidationReport({ podcastDir: fri.root, episodeArg: fri.ep, now: fri.now }) } }
  catch (e) { report = { status: 'SOURCE_GAP_LOCAL_FIXTURE_NOT_NATIVE', error: e.message } }
  record('FRIDAY_REAL_CONTRACT', { root: fri.root, eventIssues: issues, selectionProducer: report })
  assert.ok(issues.length > 0, 'owner event fixture cannot be counted as semantic Friday acceptance')
})
record('SOURCE_PRESERVATION', { before: initial, after: rootHash(), unchanged: initial === rootHash() })
record('SUMMARY', { groups: 8, failed, tmp, fixtureRoot: f.root })
process.exitCode = failed ? 1 : 0
