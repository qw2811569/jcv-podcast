#!/usr/bin/env node
// 全部是合成資料：EP998／EP1000、「合成甲」等名稱都不是任何一集的實際發行，只證明模板不寫死集數與日期。
// 卡面對錯不由本檔自證：日期交給 prepare-friday-release 用官方 TWSE 休市表獨立重算，
// 文案與逐列格式交給 check-card-qa／hybrid-quadrant-selection／freeze-published-calls 的原始判準。
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

import { DRAFT_MARKER } from './friday-release-markers.mjs'
import { evaluateHybridCarouselCopy, HYBRID_QUADRANT_SELECTION_CONTRACT } from './hybrid-quadrant-selection.mjs'
import { extractForecastRoleStockCodes } from './forecast-role-stock-codes.mjs'
import { MATRIX_POSITIONS, QUADRANT_LABELS, REVEAL_CLOCK_LABELS, renderFridayCarouselHtml } from './friday-carousel-presentation.mjs'
import { validateForecastWindow } from '../prepare-friday-release.mjs'

const TOOLS = path.join(import.meta.dirname, '..')
const PODCAST = path.join(TOOLS, '..')
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')
// 2026 年官方 TWSE 休市表（EP58 已釘住的原檔）：10/9(Fri) 國慶日補假、10/26(Mon) 光復節補假、9/28(Mon) 教師節。
const CALENDAR_BYTES = fs.readFileSync(path.join(PODCAST, 'ep58/下週族群風向/twse-holiday-schedule.json'))
const POLICY_V3 = JSON.parse(fs.readFileSync(path.join(PODCAST, 'data/strategy-evaluation/research-mainline-shadow-policy-v3.json'), 'utf8'))
const CARD_QA_SOURCE = fs.readFileSync(path.join(TOOLS, 'check-card-qa.mjs'), 'utf8')
const CARD_FORMAT_SOURCE = fs.readFileSync(path.join(PODCAST, 'card-format-system.md'), 'utf8')
const FREEZE_SOURCE = fs.readFileSync(path.join(TOOLS, 'freeze-published-calls.mjs'), 'utf8')

// 從下游原始檔切出常數／函式原文來評估，gate 改了這裡跟著變，不在測試裡另抄一份期望值。
const sourceBetween = (source, start, end) => {
  const from = source.indexOf(start)
  const to = source.indexOf(end, from + start.length)
  assert.ok(from >= 0 && to > from, `下游原始檔找不到 ${start} … ${end}；gate 已改版，請重新對齊`)
  return source.slice(from, to)
}
const evaluateSource = (code, name) => new Function(`${code}\nreturn ${name}`)()
const cardQaFormatters = evaluateSource(sourceBetween(CARD_QA_SOURCE, 'const fmtSignedLots', 'const MONDAY_OPEN_RETURN_BASIS'),
  '{ fmtSignedLots, fmtSignedPct, fmtReturnPct, fmtExcess }')
const cardQaClock = evaluateSource(sourceBetween(CARD_QA_SOURCE, 'const MONDAY_OPEN_RETURN_BASIS', 'const stockCodesFromFrozenCalls'),
  '{ [MONDAY_OPEN_RETURN_BASIS]: MONDAY_OPEN_CLOCK_LABEL, [FIRST_TRADING_DAY_RETURN_BASIS]: FIRST_TRADING_DAY_CLOCK_LABEL, [LAST_TRADING_DAY_RETURN_BASIS]: LAST_TRADING_DAY_CLOCK_LABEL }')
const cardQaLabels = evaluateSource(sourceBetween(CARD_QA_SOURCE, 'const FRIDAY_LEGACY_QUADRANT_LABELS', 'const FRIDAY_HYBRID_PUBLIC_FORBIDDEN_PHRASES'),
  'FRIDAY_HYBRID_QUADRANT_LABELS')
const cardQaForbidden = evaluateSource(sourceBetween(CARD_QA_SOURCE, 'const FRIDAY_HYBRID_PUBLIC_FORBIDDEN_PHRASES', 'const normalizeInlineText'),
  '[...FRIDAY_HYBRID_PUBLIC_FORBIDDEN_PHRASES, ...FRIDAY_HYBRID_QUADRANT_FORBIDDEN_PHRASES]')
const cardQaPositions = evaluateSource(sourceBetween(CARD_QA_SOURCE, 'const positionByQuadrant = {', 'hybridExpectedMatrixRows ='), 'positionByQuadrant')
const freezeRegex = (name) => evaluateSource(`const ${name} = ${FREEZE_SOURCE.match(new RegExp(`const ${name} = (/.+/[a-z]*)\\n`, 'u'))[1]}`, name)

