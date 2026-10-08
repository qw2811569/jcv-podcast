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
