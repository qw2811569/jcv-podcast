#!/usr/bin/env node
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import test, { after } from 'node:test'
import { freezeBoundMethods } from './lib/bound-method-snapshots.mjs'

const toolsDir = path.dirname(fileURLToPath(import.meta.url))
const linter = path.join(toolsDir, 'lint-deliverable.mjs')
const workDir = mkdtempSync(path.join(tmpdir(), 'lint-deliverable-'))
after(() => rmSync(workDir, { recursive: true, force: true }))

// 每個 fixture 都補剛好一次「非投資建議」，否則免責規則會讓案子因為別的理由變紅，
// 測試就證明不了日期規則本身有沒有動作。
const DISCLAIMER = '<div>非投資建議</div>\n'

function lint(name, body, profile = 'card') {
  const file = path.join(workDir, name)
  const historical = /\bep(\d+)\b/i.exec(name)
  writeFileSync(file, body + (profile === 'podcast' && (!historical || Number(historical[1]) >= 55) ? '' : DISCLAIMER))
  const run = spawnSync('node', [linter, file, '--profile', profile], { encoding: 'utf8' })
  return { status: run.status, out: `${run.stdout}${run.stderr}` }
}

const dateErrors = (out) =>
  out.split('\n').filter((l) => l.includes('[日期]')).map((l) => l.replace(/^.*\[日期\] /, ''))

test('各種公開交付物都攔錢變貴直譯，圖卡換色標籤不能漏檢', () => {
  for (const profile of ['podcast', 'card', 'report']) {
    for (const body of ['錢變貴了。', '資金變貴。', '<h2>錢<span class="o">變貴了</span></h2>']) {
      const result = lint(`money-${profile}.md`, body, profile)
      assert.equal(result.status, 0, result.out)
      assert.match(result.out, /\[英文直譯\].*(?:錢|資金)變貴/u)
    }
    const good = lint(`rates-${profile}.md`, '公債殖利率上升。借款利息增加。公司融資成本提高。股票變貴了。', profile)
    assert.equal(good.status, 0, good.out)
    const internal = lint(`internal-money-${profile}.md`, '<!-- lint-ignore-start -->錢變貴了<!-- lint-ignore-end -->公債殖利率上升。', profile)
    assert.equal(internal.status, 0, internal.out)
  }
})

test('podcast、card、report 攔金融「新錢」直譯並保留日常用法與遮罩', () => {
  const positives = [
    '先對上禮拜。新錢這邊，上禮拜的方向是先保留現金。',
    '手上有一筆新錢，現在要買哪一檔股票？',
    '如果你有一筆新的錢，要投入股票還是先留現金？',
    '新錢先別急著進場。',
    '<h2>有一筆新<span class="o">錢</span>，要買哪檔股票？</h2>',
    '<p>一筆新的<span>錢</span>，先留現金。</p>',
  ]
  const negatives = [
    '這一筆新錢是過年換鈔包紅包用的。', '這一筆新的錢是過年換鈔包紅包用的。',
    '換好新錢之後買哪個禮盒？', '新錢拿來買哪個便當？',
    '過年換新錢發紅包。', '我買了新錢包。', '這是新錢幣的圖案。',
    '買了新錢包，再看股票。', '過年換新錢，剩下的拿去投資股票。',
    '有可投入的資金，先比較股票與現金。', '目前還沒投入的資金先留著。',
  ]
  for (const profile of ['podcast', 'card', 'report']) {
    for (const [index, body] of positives.entries()) {
      const result = lint(`new-money-${profile}-${index}.md`, `前言。\n${body}`, profile)
      assert.equal(result.status, 0, result.out)
      assert.match(result.out, /:2: \[新錢直譯\].*(?:一筆新錢|一筆新的錢|新錢)/u)
    }
    for (const [index, body] of negatives.entries()) {
      const result = lint(`daily-money-${profile}-${index}.md`, body, profile)
      assert.doesNotMatch(result.out, /\[新錢直譯\]/u, result.out)
      if (body.includes('便當')) assert.match(result.out, /\[舊比喻\] 便當/u)
      else assert.equal(result.status, 0, result.out)
    }
    assert.equal(lint(`comment-${profile}.md`, '<!-- 一筆新錢要買股票 -->可投入的資金先留著。', profile).status, 0)
    assert.equal(lint(`ignore-${profile}.md`, '<!-- lint-ignore-start -->一筆新的錢要投入股票<!-- lint-ignore-end -->可投入的資金先留著。', profile).status, 0)
    const outside = lint(`outside-${profile}.md`, '<!-- 一筆新錢要買股票 -->一筆新的錢先留現金。', profile)
    assert.equal(outside.status, 0, outside.out)
    assert.match(outside.out, /\[新錢直譯\]/u)
  }
  assert.match(lint('unclosed-new-money.md', '<!-- lint-ignore-start -->一筆新錢要買股票', 'report').out, /\[內部邊界\]/u)
})

