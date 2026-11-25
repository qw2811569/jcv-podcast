import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { CANDIDATE_DUE, inspectRecordingPreflight, runRecordingPreflight, targetAirDate } from './podcast-recording-preflight.mjs'
import { notifyLaneResult } from './lib/production-notify.mjs'

const repo = new URL('../../', import.meta.url)
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const taipei = text => new Date(`${text}+08:00`)
const big = 50 * 1024 ** 3
const beforeDue = ['2026-11-24T20:00:00', '2026-11-25T09:30:00', '2026-11-25T12:30:00', '2026-11-25T13:34:59', '2026-11-25T18:29:59'].map(taipei)
const afterDue = taipei('2026-11-25T18:38:00')
const names = ['broadcast-script.md', 'title-and-description.md', 'candidate-review.md']

// 合成 EP75；沒有 owner-dependency.json，與正式流程一樣沒有人產生它。
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'preflight-timing-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast')
  fs.mkdirSync(podcastDir)
  fs.writeFileSync(path.join(root, '.podcast-local.json'), JSON.stringify({ recordingNotionWriter: 'claude-app' }))
  fs.writeFileSync(path.join(podcastDir, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep75', episodes: {
    ep74: { episode: 74, air_date: '2026-11-20', slot_type: 'fri' },
    ep75: { episode: 75, air_date: '2026-11-25', slot_type: 'wed' },
  } }))
  const candidate = (revision = 0, { complete = true, status = 'DELIVERED' } = {}) => {
    const dir = path.join(podcastDir, 'data/drive-candidates/ep75', `r${revision}`)
    fs.mkdirSync(dir, { recursive: true })
    const sources = {}
    for (const name of complete ? names : names.slice(0, 2)) {
      const raw = Buffer.from(`Synthetic offline EP75 r${revision} ${name}\n`)
      fs.writeFileSync(path.join(dir, name), raw)
      sources[name] = { sha256: sha(raw), bytes: raw.length }
    }
    fs.writeFileSync(path.join(dir, 'delivery-state.json'), JSON.stringify({ status, episode: 'ep75', revision, complete, candidate_path: dir, sources }))
    return dir
  }
  const sent = []
  const notify = args => notifyLaneResult({ ...args, secondaries: [], transport: async message => { sent.push(message); return { outcome: 'sent', channel: 'fake' } } })
  const run = async (now, extra = {}) => {
    const lines = []
    const code = await runRecordingPreflight({ podcastDir, now, freeBytes: big, notify, log: line => lines.push(line), ...extra })
    return { code, result: JSON.parse(lines[0]), lines }
  }
  const latest = path.join(podcastDir, 'data/recording-preflight/ep75/latest.json')
  return { root, podcastDir, candidate, run, sent, latest }
}

for (const now of beforeDue) {
  test(`收稿前（${now.toISOString()}）沒有候選：回 NOT_DUE、exit 0、不通知、不寫 latest`, async t => {
    const f = fixture(t), { code, result, lines } = await f.run(now)
    assert.equal(result.status, 'NOT_DUE')
    assert.equal(result.reason, 'CANDIDATE_NOT_DUE')
    assert.equal(result.candidate_due_at, '2026-11-25T18:30:00+08:00')
    assert.equal(result.episode, 'ep75')
    assert.equal(result.app.candidate, 'NOT_RECEIVED', '沒收到就是沒收到，不假裝備妥')
    assert.equal(code, 0)
    assert.deepEqual(f.sent, [])
    assert.equal(lines.length, 1)
    assert.equal(fs.existsSync(f.latest), false)
    assert.equal(fs.existsSync(path.join(f.podcastDir, 'data/production-notify')), false)
  })
}

