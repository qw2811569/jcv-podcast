import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

import {
  forwardPriceClaims,
  htmlVisibleText,
  inspectForwardSubject,
  inspectForwardValuation,
} from './lib/forward-valuation-contract.mjs'

const fixtureDir = path.join(import.meta.dirname, 'fixtures', 'forward-valuation')
const readFixture = (name) => JSON.parse(fs.readFileSync(path.join(fixtureDir, name), 'utf8'))
const alchip = () => structuredClone(readFixture('alchip-fy2027-named-source.json').subject)
const wistron = () => structuredClone(readFixture('wistron-course-own-model.json'))

const valuationWith = (subjects) => ({
  applies: true,
  not_applicable_reason: null,
  as_of: '2026-10-02（星期五）',
  method_by_subject: subjects,
  financial_quality_check: '營收、毛利率與營益率與去年同期比較。',
  post_snapshot_evidence: '下一次月營收公布前不倒灌。',
})
const fairDraft = '世芯用 2027 共識每股盈餘 186.69 元乘 25 倍，情境價約 4,667 元。'

test('多 EPS 情境逐列重算與公開數字驗證；來源及年度不完整仍拒絕', () => {
  const core = readFixture('alchip-fy2027-core-scenarios.json').subject
  assert.deepEqual(inspectForwardSubject(core), [])
  assert.deepEqual(inspectForwardValuation({ valuation: valuationWith([core]), texts: ['世芯 FY2027 EPS 151.30、186.69、225.82 元，情境價約2,868、3,931、4,755元。'] }), [])
  const cases = [
    [(s) => { delete s.scenarios[0].forward.source }, /source|欄位必須精確/u],
    [(s) => { s.scenarios[0].forward.period = 'FY2028' }, /不能在情境內換估值年度/u],
    [(s) => { s.scenarios[0].forward.source_date = '2026-10-05(Mon)' }, /晚於價格日/u],
    [(s) => { s.scenarios[0].forward.extra_growth_on_source = true }, /不在共識上再疊一次/u],
    [(s) => { s.scenarios[0].price = 3100 }, /不等於 情境 forward/u],
    [(s) => { delete s.scenarios[0].forward; s.scenarios[0].per_share = 151.3 }, /欄位必須精確/u],
  ]
  for (const [mutate, expected] of cases) {
    const copy = structuredClone(core)
    mutate(copy)
    assert.match(inspectForwardSubject(copy).join('｜'), expected)
  }
})

test('自建情境不能只改 EPS，仍須由該情境的獲利鏈重算', () => {
  const core = readFixture('alchip-fy2027-core-scenarios.json').subject
  core.scenarios[0].forward = { ...structuredClone(wistron().priced_attempt.forward), period: 'FY2027', per_share: 15 }
  core.scenarios[0].price = 15 * core.scenarios[0].multiple
  assert.match(inspectForwardSubject(core).join('｜'), /與 build 重算/u)
})

test('世芯完整底稿：前瞻具名預估＋近一年本身倍數＋同期間同業＋折價理由，全數接得起來', () => {
  assert.deepEqual(inspectForwardSubject(alchip()), [])
  assert.deepEqual(inspectForwardValuation({ valuation: valuationWith([alchip()]), texts: [fairDraft] }), [])
})

test('反駁「三個文字欄位」：只寫前瞻／同業／歷史關鍵字的一句話，談了價格就擋', () => {
  const keywordOnly = valuationWith('前瞻：用 2027 共識 EPS。同業：已比較創意、聯發科。歷史：看過近一年本益比。')
  const errors = inspectForwardValuation({ valuation: keywordOnly, texts: [fairDraft], label: 'draft.md' })
  assert.equal(errors.length, 1)
  assert.match(errors[0], /method_by_subject 必須是逐檔結構化底稿陣列/u)
})

