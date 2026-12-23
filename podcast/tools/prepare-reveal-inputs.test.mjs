import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { prepareRevealInputs, parseArgs } from './prepare-reveal-inputs.mjs'

const productionRoot = path.resolve(import.meta.dirname, '..')
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prepare-reveal-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools/lib'), { recursive: true })
  for (const file of ['tools/episode-types.json', 'tools/check-definition-lock.mjs', 'tools/init-reveal-adjudication.mjs', 'tools/lib/episode-contract.mjs', 'tools/lib/evaluation-plan.mjs']) fs.copyFileSync(path.join(productionRoot, file), path.join(root, file))
  fs.symlinkSync(path.join(productionRoot, 'tools/lib/friday-copy-amendment.mjs'), path.join(root, 'tools/lib/friday-copy-amendment.mjs'))
  fs.mkdirSync(path.join(root, 'ep52')); fs.mkdirSync(path.join(root, 'ep54'))
  const write = (rel, value) => fs.writeFileSync(path.join(root, rel), `${JSON.stringify(value, null, 2)}\n`)
  const read = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel)))
  write('episode-registry.json', { schema_version: 1, active_episode: 'ep54', episodes: {
    ep52: { episode: 52, air_date: '2026-09-04', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep51', status: 'published', exception: null },
    ep54: { episode: 54, air_date: '2026-09-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep52', status: 'in_production', exception: null },
  } })
  fs.writeFileSync(path.join(root, 'ep52/card.html'), '<p>frozen card</p>')
  write('ep52/published-calls.json', {
    episode: 'EP52', forecast_role_policy: 'quadrants-v2', published_at: null, published_versions: [],
    window: { start: '2026-09-07', end: '2026-09-11' }, card_source: 'ep52/card.html',
    card_html_sha256: createHash('sha256').update('<p>frozen card</p>').digest('hex'),
    calls: [{ code: '2455', call_id: 'EP52-2455', scored: true }, { code: '9999', call_id: 'EP52-9999', scored: false }],
  })
  write('ep52/forecast-contracts.json', {
    episode: 'EP52', parent_population: 'published-calls.json', window: { start: '2026-09-07', end: '2026-09-11' },
    benchmark: 'profile-specific', evaluation_order: ['data_pending', 'invalidation', 'threshold', 'large_hit_upgrade'],
    contracts: [{ call_id: 'EP52-2455', contract_profile: 'q2@1' }], profile_snapshots: { 'q2@1': {} },
  })
  const options = { podcastDir: root, episodeArg: 'ep54', sourceArg: 'ep52', priceStart: '2026-09-04', now: new Date('2026-09-11T09:00:00Z') }
  return { root, options, write, read }
}
test('preview不寫檔；真作業日、scored=true、來源hash，不編造公開與績效', (t) => {
  const f = fixture(t)
  const { lock, status } = prepareRevealInputs(f.options)
  assert.equal(status, 'PREVIEW'); assert.equal(lock.locked_at, '2026-09-11')
  assert.deepEqual(lock.scoring_population.codes, ['2455'])
  assert.match(lock.scoring_population.source_contract_snapshot.sha256, /^[a-f0-9]{64}$/)
  assert.equal(lock.price_window.start_expected, '2026-09-04')
  assert.equal(fs.existsSync(path.join(f.root, 'ep54/definition-lock.json')), false)
  assert.equal(Object.hasOwn(lock, 'hit_rate_pct'), false)
  assert.equal(f.read('ep52/published-calls.json').published_at, null)
})
test('建立後既有check-definition及init-adjudication真CLI可消費；拒overwrite、check保留日期', (t) => {
  const f = fixture(t)
  assert.equal(prepareRevealInputs({ ...f.options, write: true }).status, 'CREATED')
  for (const tool of ['check-definition-lock.mjs', 'init-reveal-adjudication.mjs']) {
    const run = spawnSync(process.execPath, [path.join(f.root, 'tools', tool), 'ep54'], { encoding: 'utf8' })
    assert.equal(run.status, 0, `${tool}\n${run.stdout}\n${run.stderr}`)
  }
  assert.equal(f.read('ep54/reveal-adjudication.json').post_result_adjudication, null)
  assert.throws(() => prepareRevealInputs({ ...f.options, write: true }), /REFUSE_OVERWRITE/)
  assert.equal(prepareRevealInputs({ ...f.options, check: true, now: new Date('2026-09-12T09:00:00Z') }).lock.locked_at, '2026-09-11')
})
for (const [name, mutate, pattern] of [
  ['missing scored', (f) => { const j=f.read('ep52/published-calls.json'); delete j.calls[0].scored; f.write('ep52/published-calls.json',j) }, /scored boolean/],
  ['duplicate code', (f) => { const j=f.read('ep52/published-calls.json'); j.calls.push(j.calls[0]); f.write('ep52/published-calls.json',j) }, /重複/],
  ['contract population drift', (f) => { const j=f.read('ep52/forecast-contracts.json'); j.contracts=[]; f.write('ep52/forecast-contracts.json',j) }, /scored母體/],
  ['window mismatch', (f) => { const j=f.read('ep52/forecast-contracts.json'); j.window.end='2026-09-10'; f.write('ep52/forecast-contracts.json',j) }, /window/],
  ['card bytes drift', (f) => fs.writeFileSync(path.join(f.root,'ep52/card.html'),'changed'), /HTML SHA/],
  ['missing profile', (f) => { const j=f.read('ep52/forecast-contracts.json'); j.profile_snapshots={}; f.write('ep52/forecast-contracts.json',j) }, /profile_snapshot/],
  ['published target', (f) => { const j=f.read('episode-registry.json'); j.episodes.ep54.status='published'; f.write('episode-registry.json',j) }, /已發布/],
]) test(name, (t) => { const f=fixture(t); mutate(f); assert.throws(()=>prepareRevealInputs({...f.options,write:true}),pattern); assert.equal(fs.existsSync(path.join(f.root,'ep54/definition-lock.json')),false) })
test('check拒絕source更新，price-start不冒稱官方已驗', (t) => {
  const f=fixture(t); prepareRevealInputs({...f.options,write:true})
  const j=f.read('ep52/forecast-contracts.json'); j.note='modified'; f.write('ep52/forecast-contracts.json',j)
  assert.throws(()=>prepareRevealInputs({...f.options,check:true}),/source_contract_snapshot/)
  assert.throws(()=>prepareRevealInputs({...f.options,priceStart:'2026-09-07'}),/順序/)
})
test('CLI只接明確參數；拒絕根路徑覆寫與write/check同時', () => {
  assert.deepEqual(parseArgs(['--episode','ep54','--source','ep52','--price-start','2026-09-04','--write']),{episodeArg:'ep54',sourceArg:'ep52',priceStart:'2026-09-04',write:true})
  assert.throws(()=>parseArgs(['--podcast-dir','/tmp']),/無效參數/)
  assert.throws(()=>parseArgs(['--write','--check']),/不可同時/)
})
test('previous-window用source觀察窗exact選擇，不按EP-2；零或多match拒絕', (t) => {
  const f=fixture(t)
  assert.equal(prepareRevealInputs({...f.options,sourceArg:'previous-window'}).lock.scoring_population.source_episode,'EP52')
  const p=f.read('ep52/published-calls.json'); p.window.end='2026-09-10'; f.write('ep52/published-calls.json',p)
  assert.throws(()=>prepareRevealInputs({...f.options,sourceArg:'previous-window'}),/找到 0/)
  p.window.end='2026-09-11'; f.write('ep52/published-calls.json',p)
  const r=f.read('episode-registry.json'); r.episodes.ep50={...r.episodes.ep52,episode:50,air_date:'2026-08-28',previous_published_episode:'ep49'}; f.write('episode-registry.json',r)
  fs.mkdirSync(path.join(f.root,'ep50')); f.write('ep50/published-calls.json',{...p,episode:'EP50'})
  assert.throws(()=>prepareRevealInputs({...f.options,sourceArg:'previous-window'}),/找到 2/)
})