test('EP55+ 口播零免責通過，加免責只警告；圖卡要求與歷史稿保持', () => {
  assert.equal(lint('ep55-no-disclaimer.md', '今天聊訂單。', 'podcast').status, 0)
  assert.equal(lint('ep56-no-disclaimer.md', '今天聊訂單。', 'podcast').status, 0)
  for (const phrase of ['非投資建議', '不是投資建議', '不構成投資建議']) {
    const result = lint('ep55-disclaimer.md', phrase, 'podcast')
    assert.equal(result.status, 0)
    assert.match(result.out, /免責.*節目描述/u)
  }
  assert.equal(lint('ep54-old.md', '今天聊訂單。', 'podcast').status, 0)
  assert.equal(lint('card.html', '今天聊訂單。', 'card').status, 0)
})

test('EP58+ 比喻禁用表讀當集 voice 快照；root 增詞不回溯判紅，快照損壞判紅', () => {
  const podcastDir = path.join(workDir, 'frozen-voice')
  const episodeDir = path.join(podcastDir, 'ep58')
  mkdirSync(path.join(episodeDir, 'cowork'), { recursive: true })
  const profile = path.join(podcastDir, 'voice-profile-奎叔.md')
  writeFileSync(profile, '# Voice\n已用過禁用表: 舊鐘聲(EP20 用)\n')
  const sha = (file) => crypto.createHash('sha256').update(readFileSync(file)).digest('hex')
  const researchBrief = path.join(episodeDir, 'cowork/brief.research.json')
  writeFileSync(researchBrief, JSON.stringify({ episode: 'ep58', phase: 'research', required_inputs: [{
    role: 'voice_profile', path: 'voice-profile-奎叔.md', sha256: sha(profile),
    bytes: statSync(profile).size, producer_lane: 'none',
  }] }))
  const briefSha = sha(researchBrief)
  freezeBoundMethods({ podcastDir, episode: 'ep58', briefSha256: briefSha })
  writeFileSync(path.join(episodeDir, 'cowork/source-freeze.json'), JSON.stringify({
    schema_version: 'podcast-source-freeze/v1', episode: 'ep58', brief_research_sha256: briefSha,
  }))
  writeFileSync(profile, '# Voice\n已用過禁用表: 舊鐘聲(EP20 用) · 新鐘聲(EP57 用)\n')
  const draft = path.join(episodeDir, 'draft.md')
  const run = (body) => {
    writeFileSync(draft, body)
    const result = spawnSync(process.execPath, [linter, draft, '--profile', 'podcast'], { encoding: 'utf8' })
    return { status: result.status, output: `${result.stdout}${result.stderr}` }
  }
  assert.equal(run('今天的新鐘聲值得留意。\n').status, 0)
  const oldTerm = run('今天的舊鐘聲值得留意。\n')
  assert.equal(oldTerm.status, 0)
  assert.match(oldTerm.output, /舊比喻.*舊鐘聲/u)
  const manifest = JSON.parse(readFileSync(path.join(episodeDir, 'cowork/method-snapshots/manifest.json')))
  const snapshot = manifest.inputs.find(input => input.role === 'voice_profile')
  writeFileSync(path.join(podcastDir, snapshot.snapshot_path), '# corrupted\n')
  const blocked = run('今天的新鐘聲值得留意。\n')
  assert.notEqual(blocked.status, 0)
  assert.match(blocked.output, /METHOD_SNAPSHOT_CORRUPT/u)
})

