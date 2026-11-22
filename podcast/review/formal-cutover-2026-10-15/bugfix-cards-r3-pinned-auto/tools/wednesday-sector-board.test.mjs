import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { inspectWednesdayFixedUnits, isSectorBoardCue, wednesdayInputReadiness } from './lib/wednesday-sector-board.mjs'
import { recordingProjection } from './lib/notion-recording-delivery.mjs'
import { checkCoworkStaged, checkWritingOutput } from './check-cowork-staged.mjs'
import { checkRecordingReady } from './check-recording-ready.mjs'
import { resolveWednesdayMarketProjection } from './lib/wednesday-market-projection.mjs'
import { captureForbiddenPathBaseline } from './build-cowork-brief.mjs'

const TYPES = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'episode-types.json'), 'utf8')).types
const contract = (episode = 61, slotType = 'wed') => ({ slotType, episode, episodeArg: `ep${episode}`, type: TYPES[slotType] })
// EP59 當期正式榜（ep59/sector-board.json 的 board.strong_row_ids／weak_row_ids 名稱，逐字）。
const EP59_BOARD = {
  strong: ['柏騰', '巨有科技', '裕慶-KY', '安可', '晶心科', '美亞', '雷科'],
  weak: ['雙鴻', '倉和', '統新'],
  path: 'fixture:ep59/sector-board.json',
}
// EP59 staged 口播稿第 3–44 行逐字節錄（sha256 575bc8c9…，錄前最後 staged 版 c2d6ac2e…）。
// 用真稿當「正常可過」的證據；只換測試集號，內容一字不改。
const EP59_SEGMENT_ONE = `## 第一段｜大盤週報＋本週族群榜

大家好，歡迎收聽韭菜之聲，我是奎叔。

緯創今天收一百八十四塊半，跟上禮拜四收盤一模一樣，兩天繞一圈回到原點。聯茂同一段時間又漲了快百分之五，從九月中算起，已經漲了兩成六。同一筆AI伺服器的錢，我研究的第一順位，這禮拜從聯茂換成了緯創。可是研究換人，這四檔現股的新資金還不動。為什麼？今天就算這一題。

先來看大盤週報。

這禮拜只有兩個交易日。上禮拜五跟這禮拜一休市，所以我比的是上禮拜四收盤，到今天禮拜三收盤。

加權兩天幾乎沒動，小跌零點二趴。櫃買反而小漲一趴。全市場的股票，漲的一千一百多檔，跌的六百多檔，六成在漲。

指數不動，六成股票在漲，那賣的人到底在賣什麼？

上市外資兩天加起來，賣超大約三百三十億。聽起來很大。可是拆開看，光是聯發科一檔，照外資賣的張數跟當天股價去換算，就差不多兩百八十億。聯發科兩天跌了快百分之七。

反過來，記憶體五檔，旺宏、華邦電、南亞科、力積電、鈺創，同樣照張數換算，外資兩天買超兩百二十億上下。投信在上市這邊，兩天也是站在買方。

記憶體今天收盤後還有一個新消息。經濟日報引述研究機構集邦，第四季一般型DRAM的合約價，預估比第三季再漲一成到一成五，但漲勢在放緩。這是收盤後才出來的機構預估，還不是實際成交價；明天開盤外資怎麼接，才是記憶體的下一關。

所以外資這兩天的賣，大半壓在一檔權值上，另一邊在電子股裡面換手。外資總額是負的，我不拿這個負號，替整個電子業降級。

這也回到上禮拜五留下的條件。十年期美債殖利率如果還收在百分之五點一以上，外資又在九月二十九、三十號連兩天賣超，那些已經提前在買未來故事的股票，適度減碼會比較舒服。結果利率那一半成立，十年期還在五點二上面；外資那一半沒有，禮拜二賣，今天就轉成買超。條件沒有觸發，禮拜五再正式對帳。

接著是本週族群榜。

先講股票。兩天漲兩成的股票有十幾檔，量最大的是這兩檔：上市這邊，做處理器設計授權的晶心科；上櫃這邊，雷科，兩檔各成交三十億上下。弱的那一邊，上市就是聯發科；上櫃是做散熱的雙鴻，兩天跌了一成。

再收斂成族群。這禮拜有兩個不同方向的數字，站在同一件事上。

第一個是資金：外資的錢，從聯發科出來，進了記憶體。第二個是廣度：記憶體五檔全部上漲，中間那一檔漲了四趴半，全市場的中間值只有半趴；整個市場，也是六成股票在漲。

所以這禮拜族群榜，我給一個字：換。外資在電子股裡面換手，權值被賣，記憶體被買，中小型股的價格往外擴散。

揭露一下，華邦電是我九月二十一號買進的股票。

能講多滿？記憶體是資金講得滿，價格要保守。五檔漲幅都在五趴以內，這兩天漲幅最強的前四十名裡，一檔記憶體都沒有。光電跟鋼鐵是漲的家數多，光電八成股票上漲，可是投信在光電反而賣了十幾億，法人沒跟，我只講到保守。半導體跟電子零組件，也都是漲的家數多、外資在賣：半導體主要是聯發科被重賣；電子零組件那邊，外資另外賣了兩百多億。兩邊都是價格跟法人分裂，我都不升格。

到禮拜五，我看兩件事。第一，記憶體五檔的外資買超能不能延續；轉成賣超，換這個字就退回來，只剩價格擴散。第二，聯發科的外資賣壓有沒有停；如果擴散到台積電以外的其他權值股，那就是外資在收縮風險，我會改判。

那權值被賣的這兩天，AI伺服器這條鏈上，研究的順位怎麼變？

`
const REST = '\n## 第二段｜每週對帳單與追蹤清單：聯茂讓位給緯創了？\n\n先對每週對帳單，這一份算到昨天禮拜二收盤。\n\n## 第三段｜持倉動作\n\n最後講一下我這週的動作。\n'
const script = (segmentOne = EP59_SEGMENT_ONE, rest = REST) => `# EP.61｜測試\n\n${segmentOne}${rest}`
const withoutSectorBoard = () => {
  const lines = EP59_SEGMENT_ONE.split('\n')
  const start = lines.findIndex(line => line.trim() === '接著是本週族群榜。')
  assert.ok(start > 0, 'fixture 必須真的含族群榜起點句，mutant 才有意義')
  return lines.slice(0, start).join('\n') + '\n'
}
const run = (text, options = {}) => inspectWednesdayFixedUnits({ script: text, contract: options.contract ?? contract(), board: options.board ?? EP59_BOARD })