// ── 合成 card-data（形狀同 EP58 已發行 card-data，數值全是假的）──
const Q1 = [{ code: '9911', name: '合成甲', quadrant: 1, status: '埋伏', market: '上市', industry: '合成產業', foreign_lots: -210.4, trust_lots: 35, adjusted_return_pct: 1.26 }]
const REST = [
  { code: '9921', name: '合成乙', quadrant: 2, status: '新訊號', market: '上櫃', industry: '合成產業', foreign_lots: 12345.6, trust_lots: 880.2, adjusted_return_pct: 21.04 },
  { code: '9931', name: '合成丙', quadrant: 3, status: '流出要避', market: '上市', industry: '合成產業', foreign_lots: -4321, trust_lots: -120.5, adjusted_return_pct: -0.04 },
  { code: '9941', name: '合成丁-KY', quadrant: 4, status: '看戲別當佈局', market: '上市', industry: '合成產業', foreign_lots: 1500, trust_lots: -1499.5, adjusted_return_pct: 0 },
]
const ITEMS = [
  { stock: '9811 合成子', slot: '值得埋伏', verdict: '大中', published_return_pct: 23.41, excess_pp: null, return_basis: 'first_trading_day_open_to_last_trading_day_close_total_return' },
  { stock: '9821 合成丑', slot: '已發動 · 追高別上', verdict: '中', published_return_pct: -6.7686, excess_pp: -8.5644, return_basis: 'previous_close_to_friday_close_total_return' },
  { stock: '9831 合成寅', slot: '雙賣，流出要避', verdict: '失準', published_return_pct: 4.05, excess_pp: 0.95, return_basis: 'previous_close_to_friday_close_total_return' },
  { stock: '9841 合成卯', slot: '看戲別當佈局', verdict: '平手', published_return_pct: 0.04, excess_pp: -0.04, return_basis: 'previous_close_to_friday_close_total_return' },
]

function scenario({ episode = 'EP998', selection, asOf = selection, sessions, chipStart, priceStart, reveal,
  q1State = 'MISSED_ISSUANCE', q1 = [], rest = REST, items = ITEMS, share = 41.6,
  q4 = { card_copy: '④ 歷史 7 筆：3 中、1 平手、3 失準。' } }) {
  const calendarKey = `research-mainline-trading-calendar-${selection}.json`
  const ranking = [...q1, ...rest]
  const cardData = {
    schema_version: 1, episode, friday_carousel_variant: 'core4', draft: true, canonical_frozen_calls_sha256: null,
    generated_from: { [calendarKey]: sha(CALENDAR_BYTES) },
    q1_research_issuance: { state: q1State, research_conclusion: { kind: 'CASH', mutually_signed: false } },
    hybrid_selection_authority: { contract_version: HYBRID_QUADRANT_SELECTION_CONTRACT, copy_bindings: {
      cover_kicker: { metric: 'both_markets_advancing_share_pct', value: share },
      cover_non_q1_count: { metric: 'hybrid_roster_non_q1_count', value: rest.length },
      cover_q1_count: { metric: 'hybrid_roster_q1_count', value: q1.length } } },
    dates: { drafted_at: `${selection}T11:00:00.000Z`, price_start: priceStart, actual_start: chipStart, as_of: asOf,
      selection_slot_date: selection, prediction_start: sessions[0], prediction_end: sessions.at(-1), prediction_sessions: sessions,
      prediction_calendar_note: `合成測試：${sessions.length} 個交易日` },
    score: { source_episode: 'EP996', items },
    ranking, q4_disclosure: q4,
  }
  return { cardData, calendarKey, options: { revealWindows: reveal, closedDayNames: {}, revealCorrection: null } }
}
// 2026-10-02(Fri) 選股 → 10/5–10/9 那週，10/9(Fri) 國慶日補假：出場是 10/8(Thu) 收盤。
const FRIDAY_CLOSED = () => scenario({ selection: '2026-10-02', sessions: ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08'],
  chipStart: '2026-09-29', priceStart: '2026-09-24',
  reveal: { evaluation: { start: '2026-09-29', end: '2026-10-02' }, price: { start: '2026-09-24', end: '2026-10-02' } } })

// ── 靜態 HTML 讀法（近似 check-card-qa 的 innerText：行內 span 不加字、display:block 的 .mini／.sub 與其他標籤當空白，最後收斂空白）──
const section = (html, role) => {
  const at = html.indexOf(`data-role="${role}"`)
  assert.ok(at > 0, `缺 ${role}`)
  return html.slice(html.lastIndexOf('<section', at), html.indexOf('</section>', at))
}
const decode = (value) => value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
const visible = (fragment) => decode(fragment
  .replace(/<span class="(?:mini|sub)">/gu, ' ')
  .replace(/<\/?span[^>]*>/gu, '')
  .replace(/<[^>]+>/gu, ' ')).replace(/\s+/g, ' ').trim()
