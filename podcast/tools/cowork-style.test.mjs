import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import crypto from 'node:crypto'
import { analyzeCoworkStyle, checkWritingStyle } from './lib/cowork-style.mjs'
import { calqueRulesFor, publicStyleText } from './lib/public-style-rules.mjs'
import { freezeBoundMethods } from './lib/bound-method-snapshots.mjs'
import { checkStagedContent } from './check-cowork-staged.mjs'

test('口播與標題提示錢變貴類直譯，保留具體利率與估值說法', () => {
  for (const profile of ['script', 'metadata']) {
    for (const source of ['錢變貴了。', '資金變貴。', '錢越來越貴。', '錢<span>變貴了</span>。']) {
      const result = analyzeCoworkStyle(`本週利率變化。\n${source}`, { profile })
      assert.equal(result.ok, true, source)
      assert.ok(result.findings.some(item => item.rule === 'money-cost-calque' && item.severity === 'review' && item.line === 2))
    }
    assert.equal(analyzeCoworkStyle('公債殖利率上升。公司融資成本提高。借款利息增加。這檔股票變貴了。', { profile }).ok, true)
    assert.equal(analyzeCoworkStyle('<!-- 錢變貴了 -->公債殖利率上升。', { profile }).ok, true)
    assert.equal(analyzeCoworkStyle('<!-- lint-ignore-start -->錢變貴了<!-- lint-ignore-end -->公債殖利率上升。', { profile }).ok, true)
  }
})

test('兩種 Cowork profile 提示高信心金融「新錢」直譯，保留日常用法', () => {
  const positives = [
    '先對上禮拜。新錢這邊，上禮拜的方向是先保留現金。',
    '手上有一筆新錢，現在要買哪一檔股票？',
    '如果你有一筆新的錢，要投入股票還是先留現金？',
    '新錢先別急著進場。',
    '<h2>有一筆新<span class="o">錢</span>，要買哪檔股票？</h2>',
    '一筆新的<span>錢</span>，先留現金。',
  ]
  const negatives = [
    '這一筆新錢是過年換鈔包紅包用的。', '這一筆新的錢是過年換鈔包紅包用的。',
    '換好新錢之後買哪個禮盒？', '新錢拿來買哪個便當？',
    '過年換新錢發紅包。', '我買了新錢包。', '這是新錢幣的圖案。',
    '買了新錢包，再看股票。', '過年換新錢，剩下的拿去投資股票。',
    '有可投入的資金，先比較股票與現金。', '目前還沒投入的資金先留著。',
  ]
  for (const profile of ['script', 'metadata']) {
    for (const source of positives) {
      const result = analyzeCoworkStyle(`前言。\n${source}`, { label: `${profile}.md`, profile })
      const finding = result.findings.find(item => item.rule === 'new-money-calque')
      assert.equal(result.ok, true, source)
      assert.deepEqual([finding?.file, finding?.line, finding?.severity], [`${profile}.md`, 2, 'review'], source)
    }
    for (const source of negatives) assert.equal(analyzeCoworkStyle(source, { profile }).ok, true, source)
    assert.equal(analyzeCoworkStyle('<!-- 一筆新錢要買股票 -->可投入的資金先留著。', { profile }).ok, true)
    assert.equal(analyzeCoworkStyle('<!-- lint-ignore-start -->一筆新的錢要投入股票<!-- lint-ignore-end -->可投入的資金先留著。', { profile }).ok, true)
    const outside = analyzeCoworkStyle('<!-- 一筆新錢要買股票 -->一筆新的錢先留現金。', { profile })
    assert.ok(outside.findings.some(item => item.rule === 'new-money-calque'))
  }
})

test('破折號與報告式宣告列出檔名行號，不把負號或英文連字符當破折號', () => {
  const result = analyzeCoworkStyle('CoWoS-L，2026-09-16，-3%。\n這週——轉弱。\n那我就要問了', { label: '稿.md' })
  assert.equal(result.ok, true)
  assert.deepEqual(result.findings.map(item => [item.rule, item.line, item.file]), [
    ['em-dash', 2, '稿.md'], ['stage-announcement', 3, '稿.md'],
  ])
  assert.equal(result.metrics.em_dash_groups, 1)
  assert.equal(result.findings[0].severity, 'review')
  assert.equal(analyzeCoworkStyle('這週——轉弱。').ok, true)
})

