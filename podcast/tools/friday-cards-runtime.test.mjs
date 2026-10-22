import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { runTemporaryLane } from './run-temporary-vm-lane.mjs'

const hash = value => crypto.createHash('sha256').update(value).digest('hex')
function fixture(t, airDate, slotType = 'fri', extraLanes = []) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-runtime-'))
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const podcastDir = path.join(repo, 'podcast')
  fs.mkdirSync(path.join(podcastDir, 'tools'), { recursive: true })
  fs.mkdirSync(path.join(repo, 'deploy'))
  const marker = path.join(repo, 'executed')
  const sources = {
    'podcast-card-trigger.sh': `#!/bin/bash\nprintf ordinary > '${marker}'\n`,
    'run-friday-cards-job.mjs': `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, 'bypassed-ordinary-entry');`,
    'friday-cards-deadline.mjs': `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(marker)}, 'deadline');`,
  }
  for (const [name, bytes] of Object.entries(sources)) fs.writeFileSync(path.join(podcastDir, 'tools', name), bytes)
  const configBytes = JSON.stringify({ mode: 'production-vm', writerHost: 'jcv-dev', enabledLanes: ['cards', ...extraLanes] })
  fs.writeFileSync(path.join(repo, '.podcast-local.json'), configBytes)
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep66', episodes: { ep66: { air_date: airDate, slot_type: slotType } } }))
  const manifestBytes = JSON.stringify({ schema: 'podcast-vm-runtime/v1', configuration_sha256: hash(configBytes), files: Object.entries(sources).map(([name, bytes]) => ({ path: `podcast/tools/${name}`, sha256: hash(bytes) })) })
  fs.writeFileSync(path.join(repo, 'deploy/vm-runtime-manifest.json'), manifestBytes)
  return { repo, podcastDir, marker, env: { PODCAST_VM_MANIFEST_SHA256: hash(manifestBytes), PODCAST_VM_CONFIG_SHA256: hash(configBytes) } }
}

for (const [date, slot] of [
  ['2026-10-23', 'fri'],
  ['2026-10-30', 'fri'],
  ['2026-10-16', 'fri'],
  ['2026-10-21', 'wed'],
  ['2026-10-23', 'wed'],
]) test(`${date} cards runtime retains the ordinary tick entry without a second card timer`, async t => {
  const f = fixture(t, date, slot)
  const result = await runTemporaryLane({ ...f, lane: 'cards', now: new Date(`${date}T15:40:00+08:00`), hostname: 'jcv-dev', expectedMode: 'production-vm' })
  assert.equal(result.exit_code, 0)
  assert.equal(fs.readFileSync(f.marker, 'utf8'), 'ordinary', 'the ordinary entry owns the tick, lock and completion notification')
})

for(const at of ['2026-10-22T16:00:00+08:00','2026-10-24T00:30:00+08:00','2026-10-25T10:00:00+08:00','2026-10-26T10:00:00+08:00','2026-10-27T10:00:00+08:00'])test(`future Friday retains ordinary production tick on non-air day ${at}`,async t=>{
  const f=fixture(t,'2026-10-23')
  const result=await runTemporaryLane({...f,lane:'cards',now:new Date(at),hostname:'jcv-dev',expectedMode:'production-vm'})
  assert.equal(result.exit_code,0)
  assert.equal(fs.readFileSync(f.marker,'utf8'),'ordinary','ordinary runCardJob owns future scopes while the original tick retains debt audit and notifications')
})

test('deadline is a separately pinned lane and wrong writer cannot execute it', async t => {
  const f = fixture(t, '2026-10-23', 'fri', ['friday-cards-deadline'])
  const options = { ...f, lane: 'friday-cards-deadline', now: new Date('2026-10-23T21:00:00+08:00'), expectedMode: 'production-vm' }
  await assert.rejects(runTemporaryLane({ ...options, hostname: 'jcv-code-dev' }), /WRITER_HOST_MISMATCH/)
  assert.equal(fs.existsSync(f.marker), false)
  const result = await runTemporaryLane({ ...options, hostname: 'jcv-dev' })
  assert.equal(result.exit_code, 0)
  assert.equal(fs.readFileSync(f.marker, 'utf8'), 'deadline')
})