const inner = (fragment, tag, cls) => {
  const match = fragment.match(new RegExp(`<${tag} class="${cls}"[^>]*>([\\s\\S]*?)</${tag}>`, 'u'))
  assert.ok(match, `缺 <${tag} class="${cls}">`)
  return visible(match[1])
}
const articles = (html) => [...section(html, 'quadrants').matchAll(/<article class="quad[^"]*" data-quadrant="(\d)">([\s\S]*?)<\/article>/gu)]
const copyInputs = (html, cardData, q1ProcessState) => {
  const matrix = section(html, 'matrix')
  const quadrants = section(html, 'quadrants')
  const counts = articles(html).map(([, , body]) => (body.match(/class="q-stock"/g) ?? []).length)
  return {
    facePolicy:'R068',
    coverKicker: inner(section(html, 'cover'), 'div', 'cover-kicker'),
    coverSub: inner(section(html, 'cover'), 'p', 'cover-sub'),
    matrixTitle: inner(matrix, 'h2', 'inner-title'),
    matrixNote: inner(matrix, 'p', 'inner-note'),
    matrixFootCountsText: '',
    matrixVisibleText: visible(matrix),
    rankingTitle: inner(quadrants, 'h2', 'inner-title'),
    rankingVisibleText: visible(quadrants),
    forwardRenderedText: `${visible(matrix)} ${visible(quadrants)}`,
    q1QuadrantText: visible(articles(html)[0][2]),
    quadrantCounts: counts,
    quadrantTotal: counts.reduce((sum, value) => sum + value, 0),
    copyBindings: cardData.hybrid_selection_authority.copy_bindings,
    q1ProcessState,
  }
}

test('EP998 合成資料：固定 core4 頁序、草稿 marker、集數與日期只來自 card-data', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  const html = renderFridayCarouselHtml(cardData, options)
  const roles = [...html.matchAll(/<section class="card[^"]*" data-role="([a-z]+)"/gu)].map((match) => match[1])
  assert.deepEqual(roles, ['cover', 'opening', 'matrix', 'quadrants'])
  assert.equal(html.split(DRAFT_MARKER).length, 2, '根節點草稿 marker 恰好一次')
  assert.match(html, /data-drafted-at="2026-10-02"/u)
  assert.equal((html.match(/韭菜之聲 EP\.998 · 下週族群表態/g) ?? []).length, 4)
  assert.doesNotMatch(html, /EP\.?5[0-9]|EP56|2026-09-2[5-8]|<script/u, '不得殘留 EP58／EP56 或其日期，也不靠 script 補字')
  // 淺淺淺深：只有第四張是 dark。
  assert.deepEqual([...html.matchAll(/<section class="card( dark)?"/gu)].map((match) => Boolean(match[1])), [false, false, false, true])
  assert.equal(inner(section(html, 'cover'), 'h1', 'cover-title'), '下週 誰先表態？')
  const again = renderFridayCarouselHtml({ ...cardData, episode: 'EP1000', score: { ...cardData.score, source_episode: 'EP999' } }, options)
  assert.match(again, /韭菜之聲 EP\.1000/u)
  assert.match(again, /<th>EP999 上週判斷<\/th>/u)
})

test('封面 footer 與當版 v3 卡面規範相同，不退回籌碼提名文案', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  const cover = section(renderFridayCarouselHtml(cardData, options), 'cover')
  assert.match(CARD_FORMAT_SOURCE, /R067/u)
  assert.doesNotMatch(cover, /四象限看位置/u)
  assert.doesNotMatch(cover, /看籌碼方向/u)
})

test('Q2 零檔／一檔沿用空格與原文案，四頁卡照常渲染', () => {
  for (const count of [0, 1]) {
    const { cardData, options } = FRIDAY_CLOSED()
    cardData.ranking = [...REST.filter(row => row.quadrant === 2).slice(0, count), ...REST.filter(row => row.quadrant !== 2)]
    cardData.hybrid_selection_authority.copy_bindings.cover_non_q1_count.value = cardData.ranking.length
    const html = renderFridayCarouselHtml(cardData, options)
    const q2 = html.match(/<article class="quad [^"]*" data-quadrant="2">(.*?)<\/article>/su)[1]
    assert.equal((q2.match(/class="q-stock"/g) ?? []).length, count)
    assert.ok(q2.includes(QUADRANT_LABELS[1]))
    assert.equal((html.match(/data-role="(?:cover|opening|matrix|quadrants)"/gu) ?? []).length, 4)
    if (!count) assert.doesNotMatch(q2, /q-stock|data-stock-code/u)
    else assert.match(q2, /9921/u)
  }
})

test('七、八檔卡②③使用密集列距，但不縮字級、不改四頁角色', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  const extra = [
    { ...REST[0], code: '9951', name: '合成戊' },
    { ...REST[1], code: '9961', name: '合成己' },
    { ...REST[2], code: '9971', name: '合成庚' },
    { ...REST[2], code: '9981', name: '合成辛' },
    { ...REST[2], code: '9991', name: '合成壬' },
  ]
  for (const count of [6, 7, 8]) {
    const ranking = [...cardData.ranking, ...extra].slice(0, count).sort((a, b) => a.quadrant - b.quadrant)
    const items = Array.from({ length: count }, (_, index) => ({ ...ITEMS[index % ITEMS.length], stock: `${9800 + index} 合成${index}` }))
    const denseCard = structuredClone(cardData)
    denseCard.ranking = ranking
    denseCard.score.items = items
    denseCard.hybrid_selection_authority.copy_bindings.cover_non_q1_count.value = count
    const html = renderFridayCarouselHtml(denseCard, options)
    const expected = count === 6 ? 'class="card"' : `class="card density-${count}"`
    assert.ok(section(html, 'opening').includes(expected), `開獎 ${count} 檔密度`)
    assert.ok(section(html, 'matrix').includes(expected), `矩陣 ${count} 檔密度`)
    assert.equal((html.match(/data-role="(?:cover|opening|matrix|quadrants)"/gu) ?? []).length, 4)
  }
  const stylesheet = renderFridayCarouselHtml(cardData, options)
  assert.match(stylesheet, /\.density-8 \.open-table td\{padding-top:6px;padding-bottom:6px\}/u)
  assert.match(stylesheet, /\.density-8 \.matrix td\{padding-top:4px;padding-bottom:4px\}/u)
})