test('EP59 真稿節錄：族群榜獨立段、強弱代表與當期數據都在正文，毫秒級通過', () => {
  const started = performance.now()
  const result = run(script())
  const elapsed = performance.now() - started
  assert.deepEqual(result.issues, [])
  assert.equal(result.section.cue, '接著是本週族群榜。')
  assert.deepEqual(result.section.strong_named, ['晶心科', '雷科'])
  assert.deepEqual(result.section.weak_named, ['雙鴻'])
  assert.ok(result.section.data_expressions.length >= 2)
  assert.ok(elapsed < 50, `gate 應為毫秒級，實測 ${elapsed.toFixed(2)}ms`)
})

test('只有 H2 標題寫「本週族群榜」、正文沒有榜：必紅（EP59 漏洞）', () => {
  const titleOnly = script(withoutSectorBoard())
  assert.match(titleOnly, /## 第一段｜大盤週報＋本週族群榜/u, '標題仍在，才證明標題不再被當內容')
  const result = run(titleOnly)
  assert.equal(result.issues.length, 1)
  assert.match(result.issues[0], /第一段正文缺「本週族群榜」獨立段落：段落標題不算內容/u)
})

test('有起點句但正文缺正式榜強／弱代表或當期數據：逐項紅；明說沒有主軸可免數據門檻', () => {
  const head = withoutSectorBoard()
  const noNames = run(script(`${head}接著是本週族群榜。\n\n這禮拜漲的股票有兩成，成交三十億上下，大家都在換手。\n`))
  assert.ok(noNames.issues.some(issue => /沒點到正式榜強勢代表/u.test(issue)))
  assert.ok(noNames.issues.some(issue => /沒點到正式榜弱勢代表/u.test(issue)))
  const noData = run(script(`${head}接著是本週族群榜。\n\n強的是晶心科，弱的是雙鴻，資金在換手。\n`))
  assert.deepEqual(noData.issues, ['本週族群榜正文只有 0 個當期數據；至少兩個，或明說這週沒有主軸'])
  const noAxis = run(script(`${head}接著是本週族群榜。\n\n個股強的是晶心科，弱的是雙鴻；兩個數據維度對不起來，這週沒有主軸。\n`))
  assert.deepEqual(noAxis.issues, [])
  assert.equal(noAxis.section.no_axis_statement, true)
})

test('起點寫在 HTML 註解或只有起點沒有正文都不算；缺正式榜 fail closed', () => {
  const head = withoutSectorBoard()
  const hidden = run(script(`${head}<!-- 接著是本週族群榜。 -->\n晶心科漲兩成，雙鴻跌一成。\n`))
  assert.match(hidden.issues.join('\n'), /第一段正文缺「本週族群榜」獨立段落/u)
  const empty = run(script(`${head}接著是本週族群榜。\n`))
  assert.ok(empty.issues.includes('本週族群榜只有起點沒有口播正文'))
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sector-board-missing-'))
  try {
    const missing = inspectWednesdayFixedUnits({ script: script(), contract: contract(), podcastDir: root })
    assert.match(missing.issues.join('\n'), /ep61\/sector-board\.json 無法讀取/u)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('第二段每週對帳單只在段落標題、正文沒講：必紅', () => {
  const rest = '\n## 第二段｜每週對帳單與追蹤清單\n\n這週主題是組裝廠。\n\n## 第三段｜持倉動作\n\n沒有交易。\n'
  const result = run(script(EP59_SEGMENT_ONE, rest))
  assert.deepEqual(result.issues, ['第二段正文缺週三固定單元「每週對帳單」；段落標題不算內容'])
})

test('gate 認可的起點在 EP60+ 錄音頁一定是 heading；下一層 Markdown 標題也可當起點', () => {
  const title = '## 推薦標題\nEP.61｜測試\n\n## 節目描述\n摘要'
  const projection = recordingProjection(script(), title)
  assert.equal(projection.layout_version, 2)
  assert.deepEqual(projection.blocks.find(block => block.text === '接著是本週族群榜。'), { text: '接著是本週族群榜。', type: 'heading_3' })
  const headingCue = script(`${withoutSectorBoard()}### 本週族群榜\n\n量最大的強勢股是晶心科，兩天漲兩成；弱的是雙鴻，跌一成。\n`)
  assert.deepEqual(run(headingCue).issues, [])
  assert.equal(recordingProjection(headingCue, title).blocks.find(block => block.text === '本週族群榜')?.type, 'heading_3')
  // 起點判準是同一支函式：長句不會被 gate 當起點，也不會在 Notion 變成 heading。
  assert.equal(isSectorBoardCue('接著看本週族群榜。'), true)
  assert.equal(isSectorBoardCue('本週族群榜我們先看股票，窗口是上週四收盤到今天。'), false)
})

test('EP59 以前與週五不套這條正文 gate，已錄集不追溯改判', () => {
  const titleOnly = script(withoutSectorBoard())
  assert.equal(run(titleOnly, { contract: contract(59) }).applicable, false)
  assert.equal(run(titleOnly, { contract: contract(60, 'fri') }).applicable, false)
})

function writeEpisodeRoot(root, draft) {
  const write = (relative, value) => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true })
    fs.writeFileSync(path.join(root, relative), typeof value === 'string' ? value : JSON.stringify(value))
  }
  write('tools/episode-types.json', fs.readFileSync(path.join(import.meta.dirname, 'episode-types.json'), 'utf8'))
  write('episode-registry.json', { schema_version: 1, active_episode: 'ep61', episodes: {
    ep61: { episode: 61, air_date: '2026-10-07', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep60', status: 'in_production', exception: null },
  } })
  const rows = [...EP59_BOARD.strong, ...EP59_BOARD.weak].map((name, index) => ({ security: { stock_id: String(9000 + index), name } }))
  write('ep61/sector-board.json', { schema_version: 'sector-board/v1', board: {
    strong_row_ids: rows.slice(0, EP59_BOARD.strong.length).map(row => row.security.stock_id),
    weak_row_ids: rows.slice(EP59_BOARD.strong.length).map(row => row.security.stock_id),
  }, rows })
  write('ep61/draft.md', draft)
}

test('寫稿驗收與錄前 gate 都呼叫同一支正文檢查：真稿不報族群榜，只有標題必紅', t => {
  for (const [label, draft, bad] of [['real', script(), false], ['title-only', script(withoutSectorBoard()), true]]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), `sector-board-${label}-`))
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    writeEpisodeRoot(root, draft)
    const writing = checkWritingOutput(root, { episode: 'ep61' }, draft).join('\n')
    const recording = checkRecordingReady({ episodeArg: 'ep61', podcastDir: root }).issues.join('\n')
    for (const [surface, text] of [['writing', writing], ['recording', recording]]) {
      if (bad) assert.match(text, /第一段正文缺「本週族群榜」獨立段落/u, `${surface} 必須擋只有標題的稿`)
      else assert.doesNotMatch(text, /本週族群榜|每週對帳單/u, `${surface} 不得誤擋真稿：${text}`)
    }
  }
})

