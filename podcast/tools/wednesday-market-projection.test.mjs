import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { resolveWednesdayMarketProjection } from './lib/wednesday-market-projection.mjs'
import { projectionFixture, writeJson } from './testlib/wednesday-projection-fixture.mjs'
const resolve = f => resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract })

test('R059 full checker 同集完整週窗與前週基期，回傳 path／SHA／bytes', t => {
  const f = projectionFixture(t), value = resolve(f)
  assert.equal(value.status, 'READY', value.issues?.join('\n'))
  assert.equal(value.mode, 'full_air_date')
  assert.deepEqual(value.window, { baseline_date: '2026-10-08', session_dates: ['2026-10-12', '2026-10-13', '2026-10-14'], as_of: '2026-10-14' })
  assert.equal(value.sources.length, 2)
  assert.match(value.sources[0].sha256, /^[a-f0-9]{64}$/u)
  assert.ok(value.sources[0].bytes > 0)
})

test('R059 無當日原料回未就緒；已有來源或已綁 READY 後刪失／JSON 損壞不得降級', t => {
  const f = projectionFixture(t), bound = resolve(f)
  fs.unlinkSync(f.marketFile)
  assert.equal(resolve(f).status, 'BLOCKED', '當日榜仍存在，缺 market 錨不可退回昨天')
  fs.unlinkSync(f.boardFile)
  assert.equal(resolve(f).status, 'NOT_READY')
  assert.equal(resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: bound }).status, 'BLOCKED')
  writeJson(f.marketFile, f.pack); fs.writeFileSync(f.boardFile, '{')
  assert.equal(resolve(f).status, 'BLOCKED')
})

test('R059 只改 as_of／跨集同日／缺單一市場／單日窗／錯 baseline 都 BLOCK', t => {
  for (const [label, mutate] of [
    ['as-of label', f => { f.pack.rows = f.pack.rows.filter(row => row.date !== '2026-10-14') }],
    ['cross episode pack', f => { f.pack.episode = 62 }],
    ['cross episode board', f => { f.board.episode = 62 }],
    ['single market', f => { f.pack.rows = f.pack.rows.filter(row => row.market !== 'tpex') }],
    ['single session', f => { f.pack.session_dates = ['2026-10-14']; f.board.window.session_dates = ['2026-10-14'] }],
    ['wrong baseline', f => { f.pack.baseline_date = '2026-10-12'; f.board.window.baseline_date = '2026-10-12' }],
    ['yesterday board', f => { f.board.window.as_of = '2026-10-13' }],
    ['missing board session', f => { f.board.window.session_dates.splice(1, 1) }],
  ]) {
    const f = projectionFixture(t); mutate(f); writeJson(f.marketFile, f.pack); writeJson(f.boardFile, f.board)
    assert.equal(resolve(f).status, 'BLOCKED', label)
  }
})

test('R059 recording profile 價到今日法人昨日可 READY，full 與 recording 同日價格衝突必擋', t => {
  const f = projectionFixture(t, { fallback: true })
  const value = resolve(f)
  assert.equal(value.status, 'READY', value.issues?.join('\n'))
  assert.equal(value.mode, 'recording_air_date')
  assert.equal(value.institutional_as_of, '2026-10-13')
  const g = projectionFixture(t)
  const recording = structuredClone(g.pack)
  recording.extensions.recording_freshness = { price_as_of: g.pack.as_of, institutional_as_of: g.pack.as_of, is_fallback: false, fallback_reason: null }
  recording.rows[0].index_close += 1
  writeJson(path.join(g.root, 'ep63/recording-market-pack.json'), recording)
  assert.equal(resolve(g).status, 'BLOCKED')
})

test('R059 checker 非零／exception、raw 遺失、來源驗證中漂移都 fail closed', t => {
  for (const [label, mutate] of [
    ['checker fails', f => fs.writeFileSync(path.join(f.root, 'tools/check-market-pack.mjs'), 'process.exit(9)')],
    ['checker exception', f => fs.writeFileSync(path.join(f.root, 'tools/check-sector-board.mjs'), 'throw Error("fixture failure")')],
    ['raw missing', f => fs.unlinkSync(path.join(f.root, 'data/raw', `${f.pack.source_evidence[0].raw_sha256}.json`))],
    ['source drifts', f => fs.writeFileSync(path.join(f.root, 'tools/check-sector-board.mjs'), 'import fs from "node:fs"; fs.appendFileSync(process.argv[process.argv.indexOf("--scan")+1], "\\n")')],
  ]) { const f = projectionFixture(t); mutate(f); assert.equal(resolve(f).status, 'BLOCKED', label) }
})