test('週五休市：封面「下週＝」交給 prepare-friday-release 以官方日曆獨立重算，模板不自己判休市', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  const withName = { ...options, closedDayNames: { '2026-10-09': '國慶日' } }
  const html = renderFridayCarouselHtml(cardData, withName)
  assert.match(section(html, 'cover'), /下週＝<span class="range">2026-10-05\(Mon\)–2026-10-08\(Thu\)<\/span>/u)
  assert.equal(inner(section(html, 'quadrants'), 'p', 'register-note'),
    '觀察週 2026-10-05(Mon)–2026-10-08(Thu) 2026-10-09(Fri) 休市')
  const window = { start: '2026-10-05', end: '2026-10-08' }
  const verdict = validateForecastWindow({ selectionDate: '2026-10-02', policy: POLICY_V3, calendarBytes: CALENDAR_BYTES,
    card: { ...cardData, dates: { ...cardData.dates, prediction_calendar_note: '2026-10-09 國慶日補假休市，4 個交易日' } },
    contracts: { window }, calls: [{ call_id: 'EP998-9921', window }], html })
  assert.deepEqual(verdict.skipped_closed_dates, ['2026-10-09'])

  // 反例：renderer 誤把休市的週五當出場日。模板只看得到「10/9 是週五、在同一週」，照畫；
  // 真正擋下它的是 producer 讀原始休市表重算。這條證明日曆權威沒有被模板取代。
  const wrongSessions = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09']
  const wrongCard = { ...cardData, dates: { ...cardData.dates, prediction_end: '2026-10-09', prediction_sessions: wrongSessions,
    prediction_calendar_note: '合成反例' } }
  const wrongHtml = renderFridayCarouselHtml(wrongCard, options)
  assert.match(wrongHtml, /2026-10-09\(Fri\)<\/span>/u)
  const wrongWindow = { start: '2026-10-05', end: '2026-10-09' }
  assert.throws(() => validateForecastWindow({ selectionDate: '2026-10-02', policy: POLICY_V3, calendarBytes: CALENDAR_BYTES,
    card: wrongCard, contracts: { window: wrongWindow }, calls: [{ call_id: 'EP998-9921', window: wrongWindow }], html: wrongHtml }),
  /不是官方日曆重算/u)
  // 模板自己擋得到的只有內部矛盾：標了休市名稱卻又列為交易日、起訖與 sessions 首尾不同。
  assert.throws(() => renderFridayCarouselHtml(wrongCard, withName), /在 prediction_sessions 內/u)
  assert.throws(() => renderFridayCarouselHtml({ ...cardData, dates: { ...cardData.dates, prediction_end: '2026-10-09' } }, options),
    /與 prediction_sessions 首尾/u)
})

test('週一休市與正常週：同一份模板、不同週次，producer 重算全數通過', () => {
  const cases = [
    { selection: '2026-10-23', sessions: ['2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30'], skipped: ['2026-10-26'],
      chipStart: '2026-10-19', priceStart: '2026-10-16', reveal: { evaluation: { start: '2026-10-19', end: '2026-10-23' }, price: { start: '2026-10-16', end: '2026-10-23' } } },
    { selection: '2026-10-16', sessions: ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23'], skipped: [],
      chipStart: '2026-10-12', priceStart: '2026-10-08', reveal: { evaluation: { start: '2026-10-12', end: '2026-10-16' }, price: { start: '2026-10-08', end: '2026-10-16' } } },
  ]
  for (const spec of cases) {
    const { cardData, options } = scenario(spec)
    const html = renderFridayCarouselHtml(cardData, options)
    const window = { start: spec.sessions[0], end: spec.sessions.at(-1) }
    const card = { ...cardData, dates: { ...cardData.dates, prediction_calendar_note: `${spec.skipped.join('、')} 休市` } }
    const verdict = validateForecastWindow({ selectionDate: spec.selection, policy: POLICY_V3, calendarBytes: CALENDAR_BYTES,
      card, contracts: { window }, calls: [{ call_id: 'EP998-9921', window }], html })
    assert.deepEqual(verdict.skipped_closed_dates, spec.skipped)
    const note = inner(section(html, 'quadrants'), 'p', 'register-note')
    assert.equal(note.includes('休市'), spec.skipped.length > 0, `${spec.selection} 休市行只在真的有休市日時出現`)
    // 10/9 休市讓 10/16 那週的週報酬基期落在 10/8(Thu)，星期由日期算出。
    if (spec.selection === '2026-10-16') assert.match(inner(section(html, 'matrix'), 'p', 'inner-note'), /2026-10-08\(Thu\)–2026-10-16\(Fri\)/u)
  }
})

test('空 Q1：CASH 與漏發研究結論保留各自資料狀態，通過 hybrid 文案 gate', () => {
  const base = FRIDAY_CLOSED()
  const cash = { ...base.cardData, q1_research_issuance: { state: 'CASH' } }
  const cashHtml = renderFridayCarouselHtml(cash, base.options)
  const missedHtml = renderFridayCarouselHtml(base.cardData, base.options)
  const issued = scenario({ ...{ selection: '2026-10-02', sessions: base.cardData.dates.prediction_sessions, chipStart: '2026-09-29',
    priceStart: '2026-09-24', reveal: base.options.revealWindows }, q1State: 'ISSUED', q1: Q1 })
  const issuedHtml = renderFridayCarouselHtml(issued.cardData, issued.options)

  assert.deepEqual(evaluateHybridCarouselCopy(copyInputs(cashHtml, cash, null)), [])
  assert.deepEqual(evaluateHybridCarouselCopy(copyInputs(missedHtml, base.cardData, 'MISSED_ISSUANCE')), [])
  assert.deepEqual(evaluateHybridCarouselCopy(copyInputs(issuedHtml, issued.cardData, null)), [])
  assert.match(inner(section(cashHtml, 'cover'), 'p', 'cover-sub'), /下週 3 檔/u)
  assert.match(visible(articles(missedHtml)[0][2]), /不選股/u)
  assert.match(inner(section(issuedHtml, 'cover'), 'p', 'cover-sub'), /下週 4 檔/u)
  // R068 兩者都顯示一次「不選股」，真實發行狀態留在資料；負例仍必須擋住把漏發改說 0 檔。
  assert.match(articles(cashHtml)[0][2], /<h3>不選股<\/h3>/u)
  assert.notDeepEqual(evaluateHybridCarouselCopy({ ...copyInputs(missedHtml, base.cardData, 'MISSED_ISSUANCE'),
    q1QuadrantText: '① 埋伏股 0 檔', forwardRenderedText: '埋伏 0 檔' }), [])
  assert.equal(base.cardData.q1_research_issuance.state,'MISSED_ISSUANCE')
  assert.equal(cash.q1_research_issuance.state,'CASH')

  assert.throws(() => renderFridayCarouselHtml({ ...base.cardData, q1_research_issuance: { state: 'UNISSUED' } }, base.options), /未發行不是空手/u)
  assert.throws(() => renderFridayCarouselHtml({ ...issued.cardData, q1_research_issuance: { state: 'CASH' } }, issued.options), /不得有第一象限/u)
  const drifted = structuredClone(base.cardData)
  drifted.hybrid_selection_authority.copy_bindings.cover_non_q1_count.value = 4
  assert.throws(() => renderFridayCarouselHtml(drifted, base.options), /copy_bindings/u)
})