test('週三正式族群榜讀不到是輸入問題：正文沒有族群榜段落時也要列出，並留在 issues 給舊呼叫端', () => {
  const missing = { error: '本週族群榜正式榜讀不到（ep61/sector-board.json）' }
  const noSection = '## 第一段｜大盤週報\n大盤這週漲。\n## 第二段｜每週對帳單\n每週對帳單。\n## 第三段｜持倉\n沒有交易。\n'
  const result = inspectWednesdayFixedUnits({ script: noSection, contract: contract(), podcastDir: '/nonexistent', board: missing })
  assert.deepEqual(result.inputIssues, [missing.error])
  assert.ok(result.issues.includes(missing.error))
  const early = inspectWednesdayFixedUnits({ script: '', contract: contract(), podcastDir: '/nonexistent', board: missing })
  assert.deepEqual(early.inputIssues, [missing.error], '標題找不到而提早回傳時也要帶出輸入問題')
  const ok = inspectWednesdayFixedUnits({ script: noSection, contract: contract(), podcastDir: '/nonexistent', board: { strong: ['台積電'], weak: ['鴻海'] } })
  assert.deepEqual(ok.inputIssues, [])
})

// R059：新週三公開窗口不可沿用 late-start 的候選截止。
import { projectionFixture, writeJson as writeProjectionJson } from './testlib/wednesday-projection-fixture.mjs'

