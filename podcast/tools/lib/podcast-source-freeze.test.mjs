// C08-U27-WEB-NORMAL-1 直接測試：source-freeze 純抽取前後同語意，以及唯讀 inspect 拒絕 drift。
//
// 等價基準：legacyFreezeFactory 內的 closure 與 safeFile／fingerprint／atomic 逐字複製自
// run-podcast-author-job.mjs@4007cca（blob 3df2a8995a90ffa3f29849609c258ecd5dacb45d，L96–123、L820–865），
// 是抽取前的原實作；不 import 被測值當 expected。
// 來源：genuineEpisode 是 podcast-web-session.test.mjs 匯出的 LOCAL SYNTHETIC raw fixture，
// 其上走真 buildCoworkBrief／checkCoworkBrief／freezeBoundMethods；不是 native、不是正式集數。
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

import { resolveIndustryMapBinding } from './industry-map-binding.mjs'
import { freezeBoundMethods } from './bound-method-snapshots.mjs'
import { SOURCE_FREEZE_SCHEMA as SHARED_SCHEMA, freezeResearchSources as sharedFreeze, inspectSourceFreeze, sourceFreezeRelative } from './podcast-source-freeze.mjs'
import { genuineEpisode } from './podcast-web-session.test.mjs'

class AuthorJobError extends Error {
  constructor(message) {
    super(message)
    this.name = 'AuthorJobError'
  }
}
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const SOURCE_FREEZE_SCHEMA = 'podcast-source-freeze/v1'

// ---- verbatim base helpers (L96–123) ----
// 每一層都拒 symlink：祖先目錄被換成 symlink 等於整個 staged 可以逃出 root。
function safeFile(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.split(/[\\/]/u).includes('..')) {
    throw new AuthorJobError(`AUTHOR_UNSAFE_PATH ${String(relative)}`)
  }
  let target = root
  for (const part of relative.split('/')) {
    target = path.join(target, part)
    let stats
    try { stats = fs.lstatSync(target) } catch (error) { if (error.code === 'ENOENT') continue; throw error }
    if (stats.isSymbolicLink()) throw new AuthorJobError(`AUTHOR_SYMLINK ${relative}`)
  }
  return target
}