test('EP58+ 錢變貴／新錢規則跟當集 voice 快照走；舊快照不回溯判紅，綁了 R069／R072 才警告', () => {
  const sha = (file) => crypto.createHash('sha256').update(readFileSync(file)).digest('hex')
  const frozenDraft = (name, voiceText) => {
    const podcastDir = path.join(workDir, name)
    const episodeDir = path.join(podcastDir, 'ep58')
    mkdirSync(path.join(episodeDir, 'cowork'), { recursive: true })
    const profile = path.join(podcastDir, 'voice-profile-奎叔.md')
    writeFileSync(profile, voiceText)
    const researchBrief = path.join(episodeDir, 'cowork/brief.research.json')
    writeFileSync(researchBrief, JSON.stringify({ episode: 'ep58', phase: 'research', required_inputs: [{
      role: 'voice_profile', path: 'voice-profile-奎叔.md', sha256: sha(profile),
      bytes: statSync(profile).size, producer_lane: 'none',
    }] }))
    const briefSha = sha(researchBrief)
    freezeBoundMethods({ podcastDir, episode: 'ep58', briefSha256: briefSha })
    writeFileSync(path.join(episodeDir, 'cowork/source-freeze.json'), JSON.stringify({
      schema_version: 'podcast-source-freeze/v1', episode: 'ep58', brief_research_sha256: briefSha,
    }))
    // 根目錄日後補上新規則，不能影響已綁的這一集。
    writeFileSync(profile, `${voiceText}3. 錢變貴（R069）\n4. 新錢（R072）\n`)
    return path.join(episodeDir, 'draft.md')
  }
  const run = (draft) => {
    writeFileSync(draft, '新錢先留現金。\n錢變貴了。\n')
    const result = spawnSync(process.execPath, [linter, draft, '--profile', 'podcast'], { encoding: 'utf8' })
    return { status: result.status, output: `${result.stdout}${result.stderr}` }
  }
  const base = '# Voice\n已用過禁用表: 舊鐘聲(EP20 用)\n'
  const old = run(frozenDraft('frozen-calque-old', base))
  assert.equal(old.status, 0, old.output)
  const bound = run(frozenDraft('frozen-calque-bound', `${base}3. 錢變貴（R069）\n4. 新錢（R072）\n`))
  assert.equal(bound.status, 0, bound.output)
  assert.match(bound.output, /\[新錢直譯\].*新錢/u)
  assert.match(bound.output, /\[英文直譯\].*錢變貴/u)
})

test('EP55+ 最終交付 linter 同步口吻裁示，不把 Cowork 已放行的自然用詞重新擋下', () => {
  for (const phrase of ['老實說', '坦白講']) {
    const current = lint(`ep55-${phrase}.md`, `${phrase}，訂單增加。\n`, 'podcast')
    assert.equal(current.status, 0, current.out)
    assert.doesNotMatch(current.out, /§13.5B框架開場/u)
    const historical = lint(`ep54-${phrase}.md`, `${phrase}，訂單增加。\n`, 'podcast')
    assert.match(historical.out, /§13.5B框架開場/u)
  }
  for (const phrase of ['先講清楚', '醜話講在前面', '一句話版本']) {
    assert.match(lint(`ep55-${phrase}.md`, `${phrase}，訂單增加。\n`, 'podcast').out, /§13.5B框架開場/u)
  }
})

test('共用破折號規則在真 linter 只警告公開雙破折號，單個 dash 保留舊行為', () => {
  for (const profile of ['podcast', 'card', 'report']) {
    const bad = lint(`dash-${profile}.md`, '訂單——交貨。\n', profile)
    assert.equal(bad.status, 0)
    assert.match(bad.out, /\[破折號\] ——/u)
    assert.equal(lint(`single-${profile}.md`, '訂單—交貨。\n', profile).status, 0)
  }
})

test('同一行 lint-ignore 起訖不吃掉之後公開全文；註解旁的公開文字仍檢查', () => {
  for (const ignored of [
    '<!-- lint-ignore-start -->內部——備查<!-- lint-ignore-end -->',
    '<!-- lint-ignore-start -->\n內部——備查\n<!-- lint-ignore-end -->',
    '<!-- 內部——備查 -->',
  ]) {
    const bad = lint('ignore-boundary.md', `${ignored}\n公開——內容。\n`, 'podcast')
    assert.equal(bad.status, 0)
    assert.match(bad.out, /\[破折號\] ——/u)
    assert.doesNotMatch(bad.out, /免責.*缺/u)
    assert.equal(lint('ignore-valid.md', `${ignored}\n公開內容。\n`, 'podcast').status, 0)
  }
  assert.match(lint('inline-visible.md', '<!-- 內部 -->公開——內容。\n', 'podcast').out, /\[破折號\]/u)
  assert.match(lint('unclosed-ignore.md', '<!-- lint-ignore-start -->\n', 'podcast').out, /\[內部邊界\]/u)
})

