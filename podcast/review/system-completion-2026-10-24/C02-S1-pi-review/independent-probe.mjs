import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { appendClosureBundle, readClosureBundle, isVerifiedClosureBundle, refreshVerifiedClosureBundle } from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-fresh-s1-review-20261024/podcast/tools/lib/closure-witness.mjs'
import { confirmedDualMarketClosure, consumeVerifiedClosure, requiredClosureRecheck, CLOSED_AIR_DATE_RECHECK } from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-fresh-s1-review-20261024/podcast/tools/lib/market-closure.mjs'

const candidate = '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-fresh-s1-review-20261024'
const out = path.dirname(fileURLToPath(import.meta.url))
const tmp = path.join(out, 'tmp')
assert.equal(process.version, 'v24.13.1')
assert.equal(fs.existsSync(tmp), false, 'review tmp must be exclusively absent')
fs.mkdirSync(tmp)
const sha = b => createHash('sha256').update(b).digest('hex')
const auditPath = path.join(candidate, 'podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json')
const annualPath = path.join(candidate, 'podcast/tools/fixtures/research-mainline/twse-holiday-schedule-2026.json')
const audit = JSON.parse(fs.readFileSync(auditPath))
const annual = fs.readFileSync(annualPath)
assert.equal(sha(annual), '7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117')
const twseOriginal = audit.originals.find(x => x.url.endsWith('.pdf'))
const tpexOriginal = audit.originals.find(x => x.url.includes('tpex.org.tw'))
const twseRaw = Buffer.from(twseOriginal.raw_base64, 'base64')
const tpexRaw = Buffer.from(tpexOriginal.raw_base64, 'base64')
const twseText = Buffer.from(audit.twse_pdf_extraction.text)
const tpexText = Buffer.from(JSON.parse(tpexRaw).data.content)
assert.equal(sha(twseRaw), twseOriginal.body_sha256)
assert.equal(sha(tpexRaw), tpexOriginal.body_sha256)
assert.equal(sha(twseText), audit.twse_pdf_extraction.text_sha256)
const originalSources = { 'annual.json': annual, 'twse.pdf': twseRaw, 'twse.txt': twseText, 'tpex.json': tpexRaw, 'tpex.txt': tpexText }
const rows = []