test('卡②③逐列與 check-card-qa 原始期望式逐字相同（格式函式、時計標籤、位置名稱皆回讀 gate 原檔）', () => {
  assert.deepEqual(REVEAL_CLOCK_LABELS, cardQaClock)
  assert.deepEqual([...QUADRANT_LABELS], cardQaLabels)
  assert.deepEqual([...MATRIX_POSITIONS], [1, 2, 3, 4].map((quadrant) => cardQaPositions[quadrant]))
  const issued = scenario({ selection: '2026-10-02', sessions: ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08'], chipStart: '2026-09-29',
    priceStart: '2026-09-24', reveal: FRIDAY_CLOSED().options.revealWindows, q1State: 'ISSUED', q1: Q1 })
  const html = renderFridayCarouselHtml(issued.cardData, issued.options)
  const { fmtSignedLots, fmtSignedPct, fmtReturnPct, fmtExcess } = cardQaFormatters

  const openingRows = [...section(html, 'opening').matchAll(/<tr data-call-count="1"[^>]*data-verdict="([a-z]+)">([\s\S]*?)<\/tr>/gu)].map(([, key, body]) => {
    const cells = [...body.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map((match) => match[1])
    return { code: decode(cells[0].split('<span')[0]).match(/\b(\d{4,6}[A-Z]?)\b/u)[1], slot: visible(cells[0].match(/class="mini">([^<]*)</u)[1]),
      returnPct: visible(cells[1].split('<span')[0]), excess: visible(cells[1].match(/class="mini">([^<]*)</u)[1]),
      verdict: visible(cells[2]), verdictKey: key }
  })
  const verdictKey = { 大中: 'big', 中: 'hit', 失準: 'miss', 平手: 'tbd' }
  assert.deepEqual(openingRows, ITEMS.map((item) => ({ code: item.stock.slice(0, 4), slot: item.slot, returnPct: fmtReturnPct(item.published_return_pct),
    excess: Object.hasOwn(cardQaClock,item.return_basis)?'':fmtExcess(item.excess_pp), verdict: item.verdict, verdictKey: verdictKey[item.verdict] })))

  const matrixRows = [...section(html, 'matrix').matchAll(/<tr data-stock-code="(\d+)"[^>]*>([\s\S]*?)<\/tr>/gu)].map(([, code, body]) => {
    const cells = [...body.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map((match) => match[1])
    return { code, stock: visible(cells[0].split('<span')[0]), context: '',
      foreign: visible(cells[1]), trust: visible(cells[2]), returnPct: visible(cells[3]), position: visible(cells[4]) }
  })
  assert.deepEqual(matrixRows, issued.cardData.ranking.map((row) => ({ code: row.code, stock: `${row.name} ${row.code}`, context: '',
    foreign: fmtSignedLots(row.foreign_lots), trust: fmtSignedLots(row.trust_lots), returnPct: fmtSignedPct(row.adjusted_return_pct),
    position: cardQaPositions[row.quadrant] })))
  // 開獎頁腳：開盤制與收盤制分開寫，日期帶星期；週五休市那週的尾端是週五 10/2（本例觀察週 9/29–10/2 開市）。
  // .reveal-foot span 是 display:block，一個 span 一行。
  const footLines = [...section(html, 'opening').match(/<div class="foot reveal-foot">([\s\S]*?)<\/div>/u)[1].matchAll(/<span[^>]*>([^<]*)<\/span>/gu)].map((match) => decode(match[1]))
  assert.deepEqual(footLines, ['合成子：2026-09-29(Tue) → 2026-10-02(Fri)', '其餘 3 檔：2026-09-24(Thu) → 2026-10-02(Fri)'])
})

test('forecast role 只剩名單內四碼、公開面不含策略資產詞，freeze 的解析式讀回同序名單', () => {
  const issued = scenario({ selection: '2026-10-02', sessions: ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08'], chipStart: '2026-09-29',
    priceStart: '2026-09-24', reveal: FRIDAY_CLOSED().options.revealWindows, q1State: 'ISSUED', q1: Q1 })
  const html = renderFridayCarouselHtml(issued.cardData, { ...issued.options, revealCorrection: '更正：合成前集的一句誤植。' })
  const roster = issued.cardData.ranking.map((row) => row.code)
  const forward = `${visible(section(html, 'matrix'))} ${visible(section(html, 'quadrants'))}`
  assert.deepEqual(extractForecastRoleStockCodes(forward).sort(), [...roster].sort())
  const publicText = ['cover', 'opening', 'matrix', 'quadrants'].map((role) => visible(section(html, role))).join(' ')
  for (const phrase of cardQaForbidden) assert.ok(!publicText.includes(phrase), `公開面出現策略資產詞「${phrase}」`)
  assert.doesNotMatch(publicText, /(?<!平)手|CASH|shadow|勝率|命中率|pp\b/u)
  assert.doesNotMatch(section(html, 'quadrants'), /class="(?:rule|q-cash|q-sig|quad-take|q-peer)"/u)
  assert.equal(articles(html).map(([, , body]) => visible(body.match(/class="quad-label">([\s\S]*?)<\/div>/u)[1])).join('｜'), cardQaLabels.join('｜'))

  const quadRe = freezeRegex('quadRe')
  const stockRe = freezeRegex('stockRe')
  const parsed = []
  const quadrants = section(html, 'quadrants')
  for (const [, quadrant, body] of quadrants.matchAll(quadRe)) {
    for (const [, attrs, stock] of body.matchAll(new RegExp(stockRe.source, stockRe.flags))) {
      // 與 freeze 相同：讀不到 q-name／q-code 就靜默跳過該檔，所以這裡用「整份名單相等」抓漏。
      const code = stock.match(/q-code">(\d{4})/)
      if (!stock.match(/q-name">([^<]+)/) || !code) continue
      parsed.push({ quadrant: Number(quadrant), code: code[1], status: attrs.match(/\bdata-source-status="([^"]*)"/)?.[1] ?? null })
    }
  }
  assert.deepEqual(parsed, issued.cardData.ranking.map((row) => ({ quadrant: row.quadrant, code: row.code, status: row.status })))
  // Q4 歷史揭露只在 Q4 有股時出現；明寫 null 就不印，漏寫欄位直接擋。
  assert.doesNotMatch(quadrants, /class="q-disclosure"/u)
  assert.equal(issued.cardData.q4_disclosure.card_copy.includes('歷史 7'),true)
  assert.doesNotMatch(renderFridayCarouselHtml({ ...issued.cardData, q4_disclosure: null }, issued.options), /class="q-disclosure"/u)
  const { q4_disclosure: _, ...withoutQ4 } = issued.cardData
  assert.throws(() => renderFridayCarouselHtml(withoutQ4, issued.options), /q4_disclosure/u)
})

test('R063 Q1 漏發填研究結論；Q4 無股不塞歷史揭露', () => {
  const noQ4 = scenario({ selection: '2026-10-02', sessions: ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08'], chipStart: '2026-09-29',
    priceStart: '2026-09-24', reveal: FRIDAY_CLOSED().options.revealWindows, rest: REST.filter((row) => row.quadrant !== 4) })
  const html = renderFridayCarouselHtml(noQ4.cardData, noQ4.options)
  const bodies = articles(html).map(([, , body]) => body)
  assert.equal(bodies.length, 4)
  for (const index of [0, 3]) {
    assert.deepEqual([...bodies[index].matchAll(/class="([a-z-]+)"/gu)].map((match) => match[1]), ['quad-label', 'dot'],
      `第 ${index + 1} 格沒股，Q1 仍須有研究結論`)
  }
  assert.doesNotMatch(html, /class="q-disclosure"/u, 'Q4 沒股時不印歷史揭露')
  assert.doesNotMatch(section(html, 'matrix'), /① 未發行 · ②/u)
})

test('結構矛盾 fail closed：未知時計／判定詞、重複代號、象限倒序、週次錯位、已升格、開獎窗尾端不是截止日', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  const withItem = (patch) => ({ ...cardData, score: { ...cardData.score, items: [{ ...ITEMS[1], ...patch }, ...ITEMS.slice(2)] } })
  assert.throws(() => renderFridayCarouselHtml(withItem({ return_basis: 'monday_open_to_thursday_close' }), options), /不在白名單/u)
  assert.throws(() => renderFridayCarouselHtml(withItem({ verdict: '資料待補' }), options), /四詞/u)
  assert.throws(() => renderFridayCarouselHtml({ ...cardData, score: { ...cardData.score, items: [ITEMS[1], ITEMS[1]] } }, options), /重複代號/u)
  assert.throws(() => renderFridayCarouselHtml({ ...cardData, score: { ...cardData.score, items: [] } }, options), /開獎頁每集必配/u)
  assert.throws(() => renderFridayCarouselHtml({ ...cardData, ranking: [...REST].reverse() }, options), /依象限 1→4/u)
  assert.throws(() => renderFridayCarouselHtml({ ...cardData, ranking: [...REST, REST[0]] }, options), /重複代號/u)
  assert.throws(() => renderFridayCarouselHtml({ ...cardData, draft: false }, options), /未升格草稿/u)
  // 下下週（10/12–10/16）不是 10/2 選股日的預測週。
  const later = ['2026-10-12', '2026-10-13']
  assert.throws(() => renderFridayCarouselHtml({ ...cardData, dates: { ...cardData.dates, prediction_start: later[0], prediction_end: later[1], prediction_sessions: later } }, options),
    /不在選股日 2026-10-02 的下一週/u)
  assert.throws(() => renderFridayCarouselHtml({ ...cardData, dates: { ...cardData.dates, prediction_sessions: ['2026-10-06', '2026-10-05'] } }, options), /嚴格遞增/u)
  // 開獎窗寫成休市前的週五，但資料只到週四：尾端必須等於 as_of。
  const thursdayAsOf = { ...cardData, dates: { ...cardData.dates, as_of: '2026-10-01', actual_start: '2026-09-29' } }
  assert.throws(() => renderFridayCarouselHtml(thursdayAsOf, options), /必須等於 dates\.as_of 2026-10-01/u)
  assert.throws(() => renderFridayCarouselHtml(cardData, { ...options, revealWindows: undefined }), /revealWindows\.evaluation\.start/u)
})

test('模板原始碼不寫死任何集數或日期', () => {
  // 只掃程式碼：註解裡交代「自 EP58 derive」是出處，不是寫死。
  const source = fs.readFileSync(path.join(import.meta.dirname, 'friday-carousel-presentation.mjs'), 'utf8').replace(/\/\/.*$/gmu, '')
  assert.doesNotMatch(source, /EP\.?\s?\d{2,}/u)
  assert.doesNotMatch(source, /\b20\d{2}-\d{2}-\d{2}\b/u)
  assert.doesNotMatch(source, /\b(?:9|10|11|12)\/\d{1,2}\b/u)
})

test('R067 missed Q1 fills Q1 cell once with research conclusion; issued CASH is unchanged', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  const conclusion = { kind: 'CASH', mutually_signed: false }
  const card = { ...cardData, q1_research_issuance: { state: 'MISSED_ISSUANCE', research_conclusion: conclusion } }
  const html = renderFridayCarouselHtml(card, options)
  for (const fragment of [visible(articles(html)[0][2])]) {
    assert.match(fragment, /不選股/)
  }
  assert.deepEqual(evaluateHybridCarouselCopy(copyInputs(html, card, 'MISSED_ISSUANCE')), [])
  assert.doesNotMatch(articles(html)[0][2], /<p|q-research-conclusion/)
  assert.match(articles(html)[0][2], /<h3>不選股<\/h3>/)
  assert.equal((articles(html)[0][2].match(/class="q-stock"/g) ?? []).length, 0)
  const formal = { ...cardData, q1_research_issuance: { state: 'CASH' } }
  assert.equal(renderFridayCarouselHtml({ ...formal, q1_research_issuance: { ...formal.q1_research_issuance, research_conclusion: conclusion } }, options), renderFridayCarouselHtml(formal, options))
  const named = { ...card, q1_research_issuance: { state: 'MISSED_ISSUANCE', research_conclusion: { kind: 'STOCK', mutually_signed: false, stock_id: '9911', name: '合成候選' } } }
  const namedHtml = renderFridayCarouselHtml(named, options)
  assert.match(visible(articles(namedHtml)[0][2]), /有候選/)
  assert.doesNotMatch(namedHtml, /雙方未簽核|未正式發行/)
  assert.doesNotMatch(namedHtml, /9911|合成候選/)
})

test('R067 template emits one conclusion and no internal/repeated surface copy',()=>{
 const {cardData,options}=FRIDAY_CLOSED(),html=renderFridayCarouselHtml({...cardData,q1_research_issuance:{state:'MISSED_ISSUANCE',research_conclusion:{kind:'CASH',mutually_signed:false}}},options)
 assert.equal((html.match(/不選股/gu)??[]).length,1)
 for(const phrase of ['以下為已發生資料','下集逐檔回看','格內百分比為','四象限看位置','四象限觀察'])assert(!html.includes(phrase),phrase)
 assert.deepEqual(evaluateHybridCarouselCopy(copyInputs(html,cardData,'MISSED_ISSUANCE')),[])
})

test('R068 template never emits explanatory copy; JSON facts remain intact',()=>{
 const {cardData,options}=FRIDAY_CLOSED(),before=JSON.stringify(cardData),html=renderFridayCarouselHtml(cardData,options)
 for(const phrase of ['這週對答案','國慶日休市','10/05–10/08 本週實際','上漲之後','歷史 7','共 4 個交易日','依原卡判定','漲跌幅已納入','上市／上櫃普通股','本週研究結論','以下為已發生資料'])assert(!html.includes(phrase),phrase)
 assert.equal(JSON.stringify(cardData),before)
})

test('R068 return clocks and correction explanations stay off the card',()=>{
 const {cardData,options}=FRIDAY_CLOSED(),html=renderFridayCarouselHtml(cardData,{...options,revealCorrection:'前集更正：只放內部收據'})
 for(const s of Object.values(REVEAL_CLOCK_LABELS))assert(!html.includes('>'+s+'<'),s)
 assert(!html.includes('前集更正：只放內部收據'))
})


const q1Heading = (html) => visible(articles(html)[0][2].match(/<h3>([\s\S]*?)<\/h3>/u)[1])

test('Q1 public CASH is one short no-stock conclusion after cleanup', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  for (const conclusion of [undefined, { kind: 'STOCK', mutually_signed: true }]) {
    const input = { ...cardData, q1_research_issuance: { state: 'CASH', research_conclusion: conclusion } }
    const before = JSON.stringify(input)
    const html = renderFridayCarouselHtml(input, options)
    assert.equal(q1Heading(html), '不選股')
    assert.equal((visible(html).match(/不選股/gu) ?? []).length, 1)
    assert.doesNotMatch(visible(articles(html)[0][2]), /值得埋伏|有候選|未發行/u)
    assert.equal(JSON.stringify(input), before)
    assert.deepEqual(evaluateHybridCarouselCopy(copyInputs(html, input, null)), [])
  }
})

test('Q1 public research CASH and STOCK stay short for both signature states after cleanup', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  for (const kind of ['CASH', 'STOCK']) {
    for (const mutually_signed of [false, true]) {
      const input = { ...cardData, q1_research_issuance: { state: 'MISSED_ISSUANCE', research_conclusion: { kind, mutually_signed, stock_id: '9911', name: '合成候選' } } }
      const before = JSON.stringify(input)
      const html = renderFridayCarouselHtml(input, options)
      const expected = kind === 'CASH' ? '不選股' : '有候選'
      assert.equal(q1Heading(html), expected)
      assert.equal((visible(html).match(new RegExp(expected, 'gu')) ?? []).length, 1)
      assert.doesNotMatch(visible(html), /本週研究結論|研究主線有候選|未正式發行|雙方未簽核|9911|合成候選/u)
      assert.equal(JSON.stringify(input), before)
      assert.deepEqual(evaluateHybridCarouselCopy(copyInputs(html, input, 'MISSED_ISSUANCE')), [])
    }
  }
})

test('Q1 public VOID terminals cannot become CASH even with a stale CASH research field', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  for (const state of ['VOID_CALENDAR', 'VOID_SOURCE']) {
    const input = { ...cardData, q1_research_issuance: { state, research_conclusion: { kind: 'CASH', mutually_signed: false } } }
    const before = JSON.stringify(input)
    const html = renderFridayCarouselHtml(input, options)
    assert.equal(q1Heading(html), '未發行')
    assert.doesNotMatch(visible(articles(html)[0][2]), /不選股|現金|空手|CASH|值得埋伏|有候選/u)
    assert.equal(JSON.stringify(input), before)
    // 原 gate 對所有 process terminal 仍要求研究結論；本修復不把作廢偽裝成 CASH 來取得 PASS。
    assert.deepEqual(evaluateHybridCarouselCopy(copyInputs(html, input, state)), ['R067 Q1 缺可見研究結論'])
  }
})

test('R068 issued STOCK Q1 also uses the short candidate label', () => {
  const base = FRIDAY_CLOSED()
  const issued = scenario({ selection: '2026-10-02', sessions: base.cardData.dates.prediction_sessions,
    chipStart: '2026-09-29', priceStart: '2026-09-24', reveal: base.options.revealWindows,
    q1State: 'ISSUED', q1: Q1 })
  const before = JSON.stringify(issued.cardData)
  const html = renderFridayCarouselHtml(issued.cardData, issued.options)
  assert.equal(q1Heading(html), '有候選')
  assert.equal((visible(html).match(/有候選/gu) ?? []).length, 1)
  assert.equal(JSON.stringify(issued.cardData), before)
  assert.deepEqual(evaluateHybridCarouselCopy(copyInputs(html, issued.cardData, null)), [])
})

// 只驗缺證預覽：正式 core4 仍由原數值 gate 驗，不以預覽取代。
test('source preview removes unsupported numbers and every derived opening verdict', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  const before = JSON.stringify(cardData)
  const omissions = new Set()
  for (const row of cardData.ranking) for (const field of ['foreign_lots', 'trust_lots', 'adjusted_return_pct']) omissions.add(`ranking.${row.code}.${field}`)
  for (const row of cardData.score.items) omissions.add(`score.${row.stock.split(/\s+/u)[0]}.published_return_pct`)
  const html = renderFridayCarouselHtml(cardData, { ...options, sourceOmissions: omissions })
  assert.match(html, /data-source-preview="true"/u)
  assert.match(visible(section(html, 'cover')), /檢查用預覽/u)
  assert.doesNotMatch(visible(section(html, 'opening')), /大中|失準|領先大盤|落後大盤|漲 |跌 /u)
  assert.doesNotMatch(visible(section(html, 'matrix')), /[+−]\d|\d\.\d%/u)
  assert.doesNotMatch(visible(section(html, 'quadrants')), /[+−]\d/u)
  assert.equal(JSON.stringify(cardData), before)
})