test('已確認雙市場休市：開獎窗綁最後完整交易日，不要求休市日假收盤', (t) => {
  const f = fixture(t)
  const registry = f.read('episode-registry.json')
  registry.episodes.ep54.air_date = '2026-09-25'
  f.write('episode-registry.json', registry)
  for (const file of ['ep52/published-calls.json', 'ep52/forecast-contracts.json']) {
    const value = f.read(file)
    value.window = { start: '2026-09-21', end: '2026-09-24' }
    f.write(file, value)
  }
  const result = prepareRevealInputs({
    ...f.options,
    sourceArg: 'previous-window',
    now: new Date('2026-09-25T05:00:00Z'),
  })
  assert.equal(result.lock.evaluation_window.end, '2026-09-24')
  assert.equal(result.lock.price_window.end, '2026-09-24')
})

// 假集數、假代號。預設是 12-18 發的卡，窗尾落在後來才登記的休市日 12-25。
function holidayCard(t, { air = '2026-12-18', reveal = '2026-12-25', window = { start: '2026-12-21', end: '2026-12-25' }, card = {} } = {}) {
  const f = fixture(t)
  const { ep52, ep54, ...rest } = f.read('episode-registry.json').episodes
  assert.deepEqual(rest, {})
  f.write('episode-registry.json', { schema_version: 1, active_episode: 'ep904', episodes: {
    ep902: { ...ep52, episode: 902, air_date: air, previous_published_episode: 'ep901' },
    ep904: { ...ep54, episode: 904, air_date: reveal, previous_published_episode: 'ep902' },
  } })
  fs.renameSync(path.join(f.root, 'ep52'), path.join(f.root, 'ep902'))
  fs.renameSync(path.join(f.root, 'ep54'), path.join(f.root, 'ep904'))
  for (const [file, extra] of [['ep902/published-calls.json', card], ['ep902/forecast-contracts.json', {}]]) {
    const text = JSON.stringify(f.read(file)).replaceAll('EP52', 'EP902').replaceAll('ep52', 'ep902').replaceAll('2455', '9990')
    f.write(file, { ...JSON.parse(text), window, ...extra })
  }
  const options = { ...f.options, episodeArg: 'ep904', sourceArg: 'previous-window', priceStart: air, now: new Date(`${reveal}T10:00:00Z`) }
  const cli = tool => spawnSync(process.execPath, [path.join(f.root, 'tools', tool), 'ep904'], { encoding: 'utf8' })
  return { ...f, options, cli }
}