test('R059 checker timeout 不降級 READY，保留 ETIMEDOUT 診斷', t => {
  const f = projectionFixture(t)
  fs.writeFileSync(path.join(f.root, 'tools/check-market-pack.mjs'), 'setInterval(() => {}, 1000)')
  const result = resolve(f)
  assert.equal(result.status, 'BLOCKED')
  assert.match(result.issues.join('\n'), /ETIMEDOUT/u)
})

test('R059 已綁投影 source drift BLOCK，未改檔重驗一致；不偷偷重綁', t => {
  const f = projectionFixture(t), bound = resolve(f)
  assert.equal(resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: bound }).status, 'READY')
  fs.appendFileSync(f.marketFile, '\n')
  assert.equal(resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: bound }).status, 'BLOCKED')
})

test('B3 首次無 brief 可 READY；explicit bound 與兩份同版 brief 聯合核對', t => {
  const f = projectionFixture(t), bound = resolve(f)
  assert.equal(bound.status, 'READY', bound.issues.join('\n'))
  for (const phase of ['research', 'writing']) writeJson(path.join(f.root, `ep63/cowork/brief.${phase}.json`), {
    episode: 'ep63', air_date: f.contract.registry.air_date, wednesday_market_projection: bound,
  })
  assert.equal(resolve(f).status, 'READY')
  assert.equal(resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: bound }).status, 'READY')
  const stale = { ...bound, price_as_of: '2026-10-13' }
  assert.equal(resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: stale }).status, 'BLOCKED', '兩份 brief 正確也不能掩蓋 stale explicit bound')
})

test('B3 存在缺投影 brief 且來源全無必須 BLOCK，不能當首次 builder NOT_READY', t => {
  const f = projectionFixture(t)
  fs.unlinkSync(f.marketFile); fs.unlinkSync(f.boardFile)
  writeJson(path.join(f.root, 'ep63/cowork/brief.research.json'), { episode: 'ep63', air_date: f.contract.registry.air_date })
  const result = resolve(f)
  assert.equal(result.status, 'BLOCKED')
  assert.match(result.issues.join('\n'), /R059.*brief.*投影/u)
})

test('B3 斷鏈 brief 不可當不存在：research／writing 都 BLOCK', t => {
  for (const phase of ['research', 'writing']) {
    const f = projectionFixture(t), file = path.join(f.root, `ep63/cowork/brief.${phase}.json`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.symlinkSync('missing-brief.json', file)
    assert.equal(resolve(f).status, 'BLOCKED', phase)
    assert.equal(fs.lstatSync(file).isSymbolicLink(), true)
  }
})

test('B3 explicit 同版投影不能掩蓋既有 brief 的跨集或 air_date 身分錯誤', t => {
  for (const phase of ['research', 'writing']) for (const changes of [{ episode: 'ep62' }, { air_date: '2026-10-07' }]) {
    const f = projectionFixture(t), bound = resolve(f)
    writeJson(path.join(f.root, `ep63/cowork/brief.${phase}.json`), {
      episode: 'ep63', air_date: f.contract.registry.air_date, wednesday_market_projection: bound, ...changes,
    })
    const result = resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: bound })
    assert.equal(result.status, 'BLOCKED', `${phase} ${JSON.stringify(changes)}`)
    assert.match(result.issues.join('\n'), /R059.*brief.*身分/u)
  }
})

test('R059 官方雙市場休市：air date N/A、末個真 session、前週基期，不造當日 row', t => {
  const f = projectionFixture(t, { airDate: '2026-09-28', asOf: '2026-09-24', baseline: '2026-09-18', sessions: ['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24'] })
  const value = resolve(f)
  assert.equal(value.status, 'READY', value.issues?.join('\n'))
  assert.equal(value.mode, 'closed_air_date')
  assert.equal(value.air_date_session, 'N/A')
  assert.equal(value.price_as_of, '2026-09-24')
})

test('R059 Friday、EP61 與已錄已發布 cohort 不追溯套用', t => {
  const f = projectionFixture(t)
  for (const changes of [{ slotType: 'fri' }, { episode: 61 }, { registry: { ...f.contract.registry, status: 'published' } }]) {
    assert.equal(resolveWednesdayMarketProjection({ podcastDir: '/nonexistent', contract: { ...f.contract, ...changes } }).status, 'NOT_APPLICABLE')
  }
})

