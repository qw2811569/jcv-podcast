import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { adapter } from './ep65-flow-adapter.mjs'
import { snapshot, registerCandidate } from './ep65-flow.mjs'
import { receiveFixture, sha } from './ep65-app-receive-fixture.mjs'
import { appReceiveInput, receiveAppOriginals } from './ep65-app-receive.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ep65-app-receive-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return receiveFixture(root)
}
const request = input => ({ version: 1, episode: 65, operation: 'receive_app_candidate', actor: 'owner-fixture', input })
const send = (f, input = f.input, trustedBridge = true) => adapter({ root: f.root, raw: JSON.stringify(request(input)), trustedBridge })
test('empty B receives exact three original bodies through real fixed prepare/receive/register CLI', async t => {
  const f = fixture(t)
  assert.equal(snapshot(f).appIntake?.enabled, true)
  const result = await send(f)
  assert.equal(result.ok, true, JSON.stringify(result)); assert.equal(result.candidateId, 'B')
  assert.equal(result.revision, 0); assert.equal(result.packageSha, f.packageSha)
  assert.equal(result.recordingReady, false); assert.equal(result.publicationAllowed, false)
  const c = snapshot(f).candidates[0]
  assert.equal(c.contentSha, result.contentSha); assert.equal(c.draft, f.draft)
  assert.equal(c.checks.status, 'NOT_RUN')
  for (const [name, text] of [['broadcast-script.md', f.draft], ['title-and-description.md', f.title], ['candidate-review.md', f.selfReview]]) {
    const actual = fs.readFileSync(path.join(f.root, 'data/ep65-flow', c.relative, name))
    assert.deepEqual(actual, Buffer.from(text)); assert.deepEqual(result.files[name], { bytes: actual.length, sha256: sha(actual) })
  }
  assert.equal(result.receipt.status, 'RECEIVED_UNREVIEWED')
  assert.equal(result.receipt.provenance, 'CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED')
  assert.deepEqual(await send(f), result)
})
test('fixed adapter CLI rejects untrusted body actor and accepts trusted existing bridge env', t => {
  const f = fixture(t)
  const run = trusted => spawnSync(process.execPath, [path.join(HERE, 'ep65-flow-adapter.mjs'), '--root', f.root], { encoding: 'utf8', input: JSON.stringify(request(f.input)), env: { ...process.env, EP65_FLOW_TRUSTED_BRIDGE: trusted ? '1' : '0' }, timeout: 60000 })
  const denied = JSON.parse(run(false).stdout)
  assert.equal(denied.error, 'AUTHENTICATED_BRIDGE_REQUIRED')
  const accepted = run(true); assert.equal(accepted.status, 0, accepted.stdout)
  assert.equal(JSON.parse(accepted.stdout).files['broadcast-script.md'].sha256, sha(f.draft))
})
test('r0/r1 CAS, exact retry, idempotency conflict and revision budget preserve both originals', async t => {
  const f = fixture(t); const first = await send(f)
  assert.equal(first.ok, true, JSON.stringify(first))
  assert.equal((await send(f, { ...f.input, visibleModel: 'changed' })).error, 'IDEMPOTENCY_CONFLICT')
  const revised = { ...f.input, revision: 1, expectedRevision: 0, expectedContentSha: first.contentSha, idempotencyKey: 'intake-r1', draftBase64: Buffer.from(f.draft.replace('僅測試。', '第二版測試。')).toString('base64') }
  assert.equal((await send(f, { ...revised, expectedContentSha: '0'.repeat(64) })).status, 409)
  const second = await send(f, revised); assert.equal(second.ok, true, JSON.stringify(second)); assert.equal(second.revision, 1)
  assert.deepEqual(await send(f, revised), second)
  assert.equal((await send(f)).error, 'APP_INTAKE_REPLAY_STALE')
  assert.equal((await send(f, { ...revised, idempotencyKey: 'another-r1' })).status, 409)
  const state = JSON.parse(fs.readFileSync(path.join(f.root, 'data/ep65-flow/state.json')))
  assert.equal(state.histories.B.length, 2)
  assert.equal(fs.readFileSync(path.join(f.root, 'data/ep65-flow/candidates/B', `r0-${first.contentSha}`, 'broadcast-script.md'), 'utf8'), f.draft)
})
test('reject client paths, wrong package, malformed base64/UTF8, size and provenance before intake writes', async t => {
  const f = fixture(t)
  const bad = [
    { skillZip: '/tmp/untrusted.zip' }, { packageSha: '0'.repeat(64) }, { draftBase64: '!!!!' },
    { titleBase64: Buffer.from([255]).toString('base64') }, { selfReviewBase64: Buffer.from('a\0b').toString('base64') },
    { revision: 2 }, { expectedRevision: 0 }, { appSessionUrl: 'https://evil.test/chat/abcdefgh' },
    { exportedAt: '2026-10-18' }, { exportedAt: '2099-01-01T00:00:00Z' }, { visibleModel: 'a'.repeat(201) },
    { draftBase64: Buffer.alloc(512 * 1024 + 1, 97).toString('base64') }, { titleBase64: Buffer.from('a'.repeat(1001)).toString('base64') },
  ]
  for (const delta of bad) {
    const out = await send(f, { ...f.input, ...delta }); assert.equal(out.ok, false, JSON.stringify(delta))
    assert.equal(snapshot(f).candidates.length, 0)
    assert.equal(fs.existsSync(path.join(f.root, 'data/ep65-flow/app-intake')), false)
  }
})
test('missing disabled/wrong-host Skill provider and protection/lock fail closed', async t => {
  const f = fixture(t); const cp = path.join(f.root, 'data/ep65-flow/config.json'); const original = JSON.parse(fs.readFileSync(cp))
  for (const patch of [null, { ...original.appIntake, enabled: false }, { ...original.appIntake, hostname: 'wrong-host' }, { ...original.appIntake, skillZip: '/missing/skill.zip' }]) {
    fs.writeFileSync(cp, JSON.stringify({ ...original, appIntake: patch }))
    assert.equal((await send(f)).status, 503); assert.equal(snapshot(f).appIntake.enabled, false)
  }
  fs.writeFileSync(cp, JSON.stringify(original))
  // Legacy unknown owner and recorded protection use separate roots; neither lock is deleted.
  const blocked = fixture(t), lock = path.join(blocked.root, 'data/ep65-flow/.writer')
  fs.mkdirSync(lock); const originalLock = fs.lstatSync(lock)
  assert.equal((await send(blocked)).error, 'FLOW_BUSY_NO_LOCK_STEAL')
  assert.equal(fs.lstatSync(lock).ino, originalLock.ino)
  const recorded = fixture(t)
  fs.mkdirSync(path.join(recorded.root, 'ep65')); fs.writeFileSync(path.join(recorded.root, 'ep65/recording-binding.json'), '{}')
  assert.equal((await send(recorded)).error, 'RECORDED_OR_AUTHOR_BUSY')
  assert.equal(snapshot(f).candidates.length, 0)
})
test('phone r1 consumes the same total revision budget; app cannot add another r1', async t => {
  const f = fixture(t); const first = await send(f)
  const edited = await adapter({ root: f.root, trustedBridge: true, raw: JSON.stringify({ version: 1, episode: 65, operation: 'revise_draft', actor: 'owner-fixture', input: {
    candidateId: 'B', expectedRevision: 0, contentSha: first.contentSha, packageSha: f.packageSha, idempotencyKey: 'phone-r1', draft: f.draft.replace('僅測試。', '手機修改。'), title: 'EP.65 手機修改', selfReview: '手機修改說明，未驗內容。',
  } }) })
  assert.equal(edited.ok, true, JSON.stringify(edited))
  const out = await send(f, { ...f.input, revision: 1, expectedRevision: 0, expectedContentSha: first.contentSha, idempotencyKey: 'app-after-phone' })
  assert.equal(out.status, 409); assert.equal(out.error, 'APP_INTAKE_CANDIDATE_STALE')
  assert.equal(snapshot(f).candidates[0].revision, 1)
  assert.equal(fs.existsSync(path.join(f.root, 'data/ep65-flow/app-intake/received/r1')), false)
})
test('registered original retries recover missing replay without rewriting originals or losing state', async t => {
  const f = fixture(t); const first = await send(f)
  const statePath = path.join(f.root, 'data/ep65-flow/state.json')
  const state = JSON.parse(fs.readFileSync(statePath)); state.replay = {}; fs.writeFileSync(statePath, JSON.stringify(state))
  const originalPath = path.join(f.root, 'data/ep65-flow/app-intake/received/r0/manifest.json')
  const before = fs.readFileSync(originalPath)
  assert.deepEqual(await send(f), first)
  assert.deepEqual(fs.readFileSync(originalPath), before)
  assert.equal(snapshot(f).candidates[0].contentSha, first.contentSha)
  assert.equal(JSON.parse(fs.readFileSync(statePath)).histories.B.length, 1)
})
test('existing canonical script validator rejects malformed draft and preserves blocked originals', async t => {
  const f = fixture(t)
  const result = await send(f, { ...f.input, draftBase64: Buffer.from('# EP.64 wrong episode\n').toString('base64') })
  assert.equal(result.ok, false); assert.match(result.error, /SCRIPT_CANONICAL_SEGMENTS_INVALID|SCRIPT_EPISODE/)
  assert.equal(snapshot(f).candidates.length, 0)
  assert.equal(fs.existsSync(path.join(f.root, 'data/ep65-flow/app-intake/received')), false)
  assert.equal(fs.readdirSync(path.join(f.root, 'data/ep65-flow/app-intake/submissions')).length, 1)
})
function crashRegisterBeforeState(f, input) {
  const config = JSON.parse(fs.readFileSync(path.join(f.root, 'data/ep65-flow/config.json')))
  const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v
  const requestSha = sha(`${JSON.stringify(sort(request(input)))}\n`)
  const received = receiveAppOriginals({ root: f.root, config, input, prepared: appReceiveInput(config, input), requestSha, actor: 'owner-fixture' })
  const code = `import fs from 'node:fs';import {registerCandidate} from ${JSON.stringify(new URL('./ep65-flow.mjs', import.meta.url).href)};
const [root,manifestPath]=process.argv.slice(1);const rename=fs.renameSync;
fs.renameSync=(from,to)=>{if(to===root+'/data/ep65-flow/state.json')process.exit(73);return rename(from,to)};
registerCandidate({root,manifestPath,registrationOwner:{actor:'owner-fixture',requestSha:${JSON.stringify(requestSha)}}});process.exit(74);`
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code, f.root, received.manifestPath], { encoding: 'utf8', timeout: 60000 })
  assert.equal(child.status, 73, `${child.stdout}${child.stderr}`)
  return received.result
}
function originalsAt(f, c) {
  const base = path.join(f.root, 'data/ep65-flow/candidates/B', `r${c.revision}-${c.contentSha}`)
  return Object.fromEntries(['broadcast-script.md', 'title-and-description.md', 'candidate-review.md', 'submission.json', 'manifest.json'].map(name => {
    const file = path.join(base, name)
    return [name, { file, bytes: fs.readFileSync(file), mtime: fs.statSync(file).mtimeMs }]
  }))
}
test('register real exit73 after disk originals before state save retries r0/r1 without duplicate generation', async t => {
  const f = fixture(t)
  const statePath = path.join(f.root, 'data/ep65-flow/state.json')
  const initial = JSON.parse(fs.readFileSync(statePath)); initial.replay['kept:earlier'] = { preserved: true }; fs.writeFileSync(statePath, JSON.stringify(initial))
  const first = crashRegisterBeforeState(f, f.input)
  assert.equal(snapshot(f).candidates.length, 0)
  assert.deepEqual(JSON.parse(fs.readFileSync(statePath)).histories.B, [])
  const r0 = originalsAt(f, first)
  const restored = await send(f); assert.equal(restored.ok, true, JSON.stringify(restored))
  assert.equal(snapshot(f).candidates[0]?.contentSha, first.contentSha)
  assert.equal(JSON.parse(fs.readFileSync(statePath)).replay['kept:earlier'].preserved, true)
  assert.deepEqual(await send(f), restored)
  const revised = { ...f.input, revision: 1, expectedRevision: 0, expectedContentSha: first.contentSha, idempotencyKey: 'crash-r1', draftBase64: Buffer.from(f.draft.replace('僅測試。', '真crash第二版。')).toString('base64') }
  const second = crashRegisterBeforeState(f, revised)
  assert.equal(snapshot(f).candidates[0].contentSha, first.contentSha)
  const r1 = originalsAt(f, second)
  const restoredR1 = await send(f, revised); assert.equal(restoredR1.ok, true, JSON.stringify(restoredR1))
  assert.equal(snapshot(f).candidates[0].contentSha, second.contentSha)
  const state = JSON.parse(fs.readFileSync(statePath))
  assert.deepEqual(state.histories.B, [first.contentSha, second.contentSha]); assert.equal(state.replay['kept:earlier'].preserved, true)
  assert.deepEqual(await send(f, revised), restoredR1)
  assert.equal((await send(f, { ...revised, idempotencyKey: 'third-original', draftBase64: Buffer.from(f.draft).toString('base64') })).status, 409)
  assert.equal(fs.readdirSync(path.join(f.root, 'data/ep65-flow/candidates/B')).length, 2)
  for (const entry of [...Object.values(r0), ...Object.values(r1)]) {
    assert.deepEqual(fs.readFileSync(entry.file), entry.bytes); assert.equal(fs.statSync(entry.file).mtimeMs, entry.mtime)
  }
})
test('register disk-only retry rejects changed manuscript/submission/manifest without overwriting owner bytes', async t => {
  for (const changed of ['broadcast-script.md', 'submission.json', 'manifest.json']) {
    await t.test(changed, async t => {
      const f = fixture(t); const received = crashRegisterBeforeState(f, f.input)
      const originals = originalsAt(f, received); const target = originals[changed].file
      const ownerBytes = Buffer.concat([originals[changed].bytes, Buffer.from('\nOWNER CHANGE\n')]); fs.writeFileSync(target, ownerBytes)
      const result = await send(f)
      assert.equal(result.ok, false, JSON.stringify(result)); assert.match(result.error, /REGISTRATION_DISK_ORIGINAL_CHANGED/)
      assert.deepEqual(fs.readFileSync(target), ownerBytes)
      assert.equal(snapshot(f).candidates.length, 0)
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root, 'data/ep65-flow/state.json'))).histories.B, [])
    })
  }
})
test('register disk-only retry preserves a dangling owner symlink instead of replacing it', async t => {
  const f = fixture(t); const received = crashRegisterBeforeState(f, f.input)
  const target = originalsAt(f, received)['candidate-review.md'].file
  fs.unlinkSync(target); fs.symlinkSync('missing-owner-original.md', target)
  const result = await send(f)
  assert.equal(result.ok, false); assert.match(result.error, /REGISTRATION_DISK_ORIGINAL_CHANGED/)
  assert.equal(fs.lstatSync(target).isSymbolicLink(), true)
  assert.equal(fs.readlinkSync(target), 'missing-owner-original.md')
  assert.equal(snapshot(f).candidates.length, 0)
})
test('actual adapter throw before register state save releases its own lock and retry restores visible B', async t => {
  const f = fixture(t); const rename = fs.renameSync; let injected = false
  let failed
  fs.renameSync = (from, to) => {
    if (!injected && to === path.join(f.root, 'data/ep65-flow/state.json')) { injected = true; throw Error('INJECTED_REGISTER_STATE_RENAME') }
    return rename(from, to)
  }
  try { failed = await send(f) } finally { fs.renameSync = rename }
  assert.equal(injected, true); assert.equal(failed.ok, false); assert.equal(failed.error, 'INJECTED_REGISTER_STATE_RENAME')
  assert.equal(fs.existsSync(path.join(f.root, 'data/ep65-flow/.writer/protocol.json')), true)
  assert.equal(snapshot(f).candidates.length, 0)
  const restored = await send(f); assert.equal(restored.ok, true, JSON.stringify(restored))
  assert.equal(snapshot(f).candidates[0].contentSha, restored.contentSha)
  assert.deepEqual(await send(f), restored)
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, 'data/ep65-flow/state.json'))).histories.B.length, 1)
})