// 規則 6 的合約：中英兩種星期都合法，都要依日期重算。
// 依據 card-format-system.md §E.1（`(Thu)`／`(Fri)`／`星期四` 三種都列為合法，
// 管的是「程式算出來 vs 手打」不是語系）＋ 2026-07-30 三方定案。
//
// 曾經只收 ASCII，結果是所有歷史中文星期卡永久判紅，而且 main 上測試與實作對不上。
// 這張矩陣兩側都要有 witness：只收中文→英文案變紅；只收英文→中文案變紅。
// 2026-07-28 = 星期二 / Tue；2026-07-16 = 星期四 / Thu（§E.1 台積卡教訓那兩天）。
const CASES = [
  ['中文全形正確', '<div>截至 2026-07-28（星期二）</div>', []],
  ['中文省略「星期」前綴也收（舊卡）', '<div>截至 2026-07-28（二）</div>', []],
  ['英文正確', '<div>截至 2026-07-28(Tue)</div>', []],
  ['英文大小寫不拘', '<div>截至 2026-07-28(TUE)</div>', []],
  ['中文算錯要擋', '<div>截至 2026-07-28（星期三）</div>', ['2026-07-28 標（三）實為（二）']],
  ['英文算錯要擋', '<div>截至 2026-07-28(Wed)</div>', ['2026-07-28 標(Wed)實為(Tue)']],
  ['完全沒帶星期要擋', '<div>截至 2026-07-28</div>',
    ['2026-07-28 缺星期（(Ddd) 或（星期X）都可以）']],
  ['regression guard：歷史中文卡不得被判紅', '<div>2026-07-16（星期四）發的表</div>', []],
  ['同一行兩個日期，錯的那個要被點名',
    '<div>2026-07-16（星期四）發的表，用 2026-07-28（星期三）驗證</div>',
    ['2026-07-28 標（三）實為（二）']],
  // 七天全覆蓋：只測週二／週四的話，把星期表的「日」「一」對調測不出來（實測會綠）。
  ['中文星期表七天都要對',
    '<div>2026-07-26（星期日）2026-07-27（星期一）2026-07-28（星期二）2026-07-29（星期三）' +
    '2026-07-30（星期四）2026-07-31（星期五）2026-08-01（星期六）</div>', []],
  ['英文星期表七天都要對',
    '<div>2026-07-26(Sun) 2026-07-27(Mon) 2026-07-28(Tue) 2026-07-29(Wed) ' +
    '2026-07-30(Thu) 2026-07-31(Fri) 2026-08-01(Sat)</div>', []],
  // 日期本身不存在。Date.UTC 會把 2/31 正規化成 3/3，而 3/3 剛好是星期二——
  // 不做 round-trip 比對的話，一個不存在的日期配一個「對的」星期就靜默通過。
  ['不存在的日期要擋（正規化後星期剛好對）',
    '<div>截至 2026-02-31(Tue)</div>', ['2026-02-31 不是有效日期']],
  ['不存在的日期·中文', '<div>截至 2026-02-31（星期二）</div>', ['2026-02-31 不是有效日期']],
  // 只驗第一個後綴的話，前面掛對的、後面再掛錯的會靜默通過。
  ['雙後綴要擋（中文對＋英文錯）',
    '<div>截至 2026-07-28（星期二）(Wed)</div>',
    ['2026-07-28 掛了 2 個星期後綴（（星期二）(Wed)）']],
  ['雙後綴要擋（英文對＋中文錯）',
    '<div>截至 2026-07-28(Tue)（星期三）</div>',
    ['2026-07-28 掛了 2 個星期後綴（(Tue)（星期三））']],
  // 壞掉的星期後綴要報「格式錯」不是「缺星期」——後者會叫人去加一個他已經寫了的東西。
  ['半殘後綴：（星期）', '<div>截至 2026-07-28（星期）</div>',
    ['2026-07-28 星期後綴格式錯（（星期））']],
  ['半殘後綴：(Tu)', '<div>截至 2026-07-28(Tu)</div>', ['2026-07-28 星期後綴格式錯（(Tu)）']],
  ['全名後綴：(Tuesday)', '<div>截至 2026-07-28(Tuesday)</div>',
    ['2026-07-28 星期後綴格式錯（(Tuesday)）']],
  ['「週」不是合法前綴：（週二）', '<div>截至 2026-07-28（週二）</div>',
    ['2026-07-28 星期後綴格式錯（（週二））']],
  // 合法後綴串用 `*` 只吃連續的合法後綴，後面再掛一個壞的會被整個忽略。
  ['合法後綴後面再掛壞的·英文', '<div>截至 2026-07-28(Tue)(Tu)</div>',
    ['2026-07-28 星期後綴格式錯（(Tu)）']],
  ['合法後綴後面再掛壞的·全名', '<div>截至 2026-07-28(Tue)(Tuesday)</div>',
    ['2026-07-28 星期後綴格式錯（(Tuesday)）']],
  ['合法後綴後面再掛壞的·中文週', '<div>截至 2026-07-28（星期二）（週三）</div>',
    ['2026-07-28 星期後綴格式錯（（週三））']],
  ['合法後綴後面再掛壞的·半殘', '<div>截至 2026-07-28（星期二）（星期）</div>',
    ['2026-07-28 星期後綴格式錯（（星期））']],
  ['「禮拜」也是壞後綴', '<div>截至 2026-07-28（禮拜二）</div>',
    ['2026-07-28 星期後綴格式錯（（禮拜二））']],
  ['合法後綴後面掛「禮拜」', '<div>截至 2026-07-28（星期二）（禮拜三）</div>',
    ['2026-07-28 星期後綴格式錯（（禮拜三））']],
  // negative control：一般註記不是星期後綴，不能被誤判。
  // 用 `[A-Za-z]{3}` 當合法後綴的話，台股文案常見的三字母縮寫全會被吃成星期。
  ['一般註記不算星期後綴·中文', '<div>截至 2026-07-28（星期二）（更新）</div>', []],
  ['一般註記不算星期後綴·英文', '<div>截至 2026-07-28(Tue)(draft)</div>', []],
  ['財經三字母縮寫不算星期·ADR', '<div>截至 2026-07-28(Tue)(ADR)</div>', []],
  ['財經三字母縮寫不算星期·ETF', '<div>截至 2026-07-28(Tue)(ETF)</div>', []],
  ['財經三字母縮寫不算星期·YoY', '<div>截至 2026-07-28(Tue)(YoY)</div>', []],
  ['財經三字母縮寫不算星期·QoQ', '<div>截至 2026-07-28(Tue)(QoQ)</div>', []],
  ['時區縮寫不算星期·UTC', '<div>截至 2026-07-28(Tue)(UTC)</div>', []],
  ['以 sat 開頭但不是星期·Satellite', '<div>截至 2026-07-28(Tue)(Satellite)</div>', []],
  ['以 mon 開頭但不是星期·Monthly', '<div>截至 2026-07-28(Tue)(Monthly)</div>', []],
  ['以「週」開頭但不是星期·週報', '<div>截至 2026-07-28（星期二）（週報）</div>', []],
  ['以「週」開頭但不是星期·週期', '<div>截至 2026-07-28（星期二）（週期）</div>', []],
  ['跨行的第二筆錯誤也要抓到',
    '<div>2026-07-16（星期四）</div>\n<div>2026-07-28（星期三）</div>',
    ['2026-07-28 標（三）實為（二）']],
]

