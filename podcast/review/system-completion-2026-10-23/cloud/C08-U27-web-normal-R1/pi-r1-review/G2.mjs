// Bounded same-point R1 independent operations. Owner LOCAL SYNTHETIC fixture
// builders reused, no checker/runner injection. All fixtures retained in /tmp.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
const repo = process.cwd(), load = f => import(pathToFileURL(path.join(repo, 'podcast/tools', f)))
const api = await load('lib/podcast-web-session.mjs'), fixture = await load('lib/podcast-web-session.test.mjs')
const producer = await load('build-cowork-brief.mjs')
const hash = b => crypto.createHash('sha256').update(b).digest('hex')
const json = v => `${JSON.stringify(v, null, 2)}\n`
const print = (key, value) => console.log(`${key} ${JSON.stringify(value)}`)
const brief = f => producer.writeCoworkBrief({ podcastDir: f.root, brief: producer.buildCoworkBrief({ podcastDir: f.root, episodeArg: f.ep, phase: 'writing' }) })
const common = (f, o) => ({ enabled: true, podcastDir: f.root, outputRoot: o, now: f.now })
const pack = (f, o) => api.exportWebNormalPacket(common(f, o))
const send = (f, o, id, raw, more = {}) => api.stageWebNormalRaw3({ ...common(f, o), packetId: id, raw3: raw, ...more })
const content = (f, suffix = '') => fixture.authorRaw3(f, { scriptSuffix: suffix })
const args = f => ({ podcastDir: f.root, episode: f.ep, airDate: f.entry.air_date, slotType: f.slot })
const caught = fn => { try { const v = fn(); return v.status } catch (e) { return e.code ?? e.name } }
function tree(dir) {
  const rows = []
  const walk = p => { for (const n of fs.readdirSync(p).sort()) {
    const full = path.join(p, n), st = fs.lstatSync(full)
    if (st.isDirectory()) walk(full)
    else rows.push([path.relative(dir, full), st.isSymbolicLink() ? fs.readlinkSync(full) : hash(fs.readFileSync(full))])
  } }
  walk(dir); return hash(JSON.stringify(rows))
}
if (process.argv[2] === '--child') {
  const c = JSON.parse(fs.readFileSync(process.argv[3]))
  const result = api.stageWebNormalRaw3({ ...c.options, now: new Date(c.options.now), faults: point => {
    if (c.kill && point === 'reserved') process.kill(process.pid, 'SIGKILL')
    if (c.ready && point === 'before-reserve') {
      fs.writeFileSync(c.ready, '')
      const start = Date.now()
      while (!fs.existsSync(c.go)) {
        if (Date.now() - start > 20000) throw Error('RACE_BARRIER_TIMEOUT')
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5)
      }
    }
  } })
  print('CHILD', { status: result.status, revision: result.revision ?? null }); process.exit(0)
}
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'c08-r1-pi-')), t = { after: () => {} }
let seq = 0, failed = 0
const dir = () => { const p = path.join(scratch, `d${seq++}`); fs.mkdirSync(p); return p }
const wed = () => fixture.genuineEpisode(t, 'wed')
function bind(f, authority = dir()) {
  // Independent fixture provision, not an authentication proof or API mock.
  const fields = { schema: 'podcast-web-normal-authority-binding/v1', podcast_root: f.root,
    authority_root: authority, approved_by: 'PI_LOCAL_SYNTHETIC_OWNER', approved_at: '2026-09-01T00:00:00Z' }
  const id = hash(JSON.stringify(fields))
  fs.writeFileSync(path.join(authority, 'authority.json'), json({ schema: 'podcast-web-normal-authority/v1', binding_id: id, podcast_root: f.root, authority_root: authority }))
  fs.writeFileSync(path.join(f.root, 'web-normal-authority-binding.json'), json({ schema: fields.schema, binding_id: id,
    podcast_root: f.root, authority_root: authority, approved_by: fields.approved_by, approved_at: fields.approved_at,
    scope: 'LOCAL SYNTHETIC independent review', canonical_consumer_enabled: false }))
  return authority
}
const ledger = (a, f) => path.join(a, f.ep, 'normal-lineage', api.normalSubject({ episode: f.ep, airDate: f.entry.air_date, slotType: f.slot }).id)
const count = (a, f) => fs.readdirSync(path.join(ledger(a, f), 'reservations')).length
async function group(id, fn) {
  try { await fn(); print('PASS', { id }) }
  catch (e) { failed++; console.error(`FAIL ${id}: ${e.message}`) }
}
print('CONTEXT', { scratch, node: process.version, fixture: 'owner synthetic builders reused; independent operations; real default exports/checkers/processes', thread_from_root: '1c9c0a84-2952-4d86-b36f-7f26fe2c2200' })
await group('B1', () => {
  const f = wed(), a = dir(), b = dir()
  const missing = pack(f, a); assert.equal(missing.status, 'WAITING_WEB_NORMAL_AUTHORITY_BINDING'); assert.equal(fs.readdirSync(a).length, 0)
  const authority = bind(f), pa = pack(f, a), pb = pack(f, b)
  const r0 = send(f, a, pa.packet_id, content(f)), r1 = send(f, a, pa.packet_id, content(f, '\n唯一修訂。'), { parentDigest: r0.raw3_digest })
  const denied = send(f, b, pb.packet_id, content(f, '\n新 session 新 ID 新內容。'), { requestId: 'new-session-new-id' })
  const omission = api.planCanonicalCutover({ ...args(f), stagingRoots: [] })
  assert.equal(r1.revision, 1); assert.equal(denied.status, 'REJECTED_REVISION_CAP'); assert.equal(omission.shared_cap.remaining_revisions, 0)
  // Genuine re-prepared source/packet version, not merely a stale invalid packet.
  fs.appendFileSync(path.join(f.root, f.ep, 'cowork/staged/research-pack.md'), '\n版本二研究。\n'); brief(f)
  const newer = pack(f, b), versionTry = send(f, b, newer.packet_id, content(f, '\n新 packet 新內容。'))
  assert.equal(newer.status, 'PACKET_STAGED'); assert.notEqual(newer.packet_id, pa.packet_id); assert.equal(versionTry.status, 'REJECTED_REVISION_CAP')
  const oldHash = tree(authority), newAuthority = bind(f)
  // Same podcast physical root, episode, date and subject. Only self-claimed
  // authority binding/anchor replaced; no old reservation or source rewritten.
  const p2 = pack(f, b), r2 = send(f, b, p2.packet_id, content(f, '\n任意另一 authority。'), { requestId: 'rebind-budget' })
  print('B1_READBACK', { root: f.root, authority, newAuthority, missing: missing.status, clean: [r0.status, r1.status, denied.status, versionTry.status],
    planBefore: omission.shared_cap, oldReservations: count(authority, f), oldLedgerPreserved: tree(authority) === oldHash,
    rebind: r2.status, newRevision: r2.revision, newReservations: count(newAuthority, f), planAfter: api.planCanonicalCutover({ ...args(f), stagingRoots: [] }).shared_cap })
  assert.notEqual(r2.status, 'CANDIDATE_STAGED_FOR_REVIEW', 'self-claimed replacement binding must not reopen same subject r0')
})
await group('B2', () => {
  const f = wed(), authority = bind(f), o = dir(), id = pack(f, o).packet_id, r0raw = content(f), r1raw = content(f, '\n修訂。')
  const r0 = send(f, o, id, r0raw), before0 = tree(authority)
  const wrong0 = send(f, o, id, r0raw, { parentDigest: r0.raw3_digest }); assert.equal(tree(authority), before0)
  const retry0 = send(f, o, id, r0raw, { requestId: 'r0-other-id' }), r1 = send(f, o, id, r1raw, { parentDigest: r0.raw3_digest })
  const before1 = tree(authority), wrong1 = [null, '0'.repeat(64), r1.raw3_digest].map(parentDigest => send(f, o, id, r1raw, { parentDigest }).status)
  assert.equal(tree(authority), before1)
  const retry1 = send(f, o, id, r1raw, { parentDigest: r0.raw3_digest, requestId: 'r1-other-id' })
  print('B2_READBACK', { wrong0: wrong0.status, wrong1, retry0: retry0.status, retry1: retry1.status, reservations: count(authority, f) })
  assert.equal(wrong0.status, 'REJECTED_WRONG_PARENT'); assert.deepEqual(wrong1, ['REJECTED_WRONG_PARENT', 'REJECTED_STALE_PARENT', 'REJECTED_STALE_PARENT']); assert.equal(retry0.status, 'NOOP_SAME_INTENT'); assert.equal(retry1.status, 'NOOP_SAME_INTENT')
})
await group('B3', () => {
  const rows = []
  for (const kind of ['envelope-script', 'merged', 'reservation-sha', 'subject-cap', 'subject-schema', 'receipt-parent', 'receipt-packet', 'missing-derived', 'merged-rehash', 'selfreview-rehash']) {
    const f = wed(), authority = bind(f), o = dir(), id = pack(f, o).packet_id, original = content(f), r0 = send(f, o, id, original)
    assert.equal(r0.status, 'CANDIDATE_STAGED_FOR_REVIEW')
    const base = ledger(authority, f), rev = path.join(base, 'revisions/r0'), recFile = path.join(rev, 'receipt.json')
    const subjectFile = path.join(base, 'subject.json'), envFile = path.join(rev, 'derived/envelope.json'), mergedFile = path.join(rev, 'derived/review.merged.md')
    const alter = (file, change) => { const v = JSON.parse(fs.readFileSync(file)); change(v); fs.writeFileSync(file, json(v)) }
    if (kind === 'envelope-script') alter(envFile, v => { v.files['broadcast-script.md'] = 'FOREIGN' })
    if (kind === 'merged' || kind === 'merged-rehash') fs.appendFileSync(mergedFile, '\nFOREIGN REVIEW NOT FROM RAW3\n')
    if (kind === 'reservation-sha') alter(recFile, v => { v.reservation_sha256 = '0'.repeat(64) })
    if (kind === 'subject-cap') alter(subjectFile, v => { v.cap.max_revision = 99 })
    if (kind === 'subject-schema') alter(subjectFile, v => { v.schema = 'FORGED' })
    if (kind === 'receipt-parent') alter(recFile, v => { v.parent_digest = '0'.repeat(64) })
    if (kind === 'receipt-packet') alter(recFile, v => { v.packet_id = '0'.repeat(64) })
    if (kind === 'missing-derived') fs.unlinkSync(mergedFile)
    if (kind === 'merged-rehash') alter(recFile, v => { v.merged_review_sha256 = hash(fs.readFileSync(mergedFile)) })
    if (kind === 'selfreview-rehash') {
      alter(envFile, v => { v.self_review.answers.promise.answer = 'FOREIGN AUTHOR ANSWER NEVER IN RAW3' })
      alter(recFile, v => { v.envelope_sha256 = hash(fs.readFileSync(envFile)) })
    }
    const before = tree(authority), retry = send(f, o, id, original).status, read = caught(() => api.readNormalLineage(args(f))), plan = api.planCanonicalCutover(args(f)).status
    const r1 = send(f, o, id, content(f, '\n新修訂。'), { parentDigest: r0.raw3_digest }).status
    const unchanged = before === tree(authority)
    rows.push({ kind, retry, r1, read, plan, unchanged, rawReviewUnchanged: hash(fs.readFileSync(path.join(rev, 'raw/candidate-review.md'))) === hash(original['candidate-review.md']) })
  }
  print('B3_READBACK', rows)
  assert.ok(rows.every(v => !['NOOP_SAME_INTENT', 'CANDIDATE_STAGED_FOR_REVIEW', 'LINEAGE_READ', 'WAITING_CANONICAL_LINEAGE_BINDING'].some(ok => [v.retry, v.r1, v.read, v.plan].includes(ok)) && v.unchanged), 'completed foreign content must not become valid by updating its receipt hash')
})
await group('PROCESS', async () => {
  const f = wed(), authority = bind(f), roots = [dir(), dir()], id = pack(f, roots[0]).packet_id; pack(f, roots[1])
  const go = path.join(scratch, 'go'), ready = [], children = roots.map((o, i) => {
    const ctx = path.join(scratch, `race${i}.json`), r = path.join(scratch, `ready${i}`); ready.push(r)
    fs.writeFileSync(ctx, json({ options: { ...common(f, o), now: f.now.toISOString(), packetId: id, raw3: content(f, `\n競收${i}。`) }, ready: r, go }))
    const argv = [import.meta.filename, '--child', ctx], child = spawn(process.execPath, argv, { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = '', stderr = ''; child.stdout.on('data', b => { stdout += b }); child.stderr.on('data', b => { stderr += b })
    return new Promise(resolve => child.on('close', (code, signal) => resolve({ argv: [process.execPath, ...argv], code, signal, stdout, stderr, inputSha: hash(fs.readFileSync(ctx)) })))
  })
  const start = Date.now(); while (!ready.every(p => fs.existsSync(p)) && Date.now() - start < 20000) await new Promise(r => setTimeout(r, 10))
  fs.writeFileSync(go, ''); const results = await Promise.all(children)
  print('RACE_RAW', { results, reservations: count(authority, f) }); assert.ok(results.every(r => r.code === 0)); assert.deepEqual(results.map(r => JSON.parse(r.stdout.slice(6)).status).sort(), ['CANDIDATE_STAGED_FOR_REVIEW', 'RACE_LOST_PRESERVED'])
  const k = wed(), ka = bind(k), ko = dir(), kid = pack(k, ko).packet_id, ctx = path.join(scratch, 'kill.json')
  fs.writeFileSync(ctx, json({ options: { ...common(k, ko), now: k.now.toISOString(), packetId: kid, raw3: content(k) }, kill: true }))
  const argv = [import.meta.filename, '--child', ctx], child = spawnSync(process.execPath, argv, { cwd: repo, encoding: 'utf8' })
  const other = dir(); pack(k, other)
  const denied = send(k, other, kid, content(k, '\n不能重買。')), resumed = send(k, other, kid, content(k)), retry = send(k, other, kid, content(k))
  print('KILL_RAW', { argv: [process.execPath, ...argv], status: child.status, signal: child.signal, stdout: child.stdout, stderr: child.stderr, inputSha: hash(fs.readFileSync(ctx)), denied: denied.status, resumed: resumed.status, sameReservation: resumed.resumed, retry: retry.status, reservations: count(ka, k) })
  assert.equal(child.signal, 'SIGKILL'); assert.equal(denied.status, 'RESERVATION_INCOMPLETE_RESUME_REQUIRED'); assert.equal(resumed.resumed, true); assert.equal(retry.status, 'NOOP_SAME_INTENT'); assert.equal(count(ka, k), 1)
})
await group('B4', () => {
  const f = fixture.genuineFridayCli(t), authority = bind(f), o = dir(), p = pack(f, o), r0 = send(f, o, p.packet_id, content(f))
  // Whole actual CLI streams, untrimmed; no raw3/packet/tree dumps.
  print('FRIDAY_CLI_RAW', { root: f.root, selection: f.cli.selection, writingPrepare: f.cli.writingPrepare, packet: p.status, r0: r0.status })
  assert.equal(p.status, 'PACKET_STAGED'); assert.equal(r0.status, 'CANDIDATE_STAGED_FOR_REVIEW')
  const names = ['event-review-verdicts.json', 'event-forward-register.json'], paths = names.flatMap(n => [path.join(f.root, f.ep, n), path.join(f.root, f.ep, 'cowork/staged', n)])
  const writing = path.join(f.root, f.ep, 'cowork/brief.writing.json'), originals = new Map([...paths, writing].map(p => [p, fs.readFileSync(p)])), rows = []
  const reset = () => { for (const [p, b] of originals) fs.writeFileSync(p, b) }
  for (const kind of ['missing-review', 'missing-forward', 'schema', 'date', 'roster', 'register', 'pair-version', 'writing-binding']) {
    reset()
    if (kind.startsWith('missing-')) fs.unlinkSync(paths[kind === 'missing-review' ? 1 : 3])
    else {
      const review = JSON.parse(originals.get(paths[0])), forward = JSON.parse(originals.get(paths[2]))
      if (kind === 'schema') review.schema_version = 'INVALID'
      if (kind === 'date') forward.air_date = '2026-09-11'
      if (kind === 'roster') review.events[0].source_event_id = 'absent-prior-event'
      if (kind === 'register') review.source_register.sha256 = '0'.repeat(64)
      if (kind === 'pair-version' || kind === 'writing-binding') review.events[0].updated_view = '這題改看下一個驗證點，觀察受惠公司的毛利率能否回升。'
      if (kind !== 'pair-version') { fs.writeFileSync(paths[0], json(review)); fs.writeFileSync(paths[2], json(forward)) }
      fs.writeFileSync(paths[1], json(review)); fs.writeFileSync(paths[3], json(forward))
      if (!['pair-version', 'writing-binding'].includes(kind)) brief(f) // deliberate direct-builder bypass is a negative, never the positive
    }
    const next = dir(), before = tree(authority), result = pack(f, next), staged = send(f, next, '0'.repeat(64), content(f))
    rows.push({ kind, packet: result.status, stage: staged.status, outputFiles: fs.readdirSync(next).length, authorityUnchanged: before === tree(authority) })
  }
  reset(); print('B4_NEGATIVES', rows)
  assert.ok(rows.every(v => v.packet !== 'PACKET_STAGED' && v.stage !== 'CANDIDATE_STAGED_FOR_REVIEW' && v.outputFiles === 0 && v.authorityUnchanged))
})
print('SUMMARY', { groups: 5, failed, scratch }); process.exitCode = failed ? 1 : 0
