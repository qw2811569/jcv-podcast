import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { runFridayCardsDeadline, fridayDeadlineTarget } from './friday-cards-deadline.mjs'

const roles = ['friday_carousel', 'weekly_taiwan_watch', 'weekly_event_review']
const at = time => new Date(`2026-10-23T${time}:00+08:00`)
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-deadline-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'ep66'), { recursive: true })
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep67', episodes: {
    ep66: { air_date: '2026-10-23', slot_type: 'fri', status: 'recorded' },
    ep67: { air_date: '2026-10-28', slot_type: 'wed' },
  } }))
  fs.mkdirSync(path.join(root, 'data/production-notify'), { recursive: true })
  fs.writeFileSync(path.join(root, 'data/production-notify/telegram-channel.json'), JSON.stringify({ enabled: true, env_file: '/fixture/no-token' }))
  return root
}
const pending = () => ({ episode: 'ep66', air_date: '2026-10-23', status: 'WAITING_RAW_DATA', formal: false,
  groups: roles.map(role => ({ role, status: 'WAITING_RAW_DATA', formal: false, verified: false,
    missing: ['TWSE T86'], step: '官方原件待齊', owner: 'Code（資料）' })) })
const done = () => ({ ...pending(), status: 'CARDS_VERIFIED', formal: true,
  groups: roles.map(role => ({ role, status: 'CARDS_VERIFIED', formal: true, verified: true, missing: [] })) })

test('Taipei 日期選當日 Friday，active 前進與已錄都不抑制欠卡', t => {
  const root = fixture(t)
  assert.equal(fridayDeadlineTarget(root, at('21:00')).episode, 'ep66')
  assert.equal(fridayDeadlineTarget(root, new Date('2026-10-21T21:00:00+08:00')), null)
})

test('21:00 一次含日期/缺件/step/owner，22:00另一次；已錄/author鎖不擋', async t => {
  const root = fixture(t), calls = []
  fs.writeFileSync(path.join(root, 'ep66/recording-completed.json'), '{}')
  fs.writeFileSync(path.join(root, 'ep66/.author-transaction.json'), '{}')
  const options = { podcastDir: root, inspect: async () => pending(), transport: async msg => { calls.push(msg); return { outcome: 'sent' } } }
  assert.equal((await runFridayCardsDeadline({ ...options, now: at('20:59') })).status, 'NOT_DUE')
  await runFridayCardsDeadline({ ...options, now: at('21:00') })
  await runFridayCardsDeadline({ ...options, now: at('21:01') })
  assert.equal(calls.length, 1)
  assert.match(calls[0].body, /2026-10-23\(Fri\)/u)
  assert.match(calls[0].body, /TWSE T86/u)
  assert.match(calls[0].body, /步驟.*官方原件待齊/u)
  assert.match(calls[0].body, /owner.*Code/u)
  await runFridayCardsDeadline({ ...options, now: at('22:00') })
  await runFridayCardsDeadline({ ...options, now: at('22:01') })
  assert.equal(calls.length, 2)
  assert.match(calls[1].title, /22:00/u)
})

test('失敗不假sent，下分鐘重試；成功即使缺件變更也只送一次', async t => {
  const root = fixture(t); let attempts = 0
  const state = pending()
  const options = { podcastDir: root, inspect: async () => state, transport: async () => ({ outcome: ++attempts === 1 ? 'failed' : 'sent', error: 'NETWORK_ERROR' }) }
  assert.equal((await runFridayCardsDeadline({ ...options, now: at('21:00') })).alerts[0].outcome, 'failed')
  assert.equal((await runFridayCardsDeadline({ ...options, now: at('21:01') })).alerts[0].outcome, 'sent')
  state.groups[0].missing = ['TPEx']
  await runFridayCardsDeadline({ ...options, now: at('21:02') })
  assert.equal(attempts, 2)
})

test('真三組verified才完成，file exists/formal旗標/漏組/重複組/錯日期均不算', async t => {
  const root = fixture(t)
  let calls = 0
  for (const bad of [
    { ...done(), groups: done().groups.slice(0, 2) },
    { ...done(), groups: [done().groups[0], done().groups[0], done().groups[2]] },
    { ...done(), groups: done().groups.map(g => ({ ...g, verified: false })) },
    { ...done(), air_date: '2025-10-23' },
    { ...done(), episode: 'ep64' },
    { ...done(), status: 'PRESENT_UNVERIFIED' },
  ]) {
    const other = fixture(t)
    const r = await runFridayCardsDeadline({ podcastDir: other, now: at('21:00'), inspect: async () => bad,
      transport: async () => { calls++; return { outcome: 'sent' } } })
    assert.notEqual(r.status, 'CARDS_VERIFIED')
  }
  assert.equal(calls, 6)
  const result = await runFridayCardsDeadline({ podcastDir: root, now: at('21:00'), inspect: async () => done(), transport: async () => { throw Error('must not send') } })
  assert.equal(result.status, 'CARDS_VERIFIED')
})