test('R059 當日 pack 與榜 ready：writing／recording 同擋昨天與 breadth-only，不靠廣度 opt-in', t => {
  const f = projectionFixture(t)
  for (const [label, draft] of [
    ['yesterday', f.script.replace('算到十月十四日收盤', '截至10月13日，不含今天市場資料')],
    ['breadth-only', f.script.replace('算到十月十四日收盤', '廣度截至10月14日收盤，上漲五成；族群籃子仍算到10月13日')],
  ]) {
    fs.writeFileSync(path.join(f.root, 'ep63/draft.md'), draft)
    const writing = checkWritingOutput(f.root, { episode: 'ep63' }, draft).join('\n')
    const recording = checkRecordingReady({ podcastDir: f.root, episodeArg: 'ep63' }).issues.join('\n')
    assert.match(writing, /R059.*第一段/u, label)
    assert.match(recording, /R059.*第一段/u, label)
  }
})

test('R059 日期只在 heading／comment 或正文改標籤但保留舊數字都擋', t => {
  const f = projectionFixture(t)
  for (const draft of [
    f.script.replace('大盤週報和本週族群榜算到十月十四日收盤。', '').replace('大盤週報＋本週族群榜', '大盤週報＋本週族群榜截至10月14日'),
    f.script.replace('大盤週報和本週族群榜算到十月十四日收盤。', '<!-- 大盤週報和本週族群榜算到十月十四日收盤。 -->'),
    f.script.replace('強股本週漲10%', '強股本週漲8%'),
  ]) assert.match(inspectWednesdayFixedUnits({ script: draft, contract: f.contract, podcastDir: f.root }).issues.join('\n'), /R059/u)
})

test('R059 正常 preclose＋delta 未改 thesis 仍更新第一段；當日正文可過', t => {
  const f = projectionFixture(t)
  writeProjectionJson(path.join(f.root, 'ep63/editorial-intake.preclose.json'), { phase: 'preclose' })
  writeProjectionJson(path.join(f.root, 'ep63/editorial-intake.postclose-delta.json'), { thesis_changed: false })
  const inspect = script => inspectWednesdayFixedUnits({ script, contract: f.contract, podcastDir: f.root })
  assert.match(inspect(f.script.replace('算到十月十四日收盤', '算到十月十三日收盤')).issues.join('\n'), /R059/u)
  assert.deepEqual(inspect(f.script).issues, [])
})

test('R059 recording fallback 使用法人處必說前日截止；不得冒稱法人今日', t => {
  const f = projectionFixture(t, { fallback: true })
  const run = speech => inspectWednesdayFixedUnits({ script: speech, contract: f.contract, podcastDir: f.root }).issues
  assert.deepEqual(run(f.script.replace('加權收25000點', '法人截至10月13日，外資買超。加權收25000點')), [])
  assert.match(run(f.script.replace('加權收25000點', '法人截至10月14日，外資買超。加權收25000點')).join('\n'), /R059.*法人/u)
})

test('R059 休市 air date 口播明說 N/A 的實際意義，無假 row；board 注入不能繞來源 gate', t => {
  const f = projectionFixture(t, { airDate: '2026-09-28', asOf: '2026-09-24', baseline: '2026-09-18', sessions: ['2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24'] })
  const draft = f.script.replace('算到十月十四日收盤', '算到九月二十四日收盤').replace('加權收25000點', '今天休市。加權收25000點')
  assert.deepEqual(inspectWednesdayFixedUnits({ script: draft, contract: f.contract, podcastDir: f.root }).issues, [])
  fs.unlinkSync(f.marketFile)
  assert.match(inspectWednesdayFixedUnits({ script: draft, contract: f.contract, podcastDir: f.root, board: { strong: ['強股'], weak: ['弱股'] } }).inputIssues.join('\n'), /R059/u)
})

test('R059 自然中文數字與分對象同句：算到十月十四日、兩萬五千點、一成、一趴', t => {
  const f = projectionFixture(t)
  const draft = f.script.replace('加權收25000點，櫃買收250點', '加權收兩萬五千點而櫃買收二百五十點').replace('強股本週漲10%，弱股本週跌1%', '強股本週漲一成而弱股本週跌一趴')
  assert.deepEqual(inspectWednesdayFixedUnits({ script: draft, contract: f.contract, podcastDir: f.root }).issues, [])
})