test('休市日登記前凍的圖卡：窗尾是休市日就用最後完整交易日開獎，卡片不動', (t) => {
  const f = holidayCard(t)
  const card = path.join(f.root, 'ep902/published-calls.json'), before = fs.readFileSync(card)
  const { lock } = prepareRevealInputs({ ...f.options, write: true })
  assert.deepEqual([lock.evaluation_window.start, lock.evaluation_window.end, lock.price_window.end], ['2026-12-21', '2026-12-24', '2026-12-24'])
  for (const tool of ['check-definition-lock.mjs', 'init-reveal-adjudication.mjs']) {
    const run = f.cli(tool)
    assert.equal(run.status, 0, `${tool}\n${run.stdout}\n${run.stderr}`)
  }
  assert.deepEqual(prepareRevealInputs({ ...f.options, check: true }).lock, lock)
  assert.deepEqual(fs.readFileSync(card), before)
})

test('已蓋休市表版本名的圖卡，窗尾寫休市日照樣擋', (t) => {
  const f = holidayCard(t, { card: { window_calendar_version: 'market-closure-v2' } })
  assert.throws(() => prepareRevealInputs(f.options), /找到 0/)
  assert.throws(() => prepareRevealInputs({ ...f.options, sourceArg: 'ep902' }), /最後完整交易日 2026-12-24/)
})

test('整週只開一天，起訖同一天可以開獎；起訖顛倒照擋', (t) => {
  const week = { air: '2027-01-29', reveal: '2027-02-05' }
  const f = holidayCard(t, { ...week, window: { start: '2027-02-01', end: '2027-02-01' } })
  const { lock } = prepareRevealInputs({ ...f.options, write: true })
  assert.deepEqual([lock.evaluation_window.start, lock.evaluation_window.end], ['2027-02-01', '2027-02-01'])
  assert.equal(f.cli('check-definition-lock.mjs').status, 0)
  f.write('ep904/definition-lock.json', { ...lock, evaluation_window: { start: '2027-02-02', end: '2027-02-01' } })
  const reversed = f.cli('check-definition-lock.mjs')
  assert.notEqual(reversed.status, 0)
  assert.match(reversed.stderr + reversed.stdout, /起訖顛倒/)
  const wrong = holidayCard(t, { ...week, window: { start: '2027-02-02', end: '2027-02-01' } })
  assert.throws(() => prepareRevealInputs(wrong.options), /順序不合法/)
})