function inventory(root) {
  const list = []
  function walk(p, relative) {
    const s = fs.lstatSync(p)
    if (s.isSymbolicLink()) list.push({ path: relative, type: 'symlink', inode: s.ino, link: fs.readlinkSync(p) })
    else if (s.isDirectory()) {
      list.push({ path: relative, type: 'directory', inode: s.ino })
      for (const name of fs.readdirSync(p).sort()) walk(path.join(p, name), path.join(relative, name))
    } else list.push({ path: relative, type: 'file', inode: s.ino, bytes: s.size, sha256: sha(fs.readFileSync(p)) })
  }
  walk(root, '.')
  return list
}
function fixture(root) {
  fs.mkdirSync(path.join(root, 'sources'), { recursive: true })
  for (const [name, bytes] of Object.entries(originalSources)) fs.writeFileSync(path.join(root, 'sources', name), bytes, { flag: 'wx' })
  function descriptor(market, raw, text, original) {
    return { issuer: market === 'twse' ? 'Taiwan Stock Exchange' : 'Taipei Exchange', market,
      source_type: market === 'twse' ? 'TWSE_CLOSURE_PDF' : 'TPEX_CLOSURE_JSON',
      affected_date: '2026-10-23', scope: 'FULL_DAY', published_at: '2026-10-22T20:10:00+08:00', retrieved_at: '2026-10-23T05:12:45Z',
      url: original.url, id: market === 'twse' ? '8a8216d6a0fa351b01a1638507a10203' : '23117',
      raw_path: `sources/${raw}`, raw_bytes: originalSources[raw].length, raw_sha256: sha(originalSources[raw]),
      text_path: `sources/${text}`, text_bytes: originalSources[text].length, text_sha256: sha(originalSources[text]) }
  }
  const manifest = { schema_version: 'trading-calendar-closure-source-bundle/v2', affected_date: '2026-10-23', full_day: true,
    annual: { path: 'sources/annual.json', bytes: annual.length, sha256: sha(annual) }, previous_generation: null,
    sources: [descriptor('twse', 'twse.pdf', 'twse.txt', twseOriginal), descriptor('tpex', 'tpex.json', 'tpex.txt', tpexOriginal)] }
  const bytes = Buffer.from(JSON.stringify(manifest))
  fs.writeFileSync(path.join(root, 'manifest.json'), bytes, { flag: 'wx' })
  const args = { root, manifestPath: 'manifest.json', expectedSha256: sha(bytes) }
  const made = appendClosureBundle(args)
  assert.equal(made.status, 'WRITTEN')
  const ref = { root, bundlePath: made.path, expectedGeneration: made.generation }
  const snapshot = readClosureBundle(ref)
  return { root, args, made, ref, snapshot, manifest }
}
function capture(fn) {
  try { return { returned: fn(), error: null } }
  catch (e) { return { returned: null, error: { name: e.name, message: e.message, ...(e.code ? { code: e.code } : {}) } } }
}
function blocked(actual, pattern) {
  assert.ok(actual.error, `expected rejection, got ${JSON.stringify(actual)}`)
  assert.match(actual.error.message, pattern)
}
function both(f, pattern, date = '2026-10-23', value = f.snapshot) {
  const old = capture(() => confirmedDualMarketClosure(date, value))
  const fresh = capture(() => consumeVerifiedClosure(date, value, f.ref))
  blocked(old, pattern); blocked(fresh, pattern)
  return { old_api: old, new_api: fresh }
}
function check(id, group, attack, verify, options = {}) {
  const parent = fs.mkdtempSync(path.join(tmp, 'case-'))
  let phase = 'setup', f, before, attacked, actual
  try {
    f = fixture(path.join(parent, 'rootA'))
    f.parent = parent
    f.snapshotBytes = JSON.stringify(f.snapshot)
    before = inventory(parent)
    phase = 'own-scratch attack setup'
    const context = attack?.(f)
    attacked = inventory(parent)
    phase = 'product observation and assertions'
    actual = verify(f, context)
    assert.equal(JSON.stringify(f.snapshot), f.snapshotBytes, 'original memory snapshot changed')
    const after = inventory(parent)
    if (!options.allowsAppend) assert.deepEqual(after, attacked, 'consumer unexpectedly wrote files')
    rows.push({ id, group, status: 'PASS', actual, before, after_attack: attacked, after_calls: after,
      snapshot_unchanged: true, consumers_read_only: !options.allowsAppend })
  } catch (e) {
    rows.push({ id, group, status: phase === 'product observation and assertions' ? 'FAIL' : 'SETUP_ERROR', phase,
      actual, error: { name: e.name, message: e.message, stack: e.stack }, before,
      after_attack: attacked, after_calls: inventory(parent) })
  }
}