test('讀status失敗與無Telegram都保留待送；不冒傳送成功', async t => {
  const root = fixture(t)
  const r = await runFridayCardsDeadline({ podcastDir: root, now: at('22:00'), inspect: async () => { throw Error('raw error with secrets') }, transport: async () => ({ outcome: 'failed', error: 'NETWORK_ERROR' }) })
  assert.equal(r.alerts.every(x => x.outcome === 'failed'), true)
  assert.doesNotMatch(JSON.stringify(r), /secrets/u)
  fs.unlinkSync(path.join(root, 'data/production-notify/telegram-channel.json'))
  const absent = await runFridayCardsDeadline({ podcastDir: root, now: at('22:01'), inspect: async () => pending() })
  assert.equal(absent.alerts.every(x => x.outcome === 'failed'), true)
})

test('B6 notified/deduped/busy/disabled/exit0若無Telegram原sent receipt均不得寫sent', async t => {
  for (const action of ['notified', 'deduped', 'claimed_elsewhere', 'disabled', 'no_channel', 'config_invalid']) {
    const root = fixture(t)
    const r = await runFridayCardsDeadline({ podcastDir: root, now: at('21:00'), inspect: async () => pending(),
      sendAlert: async () => ({ action }) })
    assert.equal(r.alerts[0].outcome, 'failed', action)
  }
})

test('carousel scope VERIFIED可用，不能以單一research結果替代全部三組', async t => {
  const root = fixture(t), snapshot = done()
  snapshot.groups[0].status = 'RESEARCH_CARD_SCOPE_VERIFIED'
  const result = await runFridayCardsDeadline({ podcastDir: root, now: at('21:00'), inspect: async () => snapshot })
  assert.equal(result.status, 'CARDS_VERIFIED')
})

test('真deduped原receipt可恢復checkpoint，假sent state不能壓掉告警', async t => {
  const root = fixture(t); let attempts = 0
  const options = { podcastDir: root, inspect: async () => pending(), transport: async () => { attempts++; return { outcome: 'sent' } } }
  const first = await runFridayCardsDeadline({ ...options, now: at('21:00') })
  assert.equal(first.alerts[0].telegram_receipt.outcome, 'sent')
  const stateFile = path.join(root, `data/friday-cards-deadline/${first.alerts[0].key}.json`)
  fs.unlinkSync(stateFile)
  const resumed = await runFridayCardsDeadline({ ...options, now: at('21:01') })
  assert.equal(resumed.alerts[0].outcome, 'sent')
  assert.equal(resumed.alerts[0].action, 'deduped')
  assert.equal(attempts, 1)
  fs.writeFileSync(stateFile, JSON.stringify({ key: first.alerts[0].key, outcome: 'sent' }))
  const fake = await runFridayCardsDeadline({ ...options, now: at('21:02') })
  assert.ok(fake.alerts[0].telegram_receipt)
})

test('很長缺件仍保留三組步驟與owner，Telegram截斷不能吃掉最後一組', async t => {
  const root = fixture(t), snapshot = pending()
  snapshot.groups[0].missing = ['X'.repeat(8000)]
  snapshot.groups[2].owner = '最後一組owner'
  let message
  await runFridayCardsDeadline({ podcastDir: root, now: at('21:00'), inspect: async () => snapshot,
    transport: async msg => { message = msg; return { outcome: 'sent' } } })
  assert.ok(message.body.length < 3500)
  assert.match(message.body, /最後一組owner/u)
})