test('R059 recording gate 前後同版：authoring checker 改動 pack bytes 仍須 BLOCK', t => {
  const f = projectionFixture(t)
  fs.writeFileSync(path.join(f.root, 'ep63/draft.md'), f.script)
  fs.writeFileSync(path.join(f.root, 'tools/lint-deliverable.mjs'), "import fs from 'node:fs'; fs.appendFileSync('ep63/market-pack.json', '\\n')\n")
  const before = fs.readFileSync(f.marketFile, 'utf8')
  const result = checkRecordingReady({ podcastDir: f.root, episodeArg: 'ep63' })
  assert.equal(fs.readFileSync(f.marketFile, 'utf8'), `${before}\n`, '故障注入必須真的在 authoring checker 執行期間改檔')
  assert.match(result.issues.join('\n'), /R059.*gate.*漂移/u)
})

test('R059 正式榜 reader 帶出已驗 episode／window／source SHA，不能只傳名字', t => {
  const f = projectionFixture(t)
  const { formal, projection, inputIssues } = wednesdayInputReadiness({ contract: f.contract, podcastDir: f.root })
  assert.deepEqual(inputIssues, [])
  assert.equal(formal.episode, 63)
  assert.deepEqual(formal.window, projection.window)
  assert.deepEqual(formal.source, projection.sources.find(source => source.role === 'sector_board'))
})

function repairSurfaces(f, draft) {
  fs.writeFileSync(path.join(f.root, 'ep63/draft.md'), draft)
  return [
    ['writing', checkWritingOutput(f.root, { episode: 'ep63' }, draft)],
    ['fixed', inspectWednesdayFixedUnits({ script: draft, contract: f.contract, podcastDir: f.root }).issues],
    ['recording', checkRecordingReady({ podcastDir: f.root, episodeArg: 'ep63' }).issues],
  ]
}

test('F1 逗號承接同對象：舊漲幅與無法歸屬數值在三入口退件', async t => {
  for (const [label, from, to, bad] of [
    ['stock stale', '強股本週漲10%，弱股本週跌1%', '強股收110元，本週漲8%；弱股收99元，本週跌3%', true],
    ['index stale', '加權收25000點', '加權收25000點，本週漲8%', true],
    ['unassigned', '加權收25000點', '本週漲8%。加權收25000點', true],
    ['no axis still checks', '強股本週漲10%', '強股收110元，本週漲8%，證據不足，這週沒有主軸', true],
    ['correct continuation', '強股本週漲10%，弱股本週跌1%', '強股收110元，本週漲10%；弱股收99元，本週跌1%', false],
  ]) await t.test(label, t => {
    const f = projectionFixture(t)
    for (const [surface, issues] of repairSurfaces(f, f.script.replace(from, to))) {
      if (bad) assert.match(issues.join('\n'), /R059/u, surface)
      else assert.doesNotMatch(issues.join('\n'), /R059/u, surface)
    }
  })
})

test('F2 收盤點位、週累計點數、日變動、明示比較期間在三入口核對', async t => {
  for (const [label, value, bad] of [
    ['weekly Arabic', '加權本週上漲10點，櫃買本週上漲1點', false],
    ['weekly Chinese', '加權本週上漲十點，櫃買本週上漲一點', false],
    ['weekly return', '加權本週漲0.04%，櫃買本週漲0.4%', false],
    ['daily', '加權今天上漲10點，櫃買今天漲一點', false],
    ['explicit period', '加權從10月12日收盤到10月14日收盤上漲0點，櫃買从10月12日到10月14日上漲零點', false],
    ['baseline period', '加權從10月8日收盤到10月14日收盤上漲十點，櫃買本週上漲一點', false],
    ['stale points', '加權本週上漲25000點，櫃買收250點', true],
    ['unsupported period', '加權上個月上漲10點，櫃買收250點', true],
    ['ambiguous metric', '加權25000點，櫃買收250點', true],
    ['wrong explicit', '加權從10月12日到10月14日上漲10點，櫃買收250點', true],
  ]) await t.test(label, t => {
    const f = projectionFixture(t)
    for (const [surface, issues] of repairSurfaces(f, f.script.replace('加權收25000點，櫃買收250點', value))) {
      if (bad) assert.match(issues.join('\n'), /R059/u, surface)
      else assert.doesNotMatch(issues.join('\n'), /R059/u, `${surface}: ${issues.join('\n')}`)
    }
  })
})

test('F4 符號、括號負數與中文動詞矛盾在三入口退件', async t => {
  for (const [label, from, to, bad] of [
    ['minus', '強股本週漲10%', '強股本週漲-10%', true],
    ['unicode minus', '強股本週漲10%', '強股本週漲−10%', true],
    ['fullwidth minus', '強股本週漲10%', '強股本週漲－10%', true],
    ['parenthesis', '強股本週漲10%', '強股本週漲(10%)', true],
    ['parenthesis magnitude', '強股本週漲10%', '強股本週漲(10)%', true],
    ['Chinese minus', '強股本週漲10%', '強股本週漲負一成', true],
    ['weak plus', '弱股本週跌1%', '弱股本週跌+1%', true],
    ['index minus', '加權收25000點', '加權收25000點，本週漲-0.04%', true],
    ['signed consistent', '強股本週漲10%，弱股本週跌1%', '強股本週漲+10%，弱股本週跌-1%', false],
    ['parenthesis consistent', '弱股本週跌1%', '弱股本週跌（1%）', false],
  ]) await t.test(label, t => {
    const f = projectionFixture(t)
    for (const [surface, issues] of repairSurfaces(f, f.script.replace(from, to))) {
      if (bad) assert.match(issues.join('\n'), /R059/u, surface)
      else assert.doesNotMatch(issues.join('\n'), /R059/u, surface)
    }
  })
})