test('mutation：每一條規則都有一個會讓它變紅的改法', () => {
  const cases = [
    ['TTM 倍數乘前瞻 EPS', (s) => { s.scenarios[1].multiple_basis = 'ttm' }, /TTM 倍數不可直接乘前瞻/u],
    ['情境價不是同一把尺乘出來（取交集或平均）', (s) => { s.scenarios[1].price = 4200 }, /不等於 forward\.per_share×multiple/u],
    ['同業只有 TTM', (s) => { for (const peer of s.peers) peer.period = 'TTM' }, /沒有任何一家與 forward\.period=FY2027 同期間/u],
    ['前瞻期間其實是近四季', (s) => { s.forward.period = '近四季' }, /是已發生期間/u],
    ['在共識上再疊自己的成長', (s) => { s.forward.extra_growth_on_source = true }, /不在共識上再疊一次/u],
    ['折價寫成溢價', (s) => { s.premium_discount.direction = 'premium' }, /方向要照實寫/u],
    ['照搬同業最高倍數卻說持平', (s) => { s.scenarios[1].multiple = 71.03; s.scenarios[1].price = 13260.59; s.premium_discount.direction = 'inline' }, /是 premium/u],
    ['折溢價理由沒點名跟誰比', (s) => { s.premium_discount.reason = '成長較低、客戶集中，所以倍數應該打折一些。' }, /要點名至少一家同期間同業/u],
    ['沒校準卻給機率', (s) => { s.probability = { base: 0.6 } }, /機率如實寫未知|calibration_ref/u],
    ['區間不到一年', (s) => { s.own_history.start = '2026-04-01(Wed)' }, /不到近一年/u],
    ['同業資料比價格日晚', (s) => { s.peers[0].as_of = '2026-10-05(Mon)' }, /價格日前 31 天內/u],
    ['具名預估日期晚於價格日', (s) => { s.forward.source_date = '2026-10-05(Mon)' }, /晚於價格日/u],
    ['星期寫錯', (s) => { s.price.date = '2026-10-02(Thu)' }, /星期不符/u],
    ['情境多帶一個混合欄位', (s) => { s.scenarios[0].ruler_mix = 'PE∩PB' }, /欄位必須精確等於/u],
  ]
  for (const [name, mutate, expected] of cases) {
    const subject = alchip()
    mutate(subject)
    const errors = inspectForwardSubject(subject)
    assert.ok(errors.some((error) => expected.test(error)), `${name} 應該變紅，實際：${errors.join('｜') || '無錯誤'}`)
  }
})

test('課程緯創例：自建 EPS 由營收與各段比率重算得 17.94；唯一擋下的是同業只有 TTM', () => {
  const { priced_attempt: attempt } = wistron()
  const errors = inspectForwardSubject(attempt)
  assert.equal(errors.some((error) => /build|重算/u.test(error)), false, errors.join('｜'))
  assert.ok(errors.some((error) => /沒有任何一家與 forward\.period=2026H2–2027H1 同期間/u.test(error)), errors.join('｜'))
  assert.ok(errors.some((error) => /own_history 必須是 object/u.test(error)), '本機沒有已驗近一年區間時應留缺口，不能補造')

  const annualized = wistron().priced_attempt
  annualized.forward.per_share = 17.36 // 第三季 4.34×4：課程明講不能這樣做
  assert.ok(inspectForwardSubject(annualized).some((error) => /與 build 重算的 17\.94/u.test(error)))

  const yoyShortcut = wistron().priced_attempt
  yoyShortcut.forward.build.segments[2].gross_margin = 0.07 // 只改營收放量那一段的毛利率，EPS 卻沒跟著變
  assert.ok(inspectForwardSubject(yoyShortcut).some((error) => /對不上/u.test(error)))
})

test('緯創降級成 sensitivity_only 可以過；但說了情境價就不行', () => {
  const { sensitivity_only: subject } = wistron()
  assert.deepEqual(inspectForwardSubject(subject), [])
  const conditional = '以 183 元、12 到 15 倍看，市場要求未來四季每股賺 12.2 到 15.25 元。'
  assert.deepEqual(inspectForwardValuation({ valuation: valuationWith([subject]), texts: [conditional] }), [])
  const priced = inspectForwardValuation({ valuation: valuationWith([subject]), texts: ['緯創 15 倍的情境價約 269 元。'] })
  assert.ok(priced.some((error) => /緯創（3231） 的價格，但它的底稿是 status=sensitivity_only/u.test(error)), priced.join('｜'))
  // 沒點名也沒數字的價格說法綁不到股票，沿用「至少一檔 priced」
  const vague = inspectForwardValuation({ valuation: valuationWith([subject]), texts: ['合理價要等未來獲利更清楚再說。'] })
  assert.ok(vague.some((error) => /沒有任何一檔是 status=priced/u.test(error)), vague.join('｜'))

  const wrongMath = wistron().sensitivity_only
  wrongMath.sensitivity[0].required_per_share = 14.35
  assert.ok(inspectForwardSubject(wrongMath).some((error) => /price\.close÷multiple/u.test(error)))
})

