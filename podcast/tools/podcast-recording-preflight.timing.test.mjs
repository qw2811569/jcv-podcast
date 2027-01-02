import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { CANDIDATE_DUE, inspectRecordingPreflight, runRecordingPreflight, runRecordingPreflightCli, targetAirDate } from './podcast-recording-preflight.mjs'
import { notifyLaneResult } from './lib/production-notify.mjs'

const repo = new URL('../../', import.meta.url)
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const taipei = text => new Date(`${text}+08:00`)
const big = 50 * 1024 ** 3
const beforeDue = ['2026-11-24T20:00:00', '2026-11-25T09:30:00', '2026-11-25T12:30:00', '2026-11-25T13:34:59', '2026-11-25T18:29:59'].map(taipei)
const afterDue = taipei('2026-11-25T18:52:00')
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
    assert.match(result.notes.join(' '), /還沒收到稿/u)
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

test('定時入口說明尚未收到稿；收到後不重查、不覆蓋收件證明', async t => {
  const f = fixture(t)
  const lines = []
  const reminder = now => runRecordingPreflightCli({ argv: [], podcastDir: f.podcastDir, now,
    env: { PODCAST_PYTHON_BIN: process.execPath }, runTls: () => ({ status: 0, stdout: 'a.test｜通｜ok' }),
    notify: async () => assert.fail('reminder repeated the notification'), log: line => lines.push(JSON.parse(line)) })
  for (const now of beforeDue.slice(0, 3)) {
    assert.equal(await reminder(now), 0)
    assert.match(lines.at(-1).notes.join(' '), /還沒收到稿/u)
    assert.equal(fs.existsSync(f.latest), false)
  }
  f.candidate()
  fs.mkdirSync(path.dirname(f.latest), { recursive: true })
  fs.writeFileSync(f.latest, 'prior receipt')
  assert.equal(await reminder(afterDue), 0)
  assert.equal(lines.at(-1).status, 'REMINDER')
  assert.equal(lines.at(-1).message, 'ep75 r0 收到了但錄前檢查還沒有結果')
  assert.equal(fs.readFileSync(f.latest, 'utf8'), 'prior receipt')
  const state = JSON.parse(fs.readFileSync(path.join(f.candidate(), 'delivery-state.json')))
  const checked = { episode: state.episode, revision: 'r0', checked_at: afterDue.toISOString(),
    script_sha256: state.sources[names[0]].sha256, receipt_sha256: sha('receipt') }
  fs.writeFileSync(f.latest, JSON.stringify({ status: 'OWNER_INPUT_REQUIRED', episode: checked.episode,
    checked_at: checked.checked_at, checked_draft: checked }))
  f.candidate(1, { complete: false })
  await reminder(afterDue)
  assert.match(lines.at(-1).message, /r0 .*OWNER_INPUT_REQUIRED/u)
  f.candidate(1)
  await reminder(afterDue)
  assert.equal(lines.at(-1).message, 'ep75 r1 收到了但錄前檢查還沒有結果')
})

test('同稿同缺件，磁碟剩餘數字浮動不重發；新增缺件仍通知', async t => {
  const f = fixture(t), messages = []
  for (const [revision, amount] of [[0, 4.8], [1, 4.7], [2, 4.6]]) {
    f.candidate(revision)
    const result = inspectRecordingPreflight({ podcastDir: f.podcastDir, now: afterDue, freeBytes: amount * 1024 ** 3 })
    result.checked_draft = { revision: 'r' + revision, script_sha256: sha('same') }
    if (revision === 2) result.code_issues.push('another missing item')
    await notifyLaneResult({ podcastDir: f.podcastDir, lane: 'preflight', result, secondaries: [],
      transport: async message => { messages.push(message); return { outcome: 'sent' } } })
    assert.equal(messages.length, revision === 2 ? 2 : 1)
  }
  assert.match(messages[0].body, /4\.8 GiB/u)
})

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
    const again = await f.run(taipei('2026-11-25T21:20:00'))
    assert.equal(again.code, 1)
    assert.match(again.lines.at(-1), /deduped/u)
    assert.equal(f.sent.length, 1)
    assert.equal(JSON.parse(fs.readFileSync(f.latest)).status, 'CODE_ACTION_REQUIRED')
  })
}