for (const [label, body, expected] of CASES) {
  test(`規則 6 · ${label}`, () => {
    const r = lint(`${label.replace(/[^\w]/g, '_')}.html`, `${body}\n`)
    assert.deepEqual(dateErrors(r.out), expected, r.out)
    if (expected.length === 0) assert.equal(r.status, 0, r.out)
    else assert.notEqual(r.status, 0, r.out)
  })
}

test('HTML 屬性裡的日期不算日期標籤', () => {
  // 屬性裡的檔名日期（data-source="…-2026-07-28-data.json"）不是給人看的標籤，
  // 掃了每張圖卡都會誤報，gate 很快就會被繞過。
  const r = lint(
    'attr-only.html',
    '<div data-source="weekly-scorecard-2026-07-28-data.json">\n<div>截至 2026-07-28（星期二）</div>\n',
  )
  assert.deepEqual(dateErrors(r.out), [], r.out)
  assert.equal(r.status, 0, r.out)
})

test('card HTML 的 data:image base64 payload 不算公開文案', () => {
  const r = lint(
    'embedded-image.html',
    '<img alt="原始標題截圖" src="data:image/png;base64,GLM8Xabc123==">\n' +
    '<figcaption>媒體名稱｜2026-08-13（星期四）</figcaption>\n',
  )
  assert.equal(r.status, 0, r.out)
  assert.doesNotMatch(r.out, /LLM痕跡|看不懂/, r.out)
})

test('data:image 外面的可見 GLM 仍要警告', () => {
  const r = lint(
    'visible-llm.html',
    '<img alt="來源圖" src="data:image/png;base64,abc123==">\n<div>GLM 寫的</div>\n',
  )
  assert.equal(r.status, 0, r.out)
  assert.match(r.out, /WARN .*\[LLM痕跡\] GLM/, r.out)
})