test('收稿後候選三稿齊全：READY、exit 0、不通知，沒有本人依賴收據也不擋', async t => {
  const f = fixture(t); f.candidate()
  const { code, result } = await f.run(afterDue)
  assert.equal(result.status, 'READY')
  assert.equal(code, 0)
  assert.deepEqual(result.code_issues, [])
  assert.deepEqual(result.owner_asks, [])
  assert.equal(result.app.candidate, 'CANDIDATE_ONLY')
  assert.equal(result.app.owner_dependency, 'UNKNOWN', '沒有收據不會被寫成已確認')
  assert.equal(result.app.canonical_gate, 'NOT_RUN')
  assert.match(result.notes.join('\n'), /不代表可錄/u)
  assert.equal(JSON.parse(fs.readFileSync(f.latest)).status, 'READY')
  assert.deepEqual(f.sent, [])
})

for (const [name, seed] of [['完全沒收到', () => {}], ['只有兩稿的部分輪', f => f.candidate(0, { complete: false })], ['尚未 DELIVERED', f => f.candidate(0, { status: 'PENDING' })]]) {
  test(`收稿後仍缺完整候選（${name}）：失敗、通知一次，同狀態重跑只去重`, async t => {
    const f = fixture(t); seed(f)
    const { code, result } = await f.run(afterDue)
    assert.equal(result.status, 'CODE_ACTION_REQUIRED')
    assert.equal(code, 1)
    assert.match(result.code_issues.join('\n'), /候選 UNKNOWN/u)
    assert.deepEqual(result.owner_asks, [], '缺稿不轉問本人')
    assert.equal(f.sent.length, 1)
    assert.match(f.sent[0].body, /Drive outbox/u)
    assert.doesNotMatch(f.sent[0].body, /15:00 前/u)
    const again = await f.run(taipei('2026-11-25T21:05:00'))
    assert.equal(again.code, 1)
    assert.match(again.lines.at(-1), /deduped/u)
    assert.equal(f.sent.length, 1)
    assert.equal(JSON.parse(fs.readFileSync(f.latest)).status, 'CODE_ACTION_REQUIRED')
  })
}

test('18:30 整點起就算到期；18:38 缺稿、之後補到，21:05 轉 READY', async t => {
  const f = fixture(t)
  assert.equal((await f.run(taipei('2026-11-25T18:30:00'))).result.status, 'CODE_ACTION_REQUIRED')
  assert.equal((await f.run(afterDue)).code, 1)
  f.candidate()
  const late = await f.run(taipei('2026-11-25T21:05:00'))
  assert.equal(late.result.status, 'READY')
  assert.equal(late.code, 0)
})

test('收稿前不遮真故障：候選壞件、收件紀錄損壞、磁碟不足、明示待答照樣失敗並通知', async t => {
  const broken = fixture(t)
  fs.appendFileSync(path.join(broken.candidate(), 'broadcast-script.md'), 'drift')
  const a = await broken.run(beforeDue[1])
  assert.equal(a.result.status, 'CODE_ACTION_REQUIRED'); assert.equal(a.code, 1); assert.equal(broken.sent.length, 1)

  const corrupt = fixture(t)
  fs.writeFileSync(path.join(corrupt.candidate(), 'delivery-state.json'), '{')
  assert.equal((await corrupt.run(beforeDue[1])).result.status, 'CODE_ACTION_REQUIRED')

  const disk = fixture(t)
  const d = await disk.run(beforeDue[1], { freeBytes: 3 * 1024 ** 3 })
  assert.equal(d.result.status, 'CODE_ACTION_REQUIRED'); assert.match(d.result.code_issues.join('\n'), /低於 5 GiB/u); assert.equal(disk.sent.length, 1)

  const missing = fixture(t), dir = path.join(missing.podcastDir, 'ep75')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'source.txt'), 'Synthetic original')
  fs.writeFileSync(path.join(dir, 'owner-dependency.json'), JSON.stringify({ schema: 'recording-owner-dependency/v1', episode: 'ep75',
    air_date: '2026-11-25', status: 'MISSING', question: 'Synthetic question', source: { path: path.join(dir, 'source.txt'), sha256: sha('Synthetic original') } }))
  const m = await missing.run(beforeDue[1])
  assert.equal(m.result.status, 'OWNER_INPUT_REQUIRED'); assert.deepEqual(m.result.owner_asks, ['Synthetic question'])
})