test('18:30 整點起就算到期；18:52 缺稿、之後補到，21:20 轉 READY', async t => {
  const f = fixture(t)
  assert.equal((await f.run(taipei('2026-11-25T18:30:00'))).result.status, 'CODE_ACTION_REQUIRED')
  assert.equal((await f.run(afterDue)).code, 1)
  f.candidate()
  const late = await f.run(taipei('2026-11-25T21:20:00'))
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

test('停播日推算出同一集號：下一個播出日真缺稿仍要再通知，不被去重壓掉', async t => {
  const f = fixture(t)
  fs.writeFileSync(path.join(f.podcastDir, 'episode-registry.json'), JSON.stringify({ episodes: { ep74: { episode: 74, air_date: '2026-11-20', slot_type: 'fri' } } }))
  const wed = await f.run(afterDue)
  const fri = await f.run(taipei('2026-11-27T18:52:00'))
  assert.deepEqual([wed.result.episode, fri.result.episode], ['ep75', 'ep75'])
  assert.equal(f.sent.length, 2)
  assert.match(f.sent[1].body, /2026-11-27/u)
})

for (const name of names) {
  for (const [kind, raw] of [['空白', Buffer.from(' \n\ufeff\n')], ['零位元組', Buffer.alloc(0)], ['非 UTF-8', Buffer.from([0xff, 0xfe, 0x41])]]) {
    test(`${name} ${kind}：收件端仍標完整，預檢不得 READY`, async t => {
      const f = fixture(t), dir = f.candidate()
      const state = JSON.parse(fs.readFileSync(path.join(dir, 'delivery-state.json')))
      fs.writeFileSync(path.join(dir, name), raw)
      state.sources[name] = { sha256: sha(raw), bytes: raw.length }
      fs.writeFileSync(path.join(dir, 'delivery-state.json'), JSON.stringify(state))
      for (const now of [beforeDue[1], afterDue]) {
        const { code, result } = await f.run(now)
        assert.equal(result.status, 'CODE_ACTION_REQUIRED')
        assert.equal(result.app.candidate, 'UNKNOWN')
        assert.equal(code, 1)
      }
    })
  }
}

test('18:52 缺稿、之後收到空白稿：21:20 是新狀況，要再通知並寫出原因', async t => {
  const f = fixture(t)
  assert.match((await f.run(afterDue)).result.code_issues.join('\n'), /PREFLIGHT_CANDIDATE_NOT_RECEIVED/u)
  const dir = f.candidate(), state = JSON.parse(fs.readFileSync(path.join(dir, 'delivery-state.json')))
  fs.writeFileSync(path.join(dir, names[0]), '')
  state.sources[names[0]] = { sha256: sha(''), bytes: 0 }
  fs.writeFileSync(path.join(dir, 'delivery-state.json'), JSON.stringify(state))
  const blank = await f.run(taipei('2026-11-25T21:20:00'))
  assert.match(blank.result.code_issues.join('\n'), /PREFLIGHT_CANDIDATE_EMPTY/u)
  assert.equal(f.sent.length, 2)
  fs.unlinkSync(path.join(dir, names[0]))
  assert.match((await f.run(taipei('2026-11-25T21:20:00'))).result.code_issues.join('\n'), /PREFLIGHT_ORIGINAL_MISSING/u)
  fs.writeFileSync(path.join(dir, 'delivery-state.json'), '{')
  assert.match((await f.run(taipei('2026-11-25T21:20:00'))).result.code_issues.join('\n'), /PREFLIGHT_ORIGINAL_UNREADABLE/u)
})

test('較新但不完整的輪次（部分、未完成、還沒有收件紀錄）：READY 舊完整輪並明列輪次', async t => {
  const f = fixture(t); f.candidate(3); f.candidate(4, { complete: false }); f.candidate(10, { status: 'PENDING' })
  fs.rmSync(path.join(f.candidate(5), 'delivery-state.json'))
  const { result } = await f.run(afterDue)
  assert.equal(result.status, 'READY')
  assert.equal(result.app.revision, 3)
  assert.deepEqual(result.app.newer_incomplete, [4, 5, 10])
  assert.match(result.notes.join('\n'), /較新但不完整的輪次 r4、r5、r10/u)
})

test('收據路徑不是「確定不存在」（集目錄其實是檔案）：交 Code，不拋錯', async t => {
  const f = fixture(t); f.candidate()
  fs.writeFileSync(path.join(f.podcastDir, 'ep75'), 'not a directory')
  const { code, result } = await f.run(afterDue)
  assert.equal(result.status, 'CODE_ACTION_REQUIRED')
  assert.match(result.code_issues.join('\n'), /本人依賴 UNKNOWN/u)
  assert.equal(code, 1)
})

test('registry 壞掉：到期前也要報，不當成「還沒到時間」', async t => {
  const f = fixture(t)
  fs.writeFileSync(path.join(f.podcastDir, 'episode-registry.json'), '{')
  const { code, result } = await f.run(beforeDue[1])
  assert.equal(result.status, 'CODE_ACTION_REQUIRED')
  assert.match(result.code_issues.join('\n'), /episode-registry\.json 讀不到/u)
  assert.equal(code, 1)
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
  assert.deepEqual(rows, ['Wed', 'Fri'].flatMap(day => ['18:52:00', '21:20:00'].map(time => `${day} *-*-* ${time} Asia/Taipei`)))
  const days = { Wed: '2026-11-25', Fri: '2026-11-27' }
  for (const row of rows) {
    const [day, , time] = row.split(' ')
    const now = taipei(`${days[day]}T${time}`)
    assert.equal(targetAirDate(now), days[day], row)
    assert.ok(now >= taipei(`${days[day]}T${CANDIDATE_DUE}:00`), row)
  }
  assert.match(read('podcast/tools/lib/lane-health-watch.mjs'), new RegExp(`id:'recording',hour:'${CANDIDATE_DUE}'`, 'u'))
  // 收稿一輪最多 20 分鐘：到期那輪（18:30）與最後一輪（20:55）都跑完，預檢才開始。
  const { window, interval_minutes } = JSON.parse(read('deploy/drive-candidate-runtime.production.json'))
  assert.ok(CANDIDATE_DUE > window.start && CANDIDATE_DUE < window.end)
  const limit = Number(/^TimeoutStartSec=(\d+)min$/mu.exec(read('deploy/systemd-user-formal/jcv-podcast-drive-receive.service'))[1])
  const minutes = text => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5))
  assert.ok(minutes('18:52') > minutes(CANDIDATE_DUE) + limit)
  assert.ok(minutes('21:20') > minutes(window.end) - interval_minutes + limit)
})
