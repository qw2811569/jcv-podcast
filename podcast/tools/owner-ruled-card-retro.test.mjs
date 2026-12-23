import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const source = ['--source', 'owner-ruled-card']
const settle = [...source, '--settle', '--official-prices', 'prices.json', '--card-grade-declaration', 'CARD.md']

function fixture(t, number = 70, names = ['甲樣本', '乙樣本', '丙樣本', '丁樣本']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const ep = `ep${number}`, episode = ep.toUpperCase(), reveal_episode = `EP${number + 2}`
  const file = name => path.join(root, name)
  const write = (name, bytes) => fs.writeFileSync(file(name), bytes)
  const json = (name, obj) => write(name, JSON.stringify(obj))
  const read = name => JSON.parse(fs.readFileSync(file(name)))
  const snapshot = `${ep}/published-calls.json`
  const archive = `${ep}/owner-ruled-card`
  fs.mkdirSync(file(ep))
  fs.mkdirSync(file('tools'))
  fs.symlinkSync(path.join(import.meta.dirname, 'lib'), file('tools/lib'))
  for (const tool of ['freeze', 'verify']) {
    const script = `${tool}-published-calls.mjs`
    fs.copyFileSync(path.join(import.meta.dirname, script), file(`tools/${script}`))
  }
  write('offline.mjs', "globalThis.fetch = () => { throw Error('unexpected fetch') }")
  const run = (tool, flags) => spawnSync(process.execPath, ['--import', file('offline.mjs'),
    file(`tools/${tool}-published-calls.mjs`), ep, ...flags], { cwd: root, encoding: 'utf8' })
  const calls = names.map((name, i) => ({
    code: `000${i + 1}`, name, order: i + 1, quadrant: 2,
  }))
  json('episode-registry.json', { episodes: {
    [ep]: { episode: number, slot_type: 'fri', air_date: '2026-11-06' },
    [reveal_episode.toLowerCase()]: { episode: number + 2, slot_type: 'fri', air_date: '2026-11-13' },
  } })
  json('roster.json', { episode, calls })
  function receipt(market, url, rows) {
    const raw = Buffer.from(JSON.stringify({ status: 200, final_url: url, body_base64: Buffer.from(JSON.stringify(rows)).toString('base64') }))
    return { market, url, fetch_receipt_base64: raw.toString('base64'), fetch_receipt_sha256: sha(raw) }
  }
  json('official.json', { sources: [
    receipt('twse', 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L',
      calls.slice(0, 2).map(row => ({ 公司代號: row.code, 公司簡稱: row.name }))),
    receipt('tpex', 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O',
      calls.slice(2).map(row => ({ SecuritiesCompanyCode: row.code, CompanyName: row.name }))),
  ] })
  const html = `<section data-role="quadrants" data-quadrant="2">${calls.map(c =>
    `<div class="q-stock" data-stock-code="${c.code}">${c.code} ${c.name}</div>`).join('')}</section>`
  write('forecast.html', html)
  const transcript = calls.map(c => c.name).join('、')
  write('recording.md', transcript)
  write('reveal.png', png)
  const items = calls.map(({ code, name }, i) => ({ code, name, verdict: ['中', '失準', '平手', '中'][i] }))
  json('packet.json', { episode, reveal_episode, section: 'S1', items: items.map(({ code, verdict }) => ({ code, verdict })),
    recording: { file: 'recording.md', sha256: sha(transcript) }, reveal_card: { file: 'reveal.png', sha256: sha(png) } })
  json('ruling.json', { ruling_id: 'OWNER-20261218-ABG', episode, reason: '合成補帳測試' })
  json('attest.json', { episode, reveal_episode, reveal_card_sha256: sha(png), reviewer: 'reviewer-a',
    reviewed_at: '2026-11-14T00:00:00Z', statement: 'I independently inspected the PNG and transcribed every reveal code, name and verdict', items })
  write('CARD.md', '# 合成入帳包\n\nreveal_card_grade: confirmed\n')
  const args = [...source, '--owner-ruling', 'R075', '--card', 'forecast.html', '--card-sha256', sha(html),
    '--roster', 'roster.json', '--official-list', 'official.json', '--verdict-source', 'recorded',
    '--recorded-verdicts', 'packet.json', '--retro-ruling', 'ruling.json', '--reveal-attestation', 'attest.json']
  return { args, file, json, read, write, snapshot, archive, freeze: (flags = args) => run('freeze', flags), verify: (flags = source) => run('verify', flags) }
}

function pass(result) { assert.equal(result.status, 0, result.stderr) }
function block(result, message) {
  assert.equal(result.status, 2, result.stderr)
  assert.match(result.stderr, message)
}

test('retro PNG 凍結三詞與原件，verify 可離線重驗', t => {
  const f = fixture(t)
  pass(f.freeze())
  assert.deepEqual(f.read(f.snapshot).retro, { ruling_id: 'OWNER-20261218-ABG', attested_by: 'reviewer-a' })
  for (const [input, saved] of [['reveal.png', 'recorded-card.png'], ['attest.json', 'reveal-attestation.json'], ['ruling.json', 'retro-ruling.json']]) {
    assert.deepEqual(fs.readFileSync(f.file(`${f.archive}/${saved}`)), fs.readFileSync(f.file(input)))
  }
  pass(f.verify())
  pass(f.verify([]))
})

test('retro 以開獎集台北時間零時為下限', t => {
  const f = fixture(t)
  f.json('attest.json', { ...f.read('attest.json'), reviewed_at: '2026-11-12T16:00:00.000Z' })
  pass(f.freeze())
  pass(f.verify())
  const registry = f.read('episode-registry.json')
  delete registry.episodes.ep72
  f.json('episode-registry.json', registry)
  block(f.verify(), /air_date/u)
})

test('retro 讀不到作業系統帳號時明確拒絕', t => {
  const f = fixture(t)
  f.write('offline.mjs', "import os from 'node:os'; os.userInfo = () => { throw Error('missing passwd') }")
  block(f.freeze(), /BLOCK: .*帳號/u)
  assert.equal(fs.existsSync(f.file(f.archive)), false)
})