test('收據若真的存在或被 config 明指，驗不過仍要 Code 處理，不因降級而放行', async t => {
  const exists = fixture(t); exists.candidate()
  fs.mkdirSync(path.join(exists.podcastDir, 'ep75'))
  fs.writeFileSync(path.join(exists.podcastDir, 'ep75/owner-dependency.json'), '{}')
  assert.equal((await exists.run(afterDue)).result.status, 'CODE_ACTION_REQUIRED')

  const dangling = fixture(t); dangling.candidate()
  fs.mkdirSync(path.join(dangling.podcastDir, 'ep75'))
  fs.symlinkSync(path.join(dangling.root, 'gone.json'), path.join(dangling.podcastDir, 'ep75/owner-dependency.json'))
  assert.equal((await dangling.run(afterDue)).result.status, 'CODE_ACTION_REQUIRED')

  const pinned = fixture(t); pinned.candidate()
  fs.writeFileSync(path.join(pinned.root, '.podcast-local.json'), JSON.stringify({ recordingNotionWriter: 'claude-app',
    recordingPreflight: { ownerDependencyPath: path.join(pinned.podcastDir, 'ep75/owner-dependency.json') } }))
  const result = (await pinned.run(afterDue)).result
  assert.equal(result.status, 'CODE_ACTION_REQUIRED')
  assert.deepEqual(result.owner_asks, [])
})

test('config 明指候選路徑卻讀不到：不算「還沒到時間」', t => {
  const f = fixture(t)
  fs.writeFileSync(path.join(f.root, '.podcast-local.json'), JSON.stringify({ recordingNotionWriter: 'claude-app',
    recordingPreflight: { candidateStatePath: path.join(f.podcastDir, 'data/drive-candidates/ep75/r0/delivery-state.json') } }))
  assert.equal(inspectRecordingPreflight({ podcastDir: f.podcastDir, now: beforeDue[0], freeBytes: big }).status, 'CODE_ACTION_REQUIRED')
})

test('legacy writer 的前一晚持倉提問不變', t => {
  const f = fixture(t)
  fs.writeFileSync(path.join(f.root, '.podcast-local.json'), '{}')
  const result = inspectRecordingPreflight({ podcastDir: f.podcastDir, now: beforeDue[0], freeBytes: big })
  assert.equal(result.status, 'OWNER_INPUT_REQUIRED')
  assert.equal(result.owner_asks.length, 1)
})

test('正式 timer 每一列都落在錄音日、收稿到期之後；到期時點沿用 lane-health 三稿候選收件', () => {
  const read = file => fs.readFileSync(new URL(file, repo), 'utf8')
  const timer = read('deploy/systemd-user-formal/jcv-podcast-recording-preflight.timer')
  const rows = [...timer.matchAll(/^OnCalendar=(.+)$/gmu)].map(row => row[1])
  assert.deepEqual(rows, ['Wed', 'Fri'].flatMap(day => ['18:38:00', '21:05:00'].map(time => `${day} *-*-* ${time} Asia/Taipei`)))
  const days = { Wed: '2026-11-25', Fri: '2026-11-27' }
  for (const row of rows) {
    const [day, , time] = row.split(' ')
    const now = taipei(`${days[day]}T${time}`)
    assert.equal(targetAirDate(now), days[day], row)
    assert.ok(now >= taipei(`${days[day]}T${CANDIDATE_DUE}:00`), row)
  }
  assert.match(read('podcast/tools/lib/lane-health-watch.mjs'), new RegExp(`id:'recording',hour:'${CANDIDATE_DUE}'`, 'u'))
  // 第二次在收稿窗關閉（end 不含）之後，才是當天的最後結果。
  const { window } = JSON.parse(read('deploy/drive-candidate-runtime.production.json'))
  assert.ok('21:05' > window.end && CANDIDATE_DUE > window.start && CANDIDATE_DUE < window.end)
})