test('R059 錄完後來源才到：existing completed marker 保護已錄；壞 marker BLOCK', t => {
  const f = projectionFixture(t, { airDate: '2026-09-09', baseline: '2026-09-04', sessions: ['2026-09-07', '2026-09-08', '2026-09-09'] })
  writeJson(path.join(f.root, 'ep63/cowork/recording-completed.json'), { schema_version: 'host-recording-completed/v1', episode: 'ep63', air_date: '2026-09-09', source: 'direct-user-message', owner_words: '已錄完', observed_at: '2026-09-09T09:00:00Z' })
  assert.equal(resolve(f).status, 'NOT_APPLICABLE')
  writeJson(path.join(f.root, 'ep63/cowork/recording-completed.json'), { episode: 'ep62' })
  assert.equal(resolve(f).status, 'BLOCKED')
})

test('R059 榜 raw 日期換標籤也 BLOCK，不只驗檔名 SHA', t => {
  const f = projectionFixture(t)
  const ev = f.board.source_evidence.find(ev => ev.role === 'quotes_end')
  const file = path.join(f.root, 'data/raw', `${ev.raw_sha256}.json`)
  const value = JSON.parse(fs.readFileSync(file)); value.date = '2026-10-13'
  const bytes = Buffer.from(JSON.stringify(value))
  // 新指紋合法，卻是昨天 payload；只驗 SHA 不能證明日期。
  ev.raw_sha256 = crypto.createHash('sha256').update(bytes).digest('hex')
  fs.writeFileSync(path.join(f.root, 'data/raw', `${ev.raw_sha256}.json`), bytes)
  writeJson(f.boardFile, f.board)
  assert.equal(resolve(f).status, 'BLOCKED')
})

test('R059 projection 指紋包含 flow witness 的 transitive raw，刪失不放行', t => {
  const f = projectionFixture(t)
  const quoteBytes = Buffer.from('{"fixture":"nested quote"}')
  const quoteSha = crypto.createHash('sha256').update(quoteBytes).digest('hex')
  const quoteFile = path.join(f.root, 'data/raw', `${quoteSha}.json`)
  fs.writeFileSync(quoteFile, quoteBytes)
  const ev = f.pack.source_evidence.find(ev => ev.role === 'flow_cross')
  const witness = JSON.parse(fs.readFileSync(path.join(f.root, 'data/raw', `${ev.raw_sha256}.json`)))
  witness.input_raw_sha256 = { quotes: quoteSha }
  const bytes = Buffer.from(JSON.stringify(witness))
  ev.raw_sha256 = crypto.createHash('sha256').update(bytes).digest('hex')
  fs.writeFileSync(path.join(f.root, 'data/raw', `${ev.raw_sha256}.json`), bytes)
  writeJson(f.marketFile, f.pack)
  const bound = resolve(f)
  assert.equal(bound.status, 'READY', bound.issues?.join('\n'))
  assert.ok(bound.raw_sources.some(source => source.path.endsWith(`${quoteSha}.json`)))
  fs.unlinkSync(quoteFile)
  assert.equal(resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract, boundProjection: bound }).status, 'BLOCKED')
})

import { inspectWednesdayMarketSpeech } from './lib/wednesday-market-projection.mjs'
test('R059 來源驗完到正文檢查間漂移／刪失仍回 BLOCK issue，不拋未處理例外', t => {
  const f = projectionFixture(t), projection = resolve(f)
  fs.appendFileSync(f.marketFile, '\n')
  assert.match(inspectWednesdayMarketSpeech({ speech: f.script, projection, podcastDir: f.root }).join('\n'), /R059.*漂移/u)
  fs.unlinkSync(f.marketFile)
  assert.doesNotThrow(() => assert.match(inspectWednesdayMarketSpeech({ speech: f.script, projection, podcastDir: f.root }).join('\n'), /R059/u))
})

import { sha } from './testlib/wednesday-projection-fixture.mjs'
function recordedBinding(f) {
  const files = [['draft.md', f.script], ['title-and-description.md', 'EP63 fixture title'], ['audio.mp3', 'synthetic fixture audio']]
  for (const [rel, bytes] of files) fs.writeFileSync(path.join(f.root, 'ep63', rel), bytes)
  return { episode: 'EP63', bound_at: '2026-10-08 21:00:00',
    audio: { rel: 'ep63/audio.mp3', sha256: sha(files[2][1]), bytes: Buffer.byteLength(files[2][1]) },
    targets: files.slice(0, 2).map(([rel, bytes]) => ({ kind: 'text', rel, sha256: sha(bytes), bytes: Buffer.byteLength(bytes) })) }
}