test('retro 卡②和卡④各自封存 PNG 和審閱證據', t => {
  const f = fixture(t, 74)
  const forecast = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGOo+A8AAfIBeADnajQAAAAASUVORK5CYII=', 'base64')
  f.write('forecast.png', forecast)
  f.json('manifest.json', { ...f.read('roster.json'), card_sha256: sha(forecast) })
  f.json('forecast-review.json', {
    episode: 'EP74', card_sha256: sha(forecast), reviewer: 'forecast-reviewer', reviewed_at: '2026-11-14T00:00:00Z',
    statement: 'I inspected the PNG and transcribed every forecast-role stock code and name',
    forecast_role_html: fs.readFileSync(f.file('forecast.html'), 'utf8'),
  })
  f.args[f.args.indexOf('--card') + 1] = 'forecast.png'
  f.args[f.args.indexOf('--card-sha256') + 1] = sha(forecast)
  f.args.push('--manifest', 'manifest.json', '--reviewer-attestation', 'forecast-review.json')
  pass(f.freeze())
  pass(f.verify())
  assert.deepEqual(fs.readFileSync(f.file(`${f.archive}/card.png`)), forecast)
  assert.equal(f.read(f.snapshot).retro.attested_by, 'reviewer-a')
  f.write(`${f.archive}/recorded-card.png`, forecast)
  block(f.verify(), /原件 SHA 不符/u)
})

test('retro 同集同參數重跑拒絕覆寫快照、證據或 history', t => {
  const f = fixture(t, 80)
  pass(f.freeze())
  const bytes = () => [f.snapshot, 'tools/biaotai-history.json', `${f.archive}/recorded-card.png`].map(name => fs.readFileSync(f.file(name)))
  const before = bytes()
  block(f.freeze(), /已存在/u)
  assert.deepEqual(bytes(), before)
  pass(f.verify())
})

for (const [name, change, error] of [
  ['清單外', () => {}, /retro-ruling/u],
  ['缺裁示', f => f.args.splice(f.args.indexOf('--retro-ruling'), 4), /卡②須唯一點名/u],
  ['只有轉錄', f => f.args.splice(f.args.indexOf('--retro-ruling'), 2), /retro-ruling/u],
  ['缺轉錄', f => f.args.splice(f.args.indexOf('--reveal-attestation'), 2), /reveal-attestation/u],
  ['缺離線封包', f => f.args.splice(f.args.indexOf('--official-list'), 2), /official-list/u],
  ['契約模式', f => { f.args[f.args.indexOf('recorded')] = 'contract' }, /recorded/u],
  ['裁示編號不符', f => f.json('ruling.json', { ...f.read('ruling.json'), ruling_id: 'other' }), /retro-ruling/u],
  ['缺開獎集日期', f => {
    const registry = f.read('episode-registry.json')
    delete registry.episodes.ep74
    f.json('episode-registry.json', registry)
  }, /air_date/u],
  ['轉錄和判定檔皆為大中', f => {
    for (const file of ['packet.json', 'attest.json']) {
      const data = f.read(file)
      data.items[0].verdict = '大中'
      f.json(file, data)
    }
  }, /recorded 結算目前只認三詞/u],
  ['僅判定檔為大中', f => {
    const packet = f.read('packet.json')
    packet.items[0].verdict = '大中'
    f.json('packet.json', packet)
  }, /recorded 結算目前只認三詞/u],
  ['錄音缺名', f => {
    const text = '甲樣本、丙樣本、丁樣本'
    f.write('recording.md', text)
    const packet = f.read('packet.json')
    packet.recording.sha256 = sha(text)
    f.json('packet.json', packet)
  }, /錄音缺 乙樣本/u],
  ['假 PNG', f => {
    f.write('reveal.png', 'text')
    const packet = f.read('packet.json')
    packet.reveal_card.sha256 = sha('text')
    f.json('packet.json', packet)
    f.json('attest.json', { ...f.read('attest.json'), reveal_card_sha256: sha('text') })
  }, /PNG/u],
]) {
  test(`retro 拒絕${name}`, t => {
    const f = fixture(t, name === '清單外' ? 71 : 72)
    change(f)
    block(f.freeze(), error)
    for (const target of [f.snapshot, f.archive, 'tools/biaotai-history.json']) assert.equal(fs.existsSync(f.file(target)), false)
  })
}

for (const [name, change, error] of [
  ['原圖 SHA', a => { a.reveal_card_sha256 = '0'.repeat(64) }, /SHA/u],
  ['開獎集', a => { a.reveal_episode = 'EP90' }, /集/u],
  ['順序', a => a.items.reverse(), /排序/u],
  ['姓名', a => { a.items[0].name = '其他' }, /姓名/u],
  ['非三詞', a => { a.items[0].verdict = '未知' }, /三詞/u],
  ['大中', a => { a.items[0].verdict = '大中' }, /recorded 結算目前只認三詞/u],
  ['與錄音判定檔矛盾', a => { a.items[0].verdict = '平手' }, /判定/u],
  ['未登錄代號', a => { a.reviewer = 'unregistered' }, /代號/u],
  ['未審閱', a => { a.statement = ' ' }, /聲明/u],
  ['聲明不符', a => { a.statement = '已看過' }, /聲明/u],
  ['缺時區', a => { a.reviewed_at = '2026-11-13T00:00:00' }, /ISO/u],
  ['非 ISO', a => { a.reviewed_at = 'November 14, 2026' }, /ISO/u],
  ['無效日期', a => { a.reviewed_at = '2026-11-31T00:00:00Z' }, /ISO/u],
  ['早於開獎集', a => { a.reviewed_at = '2026-11-12T15:59:59.999Z' }, /air_date/u],
  ['未來時間', a => { a.reviewed_at = '2999-01-01T00:00:00Z' }, /時間/u],
]) {
  test(`retro freeze 和 verify 都擋轉錄異常，重算原件 SHA 後仍擋${name}`, t => {
    const f = fixture(t, 76)
    const good = f.read('attest.json'), bad = structuredClone(good)
    change(bad)
    f.json('attest.json', bad)
    block(f.freeze(), error)
    f.json('attest.json', good)
    pass(f.freeze())
    const saved = `${f.archive}/reveal-attestation.json`
    f.json(saved, bad)
    const snapshot = f.read(f.snapshot)
    snapshot.source_refs.find(ref => ref.path === saved).sha256 = sha(fs.readFileSync(f.file(saved)))
    f.json(f.snapshot, snapshot)
    block(f.verify(), error)
  })
}

test('retro verify 拒絕刪除或竄改補帳標記', t => {
  const f = fixture(t, 78)
  pass(f.freeze())
  const snapshot = f.read(f.snapshot)
  snapshot.retro.attested_by = 'another-reviewer'
  f.json(f.snapshot, snapshot)
  block(f.verify(), /retro/u)
  block(f.verify([]), /retro/u)
  delete snapshot.retro
  f.json(f.snapshot, snapshot)
  block(f.verify(), /retro/u)
})