test('非估值內容與否定句不觸發；估值命題缺 applies 會被點出', () => {
  assert.equal(forwardPriceClaims(['外資連三天賣超，族群榜前五名都是記憶體。']).any, false)
  assert.equal(forwardPriceClaims(['這是現價反推要求，不是合理價。']).any, false)
  assert.equal(forwardPriceClaims(['股價漲了 2 倍，約 300 元。']).any, false)
  assert.deepEqual(inspectForwardValuation({ valuation: { applies: false, method_by_subject: null }, texts: ['本週族群榜：記憶體領先。'] }), [])
  const missing = inspectForwardValuation({ valuation: { applies: false, method_by_subject: null }, texts: ['目標價上看 500 元'] })
  assert.match(missing[0], /applies 必須是 true/u)
  assert.equal(forwardPriceClaims(['預估 EPS 186.69 元']).any, true)
  assert.equal(forwardPriceClaims([htmlVisibleText('<p>本益比 25 倍 <b>≈</b> 4,667 元</p>')]).fairPrice, true)
})

// 第二輪（Codex 實測兩個 P1）：價格主張要綁到「這一句講的那一檔」與「那一檔算得出來的數字」。
const claimErrorsFor = (texts) => inspectForwardValuation({ valuation: valuationWith([alchip()]), texts, label: 'draft.md' })

test('價格主張綁股票：世芯的完整底稿不能替創意或沒登記的股票放行', () => {
  const peer = claimErrorsFor(['創意合理價9000元。'])
  assert.equal(peer.length, 1, peer.join('｜'))
  assert.match(peer[0], /創意（3443） 的價格，但它只在 peers 裡當比較對象/u)

  const unknown = claimErrorsFor(['台積電合理價 1,500 元。'])
  assert.equal(unknown.length, 1, unknown.join('｜'))
  assert.match(unknown[0], /沒點名底稿裡的股票（priced：世芯-KY）/u)

  // 前文點了世芯、後一句換成沒登記的股票：綁到世芯，數字對不上一樣紅（名單外的股票靠數字比對抓）
  assert.match(claimErrorsFor(['世芯-KY 的底稿很完整。台積電目標價 1,500 元。']).join('｜'), /寫 世芯-KY（3661） 1,500 元/u)
  // 同一句先講世芯再講創意：價格跟著子句裡點名的創意走，不被前面的世芯蓋過
  assert.match(claimErrorsFor(['世芯-KY 便宜，創意合理價 4,667 元。']).join('｜'), /創意（3443） 的價格/u)
})

test('價格主張綁數字：世芯底稿正確，不代表稿面寫的數字正確', () => {
  const cases = [
    ['世芯-KY合理價9000元。', /寫 世芯-KY（3661） 9000 元，但底稿 scenarios 的情境價只有 3,733\.8／4,667\.25 元/u],
    ['世芯情境價約 5,000 元。', /寫 世芯-KY（3661） 5,000 元/u], // 捨入到千位差 7%，超過 1% 不算顯示捨入
    ['世芯目標價上看 0.9 萬元。', /0\.9萬 元/u],
    ['世芯合理價九千元。', /中文數字（九千）/u],
    ['世芯 20 到 30 倍，情境價 3,734 到 5,600 元。', /寫 世芯-KY（3661） 5,600 元/u],
    ['世芯情境價 9,000 到 4,667 元。', /寫 世芯-KY（3661） 9,000 元/u], // 一個「元」管兩個數字，前一個也要驗
    ['世芯情境價分別是 3,734、9,000、4,667 元。', /寫 世芯-KY（3661） 9,000 元/u], // 錯的那個夾在中間
    ['世芯上檔空間約 50%。', /50%，但底稿情境價相對現價 3,810 元只有 2\.0%／22\.5%/u],
  ]
  for (const [text, expected] of cases) {
    const errors = claimErrorsFor([text])
    assert.ok(errors.some((error) => expected.test(error)), `${text} 應該變紅，實際：${errors.join('｜') || '無錯誤'}`)
  }
})