test('F3 binding 空物件、跨集、缺綁定、壞時間、air-date 衝突及兩份 marker 必各自驗', async t => {
  for (const [label, mutate, completed = false] of [
    ['empty', () => ({})], ['cross episode', b => ({ ...b, episode: 'EP62' })],
    ['no audio', b => ({ ...b, audio: null })], ['no draft', b => ({ ...b, targets: b.targets.slice(1) })],
    ['bad time', b => ({ ...b, bound_at: 'not-time' })],
    ['wrong air date', b => ({ ...b, air_date: '2026-10-07' })],
    ['bad binding after good completed', () => ({}), true],
  ]) await t.test(label, t => {
    const f = projectionFixture(t), binding = mutate(recordedBinding(f))
    const file = path.join(f.root, 'ep63/recording-binding.json')
    writeJson(file, binding)
    if (completed) writeJson(path.join(f.root, 'ep63/cowork/recording-completed.json'), { schema_version: 'host-recording-completed/v1', episode: 'ep63', air_date: f.contract.registry.air_date, source: 'direct-user-message', owner_words: '已錄完', observed_at: '2026-10-08T12:00:00Z' })
    const before = fs.readFileSync(file)
    const result = resolve(f)
    assert.equal(result.status, 'BLOCKED', label)
    assert.match(result.issues.join('\n'), /錄音|binding/u)
    assert.deepEqual(fs.readFileSync(file), before)
  })
})

test('F3 有效同集 binding 台北牆鐘時間保護已錄，音檔或稿件漂移必 BLOCK', t => {
  const f = projectionFixture(t), binding = recordedBinding(f)
  writeJson(path.join(f.root, 'ep63/recording-binding.json'), binding)
  assert.equal(resolve(f).reason, 'recorded_protected')
  fs.appendFileSync(path.join(f.root, 'ep63/audio.mp3'), 'changed')
  assert.equal(resolve(f).status, 'BLOCKED')
  fs.writeFileSync(path.join(f.root, 'ep63/audio.mp3'), 'synthetic fixture audio')
  fs.appendFileSync(path.join(f.root, 'ep63/draft.md'), 'changed')
  assert.equal(resolve(f).status, 'BLOCKED')
})

test('F3 有效 binding 不能掩蓋壞 completed；帶 air_date 的有效 binding 同樣保護', t => {
  const f = projectionFixture(t)
  writeJson(path.join(f.root, 'ep63/recording-binding.json'), { ...recordedBinding(f), air_date: f.contract.registry.air_date })
  assert.equal(resolve(f).reason, 'recorded_protected')
  writeJson(path.join(f.root, 'ep63/cowork/recording-completed.json'), { schema_version: 'host-recording-completed/v1', episode: 'ep62', air_date: f.contract.registry.air_date, source: 'direct-user-message', owner_words: '已錄完', observed_at: '2026-10-08T12:00:00Z' })
  assert.equal(resolve(f).status, 'BLOCKED')
})

test('F3 存在但斷鏈的 marker 不可當成不存在，兩種 marker 都 BLOCK', t => {
  for (const rel of ['ep63/recording-binding.json', 'ep63/cowork/recording-completed.json']) {
    const f = projectionFixture(t), file = path.join(f.root, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.symlinkSync('missing-marker.json', file)
    assert.equal(resolve(f).status, 'BLOCKED', rel)
    assert.equal(fs.lstatSync(file).isSymbolicLink(), true)
  }
})

test('JP-30 當日 T86 未公布：R059 第一段改吃 recording fallback pack，價格窗與族群榜仍到 air-date，只有法人 as-of 退一天', t => {
  const full = resolve(projectionFixture(t))
  const f = projectionFixture(t, { fallback: true })
  assert.equal(fs.existsSync(path.join(f.root, 'ep63/market-pack.json')), false, 'fixture 只有 recording-market-pack.json，模擬 postclose fallback 當下')
  const value = resolve(f)
  assert.equal(value.status, 'READY', value.issues?.join('\n'))
  assert.equal(value.mode, 'recording_air_date')
  assert.equal(value.air_date, '2026-10-14')
  assert.equal(value.price_as_of, '2026-10-14')
  assert.equal(value.institutional_as_of, '2026-10-13')
  // 價格窗與族群榜和「法人已完整」那條路完全相同：週三大盤週報＋族群榜不受 T86 晚到影響。
  assert.deepEqual(value.window, full.window)
  assert.equal(value.price_as_of, full.price_as_of)
  const board = s => s.sources.find(source => source.role === 'sector_board')
  assert.deepEqual(board(value), board(full))
  assert.deepEqual(value.sources.map(source => source.role), ['recording_market_pack', 'sector_board'])
})