let fingerprint = function fingerprint(root, relative) {
  const file = safeFile(root, relative)
  let stats
  try { stats = fs.lstatSync(file) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
  if (!stats.isFile()) throw new AuthorJobError(`AUTHOR_EXPECTED_FILE ${relative}`)
  return sha(fs.readFileSync(file))
}

function atomic(file, value) {
  const temp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temp, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  fs.renameSync(temp, file)
}

// ---- verbatim base closure (L820–865) wrapped with its original free variables ----
function legacyFreezeFactory({ root, ep, entry, window, state, record }) {
  const sourceFreezeFile = safeFile(root, `${ep}/cowork/source-freeze.json`)
  const freezeResearchSources = (expectedSha = null) => {
    let existing = null
    try { existing = JSON.parse(fs.readFileSync(sourceFreezeFile, 'utf8')) } catch (error) {
      if (error.code !== 'ENOENT') throw new AuthorJobError(`AUTHOR_SOURCE_FREEZE_INVALID ${error.message}`)
    }
    const briefSha = fingerprint(root, `${ep}/cowork/brief.research.json`)
    if (!briefSha) throw new AuthorJobError('AUTHOR_SOURCE_FREEZE_MISSING_RESEARCH_BRIEF')
    if (expectedSha && briefSha !== expectedSha) throw new AuthorJobError('AUTHOR_CONTEXT_PRESPAWN_DRIFT')
    // EP58+ preserves the exact method/ruling bytes before a model reads the
    // brief. Root method docs can evolve for the next episode, but the version
    // that shaped this one must remain recoverable even if it was uncommitted.
    if (Number(ep.slice(2)) >= 58) {
      let methodSnapshot
      try { methodSnapshot = freezeBoundMethods({ podcastDir: root, episode: ep, briefSha256: briefSha }) }
      catch (error) { throw new AuthorJobError(`AUTHOR_METHOD_SNAPSHOT_BLOCKED ${error.message}`) }
      if (methodSnapshot.changed) record('method-snapshots', methodSnapshot)
    }
    const industryMap = resolveIndustryMapBinding({ podcastDir: root, contract: { episode: ep.slice(2), episodeArg: ep, slotType: entry.slot_type, registry: entry } })
    const imapRefs = industryMap ? JSON.parse(fs.readFileSync(safeFile(root, `${ep}/cowork/brief.research.json`))).required_inputs.filter(input => ['industry_map_packet', 'industry_map_freeze_receipt'].includes(input.role)) : null
    if (existing) {
      if (imapRefs && JSON.stringify(existing.input_refs) !== JSON.stringify(imapRefs)) throw new AuthorJobError('AUTHOR_IMAP_SOURCE_FREEZE_DRIFT')
      if (existing.schema_version !== SOURCE_FREEZE_SCHEMA || existing.episode !== ep || existing.brief_research_sha256 !== briefSha) {
        throw new AuthorJobError('AUTHOR_SOURCE_FREEZE_DRIFT')
      }
      return false
    }
    const receipt = {
      schema_version: SOURCE_FREEZE_SCHEMA, episode: ep, air_date: entry.air_date,
      ...(imapRefs ? { input_refs: imapRefs } : {}),
      brief_research_sha256: briefSha, created_at: new Date().toISOString(),
      created_by: 'claude-code-author', window: window.id, attempt: state.attempt,
      note: '主筆開始消費研究 brief 後，盤後 producer 不得自動重抓或覆寫本集研究原料。',
    }
    atomic(sourceFreezeFile, receipt)
    try {
      if (fingerprint(root, `${ep}/cowork/brief.research.json`) !== briefSha) {
        throw new AuthorJobError('AUTHOR_CONTEXT_PRESPAWN_DRIFT')
      }
      record('source-freeze', { path: `${ep}/cowork/source-freeze.json`, brief_research_sha256: briefSha })
    } catch (error) {
      fs.unlinkSync(sourceFreezeFile)
      throw error
    }
    return true
  }
  return freezeResearchSources
}

function sharedFreezeFactory({ root, ep, entry, window, state, record, fingerprintImpl = fingerprint }) {
  const sourceFreezeFile = safeFile(root, sourceFreezeRelative(ep))
  return (expectedSha = null) => sharedFreeze({ root, episode: ep, entry, windowId: window.id, attempt: state.attempt, expectedSha,
    sourceFreezeFile, safeFile, fingerprint: fingerprintImpl, record, fail: message => new AuthorJobError(message) })
}

// ---- tree snapshot / restore：同一 fixture 上先跑原 closure、還原、再跑共用 helper ----
function snapshot(root) {
  const files = new Map(), dirs = new Set(), links = new Map()
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isSymbolicLink()) links.set(full, fs.readlinkSync(full))
      else if (entry.isDirectory()) { dirs.add(full); walk(full) }
      else files.set(full, { bytes: fs.readFileSync(full), mode: fs.statSync(full).mode & 0o777 })
    }
  }
  walk(root)
  return { root, files, dirs, links }
}
function restore(snap) {
  const current = snapshot(snap.root)
  for (const file of current.files.keys()) if (!snap.files.has(file)) fs.unlinkSync(file)
  for (const link of current.links.keys()) if (!snap.links.has(link)) fs.unlinkSync(link)
  for (const dir of [...current.dirs].sort((a, b) => b.length - a.length)) if (!snap.dirs.has(dir)) fs.rmdirSync(dir)
  for (const [file, { bytes, mode }] of snap.files) {
    if (!current.files.has(file) || !current.files.get(file).bytes.equals(bytes)) { fs.writeFileSync(file, bytes); fs.chmodSync(file, mode) }
  }
}
function treeDigest(root) {
  const snap = snapshot(root)
  return Object.fromEntries([...snap.files].map(([file, { bytes }]) => [path.relative(root, file), file.endsWith('source-freeze.json')
    ? normalizedReceipt(bytes) : sha(bytes)]).sort(([a], [b]) => a.localeCompare(b)))
}
function normalizedReceipt(bytes) {
  let value
  try { value = JSON.parse(bytes) } catch { return sha(bytes) }
  if (!value || typeof value !== 'object') return sha(bytes)
  return JSON.stringify(Object.keys(value).map(key => [key, key === 'created_at' ? typeof value[key] : value[key]]))
}

function outcome(make, args) {
  const steps = []
  let value, error = null
  try { value = make({ ...args, record: (label, data) => { steps.push({ label, ...data }); args.onRecord?.(label) } })(args.expectedSha ?? null) }
  catch (caught) { error = { name: caught.name, message: caught.message } }
  return { value, error, steps, tree: treeDigest(args.root) }
}

// 同一 fixture、同一 setup：原 closure 與共用 helper 的回傳、錯誤、step 與整棵樹結果必須相同。
function assertEquivalent(f, label, { setup = () => {}, expectedSha = null, onRecord, fingerprintImpl } = {}) {
  setup()
  const base = snapshot(f.root)
  const args = { root: f.root, ep: f.ep, entry: f.entry, window: { id: '16:30' }, state: { attempt: 2 }, expectedSha, onRecord }
  const legacyFingerprint = fingerprintImpl?.()
  const legacy = outcome(a => legacyFreezeFactoryWith(a, legacyFingerprint), args)
  restore(base)
  const shared = outcome(a => sharedFreezeFactory({ ...a, fingerprintImpl: fingerprintImpl?.() ?? fingerprint }), args)
  restore(base)
  assert.deepEqual(shared, legacy, label)
  return legacy
}
// 原 closure 直接引用模組層 fingerprint；只有「凍結後 brief 被換」這一例需要注入計次版本。
function legacyFreezeFactoryWith(args, fingerprintOverride) {
  if (!fingerprintOverride) return legacyFreezeFactory(args)
  const original = fingerprint
  fingerprint = fingerprintOverride
  try { const run = legacyFreezeFactory(args); return expected => { try { return run(expected) } finally { fingerprint = original } } }
  catch (error) { fingerprint = original; throw error }
}