test('價格主張綁數字：顯示捨入、區間、上檔空間、前文點名、卡面換行都對得到底稿', () => {
  const ok = [
    '世芯-KY 用 2027 共識每股盈餘 186.69 元乘 25 倍，情境價約 4,667 元。',
    '世芯情境價約 4,700 元。',
    '世芯 20 到 25 倍，情境價 3,734 到 4,667 元。',
    '世芯上檔空間約 22.5%。',
    '跟同期間的創意、聯發科比，世芯-KY 取 25 倍，情境價約 4,667 元。',
    '世芯從現價 3,810 元到情境價 4,667 元。',
    htmlVisibleText('<h1>世芯 2027 共識 EPS 186.69 元</h1>\n  <p>乘 25 倍，情境價約 <b>4,667</b> 元</p>'),
  ]
  for (const text of ok) assert.deepEqual(claimErrorsFor([text]), [], text)
})

test('舊價格回顧：回顧字眼＋早於 as_of 的明確日期＋同句沒講現在，才不當新主張；非估值照舊不擋', () => {
  assert.deepEqual(claimErrorsFor(['開獎回顧：2026-07-15 當時外資給世芯的目標價是 9,000 元，結果沒有到。']), [])
  assert.deepEqual(claimErrorsFor(['回顧 7/15，外資當時喊創意目標價 2 萬元。']), [])
  const cases = [
    ['當時外資給世芯的目標價是 9,000 元。', '沒有日期'],
    ['2026-07-15 當時外資給世芯 9,000 元目標價，現在還是 9,000 元。', '同句講現在'],
    ['回顧 2026-10-15 外資給世芯的目標價 9,000 元。', '日期晚於 as_of'],
    ['2026-07-15 外資給世芯的目標價是 9,000 元。', '沒有回顧字眼'],
  ]
  for (const [text, why] of cases) {
    const errors = claimErrorsFor([text])
    assert.ok(errors.some((error) => /9,000 元，但底稿/u.test(error)), `${why}：${text} → ${errors.join('｜') || '無錯誤'}`)
  }
  assert.deepEqual(claimErrorsFor(['外資連三天賣超世芯，族群榜前五名都是 ASIC。']), [])
  // 卡面兩個段落沒有句號：上一段的回顧不能替下一段的新價格豁免（區塊標籤換行就是為了這個）
  const twoBlocks = htmlVisibleText('<p>開獎回顧：2026-07-15 當時外資給世芯的目標價是 9,000 元</p><p>世芯合理價 9,000 元</p>')
  assert.ok(claimErrorsFor([twoBlocks]).some((error) => /「世芯合理價 9,000 元」 寫 世芯-KY（3661） 9,000 元/u.test(error)), twoBlocks)
})