try {
  check('POS-append-read-both-APIs-noop', 'positive', null, f => {
    const old = confirmedDualMarketClosure('2026-10-23', f.snapshot)
    const fresh = consumeVerifiedClosure('2026-10-23', f.snapshot, f.ref)
    const expect = { last_complete_session: null, reason: '官方臨時全日休市', source_generation: f.made.generation }
    assert.deepEqual(old, expect); assert.deepEqual(fresh, expect)
    assert.ok(Object.isFrozen(old) && Object.isFrozen(fresh))
    const reread = refreshVerifiedClosureBundle(f.snapshot, f.ref)
    assert.notEqual(reread, f.snapshot); assert.ok(isVerifiedClosureBundle(reread) && Object.isFrozen(reread))
    assert.deepEqual(Object.keys(f.snapshot).sort(), ['schema_version','affected_date','full_day','annual','previous_generation','sources','generation'].sort())
    const b = inventory(f.parent), noop = appendClosureBundle(f.args), a = inventory(f.parent)
    assert.deepEqual(a, b); assert.equal(noop.source_state, 'identical_noop')
    return { old_api: old, new_api: fresh, fresh_object_is_new: true, private_provenance_not_public: true,
      noop: { status: noop.status, source_state: noop.source_state, generation: noop.generation }, all_inodes_and_hashes_unchanged: true }
  }, { allowsAppend: true })

  for (const leaf of Object.keys(originalSources)) for (const mode of ['drift', 'missing']) {
    check(`REF-${leaf}-${mode}`, 'five-refs-times-two-modes', f => {
      const p = path.join(f.root, 'sources', leaf)
      if (mode === 'missing') fs.unlinkSync(p)
      else { const bytes = fs.readFileSync(p); bytes[bytes.length - 1] ^= 1; fs.writeFileSync(p, bytes) }
    }, f => {
      assert.equal(isVerifiedClosureBundle(f.snapshot), true, 'brand remains identity, not freshness')
      return { ...both(f, mode === 'missing' ? /ENOENT/ : /HASH_OR_SIZE_MISMATCH/), brand_still_identity_only: true }
    })
  }

  check('PROVENANCE-foreign-valid-root-same-G', 'expectedRef', f => {
    const other = fixture(path.join(f.parent, 'rootB'))
    assert.equal(other.made.generation, f.made.generation)
    return other
  }, (f, other) => {
    const valid = consumeVerifiedClosure('2026-10-23', other.snapshot, other.ref)
    const foreign = capture(() => consumeVerifiedClosure('2026-10-23', f.snapshot, other.ref))
    blocked(foreign, /CLOSURE_EXPECTED_REF_MISMATCH/)
    return { B_independently_valid: valid, same_generation: other.made.generation, rejected_A_with_B: foreign }
  })
  check('PROVENANCE-alternate-valid-path-same-G', 'expectedRef', f => {
    const relative = 'alternate/same.json'
    fs.mkdirSync(path.join(f.root, 'alternate'))
    fs.copyFileSync(path.join(f.root, f.made.path), path.join(f.root, relative))
    const ref = { ...f.ref, bundlePath: relative }
    const snapshot = readClosureBundle(ref)
    return { ref, snapshot }
  }, (f, other) => {
    const valid = consumeVerifiedClosure('2026-10-23', other.snapshot, other.ref)
    const foreign = capture(() => consumeVerifiedClosure('2026-10-23', f.snapshot, other.ref))
    blocked(foreign, /CLOSURE_EXPECTED_REF_MISMATCH/)
    return { alternate_independently_valid: valid, rejected_foreign_path: foreign }
  })
  const badRefs = {
    'wrong-G': f => ({ ...f.ref, expectedGeneration: '0'.repeat(64) }),
    'missing-root': f => ({ bundlePath: f.ref.bundlePath, expectedGeneration: f.ref.expectedGeneration }),
    'missing-path': f => ({ root: f.root, expectedGeneration: f.ref.expectedGeneration }),
    'missing-G': f => ({ root: f.root, bundlePath: f.ref.bundlePath }),
    'extra-field': f => ({ ...f.ref, approved: true }),
    'undefined-ref': () => undefined, 'null-ref': () => null, 'array-ref': () => [],
    'string-ref': () => 'self-declared', 'empty-object': () => ({}),
    'bad-root-type': f => ({ ...f.ref, root: 1 }),
    'bad-path-type': f => ({ ...f.ref, bundlePath: {} }),
    'bad-G-format': f => ({ ...f.ref, expectedGeneration: 'F'.repeat(64) }),
    'path-traversal': f => ({ ...f.ref, bundlePath: '../outside.json' }),
  }
  for (const [name, maker] of Object.entries(badRefs)) check(`REFSHAPE-${name}`, 'expectedRef', null, f => {
    const actual = capture(() => consumeVerifiedClosure('2026-10-23', f.snapshot, maker(f)))
    blocked(actual, /CLOSURE_EXPECTED_REF_(INVALID|MISMATCH|REQUIRED)/)
    return actual
  })
  const forged = {
    spread: f => ({ ...f.snapshot }), clone: f => structuredClone(f.snapshot),
    'json-clone': f => JSON.parse(JSON.stringify(f.snapshot)),
    thin: f => ({ generation: f.made.generation }),
    'self-hash-ref': f => Object.freeze({ ...f.snapshot, root: f.root, bundlePath: f.made.path, expectedGeneration: f.made.generation }),
    'prototype-child': f => Object.create(f.snapshot),
    proxy: f => new Proxy(f.snapshot, {}),
  }
  for (const [name, maker] of Object.entries(forged)) check(`BRAND-${name}`, 'identity', null, f => {
    const value = maker(f); assert.equal(isVerifiedClosureBundle(value), false)
    return { is_verified: false, ...both(f, /CLOSURE_SOURCE_BUNDLE_INVALID/, '2026-10-23', value) }
  })
  check('MEMORY-nested-mutations-and-strict-TypeError', 'immutability', null, f => {
    const s = f.snapshot
    assert.ok([s,s.sources,s.sources[0],s.sources[1],s.annual].every(Object.isFrozen))
    const attempts = [Reflect.set(s,'affected_date','2026-10-26'),Reflect.set(s,'full_day',false),
      Reflect.set(s,'generation','0'.repeat(64)),Reflect.deleteProperty(s,'annual'),Reflect.set(s.annual,'bytes',0),
      Reflect.set(s.sources,'length',0),Reflect.set(s.sources[0],'raw_path','../escape'),Reflect.set(s.sources[1],'market','twse')]
    assert.deepEqual(attempts, Array(8).fill(false))
    const strict = capture(() => { s.annual.bytes = 0 })
    assert.equal(strict.error?.name, 'TypeError')
    return { reflect_results: attempts, strict_assignment: strict,
      old_api: confirmedDualMarketClosure('2026-10-23',s), new_api: consumeVerifiedClosure('2026-10-23',s,f.ref) }
  })
  check('DATE-wrong-affected-date', 'date', null, f => both(f, /CLOSURE_SOURCE_BUNDLE_INVALID/, '2026-10-26'))

  for (const leaf of ['sources/annual.json','sources/twse.pdf','sources/twse.txt','sources/tpex.json','sources/tpex.txt','GENERATION','sources','BUNDLE-ANCESTOR','ROOT']) {
    check(`SYMLINK-${leaf}`, 'path', f => {
      const target = leaf === 'GENERATION' ? path.join(f.root,f.made.path)
        : leaf === 'BUNDLE-ANCESTOR' ? path.dirname(path.join(f.root,f.made.path))
        : leaf === 'ROOT' ? f.root : path.join(f.root,leaf)
      const real = target + '.real'
      fs.renameSync(target, real); fs.symlinkSync(real, target)
    }, f => both(f, /PATH_ANCESTOR_SYMLINK|ROOT_NOT_PHYSICAL_DIRECTORY/))
  }
  for (const mode of ['generation-drift','generation-missing','sources-deleted','root-deleted']) {
    check(`DISK-${mode}`, 'bound-disk', f => {
      const target = path.join(f.root, f.made.path)
      if (mode === 'generation-drift') fs.appendFileSync(target,' ')
      if (mode === 'generation-missing') fs.unlinkSync(target)
      if (mode === 'sources-deleted') fs.rmSync(path.join(f.root,'sources'),{recursive:true})
      if (mode === 'root-deleted') fs.rmSync(f.root,{recursive:true})
    }, f => both(f, /BUNDLE_GENERATION_MISMATCH|ENOENT/))
  }

  // Recomputed hashes deliberately pass the byte-digest stage, so these cases
  // prove semantic source validation, not just an old generation mismatch.
  const malformed = {
    'wrong-bundle-day': m => { m.affected_date = '2026-10-22' },
    'half-day': m => { m.full_day = false },
    'missing-market': m => { m.sources.pop() },
    'duplicate-market': m => { m.sources[1] = structuredClone(m.sources[0]) },
    'wrong-descriptor-day': m => { m.sources[0].affected_date = '2026-10-22' },
    'wrong-descriptor-market': m => { m.sources[0].market = 'unknown' },
    'wrong-descriptor-scope': m => { m.sources[1].scope = 'HALF_DAY' },
    'descriptor-disconnect': m => { m.sources[0].text_path = m.sources[1].text_path },
    'raw-descriptor-disconnect': m => { m.sources[0].raw_path = m.sources[1].raw_path },
    'annual-self-hash-only': m => { m.annual = { sha256: '0'.repeat(64) } },
    'claimed-generation-field': m => { m.generation = '0'.repeat(64) },
    'source-path-escape': m => { m.sources[0].raw_path = '../escape' },
    'invalid-previous-G': m => { m.previous_generation = 'fake' },
    'wrong-source-url': m => { m.sources[0].url = 'https://example.invalid/closure' },
  }
  for (const [name, mutate] of Object.entries(malformed)) check(`SEMANTIC-${name}`, 'rehash-semantic-source', f => {
    const m = structuredClone(f.manifest); mutate(m)
    const b = Buffer.from(JSON.stringify(m)); fs.writeFileSync(path.join(f.root,f.made.path),b)
    return { ...f.ref, expectedGeneration: sha(b) }
  }, (f, ref) => {
    const actual = capture(() => readClosureBundle(ref))
    blocked(actual, /MANIFEST_CONTRACT_INVALID|BOTH_MARKETS_REQUIRED|SOURCE_DATE_OR_SCOPE_INVALID|SOURCE_ISSUER_OR_TYPE_INVALID|SOURCE_TEXT_HASH_OR_SIZE_MISMATCH|SOURCE_RAW_HASH_OR_SIZE_MISMATCH|ANNUAL_REFERENCE_REQUIRED|SOURCE_PATH_ESCAPE|PREVIOUS_GENERATION_INVALID|SOURCE_URL_INVALID/)
    return { recomputed_hash_reader: actual, old_bound_apis: both(f,/BUNDLE_GENERATION_MISMATCH/) }
  })
  check('SEMANTIC-noncanonical-generation', 'canonical-bytes', f => {
    const bytes = Buffer.from(JSON.stringify(f.manifest,null,2))
    fs.writeFileSync(path.join(f.root,f.made.path),bytes)
    return {...f.ref,expectedGeneration:sha(bytes)}
  }, (f,ref) => {
    const actual = capture(() => readClosureBundle(ref)); blocked(actual,/BUNDLE_GENERATION_MISMATCH/)
    return { recomputed_noncanonical_hash: actual, old_bound_apis: both(f,/BUNDLE_GENERATION_MISMATCH/) }
  })

  check('LEGACY-static-null-requiredRecheck', 'legacy', null, f => {
    const expected = {
      '2026-09-25': {last_complete_session:'2026-09-24',reason:'中秋節'},
      '2026-09-28': {last_complete_session:'2026-09-24',reason:'教師節'},
      '2026-10-09': {last_complete_session:'2026-10-08',reason:'國慶日補假'},
      '2026-10-23': {last_complete_session:'2026-10-22',reason:'薔琵颱風全日休市'},
    }
    const actual = {}
    for (const [date,want] of Object.entries(expected)) {
      assert.deepEqual(confirmedDualMarketClosure(date),want)
      const text = date === '2026-09-25' ? CLOSED_AIR_DATE_RECHECK
        : `${date} 上市與上櫃${want.reason}休市；行情截至 ${want.last_complete_session}，不存在 ${date} 收盤或當日法人資料。`
      assert.equal(requiredClosureRecheck(date),text)
      actual[date] = { closure: confirmedDualMarketClosure(date), recheck: requiredClosureRecheck(date) }
    }
    assert.equal(confirmedDualMarketClosure('2026-10-16'),null)
    assert.equal(requiredClosureRecheck('2026-10-16'),null)
    return { dates:actual,ordinary_closure:null,ordinary_recheck:null }
  })
} finally {
  fs.rmSync(tmp, { recursive:true,force:true })
}
const summary = { cases:rows.length, pass:rows.filter(x=>x.status==='PASS').length,
  fail:rows.filter(x=>x.status==='FAIL').length, setup_errors:rows.filter(x=>x.status==='SETUP_ERROR').length }
console.log(JSON.stringify({ node:process.version,execPath:process.execPath,candidate,import_mode:'direct absolute candidate source imports; no copied source tree, no CLI wrapper',
  source_inputs:{ audit:{path:auditPath,bytes:fs.statSync(auditPath).size,sha256:sha(fs.readFileSync(auditPath))},annual:{path:annualPath,bytes:annual.length,sha256:sha(annual)} },
  scratch_removed:!fs.existsSync(tmp),proof_layer:'real append/read/old API/new API filesystem primitive; not independent CLI, all-consumer or writer lease',summary,rows }))
process.exitCode = summary.fail || summary.setup_errors ? 1 : 0