test('公開口播粗體只提示，標題敘述只提示；密度不杜撰自然度門檻', () => {
  const result = analyzeCoworkStyle('**此外**，__然而__，此外。\n值得注意的是，值得注意的是。')
  assert.equal(result.ok, true)
  assert.equal(result.metrics.bold_spans, 2)
  assert.equal(result.metrics.bold_characters, 4)
  assert.equal(result.metrics.phrase_occurrences, 5)
  assert.ok(result.metrics.phrases_per_1000_chars > 0)
  assert.equal(result.findings.filter(item => item.rule === 'bold-span').length, 2)
  assert.equal(analyzeCoworkStyle('**此外**', { profile: 'metadata' }).ok, true)
  assert.equal(analyzeCoworkStyle('**跨行\n粗體**').ok, true)
  assert.equal(analyzeCoworkStyle('__跨行\n粗體__').ok, true)
  for (const source of ['<strong>重點</strong>', '<B class="emphasis">重點</B>']) {
    assert.equal(analyzeCoworkStyle(source).ok, true)
    assert.equal(analyzeCoworkStyle(source, { profile: 'metadata' }).ok, true)
  }
  assert.equal(analyzeCoworkStyle('**台積電 *成長* 放慢**').ok, true)
  assert.equal(analyzeCoworkStyle('__台積電 _成長_ 放慢__').ok, true)
  assert.equal(analyzeCoworkStyle('<!-- **內部粗體** -->正文').ok, true)
})

test('保留使用者喜歡的判斷、條件句與自然的第一人稱', () => {
  const source = '如果看到上市多數股票走強，我會增加部位。\n不過對投資來說，重點不在誰比較先進。\n缺口會讓價格有談的空間，但談成不等於賺到。\n知道這件事，看新聞的方式會不一樣。'
  assert.equal(analyzeCoworkStyle(source).ok, true)
  assert.equal(analyzeCoworkStyle(source).findings.length, 0)
  assert.equal(analyzeCoworkStyle('').metrics.phrases_per_1000_chars, 0)
})

test('內部備查與 HTML 註解不冒充公開文字，同一行公開文字仍需檢查', () => {
  const source = '公開內容。\n<!-- lint-ignore-start -->\n（內部）逐條數字備查——不口播\n<!-- lint-ignore-end -->\n<!-- 此外——內部 -->公開——轉弱。'
  const result = analyzeCoworkStyle(source)
  assert.equal(result.metrics.em_dash_groups, 1)
  assert.equal(result.metrics.phrase_occurrences, 0)
  assert.equal(result.findings[0].line, 5)
  assert.equal(analyzeCoworkStyle('<!-- 未封閉註解').ok, false)
  assert.equal(analyzeCoworkStyle('<!-- lint-ignore-start -->\n待查').ok, false)
})

test('框架開場依明文警告；一般句中用法只提示，保留內容判斷', () => {
  for (const phrase of ['醜話講在前面', '先講清楚', '講在前面', '一句話版本', '說實話']) {
    const result = analyzeCoworkStyle(`**${phrase}**，這週轉弱。`)
    assert.ok(result.findings.some(item => item.rule === 'framework-opener' && item.severity === 'review'), phrase)
  }
  assert.equal(analyzeCoworkStyle('市場跌了。坦白講，主角變了。').ok, true)
  assert.equal(analyzeCoworkStyle('我的看法：老實說，主角變了。').ok, true)
  assert.equal(analyzeCoworkStyle('「坦白講，訂單增加了。」這是公司說的。').ok, true)
  assert.equal(analyzeCoworkStyle('他把交貨條件先講清楚，客戶才會下單。').ok, true)
})