test('抽取漏洞：沒寫「元」、數字落在後一個子句、同子句點好幾檔、中文數字、「給 N 倍就是 M 元」', () => {
  const red = [
    ['世芯目標價 9000。', /寫 世芯-KY（3661） 9000 元/u],
    ['世芯目標價上看 9 千。', /9千 元/u],
    ['世芯合理價比創意低，約 9,000 元。', /「世芯合理價比創意低，約 9,000 元」 寫 世芯-KY（3661） 9,000 元/u],
    ['合理價：世芯 4,667 元、創意 9,000 元。', /創意（3443） 的價格，但它只在 peers 裡/u],
    ['世芯合理價 4,667 元，創意 9,000 元。', /創意（3443） 的價格，但它只在 peers 裡/u],
    ['世芯合理價大概是四千六到四千七。', /中文數字（四千六、四千七）/u],
    ['世芯 2027 年 EPS 186.69 元、給 48 倍就是 9,000 元。', /寫 世芯-KY（3661） 9,000 元/u],
  ]
  for (const [text, expected] of red) {
    const errors = claimErrorsFor([text])
    assert.ok(errors.some((error) => expected.test(error)), `${text} 應該變紅，實際：${errors.join('｜') || '無錯誤'}`)
  }
  const green = [
    '世芯目標價 4,667。',
    '世芯合理價用 2027 年 EPS 算。',
    '世芯情境價看 25 倍。',
    '世芯情境價 4,667 元，創意現價 7,900 元。',
    '世芯情境價 4,667 元，營收 1,119.85 億元。',
    '世芯情境價 4,667 元，3,734 元是 20 倍。',
    '世芯 2027 年 EPS 186.69 元、給 25 倍就是 4,667 元。',
    '合理價要看幾百億營收怎麼長。',
  ]
  for (const text of green) assert.deepEqual(claimErrorsFor([text]), [], text)
  assert.equal(forwardPriceClaims(['股價漲了 2 倍，約 300 元。']).any, false)
})

const makeFakeSubject = () => ({
  ticker: '9999',
  name: '假股甲',
  status: 'priced',
  ruler: 'PE',
  price: { close: 100, date: '2026-10-02(Fri)' },
  forward: {
    period: 'FY2027',
    per_share: 10,
    basis: 'named_source',
    source: 'https://example.invalid/fake-report',
    source_date: '2026-09-21(Mon)',
    extra_growth_on_source: false,
  },
  own_history: {
    basis: 'TTM',
    start: '2025-10-02(Thu)',
    end: '2026-10-02(Fri)',
    low: 10,
    median: 15,
    high: 20,
    source: '合成測試資料（非真實股票）',
  },
  peers: [
    { ticker: '9998', name: '假股乙', multiple: 18, period: 'FY2027', as_of: '2026-10-02(Fri)', source: '合成測試資料（假同業）' },
    { ticker: '9997', name: '假股丙', multiple: 22, period: 'FY2027', as_of: '2026-10-02(Fri)', source: '合成測試資料（假同業）' },
  ],
  premium_discount: {
    direction: 'discount',
    reason: '合成測試案例中假股甲預期成長低於假股乙與假股丙，因此採折價倍數假設。',
  },
  scenarios: [
    { label: '假設 EPS×12 倍', multiple: 12, multiple_basis: 'same_period_forward', multiple_source: '合成測試假設', price: 120 },
    { label: '假設 EPS×15 倍', multiple: 15, multiple_basis: 'same_period_forward', multiple_source: '合成測試假設', price: 150 },
  ],
  probability: null,
})