import { seedProjectionIntake, sha } from './testlib/wednesday-projection-fixture.mjs'
import { deliveryInputs, inspectDeliveryEvidence } from './run-podcast-delivery-job.mjs'
import { voiceDefenseCandidates } from './lib/voice-defense-candidates.mjs'
import { checkEditorialIntake } from './check-editorial-intake.mjs'

function completeProjectionRecordingFixture(t) {
  const f = projectionFixture(t)
  const write = (rel, value) => {
    const file = path.join(f.root, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, typeof value === 'string' ? value : `${JSON.stringify(value)}\n`)
    return sha(fs.readFileSync(file))
  }
  const ep = f.contract.episodeArg
  const script = f.script.replace('每週對帳單先對帳。', '每週對帳單先對帳。\n<!-- script-focus:topic=focus role=main-thesis -->\n內容焦點先講下一個驗證點。')
  const text = '隔離 fixture 原件，不表示真實研究或模型簽字。產業傳導、同層比較、資金替代、反證條件與驗證時間。'.repeat(16)
  const contents = { 'draft.md': script, 'title-and-description.md': 'EP63 隔離測試標題',
    'research.md': text, 'research-claude.md': text, 'research-codex.md': text,
    'editorial-debate.md': text, 'editorial-thesis.md': text, 'rundown.md': text,
    'audience-brief.json': JSON.stringify({ episode: ep }),
    'script-focus-contract.json': JSON.stringify({ schema_version: 'script-focus/v1', episode: ep,
      draft_sha256: sha(script), counted_sets: [], counted_set_exemptions: [],
      topics: [{ id: 'focus', labels: ['內容焦點'], roles: [{ id: 'main-thesis', required: true, new_information_any_of: ['下一個驗證點'] }] }] }),
  }
  const copies = { 'draft.md': 'broadcast-script.md', 'research.md': 'research-pack.md', 'title-and-description.md': 'title-and-description.md' }
  const proposal = {}, snapshot = {}
  for (const [name, value] of Object.entries(contents)) {
    const after = write(`${ep}/${name}`, value)
    const source = `${ep}/cowork/${name in copies ? 'staged' : 'fixture-proposal'}/${copies[name] ?? name}`
    write(source, value)
    proposal[name] = { before: after, after, source }
    if (name in copies) snapshot[`${ep}/cowork/fixture-round/snapshot/${copies[name]}`] = write(`${ep}/cowork/fixture-round/snapshot/${copies[name]}`, value)
  }
  const projection = resolveWednesdayMarketProjection({ podcastDir: f.root, contract: f.contract })
  assert.equal(projection.status, 'READY', projection.issues.join('\n'))
  for (const phase of ['research', 'writing']) write(`${ep}/cowork/brief.${phase}.json`, {
    episode: ep, episode_number: f.contract.episode, air_date: f.contract.registry.air_date,
    required_inputs: [], wednesday_market_projection: projection,
    output_contract: { staged_path: `${ep}/cowork/staged/broadcast-script.md` },
    guardrails: { forbidden_paths: ['ep63/fixture-forbidden'], forbidden_path_baseline: captureForbiddenPathBaseline(f.root, ['ep63/fixture-forbidden']) },
  })
  write(`${ep}/cowork/review.md`, 'Synthetic acceptance fixture; no models run.')
  const inputs = deliveryInputs(f.root, ep)
  delete inputs[`${ep}/cowork/review.md`]
  const subject = sha(JSON.stringify({ inputs, proposal }))
  const ledger = { schema_version: 'voice-defense-candidates/v1', script_sha256: sha(script), candidates: voiceDefenseCandidates(script) }
  const candidatePath = `${ep}/cowork/fixture-round/voice-candidates.json`, candidateSha = write(candidatePath, ledger)
  // Delivery always records the review scope, and from EP62 both signers copy its fingerprint.
  const scope = { mode: 'full', reason: '沒有被退回且封存完整的前一輪，無可驗基準' }
  const review = { verdict: 'ACCEPT', subject_sha256: subject, issues: [], review_scope_sha256: sha(JSON.stringify(scope)), reason: 'Synthetic mechanical acceptance fixture only; no editorial review or real model calls.',
    voice_defense_audit: { script_sha256: sha(script), candidates_sha256: candidateSha,
      dispositions: Object.fromEntries(ledger.candidates.map(row => [row.id, 'KEEP'])) } }
  const reviews = ['claude', 'codex'].map(name => { const rel = `${ep}/cowork/fixture-round/${name}.json`; write(rel, review); return rel })
  const contextPath = `${ep}/cowork/fixture-round/review-context.json`
  const accepted = { subject, proposal, snapshot, reviews, review_mode: 'post-writing-mutual-review', review_scope: scope,
    review_roles: { author: 'claude-code', claude: 'same-model-second-read', codex: 'cross-model-independent-review' },
    voice_candidates: { path: candidatePath, sha256: candidateSha },
    reviewer_context: { path: contextPath, sha256: write(contextPath, { fixture: true }) },
    model_steps: ['claude-review', 'codex-review', 'claude-final-review'].map(label => ({ label, code: 0, started_at: '2026-10-14T06:00:00Z', finished_at: '2026-10-14T06:00:00Z' })) }
  write(`data/delivery-jobs/${ep}/latest.json`, { schema_version: 'podcast-delivery/v1', episode: ep, accepted,
    accepted_sha256: sha(JSON.stringify(accepted)), input_sha256: sha(JSON.stringify(inputs)) })
  // R059 pack／board／intake 用真 checker；這兩個相鄰領域明確隔離成 stub。
  for (const name of ['prepare-industry-map-week.mjs', 'lint-deliverable.mjs']) write(`tools/${name}`, 'console.log("PASS unrelated fixture stub")\n')
  fs.copyFileSync(path.join(import.meta.dirname, 'check-editorial-intake.mjs'), path.join(f.root, 'tools/check-editorial-intake.mjs'))
  const intake = seedProjectionIntake(f)
  const evidence = inspectDeliveryEvidence(f.root, ep)
  assert.equal(evidence?.ok, true, evidence?.issues?.join('；'))
  for (const phase of ['preclose', 'postclose']) {
    const result = checkEditorialIntake({ podcastDir: f.root, episodeArg: ep, phase })
    assert.deepEqual(result.errors, [], result.errors.join('\n'))
  }
  return { ...f, script, ...intake }
}

