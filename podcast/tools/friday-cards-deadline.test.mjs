import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { readFridayCardsStatus, main } from './friday-cards-deadline.mjs'
import { telegramTransport } from './lib/telegram-transport.mjs'
function fixture(t, code) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-deadline-cli-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true })
  fs.writeFileSync(path.join(root, 'tools/run-friday-cards-job.mjs'), code)
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ episodes: { ep66: { air_date: '2026-10-23', slot_type: 'fri' } } }))
  return root
}
test('真子process只傳check/episode，不因pending exit1吞掉JSON，不取production lock', async t => {
  const root = fixture(t, `if (JSON.stringify(process.argv.slice(2)) !== JSON.stringify(['--check','--episode','ep66'])) throw Error('unexpected args');console.log(JSON.stringify({episode:'ep66',air_date:'2026-10-23',status:'WAITING_RAW_DATA',formal:false,groups:[]}));process.exitCode=1`)
  const result = await readFridayCardsStatus({ podcastDir: root, episode: 'ep66' })
  assert.equal(result.status, 'WAITING_RAW_DATA')
  assert.equal(fs.existsSync(path.join(root, 'data')), false)
})
test('同步阻塞status child有界timeout，deadline仍發status不可驗告警', async t => {
  const root = fixture(t, 'while(true){}')
  fs.mkdirSync(path.join(root, 'data/production-notify'), { recursive: true })
  fs.writeFileSync(path.join(root, 'data/production-notify/telegram-channel.json'), JSON.stringify({ enabled: true, env_file: '/fixture/no-token' }))
  const result = await main({ podcastDir: root, now: new Date('2026-10-23T21:00:00+08:00'),
    inspect: args => readFridayCardsStatus({ ...args, timeoutMs: 150 }),
    transport: async message => { assert.match(message.body, /status 不可驗/u); return { outcome: 'sent' } } })
  assert.equal(result.alerts[0].outcome, 'sent')
})
test('HTTP fixture經原telegramTransport：ok:false不假sent，ok:true才記接受', async t => {
  const root = fixture(t, `console.log(JSON.stringify({episode:'ep66',air_date:'2026-10-23',status:'WAITING_RAW_DATA',formal:false,groups:[]}))`)
  fs.mkdirSync(path.join(root, 'data/production-notify'), { recursive: true })
  fs.writeFileSync(path.join(root, 'data/production-notify/telegram-channel.json'), JSON.stringify({ enabled: true, env_file: '/fixture/no-token' }))
  let requests = 0
  const transport = telegramTransport({ credentials: { token: 'fixture', chat: 'fixture' }, fetchImpl: async (url, args) => {
    assert.match(url, /sendMessage$/u); assert.match(JSON.parse(args.body).text, /2026-10-23\(Fri\)/u)
    return { status: 200, json: async () => ({ ok: ++requests > 1 }) }
  } })
  const first = await main({ podcastDir: root, now: new Date('2026-10-23T21:00:00+08:00'), transport })
  assert.equal(first.alerts[0].outcome, 'failed')
  const second = await main({ podcastDir: root, now: new Date('2026-10-23T21:01:00+08:00'), transport })
  assert.equal(second.alerts[0].outcome, 'sent')
  await main({ podcastDir: root, now: new Date('2026-10-23T21:02:00+08:00'), transport })
  assert.equal(requests, 2)
})
test('timer獨立service instance每分鐘到22:10，不被cards/service同步阻塞', () => {
  const timer = fs.readFileSync(path.resolve(import.meta.dirname, '../../deploy/systemd-user-formal/jcv-podcast-friday-cards-deadline.timer'), 'utf8')
  assert.match(timer, /^Unit=jcv-podcast@friday-cards-deadline.service$/mu)
  assert.match(timer, /^OnCalendar=Fri \*-\*-\* 21:\*:00 Asia\/Taipei$/mu)
  assert.match(timer, /^OnCalendar=Fri \*-\*-\* 22:00\.\.10:00 Asia\/Taipei$/mu)
  assert.doesNotMatch(timer, /Requires=.*cards|After=.*cards/u)
})

test('真production lock與card worker flock持有中，deadline仍送，原鎖bytes不變', async t => {
  const { withProductionLock, productionLockPath } = await import('./lib/production-lock.mjs')
  const { spawnSync } = await import('node:child_process')
  const root = fixture(t, `console.log(JSON.stringify({episode:'ep66',air_date:'2026-10-23',status:'WAITING_RAW_DATA',formal:false,groups:[]}))`)
  fs.mkdirSync(path.join(root, 'data/production-notify'), { recursive: true })
  fs.mkdirSync(path.join(root, 'data/card-jobs'), { recursive: true })
  fs.writeFileSync(path.join(root, 'data/production-notify/telegram-channel.json'), JSON.stringify({ enabled: true, env_file: '/fixture/no-token' }))
  const fd = fs.openSync(path.join(root, 'data/card-jobs/worker.lock'), 'a')
  t.after(() => fs.closeSync(fd))
  const darwin = process.platform === 'darwin'
  const acquired = spawnSync(darwin ? '/usr/bin/lockf' : '/usr/bin/flock', darwin ? ['-s', '-t', '0', '9'] : ['-n', '9'],
    { stdio: ['ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', fd] })
  assert.equal(acquired.status, 0)
  await withProductionLock(root, async () => {
    const before = fs.readFileSync(productionLockPath(root), 'utf8')
    const result = await main({ podcastDir: root, now: new Date('2026-10-23T21:00:00+08:00'), transport: async () => ({ outcome: 'sent' }) })
    assert.equal(result.alerts[0].outcome, 'sent')
    assert.equal(fs.readFileSync(productionLockPath(root), 'utf8'), before)
  })
})