test('無年份回顧日期採同年前推與明年 60 天上限：跨年不誤擋也不漏放，有年份與閏日行為正確', () => {
  const claimErrorsAt = (asOf, texts) => inspectForwardValuation({
    valuation: { ...valuationWith([makeFakeSubject()]), as_of: asOf },
    texts,
    label: 'draft.md',
  })

  // fix1.md 表格逐列覆蓋（參考日、句子日期、是否算回顧）
  const retroCases = [
    ['2027-01-05（星期二）', '2027-01-05', '12月29日'],
    ['2027-01-05（星期二）', '2027-01-05', '8月10日'],
    ['2026-12-30（星期三）', '2026-12-30', '6月10日'],
    ['2026-12-30（星期三）', '2026-12-30', '3月10日'],
    ['2026-12-30（星期三）', '2026-12-30', '12月10日'],
    ['2026-10-07（星期三）', '2026-10-07', '2月20日'],
    ['2026-07-15（星期三）', '2026-07-15', '1月5日'],
    // 明年那天 61 天（2026-12-31 → 2027-03-02）：維持同一年 2026-03-02 → 是回顧
    ['2026-12-31（星期四）', '2026-12-31', '3月2日'],
    // 閏日 2/29：同一年沒有 2/29 時從前一年／後一年取較近者
    ['2025-01-05（星期日）', '2025-01-05', '2月29日'],
    ['2028-12-31（星期日）', '2028-12-31', '2月29日'],
  ]
  for (const [asOf, refDate, dateText] of retroCases) {
    assert.deepEqual(claimErrorsAt(asOf, [`當時${dateText}外資給假股甲的目標價是 9,000 元。`]), [], `${asOf} ${dateText} 應算回顧`)
    assert.equal(forwardPriceClaims([`當時${dateText}給的目標價 100 元`], { referenceDate: refDate }).any, false, `${refDate} ${dateText}`)
  }

  const futureCases = [
    ['2027-01-05（星期二）', '2027-01-05', '1月10日'],
    ['2026-12-31（星期四）', '2026-12-31', '1月10日'],
    // 明年那天剛好 60 天（2026-12-31 → 2027-03-01）：改用明年 → 還沒到，要報
    ['2026-12-31（星期四）', '2026-12-31', '3月1日'],
    // 閏日 2/29：距離 2028-02-29 較近 → 還沒到，要報
    ['2027-12-31（星期五）', '2027-12-31', '2月29日'],
  ]
  for (const [asOf, refDate, dateText] of futureCases) {
    const errors = claimErrorsAt(asOf, [`先前估假股甲${dateText}目標價 9,000 元。`])
    assert.ok(errors.some((error) => /9,000 元，但底稿/u.test(error)), `${asOf} ${dateText} 應要報，實際：${errors.join('｜') || '無錯誤'}`)
    assert.equal(forwardPriceClaims([`先前估${dateText}目標價 100 元`], { referenceDate: refDate }).any, true, `${refDate} ${dateText}`)
  }

  // 寫了年份的句子、同年內的句子與參考日當天：結果跟改之前一樣
  const explicitFuture = claimErrorsAt('2027-01-05（星期二）', ['回顧 2027-12-29 當時外資給假股甲的目標價 9,000 元。'])
  assert.ok(explicitFuture.some((error) => /9,000 元，但底稿/u.test(error)), explicitFuture.join('｜') || '無錯誤')
  assert.deepEqual(claimErrorsAt('2027-01-05（星期二）', ['回顧 2026-01-10 當時外資給假股甲的目標價 9,000 元。']), [])
  const sameDay = claimErrorsAt('2027-01-05（星期二）', ['當時 1月5日外資給假股甲的目標價 9,000 元。'])
  assert.ok(sameDay.some((error) => /9,000 元，但底稿/u.test(error)), sameDay.join('｜') || '無錯誤')
  assert.deepEqual(claimErrorsAt('2026-10-02（星期五）', ['回顧 7月15日，外資當時喊假股甲目標價 9,000 元。']), [])
  const sameYearFuture = claimErrorsAt('2026-10-02（星期五）', ['回顧 10月15日，外資當時喊假股甲目標價 9,000 元。'])
  assert.ok(sameYearFuture.some((error) => /9,000 元，但底稿/u.test(error)), sameYearFuture.join('｜') || '無錯誤')
})