test('R7 phone and app r1 keep shared budget and current snapshot after exact operator r0 retry', async t => {
 for(const mode of ['phone','app'])await t.test(mode,async t=>{
  const f=fixture(t),first=await send(f)
  assert.equal(first.ok,true,JSON.stringify(first))
  const original=path.join(f.root,'data/ep65-flow/app-intake/received/r0/manifest.json')
  const beforeOriginal=fs.readFileSync(original),mtime=fs.statSync(original).mtimeMs
  const revisedInput={...f.input,revision:1,expectedRevision:0,expectedContentSha:first.contentSha,idempotencyKey:'r7-app-r1',draftBase64:Buffer.from(f.draft+'\napp revision').toString('base64')}
  const revised=mode==='app'?await send(f,revisedInput):await adapter({root:f.root,trustedBridge:true,raw:JSON.stringify({version:1,episode:65,operation:'revise_draft',actor:'owner-fixture',input:{candidateId:'B',expectedRevision:0,contentSha:first.contentSha,packageSha:f.packageSha,idempotencyKey:'r7-phone-r1',draft:f.draft+'\nphone revision',title:'EP.65 手機修訂',selfReview:'synthetic revision only'}})})
  assert.equal(revised.ok,true,JSON.stringify(revised))
  const statePath=path.join(f.root,'data/ep65-flow/state.json'),state=fs.readFileSync(statePath),current=snapshot(f)
  for(let i=0;i<3;i++)assert.equal(registerCandidate({root:f.root,manifestPath:original}).disposition,'EXACT_NOOP')
  assert.deepEqual(fs.readFileSync(statePath),state);assert.deepEqual(snapshot(f),current)
  assert.equal(current.candidates[0].revision,1);assert.equal(JSON.parse(state).histories.B.length,2)
  assert.equal((await send(f,{...revisedInput,idempotencyKey:'r7-another-app-r1'})).status,409)
  assert.equal((await send(f)).error,'APP_INTAKE_REPLAY_STALE')
  assert.deepEqual(fs.readFileSync(original),beforeOriginal);assert.equal(fs.statSync(original).mtimeMs,mtime)
  assert.deepEqual(fs.readFileSync(statePath),state)
 })
})
