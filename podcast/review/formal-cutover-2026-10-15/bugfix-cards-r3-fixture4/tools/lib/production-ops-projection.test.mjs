import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { readOpsFile, readOpsJson, opsTime, receiptView } from './production-ops-evidence.mjs'
import { projectOpsStatus } from './production-ops-projection.mjs'
import { recordingProjection } from './notion-recording-delivery.mjs'
import { readTranscriptAuthority, selectTranscript } from './transcript-authority.mjs'

// All data are synthetic, except this exact historical JSONL line. No historical
// body is available: the pin must NOT authorize our synthetic recording body.
// This single-line scenario reference does not replace the owner's full-ledger
// golden replay of all 60 exact historical lines in an isolated temporary root.
const R062 = String.raw`{"id": "R062", "date": "2026-10-09", "topic": "EP62 兩輪互審額度用完後的改稿與可錄門檻", "owner_words_verbatim": true, "owner_words": "再跑一次修稿，但你自審就好，這樣速度快", "operationalized": "只限 EP62（2026-10-09(Fri)）一次。兩輪付費互審（Claude R1、Codex R2）都退稿、額度用完後，本人選擇再修一次稿，改由 Code（本機 Claude Code 對話）依 R2-01～R2-04 修稿並自審，不開第三輪 Claude＋Codex 互審、不重置交付額度。修稿後以既有 check-cowork-staged writing --check 驗證（PASS），事件帳經 promote-friday-events 既有入口升格（舊 canonical 備份並記 SHA），再以既有 tools/sync-staged-recording-notion.mjs 送 Notion 錄音頁。這不是雙簽採用收據，也不是 recording-ready：check-recording-ready 仍因缺採用收據與 canonical draft.md BLOCK，錄後收尾照原流程補，不倒填互審。不延伸到其他集，也不改變每集兩輪互審的預設。", "scope": "ep62 only", "artifacts": {"script_sha256": "ea3665db165d6adec7a1834af81e6bc7335994ddba22395412f4b4977be82aee", "title_sha256": "e4491e511ac483f64532914680dc97883f6aaf6b5482ab62d25cbc0b9789e36e", "event_forward_register_sha256": "8671373665f6f95d39564e42efc8ce192970898fb59de76080acfec3f7f6c66f", "event_review_verdicts_sha256": "6d532e2a8258299777f4ae09dc099bf50b01140fd58547f922164139db15f6e3", "superseded_canonical_events": {"ep62/event-review-verdicts.json": "a2dc33dfe27e4f51e97200b42a1cd89cb72ea2c35bf677aeab1a051d603cd5cd", "ep62/event-forward-register.json": "ccb8a6efef43c9e936f49771b765c33af853441bc3f808421d6cef5e3567b123"}}}`
const PIN = 'cee8eb067eb1d23fab922ec51b8e0804358e4f9151548d2ed5b1e450086dd184'
const NOW = '2026-10-10T12:00:00.000Z'
const FRESH = '2026-10-10T11:59:00Z'
const OLD = '2026-10-09T11:59:00Z'
const FUTURE = '2026-10-11T11:59:00Z'
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const json = value => `${JSON.stringify(value)}\n`
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const receiptPath = 'data/author-jobs/ep63/latest.json'
function fixture(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'a05-projection-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
function put(root, rel, raw) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), raw)
}
function putJson(root, rel, value) { put(root, rel, json(value)) }
function getJson(root, rel) { return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')) }
function identity(rel, raw) { return { path: rel, sha256: hash(raw), bytes: Buffer.byteLength(raw) } }
function project(root, extra = {}) {
  return projectOpsStatus({ podcastDir: root, episode: 'ep63', now: new Date(NOW), ...extra })
}
function gates(p) {
  assert.equal(p.ready, false)
  assert.equal(p.recording_gate.state, 'NOT_EVALUATED')
  assert.equal(p.public_rss.state, 'UNKNOWN')
  assert.equal(p.public_rss.reason, 'RSS_NOT_CHECKED')
  assert.equal(p.mobile_received.state, 'UNKNOWN')
  assert.equal(p.principal_ack.state, 'UNKNOWN')
}
function snapshot(root) {
  const rows = []
  function visit(rel) {
    for (const name of fs.readdirSync(path.join(root, rel)).sort()) {
      const file = path.posix.join(rel, name)
      const stat = fs.lstatSync(path.join(root, file))
      if (stat.isSymbolicLink()) rows.push([file, 'symlink', fs.readlinkSync(path.join(root, file))])
      else if (stat.isDirectory()) { rows.push([file, 'directory']); visit(file) }
      else { const raw = fs.readFileSync(path.join(root, file)); rows.push([file, raw.length, hash(raw), raw.toString('base64')]) }
    }
  }
  visit('')
  return rows
}
function staged(root, episode = 'ep63', pageUrl = `https://www.notion.so/${uuid(900).replaceAll('-', '')}`) {
  const script = '# 測試\n這是fake資料，不供錄音。'
  const title = `## 推薦標題\nEP.${episode.slice(2)}｜測試\n\n## 節目描述\n這是fixture。`
  const projection = recordingProjection(script, title)
  const receipt = {
    episode, status: 'DELIVERED', projection_sha256: projection.sha256,
    readback_sha256: hash(JSON.stringify(projection.blocks.map(({ type, text }) => ({ type, text })))),
    layout_version: projection.layout_version, paragraphs: projection.paragraphs,
    managed_ids: projection.blocks.map((_, i) => uuid(i + 1)), page_id: uuid(900),
    page_url: pageUrl, readback_at: FRESH,
  }
  const receiptRel = `${episode}/cowork/staged-notion-sync.json`
  put(root, `${episode}/cowork/staged/broadcast-script.md`, script)
  put(root, `${episode}/cowork/staged/title-and-description.md`, title)
  putJson(root, receiptRel, receipt)
  return { script, title, receipt, receiptRel, projection }
}
function transcript(root, status = 'unknown') {
  const raw = 'synthetic fixture only; 不是本人實錄或聽校。\n'
  const rel = 'ep63/EP63.txt'
  put(root, rel, raw)
  if (status === 'asr_draft') putJson(root, 'ep63/transcript-receipt.json', {
    schema_version: 'podcast-transcript-receipt/v1', episode: 'ep63', review_status: 'asr_draft',
    outputs: [{ path: rel, sha256: hash(raw) }],
  })
  if (status === 'human_reviewed') put(root, 'ep63/review.md', `fixture-only; NOT actual principal review\nTRANSCRIPT_SHA256=${hash(raw)}\n`)
  selectTranscript({ podcastDir: root, episode: 'ep63', path: rel, sha256: hash(raw),
    reason: 'fixture-only hash binding', selectedBy: 'synthetic-fixture',
    reviewEvidence: status === 'human_reviewed' ? 'ep63/review.md' : null })
  return { raw, rel }
}
function editSelection(root, change) {
  const rel = 'ep63/transcript-selection.g1.json'
  const value = getJson(root, rel)
  change(value)
  const raw = json(value)
  put(root, rel, raw)
  const pointer = getJson(root, 'ep63/transcript-authority.json')
  pointer.selection = identity(rel, raw)
  putJson(root, 'ep63/transcript-authority.json', pointer)
}
function notification(overrides = {}) {
  return { key: 'delivery:ep63', episode: 'ep63', episode_resolved: true,
    signature: hash('fixture-only notification'), outcome: 'sent', channel: 'telegram', at: FRESH, ...overrides }
}
// Mocked globals are restored synchronously, even when an assertion fails.
function spying(t, body) {
  try { return body() } finally { t.mock.restoreAll(); syncBuiltinESMExports() }
}

// UNKNOWN after opening a credential is still a failure. Count attempts before
// denying the synthetic target, including reads through a tracked descriptor.
function assertTranscriptTargetNotOpened(t, root, rel, raw) {
  const before = snapshot(root)
  spying(t, () => {
    const target = path.join(root, rel)
    const attempts = []
    const descriptors = new Map()
    const check = (method, file) => {
      const resolved = typeof file === 'number' ? descriptors.get(file)
        : file instanceof URL ? decodeURIComponent(file.pathname)
          : Buffer.isBuffer(file) ? file.toString() : file
      if (typeof resolved === 'string' && path.resolve(resolved) === target) {
        attempts.push(method)
        throw Error('forbidden synthetic transcript target')
      }
    }
    const open = fs.openSync
    const readFile = fs.readFileSync
    const read = fs.readSync
    const close = fs.closeSync
    t.mock.method(fs, 'openSync', (file, ...args) => {
      check('openSync', file)
      const fd = open(file, ...args)
      descriptors.set(fd, file)
      return fd
    })
    t.mock.method(fs, 'readFileSync', (file, ...args) => {
      check('readFileSync', file)
      return readFile(file, ...args)
    })
    t.mock.method(fs, 'readSync', (fd, ...args) => {
      check('readSync', fd)
      return read(fd, ...args)
    })
    t.mock.method(fs, 'closeSync', (fd, ...args) => {
      try { return close(fd, ...args) } finally { descriptors.delete(fd) }
    })
    syncBuiltinESMExports()
    const p = project(root)
    assert.deepEqual(attempts, [], 'reject the target before any open/read, not after helper failure')
    assert.equal(p.transcript_selection.state, 'UNKNOWN')
    assert.equal(p.human_review.state, 'UNKNOWN')
    assert.equal(p.notion.state, 'HISTORICAL_READBACK_BOUND')
    const output = JSON.stringify(p)
    assert.ok(!output.includes('SECRET_TRANSCRIPT_SENTINEL'))
    assert.ok(!output.includes(raw))
    assert.ok(!output.includes(hash(raw)))
    gates(p)
  })
  assert.deepEqual(snapshot(root), before)
}

test('empty foundation reports missing evidence, never no-broadcast or gate success', t => {
  const root = fixture(t)
  const p = project(root)
  gates(p)
  for (const lane of [p.script.author, p.script.delivery, p.cards, p.preflight]) {
    assert.equal(lane.state, 'UNKNOWN'); assert.equal(lane.reason, 'MISSING')
  }
  assert.equal(p.notion.state, 'UNKNOWN')
  assert.equal(p.notion.not_live, true)
  assert.equal(p.transcript_selection.state, 'UNKNOWN')
  assert.equal(p.human_review.state, 'UNKNOWN')
  assert.equal(p.notification_transport.state, 'UNKNOWN')
  assert.equal(p.owner_exception.state, 'NOT_APPLICABLE')
  assert.equal(p.deadline.declared_at, null)
})

test('known success declarations do not verify producer, inputs, or public RSS', t => {
  const root = fixture(t)
  const digest = hash('fixture')
  for (const [rel, schema, status] of [
    [receiptPath, 'podcast-author/v1', 'READY'],
    ['data/delivery-jobs/ep63/latest.json', 'podcast-delivery/v1', 'DELIVERED'],
    ['data/card-jobs/ep63/latest.json', null, 'CARDS_VERIFIED'],
    ['data/recording-preflight/ep63/latest.json', null, 'PASS'],
  ]) putJson(root, rel, { ...(schema ? { schema_version: schema } : {}), episode: 'ep63', status,
    checked_at: FRESH, subject_sha256: digest, input_sha256: digest })
  putJson(root, 'episode-registry.json', { schema_version: 1, episodes: {
    ep63: { episode: 63, air_date: '2026-10-14', status: 'PUBLISHED', slot_type: 'wednesday' },
  } })
  const p = project(root)
  for (const lane of [p.script.author, p.script.delivery, p.cards, p.preflight]) {
    assert.equal(lane.state, 'UNKNOWN'); assert.equal(lane.freshness, 'FRESH')
    assert.equal(lane.reason, 'PRODUCER_VERSION_NOT_VERIFIED')
    assert.equal(lane.digest_binding, 'DECLARED_ONLY_NOT_RECOMPUTED')
    assert.equal(lane.declared_subject_sha256, digest)
  }
  assert.equal(p.registry.declared_status, 'PUBLISHED')
  assert.equal(p.registry.state, 'UNKNOWN')
  gates(p)
})

for (const [slot, status] of [['wed', 'in_production'], ['fri', 'published']]) {
  test(`contract: registry v1 preserves ${slot}/${status} declarations without RSS proof`, t => {
    const root = fixture(t)
    putJson(root, 'episode-registry.json', { schema_version: 1, episodes: {
      ep63: { episode: 63, air_date: '2026-10-14', slot_type: slot, status },
    } })
    const p = project(root)
    gates(p)
    assert.deepEqual({ state: p.registry.state, slot: p.registry.slot_type, status: p.registry.declared_status },
      { state: 'UNKNOWN', slot, status }) // Necessary contract counterexample; do not normalize the fixture.
  })
}

test('strict provider clocks, TTL, missing clocks and invalid receipt shapes', t => {
  const root = fixture(t)
  assert.equal(opsTime(FRESH), Date.parse(FRESH))
  assert.equal(opsTime('2024-02-29T00:00:00+08:00'), Date.parse('2024-02-29T00:00:00+08:00'))
  for (const value of [null, 1, {}, 'garbage', '2026-10-10T11:59:00', '2026-02-30T00:00:00Z',
    '2026-02-29T00:00:00Z', '2026-13-01T00:00:00Z', '2026-10-10T24:00:00Z', '2026-10-10T12:00:60Z',
    '2026-10-10T12:00:00+24:00']) assert.equal(opsTime(value), null, String(value))
  const base = { schema_version: 'podcast-author/v1', episode: 'ep63', status: 'READY' }
  for (const [patch, expected] of [
    [{ checked_at: FRESH }, 'UNKNOWN'], [{ checked_at: OLD }, 'STALE'],
    [{ checked_at: FUTURE }, 'UNKNOWN'], [{}, 'UNKNOWN'],
    [{ checked_at: 'garbage' }, 'UNKNOWN'], [{ checked_at: '2026-02-30T00:00:00Z' }, 'UNKNOWN'],
    [{ checked_at: '2026-10-10T11:59:00' }, 'UNKNOWN'],
    [{ checked_at: FRESH, episode: 'ep62' }, 'UNKNOWN'],
    [{ checked_at: FRESH, schema_version: 'unknown/v9' }, 'UNKNOWN'],
    [{ checked_at: FRESH, status: [] }, 'UNKNOWN'], [{ checked_at: FRESH, subject_sha256: [hash('x')] }, 'UNKNOWN'],
  ]) {
    putJson(root, receiptPath, { ...base, ...patch })
    const view = receiptView(root, receiptPath, 'ep63', 'podcast-author/v1', new Date(NOW), 3600000)
    assert.equal(view.state, expected)
    if (!Object.hasOwn(patch, 'checked_at')) {
      fs.utimesSync(path.join(root, receiptPath), new Date(NOW), new Date(NOW))
      assert.equal(receiptView(root, receiptPath, 'ep63', 'podcast-author/v1', new Date(NOW), 3600000).produced_at, null)
    }
  }
  for (const raw of ['[]', 'null', '"READY"', '1', '{broken']) {
    put(root, receiptPath, raw)
    assert.equal(readOpsJson(root, receiptPath).reason, 'INVALID_JSON')
    assert.equal(project(root).script.author.state, 'UNKNOWN')
  }
  putJson(root, receiptPath, { ...base, checked_at: FRESH })
  for (const [now, ttl] of [[new Date('bad'), 1], [new Date(NOW), 0], [new Date(NOW), NaN]]) {
    assert.equal(receiptView(root, receiptPath, 'ep63', 'podcast-author/v1', now, ttl).reason, 'INVALID_OBSERVATION_ARGUMENTS')
  }
})

test('receipt unknown string status has its own reason and never echoes secret status', t => {
  const root = fixture(t)
  const secret = 'SECRET_STATUS_SENTINEL'
  const raw = json({ schema_version: 'podcast-author/v1', episode: 'ep63', status: secret,
    checked_at: FRESH, subject_sha256: hash('subject'), input_sha256: hash('input') })
  put(root, receiptPath, raw)
  const view = receiptView(root, receiptPath, 'ep63', 'podcast-author/v1', new Date(NOW), 3600000)
  const p = project(root)
  for (const lane of [view, p.script.author]) {
    assert.equal(lane.state, 'UNKNOWN')
    assert.equal(lane.reason, 'UNRECOGNIZED_DECLARED_STATUS')
    assert.equal(lane.declared_status, 'UNKNOWN')
    assert.equal(lane.freshness, 'UNKNOWN')
    assert.deepEqual(lane.source, identity(receiptPath, raw))
    assert.ok(!JSON.stringify(lane).includes(secret))
  }
  assert.ok(!JSON.stringify(p).includes(secret))
  gates(p)
})

for (const [name, patch, reason] of [
  ['missing', {}, 'PRODUCER_TIME_UNAVAILABLE'],
  ['garbage', { checked_at: 'garbage' }, 'INVALID_PROVIDER_TIME'],
]) test(`receipt ${name} provider time is not an invalid shape or filesystem clock`, t => {
  const root = fixture(t)
  const raw = json({ schema_version: 'podcast-author/v1', episode: 'ep63', status: 'READY',
    subject_sha256: hash('subject'), input_sha256: hash('input'), ...patch })
  put(root, receiptPath, raw)
  fs.utimesSync(path.join(root, receiptPath), new Date(NOW), new Date(NOW))
  const view = receiptView(root, receiptPath, 'ep63', 'podcast-author/v1', new Date(NOW), 3600000)
  const p = project(root)
  for (const lane of [view, p.script.author]) {
    assert.equal(lane.state, 'UNKNOWN')
    assert.equal(lane.reason, reason)
    assert.equal(lane.produced_at, null)
    assert.equal(lane.freshness, 'UNKNOWN')
    assert.equal(lane.declared_status, 'READY')
    assert.deepEqual(lane.source, identity(receiptPath, raw))
  }
  gates(p)
})

test('bounded reads reject path escapes, directories, oversized files and every symlink segment', t => {
  const root = fixture(t)
  put(root, 'a/b/c.txt', 'fixture')
  assert.deepEqual(readOpsFile(root, 'a/b/c.txt').source, identity('a/b/c.txt', 'fixture'))
  assert.equal(readOpsFile(root, 'absent').reason, 'MISSING')
  for (const rel of ['/etc/fixture', '../a', 'a/../b', 'a\\b', 'a//b', './a', '', 'a/b', 'a/\u0000']) {
    assert.equal(readOpsFile(root, rel).ok, false, rel)
  }
  put(root, 'limit.txt', Buffer.alloc(1024 * 1024 + 1))
  assert.equal(readOpsFile(root, 'limit.txt').reason, 'LIMIT')
  const outside = fixture(t)
  put(outside, 'b/c.txt', 'outside fake')
  fs.symlinkSync(outside, path.join(root, 'linked-root'))
  fs.symlinkSync(outside, path.join(root, 'linked-parent'))
  fs.symlinkSync(path.join(outside, 'b'), path.join(root, 'a/linked-middle'))
  fs.symlinkSync(path.join(outside, 'b/c.txt'), path.join(root, 'a/b/linked-last'))
  for (const [base, rel] of [[path.join(root, 'linked-root'), 'b/c.txt'],
    [path.join(root, 'linked-root/b'), 'c.txt'], [root, 'linked-parent/b/c.txt'],
    [root, 'a/linked-middle/c.txt'], [root, 'a/b/linked-last']]) {
    assert.equal(readOpsFile(base, rel).reason, 'UNSAFE_PATH')
    assert.equal(readOpsJson(base, rel).ok, false)
  }
})

test('JSON value and file SHA come from one acquisition, not a second version of the file', t => {
  const root = fixture(t)
  const a = Buffer.from('{"status":"READY"}')
  const b = Buffer.from('{"status":"FAILED"}')
  put(root, 'single.json', a)
  const before = snapshot(root)
  spying(t, () => {
    const open = fs.openSync
    const read = fs.readSync
    const descriptors = new Map()
    let acquisitions = 0
    let readFileCalls = 0
    t.mock.method(fs, 'openSync', (file, ...args) => {
      const fd = open(file, ...args)
      if (file === path.join(root, 'single.json')) descriptors.set(fd, { raw: ++acquisitions === 1 ? a : b, cursor: 0 })
      return fd
    })
    t.mock.method(fs, 'readSync', (fd, buffer, offset, length, position) => {
      const entry = descriptors.get(fd)
      if (!entry) return read(fd, buffer, offset, length, position)
      const count = Math.min(length, entry.raw.length - entry.cursor)
      entry.raw.copy(buffer, offset, entry.cursor, entry.cursor + count)
      entry.cursor += count
      return count // The terminating EOF syscall is not a second content acquisition.
    })
    t.mock.method(fs, 'readFileSync', () => { readFileCalls++; return b })
    const got = readOpsJson(root, 'single.json')
    assert.equal(got.ok, true)
    assert.equal(got.value.status, 'READY')
    assert.equal(got.source.sha256, hash(a))
    assert.equal(got.source.bytes, a.length)
    assert.equal(acquisitions, 1)
    assert.equal(readFileCalls, 0)
  })
  assert.deepEqual(snapshot(root), before)
})

test('caller deadline stays byte-for-byte declared and arguments fail closed', t => {
  const root = fixture(t)
  const deadline = '2026-10-10T22:13:14.1200+08:00'
  for (const now of [new Date(NOW), new Date('2026-10-12T00:00:00Z')]) {
    const p = project(root, { deadline, now })
    assert.equal(p.deadline.declared_at, deadline)
    assert.equal(p.deadline.state, 'UNKNOWN')
    assert.equal(p.deadline.reason, 'CALLER_DECLARED_NOT_SCHEDULE_VERIFIED')
    gates(p)
  }
  for (const extra of [{ now: new Date('bad') }, { now: NOW }, { maxAgeMs: 0 }, { maxAgeMs: -1 },
    { maxAgeMs: 1.5 }, { maxAgeMs: NaN }, { maxAgeMs: Infinity }, { maxAgeMs: '1000' },
    { episode: 'ep0' }, { episode: 'ep063' }, { episode: '../ep63' }, { episode: 'ep9007199254740992' },
    { podcastDir: 'relative' }, { podcastDir: null }, { podcastDir: `${root}/../other` },
    { deadline: 'bad' }, { deadline: '2026-02-30T00:00:00Z' }]) assert.throws(() => project(root, extra), /OPS_ARGUMENTS/)
  fs.symlinkSync(root, path.join(root, 'root-link'))
  assert.throws(() => project(root, { podcastDir: path.join(root, 'root-link') }), /OPS_ARGUMENTS/)
})

for (const urlKind of ['standard', 'issuer-legacy']) {
  test(`Notion ${urlKind} URL: real receipt shape binds historical readback only`, t => {
    const root = fixture(t)
    const url = urlKind === 'issuer-legacy' ? `https://app.notion.com/p/EP-63-${uuid(900).replaceAll('-', '')}` : undefined
    const f = staged(root, 'ep63', url)
    const p = project(root)
    gates(p)
    assert.equal(p.notion.state, 'HISTORICAL_READBACK_BOUND')
    assert.equal(p.notion.not_live, true)
    assert.equal(p.notion.freshness, 'FRESH')
    assert.equal(p.notion.projection_sha256, f.projection.sha256)
    assert.equal(p.notion.body_sources.script.sha256, hash(f.script))
    assert.notEqual(p.notion.body_sources.script.sha256, f.projection.sha256)
  })
}

const notionMutations = [
  ['body', (r, f) => put(r, 'ep63/cowork/staged/broadcast-script.md', `${f.script}\nchanged`), 'STALE'],
  ['title', (r, f) => put(r, 'ep63/cowork/staged/title-and-description.md', f.title.replace('｜測試', '｜changed')), 'STALE'],
  ['projection', (_, f) => { f.receipt.projection_sha256 = hash('different') }, 'STALE'],
  ['readback', (_, f) => { f.receipt.readback_sha256 = hash('different') }, 'STALE'],
  ['episode', (_, f) => { f.receipt.episode = 'ep62' }, 'UNKNOWN'],
  ['paragraphs', (_, f) => { f.receipt.paragraphs = ['half'] }, 'STALE'],
  ['layout', (_, f) => { f.receipt.layout_version = 1 }, 'STALE'],
  ['page ID', (_, f) => { f.receipt.page_id = 'not-uuid' }, 'STALE'],
  ['managed count', (_, f) => { f.receipt.managed_ids.pop() }, 'STALE'],
  ['managed duplicate', (_, f) => { f.receipt.managed_ids[1] = f.receipt.managed_ids[0] }, 'STALE'],
  ['managed ID', (_, f) => { f.receipt.managed_ids[0] = 'bad' }, 'STALE'],
  ['half APPENDING', (_, f) => { f.receipt.status = 'APPENDING'; f.receipt.paragraphs = [] }, 'UNKNOWN'],
  ['unknown schema', (_, f) => { f.receipt.schema_version = 'unknown/v2' }, 'UNKNOWN'],
  ['missing time', (_, f) => { delete f.receipt.readback_at }, 'UNKNOWN'],
  ['future time', (_, f) => { f.receipt.readback_at = FUTURE }, 'UNKNOWN'],
  ['no-zone time', (_, f) => { f.receipt.readback_at = '2026-10-10T11:59:00' }, 'UNKNOWN'],
  ['invalid time', (_, f) => { f.receipt.readback_at = '2026-02-30T00:00:00Z' }, 'UNKNOWN'],
  ['old time', (_, f) => { f.receipt.readback_at = OLD }, 'STALE'],
]
for (const [name, mutate, expected] of notionMutations) test(`Notion rejects ${name}`, t => {
  const root = fixture(t)
  const f = staged(root)
  mutate(root, f)
  putJson(root, f.receiptRel, f.receipt)
  const p = project(root)
  assert.equal(p.notion.state, expected)
  gates(p)
})
test('Notion receipt parent symlink is never bound', t => {
  const root = fixture(t)
  const source = fixture(t)
  staged(source)
  fs.mkdirSync(path.join(root, 'ep63'))
  fs.symlinkSync(path.join(source, 'ep63/cowork'), path.join(root, 'ep63/cowork'))
  assert.equal(project(root).notion.state, 'UNKNOWN')
})

test('single-line scenario reference: independent exact R062 pin; synthetic body remains a labeled stale exception', t => {
  assert.equal(hash(R062), PIN)
  assert.equal(Buffer.byteLength(R062), 1655)
  const root = fixture(t)
  staged(root, 'ep62')
  put(root, 'decisions/owner-rulings.jsonl', `${R062}\n`)
  const p = project(root, { episode: 'ep62' })
  gates(p)
  assert.equal(p.notion.state, 'HISTORICAL_READBACK_BOUND')
  assert.equal(p.owner_exception.state, 'STALE')
  assert.equal(p.owner_exception.reason, 'CURRENT_BODY_ARTIFACT_MISMATCH')
  assert.match(p.owner_exception.label, /R062本人特例/)
  assert.notEqual(p.owner_exception.label, '本人特例已交')
  assert.deepEqual(p.owner_exception.authority_metadata_missing, ['status', 'recorded_by', 'evidence'])
  assert.equal(p.owner_exception.ruling_source.sha256, PIN)
  assert.notEqual(p.notion.body_sources.script.sha256, p.owner_exception.historical_artifacts.script_sha256)
  assert.equal(project(root).owner_exception.state, 'NOT_APPLICABLE')
  const r063 = { id: 'R063', date: '2026-10-10', topic: 'unrelated synthetic fixture' }
  put(root, 'decisions/owner-rulings.jsonl', `${R062}\n${json(r063)}`)
  const appended = project(root, { episode: 'ep62' }).owner_exception
  assert.equal(appended.state, 'STALE')
  assert.equal(appended.ruling_source.sha256, PIN)
  assert.equal(appended.reason, 'CURRENT_BODY_ARTIFACT_MISMATCH')
})

test('contract: a normal R061 supersedes:null does not invalidate the exact R062 target', t => {
  const root = fixture(t)
  staged(root, 'ep62')
  put(root, 'decisions/owner-rulings.jsonl', `${json({ id: 'R061', date: '2026-10-09', topic: 'fixture', supersedes: null })}${R062}\n`)
  const p = project(root, { episode: 'ep62' })
  gates(p)
  assert.equal(p.owner_exception.state, 'STALE')
  assert.equal(p.owner_exception.ruling_source.sha256, PIN)
  assert.equal(p.owner_exception.reason, 'CURRENT_BODY_ARTIFACT_MISMATCH')
})

// Valid synthetic id/date/topic isolate supersedes parsing. No live ledger or
// historical body is read at runtime, and no synthetic row claims owner speech.
const legacySupersedes = 'R047 中 Cowork 錄音日手機推播的部分'
for (const [name, supersedes, state, reason] of [
  ['legacy R053 description', legacySupersedes, 'STALE', 'CURRENT_BODY_ARTIFACT_MISMATCH'],
  ['legacy R053 array', [legacySupersedes], 'STALE', 'CURRENT_BODY_ARTIFACT_MISMATCH'],
  ['ambiguous R062 description', 'R062 的一部分', 'UNKNOWN', 'AMBIGUOUS_R062_SUPERSESSION'],
  ['ambiguous R062 array', [legacySupersedes, 'R062 的一部分'], 'UNKNOWN', 'AMBIGUOUS_R062_SUPERSESSION'],
  ['R0620 description is not target', 'R0620 的一部分', 'STALE', 'CURRENT_BODY_ARTIFACT_MISMATCH'],
  ['R0620 array is not target', ['R0620 的一部分'], 'STALE', 'CURRENT_BODY_ARTIFACT_MISMATCH'],
  ['structured unrelated ID', 'R047', 'STALE', 'CURRENT_BODY_ARTIFACT_MISMATCH'],
  ['structured unrelated array', ['R047', legacySupersedes, 'R0620'], 'STALE', 'CURRENT_BODY_ARTIFACT_MISMATCH'],
  ['structured R062', 'R062', 'UNKNOWN', 'SUPERSEDED'],
  ['structured R062 array', [legacySupersedes, 'R062'], 'UNKNOWN', 'SUPERSEDED'],
  ['numeric supersedes', 42, 'UNKNOWN', 'INVALID_RULING_LINE'],
  ['numeric array member', [legacySupersedes, 42], 'UNKNOWN', 'INVALID_RULING_LINE'],
  ['object supersedes', { id: 'R062' }, 'UNKNOWN', 'INVALID_RULING_LINE'],
  ['boolean supersedes', false, 'UNKNOWN', 'INVALID_RULING_LINE'],
  ['null array member', [null], 'UNKNOWN', 'INVALID_RULING_LINE'],
  ['structured plus ambiguous stays uncertain', ['R062', 'R062 的一部分'], 'UNKNOWN', 'AMBIGUOUS_R062_SUPERSESSION'],
]) test(`owner supersedes: ${name}`, t => {
  const root = fixture(t)
  const f = staged(root, 'ep62')
  const fakeR053 = { id: 'R053', date: '2026-10-01', topic: 'synthetic supersedes parser fixture', supersedes }
  const ledger = `${json(fakeR053)}${R062}\n`
  put(root, 'decisions/owner-rulings.jsonl', ledger)
  const before = snapshot(root)
  const p = project(root, { episode: 'ep62' })
  gates(p)
  assert.equal(p.owner_exception.state, state)
  assert.equal(p.owner_exception.reason, reason)
  assert.deepEqual(p.owner_exception.source, identity('decisions/owner-rulings.jsonl', ledger))
  assert.equal(p.notion.state, 'HISTORICAL_READBACK_BOUND')
  assert.equal(p.notion.body_sources.script.sha256, hash(f.script))
  assert.equal(p.notion.body_sources.title.sha256, hash(f.title))
  if (state === 'STALE') {
    assert.equal(p.owner_exception.ruling_source.sha256, PIN)
    assert.equal(p.owner_exception.ruling_source.bytes, 1655)
    assert.deepEqual(p.owner_exception.authority_metadata_missing, ['status', 'recorded_by', 'evidence'])
  }
  assert.deepEqual(snapshot(root), before)
})

test('ambiguous supersession flag does not skip later invalid ledger rows', t => {
  const root = fixture(t)
  staged(root, 'ep62')
  const ambiguous = { id: 'R053', date: '2026-10-01', topic: 'synthetic ambiguous fixture', supersedes: 'R062 的一部分' }
  const invalid = { id: 'R054', date: '2026-10-01', topic: 'synthetic invalid fixture', supersedes: [42] }
  put(root, 'decisions/owner-rulings.jsonl', `${json(ambiguous)}${R062}\n${json(invalid)}`)
  const p = project(root, { episode: 'ep62' })
  assert.equal(p.owner_exception.state, 'UNKNOWN')
  assert.equal(p.owner_exception.reason, 'INVALID_RULING_LINE')
  assert.equal(p.notion.state, 'HISTORICAL_READBACK_BOUND')
  gates(p)
})

test('R062 whitespace, duplication, supersession and broken ledger never authorize', t => {
  const root = fixture(t)
  staged(root, 'ep62')
  for (const ledger of [
    `${R062} \n`, `${R062}\n${R062}\n`, `${R062}\n{broken\n`, `${R062}\n[]\n`,
    `${R062}\n${json({ id: 'R063', date: '2026-10-10', topic: 'fixture', supersedes: 'R062' })}`,
    `${R062}\n${json({ id: 'R063', date: '2026-10-10', topic: 'fixture', supersedes: ['R062'] })}`,
    `${R062}\n${json({ id: 'R063', date: '2026-10-10', topic: 'fixture', supersedes: 42 })}`,
  ]) {
    put(root, 'decisions/owner-rulings.jsonl', ledger)
    const p = project(root, { episode: 'ep62' })
    assert.equal(p.owner_exception.state, 'UNKNOWN')
    assert.equal(p.notion.state, 'HISTORICAL_READBACK_BOUND')
    gates(p)
  }
})

for (const status of ['unknown', 'asr_draft', 'human_reviewed']) test(`transcript ${status}: local chain is not provider time/audio/principal proof`, t => {
  const root = fixture(t)
  const f = transcript(root, status)
  const p = project(root)
  gates(p)
  assert.equal(p.transcript_selection.state, 'BOUND_LOCAL_SELECTION')
  assert.equal(p.transcript_selection.reason, 'LOCAL_SELECTION_NOT_AUDIO_OR_RECORDING_PROOF')
  assert.equal(p.transcript_selection.review_status, status)
  assert.equal(p.transcript_selection.sha256, hash(f.raw))
  assert.equal(p.transcript_selection.freshness, 'UNKNOWN')
  assert.equal(p.transcript_selection.provider_time, null)
  assert.equal(getJson(root, 'ep63/transcript-selection.g1.json').selected_by, 'synthetic-fixture')
  assert.equal(p.human_review.state, status === 'human_reviewed' ? 'BOUND_LOCAL_REVIEW_EVIDENCE' : 'UNKNOWN')
})

const transcriptMutations = [
  ['pointer', r => putJson(r, 'ep63/transcript-authority.json', { schema_version: 'unknown', episode: 'ep63' })],
  ['selection malformed', r => put(r, 'ep63/transcript-selection.g1.json', '{broken')],
  ['selection episode', r => editSelection(r, s => { s.episode = 'ep62' })],
  ['selected body', r => put(r, 'ep63/EP63.txt', 'changed body')],
  ['selected reference', r => editSelection(r, s => { s.selected.path = '../EP63.txt' })],
  ['selected backslash', r => editSelection(r, s => { s.selected.path = 'ep63/a\\b' })],
  ['selected absolute', r => editSelection(r, s => { s.selected.path = '/tmp/EP63.txt' })],
  ['selected by', r => editSelection(r, s => { s.selected_by = '' })],
  ['review body', r => put(r, 'ep63/review.md', 'unbound fixture')],
  ['review reference', r => editSelection(r, s => { s.review_evidence.path = '../review.md' })],
  ['provenance', r => editSelection(r, s => { s.provenance = { transcript_receipt: { path: 'ep63/missing.json', sha256: hash('x') } } })],
  ['candidate mismatch', r => editSelection(r, s => { s.candidates_at_selection[0].bytes++ })],
  ['orphan', r => fs.unlinkSync(path.join(r, 'ep63/transcript-authority.json'))],
  ['selected symlink', r => { const raw = fs.readFileSync(path.join(r, 'ep63/EP63.txt')); put(r, 'target.txt', raw); fs.unlinkSync(path.join(r, 'ep63/EP63.txt')); fs.symlinkSync(path.join(r, 'target.txt'), path.join(r, 'ep63/EP63.txt')) }],
]
for (const [name, mutate] of transcriptMutations) test(`transcript fails closed on ${name}, independently of Notion`, t => {
  const root = fixture(t)
  staged(root)
  transcript(root, 'human_reviewed')
  mutate(root)
  const p = project(root)
  assert.ok(['UNKNOWN', 'STALE'].includes(p.transcript_selection.state))
  assert.ok(['UNKNOWN', 'STALE'].includes(p.human_review.state))
  if (name === 'selected body' || name === 'review body') {
    assert.equal(p.transcript_selection.state, 'STALE')
    assert.equal(p.transcript_selection.reason, 'TRANSCRIPT_REFERENCE_DRIFT')
    assert.equal(p.human_review.state, 'STALE')
    assert.equal(p.human_review.reason, 'TRANSCRIPT_REFERENCE_DRIFT')
  }
  assert.equal(p.notion.state, 'HISTORICAL_READBACK_BOUND')
  gates(p)
})

for (const name of ['DRIFT.md', 'TRANSCRIPT_AUTHORITY_REVIEW_DRIFT.md']) test(`bad review ${name}: filename is not a drift error code`, t => {
  const root = fixture(t)
  const f = transcript(root, 'human_reviewed')
  staged(root)
  const rel = `ep63/${name}`
  const raw = 'synthetic-only SECRET_BAD_REVIEW_SENTINEL; no transcript SHA marker\n'
  put(root, rel, raw)
  editSelection(root, s => { s.review_evidence = identity(rel, raw) })
  const pointer = getJson(root, 'ep63/transcript-authority.json')
  const selectionRaw = fs.readFileSync(path.join(root, pointer.selection.path))
  const selection = JSON.parse(selectionRaw.toString('utf8'))
  assert.deepEqual(pointer.selection, identity(pointer.selection.path, selectionRaw))
  assert.deepEqual(selection.selected, identity(f.rel, f.raw))
  assert.deepEqual(selection.review_evidence, identity(rel, raw))
  assert.equal(selection.review_status, 'human_reviewed')
  // Exercise the real authority reader: a hash-bound but semantically invalid
  // review is rejected by the helper, not by an earlier reference mismatch.
  assert.throws(() => readTranscriptAuthority(root, 'ep63'))
  const before = snapshot(root)
  const p = project(root)
  for (const lane of [p.transcript_selection, p.human_review]) {
    assert.equal(lane.state, 'UNKNOWN')
    assert.equal(lane.reason, 'TRANSCRIPT_CHAIN_UNVERIFIED')
  }
  assert.equal(p.notion.state, 'HISTORICAL_READBACK_BOUND')
  assert.ok(!JSON.stringify(p).includes('SECRET_BAD_REVIEW_SENTINEL'))
  assert.ok(!JSON.stringify(p).includes(hash(raw)))
  gates(p)
  assert.deepEqual(snapshot(root), before)
})

for (const rel of ['ep63/.env', 'ep63/secret.json']) test(`transcript selected ${rel} is rejected before any credential open`, t => {
  const root = fixture(t)
  const f = transcript(root, 'human_reviewed')
  staged(root)
  const raw = `synthetic-only SECRET_TRANSCRIPT_SENTINEL selected ${rel}\n`
  put(root, rel, raw)
  const reviewRaw = `fixture-only; NOT actual principal review\nTRANSCRIPT_SHA256=${hash(raw)}\n`
  put(root, 'ep63/review.md', reviewRaw)
  editSelection(root, s => {
    const owners = s.candidates_at_selection.filter(row => row.paths.includes(f.rel))
    assert.equal(owners.length, 1)
    // Preserve the known-good candidate shape and rebind its owning row too;
    // an unrelated candidate mismatch must not mask a read-before-reject bug.
    const owner = owners[0]
    owner.paths = owner.paths.map(candidate => candidate === f.rel ? rel : candidate)
    owner.sha256 = hash(raw)
    owner.bytes = Buffer.byteLength(raw)
    s.selected = identity(rel, raw)
    s.review_evidence = identity('ep63/review.md', reviewRaw)
  })
  assertTranscriptTargetNotOpened(t, root, rel, raw)
})

for (const rel of ['ep63/.env', 'ep63/credentials.json']) test(`transcript provenance ${rel} is rejected before any credential open`, t => {
  const root = fixture(t)
  transcript(root, 'asr_draft')
  staged(root)
  // Valid ASR receipt contents and SHA: only the provenance path is forbidden.
  const raw = json({ ...getJson(root, 'ep63/transcript-receipt.json'),
    fixture_secret: 'SECRET_TRANSCRIPT_SENTINEL' })
  put(root, rel, raw)
  editSelection(root, s => {
    assert.equal(s.provenance.transcript_receipt.path, 'ep63/transcript-receipt.json')
    s.provenance.transcript_receipt = { path: rel, sha256: hash(raw) }
  })
  assertTranscriptTargetNotOpened(t, root, rel, raw)
})

test('contract: cross-episode review reference is UNKNOWN and credential entry is not opened', t => {
  const root = fixture(t)
  const f = transcript(root, 'human_reviewed')
  staged(root)
  const rel = 'data/production-notify/telegram-channel.json'
  const raw = `fixture-only SECRET_SENTINEL\nTRANSCRIPT_SHA256=${hash(f.raw)}\n`
  put(root, rel, raw)
  editSelection(root, s => { s.review_evidence = identity(rel, raw) })
  spying(t, () => {
    const attempts = []
    for (const method of ['openSync', 'readFileSync']) {
      const original = fs[method]
      t.mock.method(fs, method, (file, ...args) => {
        if (file === path.join(root, rel)) { attempts.push(method); throw Error('fixture forbidden read') }
        return original(file, ...args)
      })
    }
    const p = project(root)
    assert.equal(p.notion.state, 'HISTORICAL_READBACK_BOUND')
    assert.deepEqual({ state: p.transcript_selection.state, review: p.human_review.state, attempts },
      { state: 'UNKNOWN', review: 'UNKNOWN', attempts: [] })
    assert.ok(!JSON.stringify(p).includes('SECRET_SENTINEL'))
  })
})

test('transcript final snapshot drift is STALE without changing origin bytes', t => {
  const root = fixture(t)
  const f = transcript(root)
  const before = snapshot(root)
  spying(t, () => {
    const open = fs.openSync
    const read = fs.readSync
    const altered = new Set()
    let selectedOpens = 0
    t.mock.method(fs, 'openSync', (file, ...args) => {
      const fd = open(file, ...args)
      if (file === path.join(root, f.rel) && ++selectedOpens === 2) altered.add(fd)
      return fd
    })
    t.mock.method(fs, 'readSync', (fd, buffer, offset, length, position) => {
      const count = read(fd, buffer, offset, length, position)
      if (altered.has(fd) && count) buffer.fill(120, offset, offset + count)
      return count
    })
    const p = project(root)
    assert.equal(selectedOpens, 2)
    assert.equal(p.transcript_selection.state, 'STALE')
    assert.equal(p.transcript_selection.reason, 'TRANSCRIPT_REFERENCE_DRIFT')
  })
  assert.deepEqual(snapshot(root), before)
})

test('helper canonical critical fields must agree with the initial pointer, not merely parse', t => {
  const root = fixture(t)
  transcript(root)
  const second = getJson(root, 'ep63/transcript-selection.g1.json')
  second.generation = 2
  const secondRaw = json(second)
  put(root, 'ep63/transcript-selection.g2.json', secondRaw)
  const alternate = json({ schema_version: 'podcast-transcript-authority/v1', episode: 'ep63', generation: 2,
    selection: identity('ep63/transcript-selection.g2.json', secondRaw) })
  const before = snapshot(root)
  spying(t, () => {
    const read = fs.readFileSync
    let alternateReads = 0
    t.mock.method(fs, 'readFileSync', (file, options) => {
      if (file === path.join(root, 'ep63/transcript-authority.json')) {
        alternateReads++
        return options === 'utf8' ? alternate : Buffer.from(alternate)
      }
      return read(file, options)
    })
    const p = project(root)
    assert.ok(alternateReads > 0, 'exercise the real helper, not a stubbed projection')
    assert.equal(p.transcript_selection.state, 'STALE')
    assert.equal(p.transcript_selection.reason, 'TRANSCRIPT_REFERENCE_DRIFT')
  })
  assert.deepEqual(snapshot(root), before)
})

test('notification fresh sent remains unbound, ACK/mobile flags do not elevate trust', t => {
  const root = fixture(t)
  putJson(root, 'data/production-notify/state.json', { 'delivery:ep63': notification({ ack: true, mobile: true }) })
  const p = project(root)
  gates(p)
  assert.equal(p.notification_transport.state, 'UNKNOWN')
  const row = p.notification_transport.records[0]
  assert.equal(row.state, 'REPORTED_SENT_UNBOUND')
  assert.equal(row.subject_verified, false)
  assert.equal(row.signature_recomputed, false)
  assert.equal(row.source_version_verified, false)
})

test('notification disabled/expired/malformed/unknown schema never reports trusted send', t => {
  const root = fixture(t)
  for (const [key, row, expected] of [
    ['delivery:ep63', notification({ disabled: true }), 'UNKNOWN'],
    ['delivery:ep63', notification({ outcome: 'disabled' }), 'UNKNOWN'],
    ['delivery:ep63', notification({ at: OLD }), 'STALE'],
    ['delivery:ep63', notification({ at: FUTURE }), 'UNKNOWN'],
    ['delivery:ep63', notification({ at: '2026-02-30T00:00:00Z' }), 'UNKNOWN'],
    ['delivery:ep63', notification({ episode: 'ep62' }), 'UNKNOWN'],
    ['delivery:ep63', notification({ key: 'cards:ep63' }), 'UNKNOWN'],
    ['delivery:ep63', notification({ episode_resolved: false }), 'UNKNOWN'],
    ['delivery:ep63', notification({ signature: [] }), 'UNKNOWN'],
    ['delivery:ep63', notification({ schema_version: 'unknown' }), 'UNKNOWN'],
    ['mystery:ep63', notification({ key: 'mystery:ep63' }), 'UNKNOWN'],
    ['delivery:ep63', null, 'UNKNOWN'], ['delivery:ep63', [], 'UNKNOWN'],
  ]) {
    putJson(root, 'data/production-notify/state.json', { [key]: row })
    const p = project(root)
    gates(p)
    assert.equal(p.notification_transport.records.length, 1)
    assert.equal(p.notification_transport.records[0].state, expected)
  }
  putJson(root, 'data/production-notify/state.json', { schema_version: 'unknown/v99', 'delivery:ep63': notification() })
  assert.deepEqual(project(root).notification_transport.records, [])
})

test('whole projection excludes secrets and never reads channel/env/log/secondary inputs', t => {
  const root = fixture(t)
  const outside = fixture(t)
  const secret = 'SECRET_SENTINEL'
  const botUrl = `https://api.telegram.org/bot${secret}/sendMessage`
  const envPath = path.join(outside, 'fake.env')
  put(outside, 'fake.env', `TOKEN=${secret}`)
  putJson(root, 'data/production-notify/telegram-channel.json', { env_file: envPath })
  put(root, 'data/production-notify/notify.log', secret)
  putJson(root, 'data/production-notify/secondary.json', { secret })
  putJson(root, 'data/production-notify/state.json', {
    'delivery:ep63': notification({ body: secret, url: botUrl, error: secret }),
    [`${secret}:ep63`]: notification({ key: `${secret}:ep63`, channel: secret, outcome: secret, status: secret }),
  })
  const before = [snapshot(root), snapshot(outside)]
  spying(t, () => {
    const touched = []
    const forbidden = new Set([envPath, ...['telegram-channel.json', 'notify.log', 'secondary.json'].map(n => path.join(root, 'data/production-notify', n))])
    for (const method of ['openSync', 'readFileSync']) {
      const original = fs[method]
      t.mock.method(fs, method, (file, ...args) => {
        if (forbidden.has(file)) { touched.push(file); throw Error('forbidden fixture read') }
        return original(file, ...args)
      })
    }
    const p = project(root)
    assert.ok(!JSON.stringify(p).includes(secret))
    assert.ok(!JSON.stringify(p).includes(botUrl))
    assert.deepEqual(touched, [])
    gates(p)
  })
  assert.deepEqual([snapshot(root), snapshot(outside)], before)
})

test('projection is deterministic and has zero mutation/process/fetch attempts under explicit spies', t => {
  const root = fixture(t)
  staged(root)
  transcript(root, 'asr_draft')
  putJson(root, 'data/production-notify/state.json', { 'delivery:ep63': notification() })
  const before = snapshot(root)
  spying(t, () => {
    const calls = []
    const reject = label => (...args) => { calls.push(label); throw Error('side effect forbidden in fixture') }
    const mutations = ['writeFile', 'writeFileSync', 'write', 'writeSync', 'appendFile', 'appendFileSync',
      'rename', 'renameSync', 'rm', 'rmSync', 'mkdir', 'mkdirSync', 'unlink', 'unlinkSync',
      'rmdir', 'rmdirSync', 'truncate', 'truncateSync', 'ftruncate', 'ftruncateSync',
      'copyFile', 'copyFileSync', 'cp', 'cpSync', 'link', 'linkSync', 'symlink', 'symlinkSync',
      'chmod', 'chmodSync', 'chown', 'chownSync', 'utimes', 'utimesSync', 'createWriteStream']
    for (const method of mutations) if (typeof fs[method] === 'function') t.mock.method(fs, method, reject(`fs.${method}`))
    for (const method of ['writeFile', 'appendFile', 'rename', 'rm', 'mkdir', 'unlink', 'rmdir', 'truncate', 'copyFile', 'cp', 'link', 'symlink', 'chmod', 'chown', 'utimes']) {
      if (typeof fs.promises[method] === 'function') t.mock.method(fs.promises, method, reject(`fsp.${method}`))
    }
    const open = fs.openSync
    t.mock.method(fs, 'openSync', (file, flags, ...rest) => {
      if (typeof flags === 'string' ? /[wa+]/u.test(flags) : flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_TRUNC | fs.constants.O_APPEND)) return reject('fs.openSync:write')()
      return open(file, flags, ...rest)
    })
    for (const method of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) t.mock.method(childProcess, method, reject(`child.${method}`))
    t.mock.method(globalThis, 'fetch', reject('fetch'))
    syncBuiltinESMExports()
    const first = project(root)
    const second = project(root)
    assert.deepEqual(first, second)
    assert.equal(first.transcript_selection.state, 'BOUND_LOCAL_SELECTION')
    assert.equal(first.transcript_selection.reason, 'LOCAL_SELECTION_NOT_AUDIO_OR_RECORDING_PROOF')
    assert.equal(first.transcript_selection.freshness, 'UNKNOWN')
    assert.equal(first.transcript_selection.provider_time, null)
    assert.equal(first.notion.state, 'HISTORICAL_READBACK_BOUND')
    gates(first)
    assert.deepEqual(calls, [])
  })
  assert.deepEqual(snapshot(root), before)
})