test('無年份數字區間（含換行／br 單位）不當日期回顧、真日期照舊；等距 183 天維持同年（假代號 9999）', () => {
  const fakeClaimErrorsAt = (asOf, texts) => inspectForwardValuation({
    valuation: { ...valuationWith([makeFakeSubject()]), as_of: asOf },
    texts,
    label: 'draft.md',
  })

  const refs = [
    ['2027-01-05（星期二）', '2027-01-05'],
    ['2026-12-30（星期三）', '2026-12-30'],
  ]
  const rangeSentences = [
    '先前估假股甲本益比 10-12 倍，目標價 9,000 元。',
    '先前估假股甲成長 10-12%，目標價 9,000 元。',
    '先前估假股甲本益比 10/12x，目標價 9,000 元。',
    '先前估假股甲漲幅 10-12％，目標價 9,000 元。',
    '先前估假股甲 10-12 元，目標價 9,000 元。',
    '先前估假股甲目標價 9,000 元，本益比 10-12\n倍。',
    htmlVisibleText('<p>先前估假股甲目標價 9,000 元，本益比 10-12<br>倍。</p>'),
    '先前估假股甲目標價 9,000 元，成長 10-12\n%。',
  ]
  const validDateSentences = [
    '先前10-12給假股甲的目標價 9,000 元。',
    '先前10/12給假股甲的目標價 9,000 元。',
    '先前10月12日給假股甲的目標價 9,000 元。',
    '先前10月12號給假股甲的目標價 9,000 元。',
    '先前 2026-10-12 給假股甲的目標價 9,000 元。',
    '先前 2026/10/12 元月時給假股甲的目標價 9,000 元。',
  ]
  for (const [asOf, refDate] of refs) {
    for (const sentence of rangeSentences) {
      const errors = fakeClaimErrorsAt(asOf, [sentence])
      assert.ok(errors.some((error) => /寫 假股甲（9999） 9,000 元，但底稿/u.test(error)), `${asOf} ${JSON.stringify(sentence)} → ${errors.join('｜') || '無錯誤'}`)
      assert.equal(forwardPriceClaims([sentence], { referenceDate: refDate }).any, true, `${refDate} ${JSON.stringify(sentence)}`)
    }
    for (const sentence of validDateSentences) {
      assert.deepEqual(fakeClaimErrorsAt(asOf, [sentence]), [], `${asOf} ${sentence}`)
      assert.equal(forwardPriceClaims([sentence], { referenceDate: refDate }).any, false, `${refDate} ${sentence}`)
    }
  }

  // 等距測試：2024-01-01 與 2023-07-02／2024-07-02 各差 183 天 → 維持同年，要報
  const tieErrors = fakeClaimErrorsAt('2024-01-01（星期一）', ['當時7月2日估假股甲目標價 9,000 元。'])
  assert.ok(tieErrors.some((error) => /寫 假股甲（9999） 9,000 元，但底稿/u.test(error)), tieErrors.join('｜') || '無錯誤')
  assert.equal(forwardPriceClaims(['當時7月2日估假股甲目標價 9,000 元。'], { referenceDate: '2024-01-01' }).any, true)

  // 段落隔離：跨 </p><p>、</div><div> 與 CRLF 空行不可把下一段開頭的「股」誤當成前段 10-12 的單位
  const isolatedRetroCases = [
    htmlVisibleText('<p>假股甲目標價 9,000 元，先前公布於 10-12</p><p>股價後來下跌。</p>'),
    htmlVisibleText('<div>假股甲目標價 9,000 元，先前公布於 10-12</div><div>股價後來下跌。</div>'),
    '假股甲目標價 9,000 元，先前公布於 10-12\r\n\r\n股價後來下跌。',
    '假股甲目標價 9,000 元，先前公布於 10-12\n\n股價後來下跌。',
  ]
  for (const text of isolatedRetroCases) {
    assert.deepEqual(fakeClaimErrorsAt('2026-12-30（星期三）', [text]), [], JSON.stringify(text))
    assert.equal(forwardPriceClaims([text], { referenceDate: '2026-12-30' }).any, false, JSON.stringify(text))
  }
  // 單一 CRLF 軟換行仍屬同段：單位在下一行依舊視為數字區間
  const crlfRange = '先前估假股甲目標價 9,000 元，本益比 10-12\r\n倍。'
  assert.ok(fakeClaimErrorsAt('2026-12-30（星期三）', [crlfRange]).some((error) => /寫 假股甲（9999） 9,000 元，但底稿/u.test(error)))
  assert.equal(forwardPriceClaims([crlfRange], { referenceDate: '2026-12-30' }).any, true)
  // <br> 仍屬切句，不可讓第一行回顧替第二行豁免；同列儲存格仍保留股票綁定
  const brRetroThenClaim = htmlVisibleText('<p>開獎回顧：2026-07-15 當時給假股甲的目標價是 9,000 元<br>假股甲合理價 9,000 元</p>')
  assert.ok(fakeClaimErrorsAt('2026-12-30（星期三）', [brRetroThenClaim]).some((error) => /「假股甲合理價 9,000 元」 寫 假股甲（9999） 9,000 元/u.test(error)), brRetroThenClaim)
  const tableRow = htmlVisibleText('<table><tr><td>假股甲</td><td>情境價 150 元</td></tr></table>')
  assert.deepEqual(fakeClaimErrorsAt('2026-12-30（星期三）', [tableRow]), [], tableRow)
})