test('retro 僅 freeze 核對執行者，帳本不存帳號或雜湊', t => {
  const f = fixture(t)
  const user = username => f.write('offline.mjs', `import os from 'node:os'; os.userInfo = () => ({ username: ${JSON.stringify(username)} })`)
  user(' REVIEWER-A ')
  block(f.freeze(), /獨立/u)
  user('synthetic-operator')
  pass(f.freeze())
  const recorded = f.read(`${f.archive}/recorded-verdicts.json`)
  assert.equal(Object.hasOwn(recorded, 'operator_sha256'), false)
  for (const name of [f.snapshot, 'tools/biaotai-history.json', 'ep70/.owner-ruled-freeze/plan.json',
    ...fs.readdirSync(f.file(f.archive)).map(base => `${f.archive}/${base}`)]) {
    const data = fs.readFileSync(f.file(name))
    assert.ok(!data.includes('synthetic-operator') && !data.includes(sha('synthetic-operator')))
  }
  f.write('offline.mjs', "import os from 'node:os'; os.userInfo = () => { throw Error('no account') }")
  pass(f.verify())
})

const copyBlock = /retro 補帳不支援已有 Friday copy 修訂鏈的集數，請主控另案/u

test('retro 已有 Friday copy 時拒絕 freeze，不寫任何帳本', t => {
  const f = fixture(t)
  fs.mkdirSync(f.file('data/card-jobs/ep70'), { recursive: true })
  f.json('data/card-jobs/ep70/friday-copy-amendments.jsonl', { episode: 'ep70' })
  block(f.freeze(), copyBlock)
  for (const name of [f.snapshot, f.archive, 'ep70/.owner-ruled-freeze', 'tools/biaotai-history.json']) {
    assert.equal(fs.existsSync(f.file(name)), false)
  }
})

test('retro 入帳後出現 Friday copy 時拒絕 verify、settle 和交易接續', t => {
  const f = fixture(t)
  pass(f.freeze())
  const history = fs.readFileSync(f.file('tools/biaotai-history.json'))
  fs.mkdirSync(f.file('data/card-jobs/ep70/copy-versions'), { recursive: true })
  for (const flags of [[], source]) block(f.verify(flags), copyBlock)
  block(f.freeze([...source, '--settle']), copyBlock)
  fs.mkdirSync(f.file('ep70/.owner-ruled-settle'))
  block(f.freeze([...source, '--settle']), copyBlock)
  assert.deepEqual(fs.readFileSync(f.file('tools/biaotai-history.json')), history)
  assert.equal(fs.existsSync(f.file('ep70/owner-ruled-result.json')), false)
})

test('retro 中斷後續寫同一筆交易，完成後不能再入帳', t => {
  const f = fixture(t)
  fs.mkdirSync(f.file(f.snapshot))
  assert.notEqual(f.freeze().status, 0)
  assert.ok(fs.existsSync(f.file('ep70/.owner-ruled-freeze/plan.json')))
  assert.equal(fs.existsSync(f.file('tools/biaotai-history.json')), false)
  fs.rmdirSync(f.file(f.snapshot))
  f.write('offline.mjs', "import os from 'node:os'; os.userInfo = () => ({ username: 'reviewer-a' })")
  block(f.freeze(), /獨立/u)
  assert.equal(fs.existsSync(f.file(f.snapshot)), false)
  f.write('offline.mjs', "import os from 'node:os'; os.userInfo = () => ({ username: 'recovery-operator' })")
  pass(f.freeze())
  pass(f.verify())
  block(f.freeze(), /已存在/u)
  assert.equal(f.read('tools/biaotai-history.json').owner_ruled_cards.length, 1)
})

function syntheticPrices(f, reveal) {
  fs.mkdirSync(f.file(reveal))
  const calls = f.read('roster.json').calls
  const quotes = ['20261106', '20261113'].flatMap((date, i) => [
    { market: 'twse', url: `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date}&type=ALLBUT0999&response=json`,
      payload: { date, stat: 'OK', tables: [
        { fields: ['指數', '收盤指數'], data: [['發行量加權股價指數', 100 + i]] },
        { fields: ['證券代號', '收盤價'], data: calls.slice(0, 2).map(row => [row.code, 50 + i]) },
      ] } },
    { market: 'tpex', url: `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=115/11/${date.slice(6)}&response=json`,
      payload: { date, stat: 'OK', tables: [
        { fields: ['代號', '收盤'], data: calls.slice(2).map(row => [row.code, 60 - i]) },
      ] } },
  ])
  f.json('prices.json', { quotes })
}

test('retro 以雙市場合成官方價格結算後可完整重驗', t => {
  const f = fixture(t, 80)
  syntheticPrices(f, 'ep82')
  pass(f.freeze())
  const snapshot = fs.readFileSync(f.file(f.snapshot))
  pass(f.freeze(settle))
  const scoring = f.read('ep82/scoring-population.json')
  assert.deepEqual(scoring.items.map(row => row.verdict), f.read('attest.json').items.map(row => row.verdict))
  assert.deepEqual(scoring.items.map(row => row.price_end), [51, 51, 59, 59])
  assert.deepEqual(fs.readFileSync(f.file(f.snapshot)), snapshot)
  pass(f.verify())
})

function amend(f, file, change) {
  const data = f.read(file)
  change(data)
  f.json(file, data)
}

const review = { episode: 'EP70', reveal_episode: 'EP72', reviewer: 'reviewer-a', reviewed_at: '2026-11-14T00:00:00Z' }
const asr = '[00:05] 假樣，今天\n[00:15] 漲兩成四。\n[00:24] 已樣，追高別上。\n[00:40] 丙樣本、丁樣本'

function withAliases(f, text = asr) {
  f.write('recording.md', text)
  amend(f, 'packet.json', p => { p.recording.sha256 = sha(text) })
  amend(f, 'attest.json', a => {
    a.items[0].return_pct = '+24.0%'
    a.items[1].role = '追高別上'
  })
  f.json('aliases.json', { ...review, transcript_sha256: sha(text),
    statement: 'I independently checked each transcript alias against the recording transcript and reveal card',
    items: [
      { code: '0001', name: '甲樣本', reviewer: review.reviewer, at: '[00:05]', heard: '假樣', evidence: '漲兩成四' },
      { code: '0002', name: '乙樣本', reviewer: review.reviewer, at: '[00:24]', heard: '已樣', evidence: '追高別上' },
    ] })
  f.args.push('--transcript-aliases', 'aliases.json')
}

