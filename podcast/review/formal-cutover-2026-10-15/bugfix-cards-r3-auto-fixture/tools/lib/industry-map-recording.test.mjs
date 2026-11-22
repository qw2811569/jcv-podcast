import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { inspectIndustryMapRecording } from './industry-map-recording.mjs'
import { syntheticImapPacket } from '../testlib/industry-map-packet-fixture.mjs'
import { checkRecordingReady } from '../check-recording-ready.mjs'

function fixture(t, status = 'in_production') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'imap-recording-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const contract = { episode: 63, episodeArg: 'ep63', slotType: 'wed', registry: { air_date: '2026-10-14', status } }
  const packet = syntheticImapPacket()
  const folder = path.join(root, 'ep63/cowork'); fs.mkdirSync(folder, { recursive: true })
  const file = path.join(folder, 'industry-map-packet.json')
  const bytes = JSON.stringify(packet) + '\n'; fs.writeFileSync(file, bytes)
  const fullId = '20261014-1830-87654321'
  const comparison = { earlyReleaseId: packet.releaseId, fullReleaseId: fullId, state: 'earlyMismatch' }
  const responses = {
    status: { schema: 'imap.status/v1', activeReleaseId: fullId, earlyMismatch: true, earlyComparison: comparison },
    [`release ${packet.releaseId}`]: { schema: 'imap.public-release/v1', releaseId: packet.releaseId, scope: 'critical-early' },
    [`release ${fullId}`]: { schema: 'imap.public-release/v1', releaseId: fullId, earlyComparison: comparison },
  }
  const calls = []
  const reader = command => { calls.push(command); return { status: 0, stdout: Buffer.from(JSON.stringify(responses[command])) } }
  const options = { podcastDir: root, contract, reader, now: new Date('2026-10-14T19:00:00+08:00') }
  return { root, contract, packet, bytes, file, responses, options, calls, folder }
}

test('錄前 mismatch 綁 frozen ID，擋受影響排名並保留原 bytes；綠燈不清除否定', t => {
  const f = fixture(t)
  assert.match(inspectIndustryMapRecording(f.options).join('\n'), /IMAP_EARLY_MISMATCH.*受影響的 IMAP 排名主張禁止錄音/u)
  assert.deepEqual(f.calls, ['status', `release ${f.packet.releaseId}`, 'release 20261014-1830-87654321'])
  assert.equal(fs.readFileSync(f.file, 'utf8'), f.bytes)
  assert.match(inspectIndustryMapRecording({ ...f.options, reader: () => assert.fail('已觀測 mismatch 不因綠燈消失') }).join('\n'), /IMAP_EARLY_MISMATCH/u)
})

test('status 現在綠燈，full immutable manifest 仍可揭露 mismatch', t => {
  const f = fixture(t)
  f.responses.status.earlyMismatch = false
  f.responses.status.earlyComparison.state = 'earlyConfirmed'
  f.responses['release 20261014-1830-87654321'].earlyComparison = { ...f.responses.status.earlyComparison, state: 'earlyMismatch' }
  assert.match(inspectIndustryMapRecording(f.options).join('\n'), /IMAP_EARLY_MISMATCH/u)
})

test('其他 release 的 mismatch 不誤傷凍結版；pending 未 full 可錄排名 gate', t => {
  const f = fixture(t)
  for (const value of Object.values(f.responses)) if (value.earlyComparison) value.earlyComparison = { ...value.earlyComparison, earlyReleaseId: '20261014-1510-11111111' }
  assert.deepEqual(inspectIndustryMapRecording(f.options), [])
  delete f.responses.status.earlyComparison; f.responses.status.earlyMismatch = false
  assert.deepEqual(inspectIndustryMapRecording(f.options), [])
  assert.equal(fs.existsSync(path.join(f.folder, 'industry-map-invalidated.json')), false)
})

for (const status of ['recorded', 'published', 'binding', 'completed']) test(`${status} 只 append 更正列、要求 revision，不改凍結與已錄事實`, t => {
  const f = fixture(t, ['recorded', 'published'].includes(status) ? status : 'in_production')
  if (status === 'binding') fs.writeFileSync(path.join(f.root, 'ep63/recording-binding.json'), '{}')
  if (status === 'completed') fs.writeFileSync(path.join(f.folder, 'recording-completed.json'), '{}')
  const corrections = path.join(f.root, 'ep63/recording-corrections.md')
  fs.writeFileSync(corrections, '# 原有本人更正\n\n- 原列\n')
  for (let i = 0; i < 2; i++) assert.match(inspectIndustryMapRecording(f.options).join('\n'), /IMAP_CORRECTION_REQUIRED/u)
  const content = fs.readFileSync(corrections, 'utf8')
  assert.ok(content.startsWith('# 原有本人更正\n\n- 原列\n'))
  assert.equal((content.match(/IMAP_EARLY_MISMATCH:/g) ?? []).length, 1)
  assert.match(content, /2026-10-14\(Wed\).*新 revision/u)
  assert.equal(fs.readFileSync(f.file, 'utf8'), f.bytes)
  assert.equal(fs.existsSync(path.join(f.folder, 'industry-map-invalidated.json')), false)
})

test('reader 無法驗證、mismatch 缺 release ID：fail closed，不創造 mismatch 更正', t => {
  const f = fixture(t)
  assert.match(inspectIndustryMapRecording({ ...f.options, reader: () => ({ status: 1 }) }).join('\n'), /IMAP_MISMATCH_CHECK_BLOCKED/u)
  delete f.responses.status.earlyComparison
  assert.match(inspectIndustryMapRecording(f.options).join('\n'), /RELEASE_UNIDENTIFIED/u)
  assert.equal(fs.existsSync(path.join(f.root, 'ep63/recording-corrections.md')), false)
})

test('非啟用範圍或 deferred 無 packet 不叫 reader', t => {
  const f = fixture(t), reader = () => assert.fail('不適用不得讀正式 reader')
  assert.deepEqual(inspectIndustryMapRecording({ ...f.options, contract: { ...f.contract, episode: 61 }, reader }), [])
  fs.unlinkSync(f.file)
  assert.deepEqual(inspectIndustryMapRecording({ ...f.options, reader }), [])
})

test('真 recording gate 接 mismatch checker（假 reader），回 BLOCKED', t => {
  const f = fixture(t)
  fs.mkdirSync(path.join(f.root, 'tools'))
  fs.copyFileSync(new URL('../episode-types.json', import.meta.url), path.join(f.root, 'tools/episode-types.json'))
  fs.writeFileSync(path.join(f.root, 'episode-registry.json'), JSON.stringify({ schema_version: 1, active_episode: 'ep63', episodes: { ep63: { episode: 63, air_date: '2026-10-14', slot_type: 'wed', weekday: 'wed', status: 'in_production', previous_published_episode: 'ep62', exception: null } } }))
  const result = checkRecordingReady({ podcastDir: f.root, episodeArg: 'ep63', imapReader: f.options.reader })
  assert.equal(result.status, 'BLOCKED')
  assert.match(result.issues.join('\n'), /IMAP_EARLY_MISMATCH/u)
})