const briefPath = f => path.join(f.root, f.ep, 'cowork/brief.research.json')
const freezePath = f => path.join(f.root, f.ep, 'cowork/source-freeze.json')

test('抽取前後同語意：EP58 週三／週五首次凍結、重入、EP55 無方法快照', t => {
  for (const [slot, episodeNumber] of [['wed', 58], ['fri', 58], ['wed', 55]]) {
    const f = genuineEpisode(t, slot, { stopAt: 'research-brief', episodeNumber })
    const fresh = assertEquivalent(f, `${slot}${episodeNumber} fresh`)
    assert.equal(fresh.value, true)
    assert.deepEqual(fresh.steps.map(step => step.label), episodeNumber >= 58 ? ['method-snapshots', 'source-freeze'] : ['source-freeze'])
    const receipt = JSON.parse(fresh.tree[path.relative(f.root, freezePath(f))])
    assert.deepEqual(receipt.map(([key]) => key), ['schema_version', 'episode', 'air_date', 'brief_research_sha256', 'created_at', 'created_by', 'window', 'attempt', 'note'])
    assert.equal(fs.existsSync(freezePath(f)), false, 'restore 後回到未凍結')
    // 已凍結後再呼叫：兩邊都回 false、不加 step、不改檔。
    sharedFreezeFactory({ root: f.root, ep: f.ep, entry: f.entry, window: { id: '16:30' }, state: { attempt: 1 }, record: () => {} })()
    const again = assertEquivalent(f, `${slot}${episodeNumber} existing`)
    assert.equal(again.value, false); assert.deepEqual(again.steps, [])
    console.log(`C08_FREEZE_EQUIVALENT ${slot}${episodeNumber} steps=${fresh.steps.map(step => step.label).join('+')}`)
  }
  assert.equal(SHARED_SCHEMA, SOURCE_FREEZE_SCHEMA)
})

test('抽取前後同語意：drift／缺件／損壞／方法原件漂移／記錄失敗／凍結後 brief 被換，錯誤與 rollback 相同', t => {
  const f = genuineEpisode(t, 'wed', { stopAt: 'research-brief' })
  const briefSha = sha(fs.readFileSync(briefPath(f)))
  const cases = [
    ['expected sha drift', { expectedSha: '0'.repeat(64) }, /^AUTHOR_CONTEXT_PRESPAWN_DRIFT$/u],
    ['existing freeze drift', { setup: () => fs.writeFileSync(freezePath(f), JSON.stringify({ schema_version: SOURCE_FREEZE_SCHEMA, episode: f.ep, brief_research_sha256: '1'.repeat(64) })) }, /^AUTHOR_SOURCE_FREEZE_DRIFT$/u],
    ['existing freeze other schema', { setup: () => fs.writeFileSync(freezePath(f), JSON.stringify({ schema_version: 'x', episode: f.ep, brief_research_sha256: briefSha })) }, /^AUTHOR_SOURCE_FREEZE_DRIFT$/u],
    ['corrupt freeze', { setup: () => fs.writeFileSync(freezePath(f), '{') }, /^AUTHOR_SOURCE_FREEZE_INVALID /u],
    ['method source drift', { setup: () => fs.appendFileSync(path.join(f.root, 'cowork-workflow.md'), 'drift\n') }, /^AUTHOR_METHOD_SNAPSHOT_BLOCKED METHOD_SNAPSHOT_SOURCE_DRIFT role=cowork_workflow$/u],
    ['record failure rolls back', { onRecord: label => { if (label === 'source-freeze') throw new AuthorJobError('RECORD_FAILED') } }, /^RECORD_FAILED$/u],
  ]
  for (const [label, options, pattern] of cases) {
    const before = snapshot(f.root)
    const result = assertEquivalent(f, label, options)
    assert.match(result.error?.message ?? '', pattern, label)
    if (label === 'record failure rolls back') assert.equal(result.tree[path.relative(f.root, freezePath(f))], undefined, '失敗即撤回本次凍結')
    restore(before)
  }
  // 凍結寫入後 brief 被換：兩邊都 AUTHOR_CONTEXT_PRESPAWN_DRIFT 並撤回 freeze。
  const baseFingerprint = fingerprint
  const counting = () => { let calls = 0; return (root, relative) => {
    const value = baseFingerprint(root, relative)
    return relative.endsWith('brief.research.json') && ++calls === 2 ? '2'.repeat(64) : value
  } }
  const swapped = assertEquivalent(f, 'post-write brief swap', { fingerprintImpl: counting })
  assert.equal(swapped.error?.message, 'AUTHOR_CONTEXT_PRESPAWN_DRIFT')
  assert.equal(swapped.tree[path.relative(f.root, freezePath(f))], undefined)
  // 缺 research brief。
  const moved = `${briefPath(f)}.moved`
  fs.renameSync(briefPath(f), moved)
  assert.equal(assertEquivalent(f, 'missing brief').error?.message, 'AUTHOR_SOURCE_FREEZE_MISSING_RESEARCH_BRIEF')
  fs.renameSync(moved, briefPath(f))
  // freeze 路徑是 symlink：原 safeFile 在建立 closure 時就拒絕，共用 helper 由同一 safeFile 擋下。
  fs.symlinkSync(path.join(f.root, 'elsewhere.json'), freezePath(f))
  for (const make of [legacyFreezeFactory, sharedFreezeFactory]) {
    assert.throws(() => make({ root: f.root, ep: f.ep, entry: f.entry, window: { id: '16:30' }, state: { attempt: 1 }, record: () => {} }),
      error => error.name === 'AuthorJobError' && error.message === `AUTHOR_SYMLINK ${f.ep}/cowork/source-freeze.json`)
  }
  fs.unlinkSync(freezePath(f))
})