function withPublished(f) {
  const items = f.read('attest.json').items
  items[0].verdict = '失準'
  items[2].verdict = '中'
  const quotes = items.map((row, quote_index) => {
    Object.assign(row, { quote_index, reviewer: review.reviewer })
    return { text: row.name + ' ' + row.verdict, count: 1 }
  })
  const body = quotes.map(q => q.text).join('\n')
  f.write('body.txt', body)
  f.json('published.json', { ...review, platform: 'IG', publication_id: 'synthetic-post',
    published_at: '2026-11-12T16:00:00Z', body: { file: 'body.txt', sha256: sha(body) },
    statement: 'I independently inspected the published text and transcribed every reveal verdict', quotes, items })
  amend(f, 'attest.json', a => { a.items[0].verdict = ''; delete a.items[1].verdict; a.items[2].verdict = '' })
  f.args.push('--published-verdicts', 'published.json')
}

test('retro 錯字對照與已發布內文可合用，保留逐字稿、兩種推定及原件，脫離輸入重驗', t => {
  const f = fixture(t)
  withAliases(f)
  withPublished(f)
  pass(f.freeze())
  const recorded = f.read(`${f.archive}/recorded-verdicts.json`)
  assert.deepEqual(recorded.transcript_aliases, {
    source: '依聽寫錯字對照推定', codes: ['0001', '0002'], window_seconds: 10,
    sha256: sha(fs.readFileSync(f.file('aliases.json'))),
  })
  assert.equal(recorded.published_verdicts.source, '已發布內文（推定）')
  assert.equal(recorded.published_verdicts.body_sha256, f.read('published.json').body.sha256)
  assert.deepEqual(recorded.items, f.read('published.json').items.map(({ code, verdict }) => ({ code, verdict })))
  for (const [file, saved] of [['recording.md', 'recording.md'], ['aliases.json', 'transcript-aliases.json'],
    ['published.json', 'published-verdicts.json'], ['body.txt', 'published-body.txt']]) {
    assert.deepEqual(fs.readFileSync(f.file(file)), fs.readFileSync(f.file(`${f.archive}/${saved}`)))
    fs.unlinkSync(f.file(file))
  }
  pass(f.verify([]))
  pass(f.verify())
})

test('retro 單用對照可採負報酬，窗外同字可分屬兩檔', t => {
  const f = fixture(t)
  withAliases(f, asr.replace('漲兩成四', '跌24%').replace('00:24', '00:26').replace('已樣', '假樣'))
  amend(f, 'attest.json', a => { a.items[0].return_pct = '-24.0%' })
  amend(f, 'aliases.json', a => {
    a.items[0].evidence = '跌24%'
    Object.assign(a.items[1], { heard: '假樣', at: '[00:26]' })
  })
  pass(f.freeze())
  pass(f.verify())
})

test('retro 只採內文時允許卡②和 recorded 都無判定，回驗會重比判定', t => {
  const f = fixture(t)
  withPublished(f)
  for (const file of ['attest.json', 'packet.json']) amend(f, file, a => a.items.forEach(row => { delete row.verdict }))
  pass(f.freeze())
  pass(f.verify())
  const saved = `${f.archive}/recorded-verdicts.json`
  amend(f, saved, a => { a.items[0].verdict = '平手' })
  amend(f, f.snapshot, s => { s.source_refs.find(r => r.path === saved).sha256 = sha(fs.readFileSync(f.file(saved))) })
  block(f.verify(), /判定/u)
})

for (const [name, change, error] of [
  ['少簽一檔', a => { delete a.items[0].reviewer }, /簽名/u],
  ['不存在時間', a => { a.items[0].at = '[00:06]' }, /時間點/u],
  ['heard 在別行', a => { a.items[0].heard = '已樣' }, /heard/u],
  ['空聽寫字', a => { a.items[0].heard = '' }, /heard/u],
  ['跨窗', a => { a.items[0].evidence = '追高別上' }, /窗/u],
  ['數字不符', (_, f) => amend(f, 'attest.json', a => { a.items[0].return_pct = '+25%' }), /佐證/u],
  ['正負相反', (_, f) => amend(f, 'attest.json', a => { a.items[0].return_pct = '-24%' }), /佐證/u],
  ['角色不符', (_, f) => amend(f, 'attest.json', a => { a.items[1].role = '先等等' }), /佐證/u],
  ['同窗同字', (a, f) => {
    const text = asr.replace('已樣', '假樣')
    f.write('recording.md', text)
    amend(f, 'packet.json', p => { p.recording.sha256 = sha(text) })
    a.transcript_sha256 = sha(text)
    a.items[1].heard = '假樣'
  }, /同窗/u],
  ['錯綁原件', a => { a.transcript_sha256 = '0'.repeat(64) }, /SHA/u],
  ['缺一列', a => a.items.pop(), /錄音缺 乙樣本/u],
  ['跨檔姓名', a => { a.items[0].name = '乙樣本' }, /姓名/u],
  ['重複代號', a => a.items.push(a.items[0]), /重複/u],
]) {
  test(`retro 錯字對照拒絕${name}`, t => {
    const f = fixture(t)
    withAliases(f)
    amend(f, 'aliases.json', a => change(a, f))
    block(f.freeze(), error)
    assert.equal(fs.existsSync(f.file(f.archive)), false)
  })
}

for (const [name, change, error] of [
  ['非三詞', p => { p.items[0].verdict = '大中' }, /三詞/u],
  ['順序', p => p.items.reverse(), /排序/u],
  ['名稱', p => { p.items[0].name = '乙樣本' }, /姓名/u],
  ['缺平台', p => { p.platform = ' ' }, /平台/u],
  ['缺發布識別碼', p => { delete p.publication_id }, /識別碼/u],
  ['原件不符', p => { p.body.sha256 = '0'.repeat(64) }, /SHA/u],
  ['無時區', p => { p.published_at = '2026-11-13T00:00:00' }, /ISO/u],
  ['發布太早', p => { p.published_at = '2026-11-12T15:59:59Z' }, /air_date/u],
  ['先審後發', p => { p.published_at = '2026-11-14T01:00:00Z' }, /審閱時間早於發布/u],
  ['發布在未來', p => { p.published_at = '2999-01-01T00:00:00Z' }, /時間/u],
  ['卡②姓名不符', (_, f) => amend(f, 'attest.json', a => { a.items[0].name = '乙樣本' }), /卡②轉錄姓名/u],
  ['卡②順序不符', (_, f) => amend(f, 'attest.json', a => a.items.reverse()), /卡②轉錄名單/u],
]) {
  test(`retro 已發布內文拒絕${name}`, t => {
    const f = fixture(t)
    withPublished(f)
    amend(f, 'published.json', p => change(p, f))
    block(f.freeze(), error)
    assert.equal(fs.existsSync(f.file(f.snapshot)), false)
  })
}