test('基礎詞法與 EP55 口播載體規則分開；描述可保留免責', () => {
  for (const phrase of ['各位好', '我手上']) {
    const result = analyzeCoworkStyle(`${phrase}，這週觀察訂單。`)
    assert.equal(result.ok, true)
    assert.equal(result.findings[0].rule, 'owner-rejected-phrase')
  }
  assert.equal(analyzeCoworkStyle('大家好，以上都是觀念分享、非投資建議，我不報明牌。').ok, true)
  assert.equal(analyzeCoworkStyle('用散戶視角，與大戶座談，一起發揮韭菜之力。').ok, true)
  const script = '大家好，今天聊訂單。'
  const title = '觀念分享，非投資建議。'
  assert.deepEqual(checkWritingStyle({ episodeNumber: 55, script, title }).errors, [])
  assert.deepEqual(checkWritingStyle({ episodeNumber: 55, script: script + title, title }).errors, [])
  assert.ok(checkWritingStyle({ episodeNumber: 55, script: script + title, title }).audits[0].findings.some(item => item.rule === 'spoken-disclaimer' && item.severity === 'review'))
  assert.deepEqual(checkWritingStyle({ episodeNumber: 54, script: script + title, title }).errors, [])
})

test('§13B 明文自保旁白只提示，會改變判斷的資訊狀態不會被誤殺', () => {
  for (const source of [
    '公開資料沒有答案，我今天先不判斷。',
    '這家公司我查不到，所以先不講。',
    '我只能按查得到的內容說，後面再看看。',
    '不是叫你買，我只是整理給你聽。',
    '怕被誤解，我先說這不是預測。',
  ]) {
    const result = analyzeCoworkStyle(source)
    assert.equal(result.ok, true, source)
    assert.ok(result.findings.some(item => item.rule === 'self-protective-narration' && item.severity === 'review'), source)
  }
  const necessary = '公司尚未公布第三季毛利率；我不因股價上漲就升級，十月營收是下一個查核點。'
  assert.equal(analyzeCoworkStyle(necessary).ok, true)
  assert.equal(analyzeCoworkStyle(necessary).findings.length, 0)
})

test('口吻密度印每萬中文字真數值，零次與高密度均只供review', () => {
  const result = analyzeCoworkStyle('我覺得其實基本上說真的老實說有趣開心嚇到漂亮齁真的。')
  assert.equal(result.metrics.voice_occurrences, 12) // 「說真的」也包含一次「真的」，沿用 Python 算法。
  assert.equal(result.metrics.voice_density_severity, 'review')
  assert.equal(result.metrics.voice_per_10000_han_chars, Number((120000 / result.metrics.han_characters).toFixed(1)))
  assert.equal(result.ok, true)
  assert.equal(analyzeCoworkStyle('訂單增加').metrics.voice_per_10000_han_chars, 0)
})

test('JS 口吻計數與 Python 原算法交叉核對，公開範圍先排除內部備查', () => {
  const program = 'import importlib.util,json,sys; s=importlib.util.spec_from_file_location("voice_verify",sys.argv[1]); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(json.dumps(m.metrics(sys.argv[2])))'
  for (const source of ['我覺得其實基本上說真的老實說有趣開心嚇到漂亮齁真的。', '訂單123 ABC。', '', '<!-- 我覺得 -->正文\n<!-- lint-ignore-start -->其實<!-- lint-ignore-end -->']) {
    const visible = publicStyleText(source).text
    const child = spawnSync('python3', ['-c', program, path.join(import.meta.dirname, 'voice-edit-verify.py'), visible], {
      encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    })
    assert.equal(child.status, 0, child.stderr)
    const python = JSON.parse(child.stdout)
    const js = analyzeCoworkStyle(source).metrics
    assert.equal(js.voice_occurrences, python.voice)
    assert.equal(js.han_characters, python.chars)
    assert.equal(js.voice_per_10000_han_chars, Number((python.voice / python.k).toFixed(1)))
  }
})

test('EP55 起正式寫稿檢查涵蓋稿與標題，不追溯凍結 EP54、不要求 MUST-SAY', () => {
  const bad = { script: '稿——內容', title: '標題——內容' }
  assert.deepEqual(checkWritingStyle({ episodeNumber: 54, ...bad }), { audits: [], errors: [] })
  const current = checkWritingStyle({ episodeNumber: 55, ...bad })
  assert.equal(current.errors.length, 0)
  assert.ok(current.audits.every(audit => audit.findings.some(item => item.rule === 'em-dash' && item.severity === 'review')))
  assert.equal(current.audits.length, 2)
  assert.deepEqual(checkWritingStyle({ episodeNumber: 56, script: '如果訂單改善，我會繼續觀察。' }).errors, [])
})