test('22:11以後只drain失敗outbox至23:50，不重驗/不造新事件，23:51停止', async t => {
  const root = fixture(t); let attempts = 0, inspected = 0
  const messages = []
  const options = { podcastDir: root, inspect: async () => { inspected++; return pending() },
    transport: async message => { messages.push(message); return { outcome: ++attempts <= 2 ? 'failed' : 'sent', error: 'NETWORK_ERROR' } } }
  const first = await runFridayCardsDeadline({ ...options, now: at('22:00') })
  assert.equal(first.alerts.filter(x => x.outcome === 'failed').length, 2)
  const drain = await runFridayCardsDeadline({ ...options, now: at('22:11') })
  assert.equal(drain.alerts.filter(x => x.outcome === 'sent').length, 2)
  assert.equal(inspected, 1)
  assert.deepEqual(messages[2], messages[0])
  assert.deepEqual(messages[3], messages[1])
  await runFridayCardsDeadline({ ...options, now: at('23:50') })
  assert.equal(attempts, 4)
  assert.equal((await runFridayCardsDeadline({ ...options, now: at('23:51') })).status, 'NOT_DUE')
  const empty = fixture(t)
  const none = await runFridayCardsDeadline({ podcastDir: empty, now: at('23:00'), inspect: async () => { throw Error('no new inspect') }, transport: async () => { throw Error('no new event') } })
  assert.equal(none.alerts.length, 0)
})

test('已發生的21:00告警失敗，卡後來verified仍補送原outbox，不把事故抹掉', async t => {
  const root = fixture(t); let attempts = 0; const messages = []
  const transport = async message => { messages.push(message); return { outcome: ++attempts === 1 ? 'failed' : 'sent', error: 'NETWORK_ERROR' } }
  await runFridayCardsDeadline({ podcastDir: root, now: at('21:00'), inspect: async () => pending(), transport })
  const result = await runFridayCardsDeadline({ podcastDir: root, now: at('21:01'), inspect: async () => done(), transport })
  assert.equal(result.alerts[0].outcome, 'sent')
  assert.deepEqual(messages[1], messages[0])
})


test('failed outbox JSON corruption after22:10 retains original bytes and sends an explicit recovery alert', async t => {
  const root = fixture(t), messages = []
  const options = { podcastDir: root, inspect: async () => pending(),
    transport: async message => { messages.push(message); return { outcome: messages.length <= 2 ? 'failed' : 'sent', error: 'NETWORK_ERROR' } } }
  const first = await runFridayCardsDeadline({ ...options, now: at('22:00') })
  const damaged = Buffer.from('{"key":"' + first.alerts[0].key + '","outcome":"failed",')
  const file = path.join(root, `data/friday-cards-deadline/${first.alerts[0].key}.json`)
  fs.writeFileSync(file, damaged)
  const drained = await runFridayCardsDeadline({ ...options, now: at('22:11'), inspect: async () => { throw Error('drain must not inspect') } })
  const recovery = drained.alerts.find(x => x.key === first.alerts[0].key)
  assert.equal(recovery?.outcome, 'sent')
  assert.equal(recovery?.recovery, 'corrupt-outbox')
  assert.match(recovery?.message.body ?? '', /原待補送內容損毀/u)
  assert.ok(messages[2].body.includes('21:00'))
  assert.ok(fs.readFileSync(path.join(root, recovery.corrupt_original.path)).equals(damaged))
  const again = await runFridayCardsDeadline({ ...options, now: at('22:12') })
  assert.equal(messages.length, 4, 'recovered checkpoint is deduped only after a real Telegram receipt')
  assert.equal(again.alerts[0].action, 'deduped')
})


test('sent checkpoint must retain the exact payload bound to its original Telegram receipt', async t => {
  for (const mutation of ['body', 'title', 'missing']) await t.test(mutation, async t => {
    const root = fixture(t), messages = []
    const options = { podcastDir: root, inspect: async () => pending(),
      transport: async message => { messages.push(message); return { outcome: 'sent' } } }
    const first = await runFridayCardsDeadline({ ...options, now: at('21:00') })
    const file = path.join(root, 'data/friday-cards-deadline/ep66-2026-10-23-21.json')
    const state = JSON.parse(fs.readFileSync(file, 'utf8')), original = state.message
    if (mutation === 'missing') delete state.message
    else state.message = { ...state.message, [mutation]: 'SYNTHETIC mismatched payload; never sent' }
    fs.writeFileSync(file, JSON.stringify(state))
    const resumed = await runFridayCardsDeadline({ ...options, now: at('21:01') })
    const repaired = JSON.parse(fs.readFileSync(file, 'utf8'))
    assert.deepEqual(repaired.message, original, 'mismatched outbox payload cannot inherit sent from a different original')
    assert.equal(repaired.attempts, 2, 'checkpoint must be reconciled through sendOpsAlert, not trusted by title alone')
    assert.deepEqual(resumed.alerts[0].telegram_receipt, first.alerts[0].telegram_receipt)
    assert.equal(messages.length, 1, 'the real original payload may dedupe; corrupted payload is never sent')
  })
})