for (const [flag, file, setup] of [
  ['--transcript-aliases', 'aliases.json', withAliases],
  ['--published-verdicts', 'published.json', withPublished],
]) {
  for (const [key, value, error] of [
    ['reviewer', 'unknown', /代號/u], ['statement', 'other', /聲明/u],
    ['reviewed_at', '2026-11-12T15:59:59Z', /air_date/u], ['reviewed_at', '2999-11-14T00:00:00Z', /時間/u],
  ]) {
    test(`retro ${flag} 拒絕錯誤 ${key} ${value}`, t => {
      const f = fixture(t)
      setup(f)
      amend(f, file, data => { data[key] = value })
      block(f.freeze(), error)
    })
  }
  test(`一般路徑與重驗不接受 ${flag}`, t => {
    const f = fixture(t)
    block(f.freeze([...f.args.slice(0, -4), flag, file]), /retro/u)
    block(f.freeze([flag, file]), /retro/u)
    pass(f.freeze())
    block(f.verify([flag, file]), /retro/u)
    block(f.verify([...source, flag, file]), /retro/u)
  })
}

test('retro 不把漲兩成四的前半句當成漲兩成', t => {
  const f = fixture(t)
  withAliases(f)
  amend(f, 'attest.json', a => { a.items[0].return_pct = 20 })
  amend(f, 'aliases.json', a => { a.items[0].evidence = '漲兩成' })
  block(f.freeze(), /佐證/u)
})

for (const [name, file, change, error] of [
  ['對照指定行', 'transcript-aliases.json', a => { a.items[0].at = '[00:15]' }, /heard/u],
  ['發布內文 SHA', 'published-verdicts.json', p => { p.body.sha256 = '0'.repeat(64) }, /SHA 不符/u],
  ['對照窗長', 'recorded-verdicts.json', r => { r.transcript_aliases.window_seconds = 99 }, /推定收據/u],
  ['逐檔引句', 'published-verdicts.json', p => { p.quotes[0].text += '改' }, /引句/u],
  ['內文來源', 'recorded-verdicts.json', r => { delete r.published_verdicts }, /推定收據/u],
]) {
  test(`retro 重算 source_refs 仍擋竄改${name}`, t => {
    const f = fixture(t)
    withAliases(f)
    withPublished(f)
    pass(f.freeze())
    const saved = `${f.archive}/${file}`
    amend(f, saved, change)
    amend(f, f.snapshot, s => { s.source_refs.find(r => r.path === saved).sha256 = sha(fs.readFileSync(f.file(saved))) })
    block(f.verify([]), error)
  })
}

for (const [text, evidence, pct, accepted] of [
  ['漲了24%', '漲了24%', 24, true],
  ['跌了兩成三', '跌了兩成三', -23, true],
  ['兩成四', '兩成四', -25, false],
  ['漲兩成半', '漲兩成', 20, false],
  ['漲兩成多', '漲兩成', 20, false],
  ['漲兩成點五', '漲兩成', 20, false],
]) {
  test(`retro 數字佐證 ${text} 比對 ${pct}%`, t => {
    const f = fixture(t)
    withAliases(f, asr.replace('漲兩成四', text))
    amend(f, 'aliases.json', a => { a.items[0].evidence = evidence })
    amend(f, 'attest.json', a => {
      a.items[0].return_pct = pct
      if (text === '兩成四') a.items[0].role = text
    })
    if (!accepted) return block(f.freeze(), /佐證/u)
    pass(f.freeze())
    pass(f.verify())
  })
}

for (const at of ['[00:05]', '[00:12]']) {
  for (const heard of ['假樣', '樣本音']) {
    test(`retro B1 同窗不能截短重用 ${at} ${heard}`, t => {
      const f = fixture(t)
      withAliases(f, '[00:05] 假樣本音，漲兩成四。\n[00:12] 假樣本音，追高別上。\n[00:40] 丙樣本、丁樣本')
      amend(f, 'aliases.json', a => {
        a.items[0].heard = '假樣本'
        Object.assign(a.items[1], { at, heard })
      })
      block(f.freeze(), /同窗/u)
    })
  }
}

test('retro 不借用另一檔的正名作為聽寫字', t => {
  const f = fixture(t)
  withAliases(f, asr.replace('假樣', '乙樣本'))
  amend(f, 'aliases.json', a => {
    a.items.pop()
    a.items[0].heard = '乙樣本'
  })
  block(f.freeze(), /正名/u)
})

const groupedBody = '・丙樣本（0003）+0.1%\n甲樣本、乙樣本。這三檔算平手。'
function groupVerdicts(f, text = groupedBody) {
  withPublished(f)
  const body = text + '\n丁樣本中。\n#甲樣本'
  f.write('body.txt', body)
  amend(f, 'published.json', doc => {
    doc.body.sha256 = sha(body)
    doc.quotes = [{ text, count: 3 }, { text: '丁樣本中。', count: 1 }]
    for (const row of doc.items.slice(0, 3)) Object.assign(row, { quote_index: 0, verdict: '平手' })
    doc.items[3].quote_index = 1
  })
}

for (const [label, change, error] of [
  ['拼接引句', d => { d.quotes[0].text = '丙樣本、甲樣本、乙樣本。這三檔算平手。' }, /引句/u],
  ['改換行', d => { d.quotes[0].text = groupedBody.replace('\n', ' ') }, /引句/u],
  ['少名稱', d => { d.quotes[0].text = '甲樣本、乙樣本。這三檔算平手。' }, /名稱/u],
  ['多名稱', d => { d.quotes[1].text += '\n#甲樣本' }, /名稱/u],
  ['少簽一檔', d => { delete d.items[1].reviewer }, /簽名/u],
  ['簽名不同', d => { d.items[1].reviewer = 'unknown' }, /簽名/u],
  ['檔數不符', d => { d.quotes[0].count = 2 }, /檔數/u],
  ['對錯檔', d => { d.items[1].quote_index = 1 }, /檔數|名稱/u],
  ['跨行重用', d => { d.quotes[1].text = '。\n丁樣本中。' }, /重疊/u],
  ['截短重用', d => { d.quotes.push({ text: '乙樣本', count: 1 }); d.items[1].quote_index = 2; d.quotes[0].count = 2 }, /重疊|名稱/u],
]) {
  test(`retro 內文拒絕${label}`, t => {
    const f = fixture(t)
    groupVerdicts(f)
    amend(f, 'published.json', change)
    block(f.freeze(), error)
    assert.equal(fs.existsSync(f.file(f.archive)), false)
  })
}