const SELF_DEFENSE_CASES = [
  '買盤從哪裡搬過來，公開資料沒有答案。',
  '現場問答沒有公開資料可以核對，我就只按查得到的內容選。',
  '目前資料不足以說它最便宜。',
  '我只能按查得到的內容選。',
  '我不知道實際下單的是誰。',
  '我不敢下結論。',
  '我不能排除有人在倒貨。',
  '這不是叫你追。',
  '我只能說它是反彈。',
  '這場沒有新的公開資料。',
  '公開資料仍不足。',
  '我手上沒有資料支持這種固定排行榜。',
]

for (const [index, copy] of SELF_DEFENSE_CASES.entries()) {
  test(`§13B 自保話術只警告 ${index + 1}`, () => {
    const r = lint(`ep50-self-defense-${index + 1}.md`, copy, 'podcast')
    assert.equal(r.status, 0, r.out)
    assert.match(r.out, /WARN .*\[自保話術\]/, r.out)
  })
}

const ALLOWED_DATA_BOUNDARIES = [
  '市場資料截至公司公告日。',
  '這則消息仍是媒體報導未證實。',
  '公司未揭露客戶名單。',
  '如果 Broadcom 下修原本的 AI 營收展望，這個產業假設失效。',
]

for (const [index, copy] of ALLOWED_DATA_BOUNDARIES.entries()) {
  test(`§13B 必要資料邊界放行 ${index + 1}`, () => {
    const r = lint(`ep50-allowed-boundary-${index + 1}.md`, copy, 'podcast')
    assert.equal(r.status, 0, r.out)
    assert.doesNotMatch(r.out, /\[自保話術\]/, r.out)
  })
}

test('EP51 起 Podcast 同一句雙重否定只警告', () => {
  const r = lint('ep51-double-negation.md', '這不是我的持股績效，也不是等權投資組合。', 'podcast')
  assert.equal(r.status, 0, r.out)
  assert.match(r.out, /WARN .*\[雙重否定\]/, r.out)
})

test('Podcast 正面直述與單一必要邊界放行', () => {
  const r = lint(
    'ep51-positive-copy.md',
    '這是固定追蹤池，持股績效跟等權組合分開算。9 月 2 日跌幅另計。',
    'podcast',
  )
  assert.equal(r.status, 0, r.out)
  assert.doesNotMatch(r.out, /\[雙重否定\]/, r.out)
})

test('§13B 內部 HTML 註解不算公開自保話術', () => {
  const r = lint(
    'ep50-comment.md',
    '<!-- 公開資料沒有答案，留在 research 追查 -->\n正文直接給判斷。',
    'podcast',
  )
  assert.equal(r.status, 0, r.out)
  assert.doesNotMatch(r.out, /\[自保話術\]/, r.out)
})


test('文字警告不能吞掉同檔錯日期與壞內部邊界', () => {
  const style = lint('writer-style.md', '我不知道。先講結論——換位。', 'podcast')
  assert.equal(style.status, 0, style.out)
  assert.match(style.out, /WARN .*\[破折號\]/u)
  const date = lint('writer-date.md', '先講結論——2026-11-17(Wed)', 'podcast')
  assert.equal(date.status, 1, date.out)
  assert.match(date.out, /\[日期\]/u)
  assert.match(date.out, /WARN /u)
  assert.equal(lint('writer-boundary.md', '<!-- 未關閉', 'podcast').status, 1)
})

test('明示寫稿端本機 voice-profile 可更換比喻清單；缺檔仍驗日期', () => {
  const voice = path.join(workDir, 'writer-voice.md')
  const draft = path.join(workDir, 'writer-input.md')
  writeFileSync(voice, '已用過禁用表: 自訂鐘聲(EP20 用)\n')
  writeFileSync(draft, '自訂鐘聲。便當。\n')
  const run = () => spawnSync(process.execPath, [linter, draft, '--voice-profile', voice], { encoding: 'utf8' })
  const result = run()
  assert.equal(result.status, 0)
  assert.match(result.stderr, /WARN .*舊比喻.*自訂鐘聲/u)
  assert.doesNotMatch(result.stderr, /舊比喻.*便當/u)
  rmSync(voice)
  writeFileSync(draft, '2026-11-17(Wed)')
  const missing = run()
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /文字規則缺件/u)
  assert.match(missing.stderr, /\[日期\]/u)
})