test('source omissions also withdraw hidden verdicts and dependent position claims', () => {
  const { cardData, options } = FRIDAY_CLOSED()
  const sourceOmissions = new Set(['score.9811.published_return_pct', `ranking.${cardData.ranking[0].code}.foreign_lots`])
  const html = renderFridayCarouselHtml(cardData, { ...options, sourceOmissions })
  assert.doesNotMatch(section(html, 'opening'), /data-verdict="(?:big|hit|miss|tbd)"/u)
  assert.doesNotMatch(visible(section(html, 'opening')), /上週判斷|雙賣|已發動/u)
  assert.doesNotMatch(visible(section(html, 'matrix')), /双賣|雙賣風險|法人分歧|已發動|單位：張/u)
  assert.doesNotMatch(visible(section(html, 'quadrants')), /雙賣|法人分歧|已發動|新訊號|追高/u)
  assert.doesNotMatch(section(html, 'matrix'), /tr data-stock-code/u)
  assert.doesNotMatch(section(html, 'quadrants'), /q-stock|class="quad (?:gold|grey|brown)"/u)
  assert.doesNotMatch(visible(section(html, 'quadrants')), /不選股|有候選|合成/u)
  assert.match(visible(section(html, 'quadrants')), /分組待證/u)
  assert.doesNotMatch(visible(section(html, 'cover')), /下週 \d+ 檔/u)

})