test('retro M1 內文有保留語及更正，逐檔簽名負責語意，工具不擷取判定', t => {
  const f = fixture(t)
  groupVerdicts(f, '丙樣本、甲樣本、乙樣本，這三檔算平手，但還沒確定。更正：前三檔改判中（重算後）。')
  amend(f, 'published.json', d => d.items.slice(0, 3).forEach(row => { row.verdict = '中' }))
  pass(f.freeze())
  assert.deepEqual(f.read(`${f.archive}/recorded-verdicts.json`).items.map(row => row.verdict), ['中', '中', '中', '中'])
  pass(f.verify())
})

test('retro M2 條列跨行引句可用已驗聽寫字，錄音有正名仍標推定', t => {
  const f = fixture(t)
  withAliases(f, asr + '、甲樣本、乙樣本')
  groupVerdicts(f, groupedBody.replace('甲樣本', '假樣'))
  pass(f.freeze())
  assert.deepEqual(f.read(`${f.archive}/recorded-verdicts.json`).transcript_aliases.codes, ['0001'])
  pass(f.verify())
})

test('retro 內文同一名稱不可對到兩個代號', t => {
  const f = fixture(t, 70, ['甲樣本', '甲樣本', '丙樣本', '丁樣本'])
  groupVerdicts(f, '甲樣本、丙樣本，這兩檔算平手。')
  block(f.freeze(), /名稱/u)
})

test('retro 合用推定時結算按內文群組，收據與逐檔保留推定等級', t => {
  const f = fixture(t)
  withAliases(f)
  groupVerdicts(f, groupedBody)
  syntheticPrices(f, 'ep72')
  pass(f.freeze())
  pass(f.freeze(settle))
  const { result } = f.read('ep70/owner-ruled-result.json')
  const receipt = f.read(`${f.archive}/recorded-verdicts.json`)
  const both = ['依聽寫錯字對照推定', '依已發布內文推定']
  assert.deepEqual(result.recorded_evidence.inference_levels, both)
  assert.deepEqual(result.recorded_evidence.transcript_aliases, receipt.transcript_aliases)
  assert.deepEqual(result.recorded_evidence.published_verdicts, receipt.published_verdicts)
  assert.deepEqual(result.items.map(row => row.verdict), ['平手', '平手', '平手', '中'])
  assert.deepEqual(result.items.map(row => row.inference_levels), [both, both, [both[1]], [both[1]]])
  assert.deepEqual(f.read('ep72/scoring-population.json'), result)
  pass(f.verify())
  amend(f, 'ep70/owner-ruled-result.json', saved => { delete saved.result.recorded_evidence.inference_levels })
  block(f.verify(), /開獎結果/u)
})

function settleable(t) {
  const f = fixture(t)
  syntheticPrices(f, 'ep72')
  pass(f.freeze())
  // Every file under the synthetic root, so any write or rewrite shows up.
  f.state = () => Object.fromEntries(fs.readdirSync(f.file('.'), { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name)).sort()
    .map(name => [name, sha(fs.readFileSync(name))]))
  return f
}

for (const [grade, text] of [
  ['confirmed', '# 合成入帳包\n\nreveal_card_grade: confirmed\n'],
  ['inferred', '# 合成入帳包\r\n  - reveal_card_grade: inferred \r\n'],
]) {
  test(`JP-64 結算帶上 CARD.md 唯一宣告的 ${grade}（全檔不再另提欄位名），收據記宣告 SHA，脫離輸入重驗`, t => {
    const f = settleable(t)
    f.write('CARD.md', text)
    pass(f.freeze(settle))
    const saved = f.read('ep70/owner-ruled-result.json')
    assert.equal(saved.result.recorded_evidence.reveal_card_grade, grade)
    assert.deepEqual(saved.reveal_card_grade_source, { sha256: sha(text) })
    assert.deepEqual(f.read('ep72/scoring-population.json'), saved.result)
    fs.unlinkSync(f.file('CARD.md'))
    pass(f.verify())
    pass(f.verify([]))
  })
}

for (const [name, text] of [
  ['缺宣告', '# 合成入帳包\n結算後核對 reveal_card_grade 欄位\n'],
  ['兩行同值', 'reveal_card_grade: inferred\n- reveal_card_grade: inferred\n'],
  ['一行合法一行不合法', 'reveal_card_grade: confirmed\n* reveal_card_grade: maybe\n'],
  ['大小寫不符', 'reveal_card_grade: Confirmed\n'],
  ['清單外的值', 'reveal_card_grade: maybe\n'],
  ['空白值', 'reveal_card_grade: \n'],
  ['值後有字', 'reveal_card_grade: confirmed（推定）\n'],
]) {
  test(`JP-64 結算拒絕${name}，不寫任何檔`, t => {
    const f = settleable(t)
    f.write('CARD.md', text)
    const before = f.state()
    block(f.freeze(settle), /恰好一行 reveal_card_grade/u)
    assert.deepEqual(f.state(), before)
  })
}

test('JP-64 結算沒給 --card-grade-declaration 就擋，不寫任何檔', t => {
  const f = settleable(t)
  const before = f.state()
  block(f.freeze(settle.slice(0, -2)), /--card-grade-declaration/u)
  assert.deepEqual(f.state(), before)
})

test('JP-64 沒有等級欄位的舊結算照樣 PASS，檔案逐位元組不變', t => {
  const f = settleable(t)
  pass(f.freeze(settle))
  const encode = value => `${JSON.stringify(value, null, 2)}\n`
  const saved = f.read('ep70/owner-ruled-result.json')
  delete saved.reveal_card_grade_source
  delete saved.result.recorded_evidence.reveal_card_grade
  f.write('ep70/owner-ruled-result.json', encode(saved))
  f.write('ep72/scoring-population.json', encode(saved.result))
  fs.rmSync(f.file(`${f.archive}/card-grade-declaration.md`), { force: true })
  amend(f, 'tools/biaotai-history.json', history => Object.assign(history.owner_ruled_results[0],
    { result_sha256: sha(encode(saved)), scoring_sha256: sha(encode(saved.result)) }))
  const before = f.state()
  const verified = f.verify()
  pass(verified)
  assert.equal(verified.stdout, 'PASS: EP70 owner-ruled-card 4 calls; waived_by=R075\n')
  assert.deepEqual(f.state(), before)
})

test('JP-64 結算後宣告檔被改或收據等級被改，驗證都擋', t => {
  const f = settleable(t)
  pass(f.freeze(settle))
  const archived = `${f.archive}/card-grade-declaration.md`
  const declaration = fs.readFileSync(f.file(archived))
  f.write(archived, 'reveal_card_grade: inferred\n')
  block(f.verify(), /宣告 SHA 不符/u)
  f.write(archived, declaration)
  pass(f.verify())
  amend(f, 'ep70/owner-ruled-result.json', saved => { saved.result.recorded_evidence.reveal_card_grade = 'inferred' })
  block(f.verify(), /開獎結果/u)
})