test('R059 完整 recording fixture READY：合法 preclose＋delta；缺壞 delta 與 raw 故障必擋且舊 bytes 不變', t => {
  const f = completeProjectionRecordingFixture(t)
  const run = () => checkRecordingReady({ podcastDir: f.root, episodeArg: f.contract.episodeArg })
  const good = run()
  assert.equal(good.status, 'READY', good.issues.join('\n'))
  assert.deepEqual(good.issues, [])
  const writingBrief = JSON.parse(fs.readFileSync(path.join(f.root, 'ep63/cowork/brief.writing.json')))
  assert.deepEqual(checkWritingOutput(f.root, writingBrief, f.script), [])
  const paths = ['ep63/draft.md', 'ep63/cowork/brief.research.json', 'ep63/cowork/brief.writing.json', 'data/delivery-jobs/ep63/latest.json', 'ep63/market-pack.json', 'ep63/sector-board.json']
  const originals = paths.map(rel => fs.readFileSync(path.join(f.root, rel)))
  const delta = fs.readFileSync(f.postclosePath)
  fs.unlinkSync(f.postclosePath)
  const missing = run()
  assert.equal(missing.status, 'BLOCKED')
  assert.match(missing.issues.join('\n'), /check-editorial-intake.*(?:postclose|postclose-delta)/u)
  fs.writeFileSync(f.postclosePath, '{')
  const broken = run()
  assert.equal(broken.status, 'BLOCKED')
  assert.match(broken.issues.join('\n'), /check-editorial-intake/u)
  fs.writeFileSync(f.postclosePath, delta)
  const raw = path.join(f.root, 'data/raw', `${f.pack.source_evidence[0].raw_sha256}.json`)
  const rawBytes = fs.readFileSync(raw)
  fs.unlinkSync(raw)
  assert.match(run().issues.join('\n'), /R059/u)
  fs.writeFileSync(raw, rawBytes)
  for (const [index, rel] of paths.entries()) assert.deepEqual(fs.readFileSync(path.join(f.root, rel)), originals[index], rel)
  assert.equal(run().status, 'READY')
})