test('與既有 linter 共用雙破折號規則；單個 dash 不擅自升格、固定名單不用九家寫死', () => {
  assert.equal(analyzeCoworkStyle('報導標題—原文').ok, true)
  assert.equal(analyzeCoworkStyle('報導標題—原文').metrics.em_dash_groups, 1)
  assert.equal(analyzeCoworkStyle('CoWoS-L -- 參數').ok, true)
  for (const count of ['九', '十二', '16']) {
    const result = analyzeCoworkStyle(`這${count}家是我固定追蹤的名單。`)
    assert.ok(result.findings.some(item => item.rule === 'tracking-list-announcement'))
    assert.equal(result.ok, true)
  }
})

test('唯讀 CLI 實際輸出密度與錯誤 exit code，不改輸入檔', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cowork-style-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, '稿.md')
  const original = '**重點**——內容\n'
  fs.writeFileSync(file, original)
  const child = spawnSync(process.execPath, [path.join(import.meta.dirname, 'check-cowork-style.mjs'), file], { encoding: 'utf8' })
  assert.equal(child.status, 0)
  const output = JSON.parse(child.stdout)
  assert.equal(output.audits[0].metrics.bold_spans, 1)
  assert.equal(output.audits[0].findings[0].line, 1)
  assert.equal(fs.readFileSync(file, 'utf8'), original)
})

test('真 CLI 區分口播與描述免責，EP54 舊稿不追套', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cowork-disclaimer-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const script = path.join(root, 'ep55-draft.md')
  const title = path.join(root, 'title.md')
  fs.writeFileSync(script, '大家好，今天聊訂單。')
  fs.writeFileSync(title, '觀念分享，非投資建議。')
  const run = (...files) => spawnSync(process.execPath, [path.join(import.meta.dirname, 'check-cowork-style.mjs'), ...files], { encoding: 'utf8' })
  assert.equal(run(script, title).status, 0)
  fs.writeFileSync(script, '觀念分享，非投資建議。')
  assert.equal(run(script, title).status, 0)
  const old = path.join(root, 'ep54-draft.md')
  fs.writeFileSync(old, '觀念分享，非投資建議。')
  assert.equal(run(old, title).status, 0)
})

// 已凍結的 ep58：快照是 voiceText，根目錄之後補上 R069／R072。
function frozenEpisode(t, voiceText) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cowork-frozen-voice-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  const profile = path.join(root, 'voice-profile-奎叔.md')
  fs.writeFileSync(profile, voiceText)
  const researchBrief = path.join(root, 'ep58/cowork/brief.research.json')
  fs.mkdirSync(path.join(root, 'ep58/cowork/staged'), { recursive: true })
  fs.writeFileSync(researchBrief, JSON.stringify({ episode: 'ep58', phase: 'research', required_inputs: [{
    role: 'voice_profile', path: 'voice-profile-奎叔.md', sha256: sha(profile),
    bytes: fs.statSync(profile).size, producer_lane: 'none',
  }] }))
  const briefSha = sha(researchBrief)
  freezeBoundMethods({ podcastDir: root, episode: 'ep58', briefSha256: briefSha })
  fs.writeFileSync(path.join(root, 'ep58/cowork/source-freeze.json'), JSON.stringify({
    schema_version: 'podcast-source-freeze/v1', episode: 'ep58', brief_research_sha256: briefSha,
  }))
  fs.writeFileSync(profile, `${voiceText}3. 錢變貴（R069）\n4. 新錢（R072）\n`)
  return root
}

const CALQUE_SCRIPT = '新錢先留現金。\n錢變貴了。\n'
const calqueRules = findings => findings.filter(item => /calque/u.test(item.rule)).map(item => item.rule).sort()