for (const [name, text] of [
  ['說明句再提欄位名（JP-76 起禁止）', '# 合成入帳包\r\n  - reveal_card_grade: inferred \r\n結算後核對 reveal_card_grade 欄位\r\n'],
  ['第二行包粗體 **', 'reveal_card_grade: confirmed\n**reveal_card_grade**: inferred\n'],
  ['第二行包反引號', 'reveal_card_grade: confirmed\n`reveal_card_grade`: inferred\n'],
  ['第二行在表格', 'reveal_card_grade: confirmed\n| reveal_card_grade | inferred |\n'],
  ['第二行用等號 =', 'reveal_card_grade: confirmed\nreveal_card_grade=inferred\n'],
  ['第二行無冒號且大小寫不同', 'reveal_card_grade: confirmed\nREVEAL_CARD_GRADE inferred\n'],
  ['第二行夾零寬空白 U+200B', 'reveal_card_grade: confirmed\nreveal\u200b_card_grade: inferred\n'],
  ['第二行夾零寬字元 U+200C/200D/2060', 'reveal_card_grade: confirmed\nreveal\u200c_card\u200d_grade\u2060: inferred\n'],
  ['第二行夾零寬字元 U+FEFF', 'reveal_card_grade: confirmed\nreveal\ufeff_card_grade: inferred\n'],
  ['宣告放在 backtick code fence', '```markdown\nreveal_card_grade: confirmed\n```\n'],
  ['宣告放在 tilde code fence', '~~~\nreveal_card_grade: confirmed\n~~~\n'],
  ['宣告放在多行 HTML 註解', '<!--\nreveal_card_grade: confirmed\n-->\n'],
  ['宣告放在未閉合 HTML 註解', '<!--\nreveal_card_grade: confirmed\n'],
  ['合法宣告外加 HTML 註解無冒號提及', 'reveal_card_grade: confirmed\n<!-- reveal_card_grade -->\n'],
  ['合法宣告外加 code fence 內無冒號提及', 'reveal_card_grade: confirmed\n```\nreveal_card_grade\n```\n'],
]) {
  test(`JP-76 結算拒絕${name}，不寫任何檔`, t => {
    const f = settleable(t)
    f.write('CARD.md', text)
    const before = f.state()
    block(f.freeze(settle), /恰好一行 reveal_card_grade/u)
    assert.deepEqual(f.state(), before)
  })
}

for (const [name, grade, text] of [
  ['閉合註解與 code fence 後的宣告', 'confirmed', '<!-- 備註 -->\n```\nexample\n```\nreveal_card_grade: confirmed\n'],
  ['code fence 內的 <!-- 不影響後續宣告', 'confirmed', '```html\n<!--\n```\nreveal_card_grade: confirmed\n'],
  ['HTML 註解內的 ``` 不影響後續宣告', 'inferred', '<!--\n```\n-->\nreveal_card_grade: inferred\n'],
]) {
  test(`JP-76 ${name}可正常結算`, t => {
    const f = settleable(t)
    f.write('CARD.md', text)
    pass(f.freeze(settle))
    assert.equal(f.read('ep70/owner-ruled-result.json').result.recorded_evidence.reveal_card_grade, grade)
    pass(f.verify())
  })
}

for (const grade of ['confirmed', 'inferred']) {
  test(`JP-76 結算成功訊息結尾印出 reveal_card_grade=${grade}，前段字元不變`, t => {
    const f = settleable(t)
    f.write('CARD.md', `# 合成入帳包\n\nreveal_card_grade: ${grade}\n`)
    const settled = f.freeze(settle)
    pass(settled)
    const line = settled.stdout.trim().split('\n').at(-1)
    assert.equal(line, `SETTLED: EP70 → EP72; 4 calls; owner-recorded-close-to-close; reveal_card_grade=${grade}`)
  })
}

test('JP-76 防退化：封存的宣告檔已存在時結算拒絕覆寫，不寫任何檔', t => {
  const f = settleable(t)
  f.write(`${f.archive}/card-grade-declaration.md`, 'reveal_card_grade: inferred\n')
  const before = f.state()
  block(f.freeze(settle), /已存在，不覆寫/u)
  assert.deepEqual(f.state(), before)
})

test('JP-76 防退化：封存的宣告檔被換成同 SHA symlink 時驗證拒絕', t => {
  const f = settleable(t)
  pass(f.freeze(settle))
  const archived = f.file(`${f.archive}/card-grade-declaration.md`)
  fs.unlinkSync(archived)
  fs.symlinkSync(f.file('CARD.md'), archived)
  block(f.verify(), /symlink/u)
  block(f.verify([]), /symlink/u)
})

test('JP-76 防退化：大小寫不同的重複宣告結算拒絕，不寫任何檔', t => {
  const f = settleable(t)
  f.write('CARD.md', 'reveal_card_grade: confirmed\nREVEAL_CARD_GRADE: inferred\n')
  const before = f.state()
  block(f.freeze(settle), /恰好一行 reveal_card_grade/u)
  assert.deepEqual(f.state(), before)
})

function setRecording(f, text) {
  f.write('recording.md', text)
  amend(f, 'packet.json', p => { p.recording.sha256 = sha(text) })
}

test('JP-80 名稱不在逐字稿、沒有對照、有合法內文：通過並記 names_not_in_recording，結算與重驗一致', t => {
  const f = fixture(t)
  setRecording(f, '甲樣本、丙樣本')
  withPublished(f)
  syntheticPrices(f, 'ep72')
  pass(f.freeze())
  const recorded = f.read(`${f.archive}/recorded-verdicts.json`)
  assert.deepEqual(recorded.published_verdicts, {
    source: '已發布內文（推定）',
    body_sha256: f.read('published.json').body.sha256,
    sha256: sha(fs.readFileSync(f.file('published.json'))),
    names_not_in_recording: ['0002', '0004'],
  })
  assert.equal(Object.hasOwn(recorded, 'transcript_aliases'), false)
  pass(f.verify())
  pass(f.verify([]))
  pass(f.freeze(settle))
  const scoring = f.read('ep72/scoring-population.json')
  assert.deepEqual(scoring.recorded_evidence.published_verdicts.names_not_in_recording, ['0002', '0004'])
  pass(f.verify())
})