test('B3 雙 brief 必須聯合核對：writing／staged／recording 拒絕 stale、跨集與任一缺投影', async t => {
  for (const phase of ['research', 'writing']) for (const defect of ['stale', 'cross-projection-episode', 'missing', 'null']) {
    await t.test(`${phase}/${defect}`, t => {
      const f = completeProjectionRecordingFixture(t)
      const file = path.join(f.root, `ep63/cowork/brief.${phase}.json`)
      const brief = JSON.parse(fs.readFileSync(file))
      if (defect === 'stale') brief.wednesday_market_projection.price_as_of = '2026-10-13'
      if (defect === 'cross-projection-episode') brief.wednesday_market_projection.episode = 'ep62'
      if (defect === 'missing') delete brief.wednesday_market_projection
      if (defect === 'null') brief.wednesday_market_projection = null
      writeProjectionJson(file, brief)
      const writing = JSON.parse(fs.readFileSync(path.join(f.root, 'ep63/cowork/brief.writing.json')))
      const paths = [file, path.join(f.root, 'ep63/cowork/brief.writing.json'), path.join(f.root, 'data/delivery-jobs/ep63/latest.json')]
      const originals = paths.map(file => fs.readFileSync(file))
      assert.match(checkWritingOutput(f.root, writing, f.script).join('\n'), /writing R059/u)
      // 隔離 upstream brief schema／input 檢查，直接驗磁碟 staged consumer 的投影接點。
      const staged = checkCoworkStaged({ podcastDir: f.root, episodeArg: 'ep63', phase: 'writing', briefChecker: () => ({ ok: true }) })
      assert.equal(staged.ok, false)
      assert.match(staged.errors.join('\n'), /writing R059/u)
      const recording = checkRecordingReady({ podcastDir: f.root, episodeArg: 'ep63' })
      assert.equal(recording.status, 'BLOCKED')
      assert.match(recording.issues.join('\n'), /R059/u)
      for (const [index, file] of paths.entries()) assert.deepEqual(fs.readFileSync(file), originals[index], file)
    })
  }
})

test('F3 壞 binding 在 writing／fixed／recording 三入口 BLOCK；completed 不能掩蓋', t => {
  const f = projectionFixture(t)
  writeProjectionJson(path.join(f.root, 'ep63/recording-binding.json'), {})
  writeProjectionJson(path.join(f.root, 'ep63/cowork/recording-completed.json'), {
    schema_version: 'host-recording-completed/v1', episode: 'ep63', air_date: f.contract.registry.air_date,
    source: 'direct-user-message', owner_words: '已錄完', observed_at: '2026-10-08T12:00:00Z',
  })
  const file = path.join(f.root, 'ep63/recording-binding.json'), before = fs.readFileSync(file)
  for (const [surface, issues] of repairSurfaces(f, f.script)) assert.match(issues.join('\n'), /R059.*binding/u, surface)
  assert.deepEqual(fs.readFileSync(file), before)
})

test('F1–F4 延伸反例：新對象、歷史收盤、低幅度反向與百分之負號不得漏驗', async t => {
  for (const [label, from, to] of [
    ['unknown new subject', '強股本週漲10%', '強股收110元，其他股票本週漲10%'],
    ['historical close', '加權收25000點', '加權昨天收25000點'],
    ['wrong year', '加權收25000點', '加權從2025年10月12日到2025年10月14日上漲0點'],
    ['small opposite direction', '加權收25000點', '加權收25000點，本週跌0.04%'],
    ['Chinese signed percent', '強股本週漲10%', '強股收110元，本週漲百分之負十'],
  ]) await t.test(label, t => {
    const f = projectionFixture(t)
    for (const [surface, issues] of repairSurfaces(f, f.script.replace(from, to))) assert.match(issues.join('\n'), /R059/u, surface)
  })
})

test('F2 當日收盤點位與個股價格可以具名明示今天，三入口不誤擋', t => {
  const f = projectionFixture(t)
  const draft = f.script.replace('加權收25000點', '加權今天收25000點').replace('強股本週漲10%', '強股今天收110元，本週漲10%')
  for (const [surface, issues] of repairSurfaces(f, draft)) assert.doesNotMatch(issues.join('\n'), /R059/u, surface)
})

test('F2 變動的 session 原件區分日十點、週三十點及明示比較二十點', async t => {
  for (const [label, indexCopy, bad] of [
    ['daily', '加權今天漲10點，櫃買今天漲1點', false],
    ['weekly', '加權本週漲三十點，櫃買本週漲三點', false],
    ['period', '加權從十月十二日收盤到十月十四日收盤上漲二十點，櫃買收250點', false],
    ['daily return', '加權今天漲0.04%，櫃買今天漲0.4%', false],
    ['weekly return', '加權本週漲0.12%，櫃買本週漲1.21%', false],
    ['daily masquerading as weekly', '加權本週漲10點，櫃買收250點', true],
  ]) await t.test(label, t => {
    const f = projectionFixture(t, { trend: true })
    for (const [surface, issues] of repairSurfaces(f, f.script.replace('加權收25000點，櫃買收250點', indexCopy))) {
      if (bad) assert.match(issues.join('\n'), /R059/u, surface)
      else assert.doesNotMatch(issues.join('\n'), /R059/u, surface)
    }
  })
})

test('F2 小數精度不能把日報酬當週報酬：三入口拒絕 0.04% 冒充 0.12%', t => {
  const f = projectionFixture(t, { trend: true })
  const draft = f.script.replace('加權收25000點', '加權收25000點，本週漲0.04%')
  for (const [surface, issues] of repairSurfaces(f, draft)) assert.match(issues.join('\n'), /R059/u, surface)
})