test('唯讀 inspectSourceFreeze：有效凍結 readback；缺件 WAITING 且不建立；brief／air_date／方法快照漂移與 symlink 拒絕', t => {
  const f = genuineEpisode(t, 'wed', { stopAt: 'research-brief' })
  const before = snapshot(f.root)
  const waiting = inspectSourceFreeze({ podcastDir: f.root, episode: f.ep, entry: f.entry })
  assert.equal(waiting.status, 'WAITING_SOURCE_FREEZE')
  assert.deepEqual(treeDigest(f.root), (() => { restore(before); return treeDigest(f.root) })(), '唯讀：不建立 freeze 或方法快照')
  sharedFreezeFactory({ root: f.root, ep: f.ep, entry: f.entry, window: { id: '16:30' }, state: { attempt: 1 }, record: () => {} })()
  const valid = inspectSourceFreeze({ podcastDir: f.root, episode: f.ep, entry: f.entry })
  assert.equal(valid.status, 'SOURCE_FREEZE_VALID', JSON.stringify(valid))
  assert.equal(valid.freeze.sha256, sha(fs.readFileSync(freezePath(f))))
  assert.equal(valid.research_brief.sha256, sha(fs.readFileSync(briefPath(f))))
  for (const input of valid.method_manifest.inputs) {
    const bytes = fs.readFileSync(path.join(f.root, input.path))
    assert.equal(sha(bytes), input.sha256); assert.equal(bytes.length, input.bytes)
  }
  const frozen = snapshot(f.root)
  assert.equal(inspectSourceFreeze({ podcastDir: f.root, episode: f.ep, entry: { ...f.entry, air_date: '2026-09-10' } }).status, 'SOURCE_FREEZE_DRIFT')
  fs.appendFileSync(briefPath(f), ' ')
  assert.equal(inspectSourceFreeze({ podcastDir: f.root, episode: f.ep, entry: f.entry }).status, 'SOURCE_FREEZE_DRIFT')
  restore(frozen)
  const bin = path.join(f.root, valid.method_manifest.inputs[0].path)
  fs.chmodSync(bin, 0o600); fs.appendFileSync(bin, 'x')
  const corrupt = inspectSourceFreeze({ podcastDir: f.root, episode: f.ep, entry: f.entry })
  assert.equal(corrupt.status, 'METHOD_SNAPSHOT_BLOCKED'); assert.match(corrupt.errors[0], /METHOD_SNAPSHOT_CORRUPT/u)
  restore(frozen)
  const real = `${freezePath(f)}.real`
  fs.renameSync(freezePath(f), real); fs.symlinkSync(real, freezePath(f))
  assert.equal(inspectSourceFreeze({ podcastDir: f.root, episode: f.ep, entry: f.entry }).status, 'SOURCE_FREEZE_INVALID')
  fs.unlinkSync(freezePath(f)); fs.renameSync(real, freezePath(f))
  assert.equal(inspectSourceFreeze({ podcastDir: f.root, episode: 'ep5x', entry: f.entry }).status, 'SOURCE_FREEZE_INVALID')
  assert.equal(inspectSourceFreeze({ podcastDir: f.root, episode: f.ep, entry: f.entry }).status, 'SOURCE_FREEZE_VALID')
})