test('JP-80 混用對照與內文：有對照的進 transcript_aliases.codes，無對照的進 names_not_in_recording', t => {
  const f = fixture(t)
  const text = '[00:05] 假樣，今天\n[00:15] 漲兩成四。\n[00:40] 丙樣本、丁樣本'
  withAliases(f, text)
  amend(f, 'aliases.json', a => { a.items.pop() })
  withPublished(f)
  syntheticPrices(f, 'ep72')
  pass(f.freeze())
  const recorded = f.read(`${f.archive}/recorded-verdicts.json`)
  assert.deepEqual(recorded.transcript_aliases.codes, ['0001'])
  assert.deepEqual(recorded.published_verdicts.names_not_in_recording, ['0002'])
  pass(f.verify())
  pass(f.freeze(settle))
  const scoring = f.read('ep72/scoring-population.json')
  assert.deepEqual(scoring.items[0].inference_levels, ['依聽寫錯字對照推定', '依已發布內文推定'])
  assert.deepEqual(scoring.items[1].inference_levels, ['依已發布內文推定'])
  pass(f.verify())
})

test('JP-80 名稱不在逐字稿、沒有對照、沒有內文：照舊擋錄音缺且不寫檔', t => {
  const f = fixture(t)
  setRecording(f, '甲樣本、丙樣本、丁樣本')
  block(f.freeze(), /錄音缺 乙樣本/u)
  for (const target of [f.snapshot, f.archive, 'tools/biaotai-history.json']) {
    assert.equal(fs.existsSync(f.file(target)), false)
  }
})

test('JP-80 內文引句少了那一檔名稱：照舊擋', t => {
  const f = fixture(t)
  setRecording(f, '甲樣本、丙樣本、丁樣本')
  withPublished(f)
  const body = fs.readFileSync(f.file('body.txt'), 'utf8').replace('乙樣本 失準', '0002 失準')
  f.write('body.txt', body)
  amend(f, 'published.json', p => {
    p.body.sha256 = sha(body)
    p.quotes[1].text = '0002 失準'
  })
  block(f.freeze(), /內文引句名稱與簽名列不符/u)
  assert.equal(fs.existsSync(f.file(f.archive)), false)
})

for (const [label, change, error] of [
  ['簽名者未登錄', p => { p.reviewer = 'unregistered' }, /代號/u],
  ['內文 SHA 不符', p => { p.body.sha256 = '0'.repeat(64) }, /SHA 不符/u],
]) {
  test(`JP-80 錄音缺名時內文${label}：照舊擋`, t => {
    const f = fixture(t)
    setRecording(f, '甲樣本、丙樣本、丁樣本')
    withPublished(f)
    amend(f, 'published.json', change)
    block(f.freeze(), error)
    assert.equal(fs.existsSync(f.file(f.archive)), false)
  })
}

test('JP-80 卡②判定與內文判定不一致：freeze 與重算 source_refs 的 verify 都擋並指明代號', t => {
  const f = fixture(t)
  withPublished(f)
  amend(f, 'attest.json', a => { a.items[3].verdict = '失準' })
  block(f.freeze(), /判定不符.*0004/u)
  assert.equal(fs.existsSync(f.file(f.archive)), false)
  amend(f, 'attest.json', a => { a.items[3].verdict = '中' })
  pass(f.freeze())
  const saved = `${f.archive}/reveal-attestation.json`
  amend(f, saved, a => { a.items[3].verdict = '失準' })
  amend(f, f.snapshot, s => { s.source_refs.find(r => r.path === saved).sha256 = sha(fs.readFileSync(f.file(saved))) })
  block(f.verify(), /判定不符.*0004/u)
})

test('JP-80 卡②判定空白（空字串、null、省略）且內文有判定：通過並採內文判定', t => {
  const f = fixture(t)
  withPublished(f)
  amend(f, 'attest.json', a => {
    a.items[0].verdict = ''
    a.items[1].verdict = null
    delete a.items[2].verdict
    a.items[3].verdict = ''
  })
  pass(f.freeze())
  assert.deepEqual(
    f.read(`${f.archive}/recorded-verdicts.json`).items,
    f.read('published.json').items.map(({ code, verdict }) => ({ code, verdict })),
  )
  pass(f.verify())
})

test('JP-80 所有名稱都在逐字稿且有內文：names_not_in_recording 為空陣列', t => {
  const f = fixture(t)
  withPublished(f)
  pass(f.freeze())
  assert.deepEqual(f.read(`${f.archive}/recorded-verdicts.json`).published_verdicts.names_not_in_recording, [])
  pass(f.verify())
})

test('JP-80 沒有 names_not_in_recording 的舊收據：凍結態與結算態 verify 都通過且檔案逐位元組不變', t => {
  const f = fixture(t)
  withPublished(f)
  syntheticPrices(f, 'ep72')
  pass(f.freeze())
  const encode = value => `${JSON.stringify(value, null, 2)}\n`
  const recordedPath = `${f.archive}/recorded-verdicts.json`
  const recorded = f.read(recordedPath)
  delete recorded.published_verdicts.names_not_in_recording
  const recordedBytes = encode(recorded)
  f.write(recordedPath, recordedBytes)
  const snapshot = f.read(f.snapshot)
  snapshot.source_refs.find(r => r.path === recordedPath).sha256 = sha(recordedBytes)
  const snapshotBytes = encode(snapshot)
  f.write(f.snapshot, snapshotBytes)
  amend(f, 'tools/biaotai-history.json', h => {
    h.owner_ruled_cards[0].snapshot_sha256 = sha(snapshotBytes)
  })
  const state = () => Object.fromEntries(fs.readdirSync(f.file('.'), { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name)).sort()
    .map(name => [name, sha(fs.readFileSync(name))]))
  const beforeFreeze = state()
  pass(f.verify())
  pass(f.verify([]))
  assert.deepEqual(state(), beforeFreeze)
  pass(f.freeze(settle))
  const saved = f.read('ep70/owner-ruled-result.json')
  assert.equal(Object.hasOwn(saved.result.recorded_evidence.published_verdicts, 'names_not_in_recording'), false)
  const beforeSettle = state()
  pass(f.verify())
  pass(f.verify([]))
  assert.deepEqual(state(), beforeSettle)
})

for (const [label, mutate] of [
  ['清空為空陣列', r => { r.published_verdicts.names_not_in_recording = [] }],
  ['刪除欄位', r => { delete r.published_verdicts.names_not_in_recording }],
]) {
  test(`JP-80 竄改 names_not_in_recording（${label}）並重算 source_refs：verify 必擋`, t => {
    const f = fixture(t)
    setRecording(f, '甲樣本、丙樣本、丁樣本')
    withPublished(f)
    pass(f.freeze())
    const saved = `${f.archive}/recorded-verdicts.json`
    amend(f, saved, mutate)
    amend(f, f.snapshot, s => { s.source_refs.find(r => r.path === saved).sha256 = sha(fs.readFileSync(f.file(saved))) })
    block(f.verify(), /推定收據/u)
  })
}