test('錢變貴／新錢檢查跟當集 voice 快照走；現行根目錄 voice 兩條都開', () => {
  const current = fs.readFileSync(path.join(import.meta.dirname, '..', 'voice-profile-奎叔.md'), 'utf8')
  assert.deepEqual(calqueRulesFor(current), { moneyCost: true, newMoney: true })
  assert.deepEqual(calqueRulesFor(), { moneyCost: true, newMoney: true })
  assert.deepEqual(calqueRulesFor('# 舊版 voice\n'), { moneyCost: false, newMoney: false })
  assert.deepEqual(calqueRulesFor('§8.5 3. R069'), { moneyCost: true, newMoney: false })
  assert.equal(analyzeCoworkStyle(CALQUE_SCRIPT, { calques: calqueRulesFor('# 舊版 voice\n') }).ok, true)
  assert.deepEqual(calqueRules(analyzeCoworkStyle(CALQUE_SCRIPT).findings), ['money-cost-calque', 'new-money-calque'])
  const style = checkWritingStyle({ episodeNumber: 58, script: CALQUE_SCRIPT, calques: calqueRulesFor('# 舊版 voice\n') })
  assert.equal(style.errors.some(line => /calque/u.test(line)), false)
})

test('真 CLI：已凍結舊快照不回溯判紅，綁了 R069／R072 才提示，快照壞了 BLOCKED', t => {
  const run = (root) => {
    const file = path.join(root, 'ep58/cowork/staged/broadcast-script.md')
    fs.writeFileSync(file, CALQUE_SCRIPT)
    return spawnSync(process.execPath, [path.join(import.meta.dirname, 'check-cowork-style.mjs'), file], { encoding: 'utf8' })
  }
  const old = run(frozenEpisode(t, '# Voice\n'))
  assert.equal(old.status, 0, `${old.stdout}${old.stderr}`)
  const boundRoot = frozenEpisode(t, '# Voice\n3. 錢變貴（R069）\n4. 新錢（R072）\n')
  const bound = run(boundRoot)
  assert.equal(bound.status, 0)
  assert.deepEqual(calqueRules(JSON.parse(bound.stdout).audits[0].findings), ['money-cost-calque', 'new-money-calque'])
  const manifest = JSON.parse(fs.readFileSync(path.join(boundRoot, 'ep58/cowork/method-snapshots/manifest.json'), 'utf8'))
  fs.writeFileSync(path.join(boundRoot, manifest.inputs[0].snapshot_path), '# corrupted\n')
  const corrupt = run(boundRoot)
  assert.equal(corrupt.status, 2)
  assert.match(corrupt.stderr, /COWORK_STYLE_BLOCKED.*METHOD_SNAPSHOT_CORRUPT/u)
})

test('staged writing 檢查同樣讀當集 voice 快照；快照壞了判紅，不退回現行版', t => {
  const brief = {
    episode: 'ep58', episode_number: 58,
    output_contract: { staged_path: 'ep58/cowork/staged/broadcast-script.md', title_and_description_path: null },
  }
  // 其他結構檢查照常報錯；這裡只比對用語規則與快照錯誤。
  const styleErrors = root => {
    fs.mkdirSync(path.join(root, 'tools'), { recursive: true })
    fs.copyFileSync(path.join(import.meta.dirname, 'episode-types.json'), path.join(root, 'tools/episode-types.json'))
    fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({ schema_version: 1, active_episode: 'ep58', episodes: {
      ep57: { episode: 57, air_date: '2026-09-25', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep56', status: 'published', exception: null },
      ep58: { episode: 58, air_date: '2026-09-30', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep57', status: 'in_production', exception: null },
    } }))
    return checkStagedContent({ root, brief, phase: 'writing', script: CALQUE_SCRIPT })
      .errors.filter(line => /calque|style voice-profile/u.test(line))
  }
  assert.deepEqual(styleErrors(frozenEpisode(t, '# Voice\n')), [])
  const boundRoot = frozenEpisode(t, '# Voice\n3. 錢變貴（R069）\n4. 新錢（R072）\n')
  const bound = styleErrors(boundRoot)
  assert.deepEqual(bound, [])
  const manifest = JSON.parse(fs.readFileSync(path.join(boundRoot, 'ep58/cowork/method-snapshots/manifest.json'), 'utf8'))
  fs.writeFileSync(path.join(boundRoot, manifest.inputs[0].snapshot_path), '# corrupted\n')
  assert.match(styleErrors(boundRoot).join('\n'), /style voice-profile 方法快照：METHOD_SNAPSHOT_CORRUPT/u)
})
