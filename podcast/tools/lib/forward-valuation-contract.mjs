// 談未來股價的底稿契約（EP61 起）。
//
// 方法本體只在 editorial-method.md〈未來股價：前瞻獲利、同期間同業與近一年倍數〉；這支只回答一件事：
// 稿子或卡面說了合理價／目標價／情境價／前瞻倍數時，audience-brief 的
// conditional_topics.valuation.method_by_subject 有沒有一份「接得起來」的逐檔底稿。
//
// 為什麼驗數字不驗措辭：EP59 的 method_by_subject 是一句話，寫了「近季年化每股與研究倍數反推」也照樣通過。
// 改成要求「前瞻／同業／歷史」三個文字欄位，填三個關鍵字一樣會過。這裡改成彼此可重算的欄位：
// 自建的每股盈餘要能由營收×各段比率÷股數乘回來；情境價要能由同一把尺的每股基礎×倍數乘回來；
// 同業要跟前瞻每股基礎同一期間；折價或溢價的方向要跟情境倍數相對同業中位數的位置一致。
// 期間不一致、TTM 倍數乘前瞻 EPS、自建情境價對不上，都會在這裡變紅，不靠人讀出來。
//
// 呼叫端：audience-tone-contract.mjs validateAudienceBrief（圖卡 gate、author job 升格、handoff 都經過它）、
// check-card-process.mjs（逐 scope 掃卡面文字）、check-recording-ready.mjs（掃 draft.md）。
//
// method_by_subject 每一檔（完整範例見 tools/forward-valuation-contract.test.mjs）：
//   status=priced：ticker, name, status, ruler(PE|PB|PS), price{close,date},
//     forward{period, per_share, basis:'own_model', source, build} 或
//            {period, per_share, basis:'named_source', source, source_date, extra_growth_on_source:false}
//       build（PE）：{shares, segments:[{label, revenue, gross_margin, opex_ratio, non_op_ratio, tax_rate, parent_share}], revenue_note}
//       build（PS）：{shares, revenue, revenue_note}；build（PB）：{shares, parent_equity, equity_note}
//     own_history{basis:'TTM'|'forward', start, end, low, median, high, source}
//     peers[{ticker, name, multiple, period, as_of, source}]（至少一家 period 與 forward.period 相同）
//     premium_discount{direction:'premium'|'discount'|'inline', reason}
//     scenarios[{label, multiple, multiple_basis:'same_period_forward', multiple_source, price, forward?}]
//       forward 可省略以沿用主情境；另填時需相同期間與完整來源／自建 build，不能只換一個 EPS 數字。
//     probability: null 或 {calibration_ref}
//   status=sensitivity_only：ticker, name, status, ruler, price, gap, sensitivity[{multiple, period, required_per_share}]
// 比率一律小數；營收與股數用同一單位（億元配億股），重算的 EPS 對不上就是單位或數字錯了。

export const FORWARD_VALUATION_SINCE_EPISODE = 61
export const FORWARD_VALUATION_METHOD_HEADING = '未來股價：前瞻獲利、同期間同業與近一年倍數'

const PLACEHOLDER = /(?:^|\b)(?:TODO|TBD|FIXME|__FILL__)(?:\b|$)|<N>|<[^>]+>/i
const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAY_ZH = ['日', '一', '二', '三', '四', '五', '六']
const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:\((Sun|Mon|Tue|Wed|Thu|Fri|Sat)\)|[（(](?:星期|週)([日一二三四五六])[）)])?$/u
const TTM_PERIOD = /TTM|LTM|近\s*(?:四|4)\s*季|過去\s*(?:四|4)\s*季|trailing|已實現|已公布/iu
const RULERS = new Set(['PE', 'PB', 'PS'])
const DAY_MS = 24 * 60 * 60 * 1000

// 「這不是合理價」是免責句，不是價格主張。先拿掉否定句再掃，避免把誠實標示誤判成要底稿。
const NEGATED_PRICE = /(?:不是|並非|不等於|不當成?|不能(?:當成?|叫做?|稱為?|寫成)|而非|非)\s*「?(?:合理(?:股價|價(?:格|位)?)|目標價|上緣價?|情境價)/gu
const FAIR_PRICE_SIGNALS = [
  /合理(?:股價|價(?:格|位)?)/u,
  /目標價/u,
  /上緣價|估值上緣/u,
  /情境價/u,
  /上(?:檔|漲)空間|潛在漲幅/u,
  /(?:本益比|股價淨值比|股價營收比|倍數|P\s*\/?\s*[EBS]|給|用|套|乘以?)[^。\n]{0,10}\d+(?:\.\d+)?\s*倍[^。\n]{0,12}(?:≈|約|＝|=|算出|得到|就是|等於|換算)\s*\d[\d,]*(?:\.\d+)?\s*元/iu,
  /(?:[×xX＊*]|乘以?)\s*\d+(?:\.\d+)?\s*倍\s*(?:≈|約|＝|=|就是|等於)\s*\d[\d,]*(?:\.\d+)?\s*元/u,
]
const FORWARD_BASIS_SIGNALS = [
  /(?:預估|前瞻|未來四季|明年|forward)\s*(?:的)?\s*(?:EPS|每股盈餘|本益比|P\s*\/?\s*E)/iu,
  /(?:EPS|每股盈餘)[^。\n]{0,8}[×xX＊*]\s*\d+(?:\.\d+)?\s*倍/iu,
]

// 區塊標籤換成換行：卡面每一行（標題、段落、表格列）各自是一句，價格才綁得到同一行點名的股票。
// <br> 與標題／同列儲存格保留單一換行；段落與獨立區塊結尾以空行隔開，避免跨段單位把前段日期誤判成數值區間。
const BLOCK_TAG = /<\/?(?:p|div|li|ul|ol|h[1-6]|br|hr|tr|td|th|table|thead|tbody|section|article|header|footer|figure|figcaption|blockquote|main|aside|nav|dt|dd)\b[^>]*>/giu
const PARAGRAPH_END_TAG = /<\/(?:p|div|li|tr|blockquote|section|article|figure|figcaption|dt|dd)\b[^>]*>/giu

export function htmlVisibleText(html) {
  const cleaned = String(html)
    .replace(/\r\n?/gu, '\n')
    .replace(/<!--[\s\S]*?-->/gu, ' ')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/giu, ' ')
  return cleaned
    .split(PARAGRAPH_END_TAG)
    .map((chunk) => chunk
      .replace(BLOCK_TAG, '\n')
      .replace(/<[^>]+>/gu, ' ')
      .replace(/&nbsp;/gu, ' ')
      .replace(/&times;/gu, '×')
      .replace(/&asymp;/gu, '≈')
      .replace(/&amp;/gu, '&')
      .replace(/&lt;/gu, '<')
      .replace(/&gt;/gu, '>')
      .replace(/[ \t]+/gu, ' ')
      .replace(/[ \t]*\n[\s]*/gu, '\n')
      .trim())
    .filter(Boolean)
    .join('\n\n')
}

// ── 公開文字裡的價格主張：每一句綁到底稿裡的哪一檔、寫了多少元 ──
//
// 第一輪只問「底稿裡有沒有任何一檔 priced」，所以一份完整的世芯底稿可以替「創意合理價 9000 元」放行，
// 也可以替「世芯-KY 合理價 9000 元」放行（底稿情境價是 3,734／4,667 元）。這裡改成逐句：
//   1. 找出說了合理價／目標價／情境價／上檔空間的子句（否定句先拿掉）；
//   2. 綁股票：子句裡訊號前最近點名的那檔 → 子句裡其他點名 → 同句或同段前文最近點名的 priced 底稿 → 其他點名；
//      名單只來自底稿逐檔與它們的 peers（peers 只是比較對象，被綁到就紅）；
//   3. 綁數字：訊號後面（沒有就整個子句）的「N 元」、訊號後緊接的裸數字（「目標價 9000」），以及後面沒有自己價格字眼、
//      也不是在講現價／獲利／營收的續句裡的「N 元」，都要等於綁到那檔的某個情境價（容差＝顯示捨入，最多 1%）；
//      同一子句點了好幾檔時，每個數字跟著它前面最近點名的那檔。現價與前瞻每股基礎也算合法的參照數字；
//      上檔空間的「N%」要等於某個情境價相對現價的漲跌幅（容差最多 0.5 個百分點）。
// 舊價格回顧：同一句有「當時／先前／回顧／開獎…」，且有一個早於 valuation.as_of 的明確日期，又沒有「現在／目前／今天…」，
// 才當成回顧不當新主張；缺任何一項就照新主張檢查（寧可擋，不讓「當時」兩個字變成萬用通行證）。
// 侷限（這是字面抽取，不是驗值保證）：只認上面列的價格字眼（「價值九千塊」「再漲一倍」「現價的 2.4 倍」都抽不到）；
// 中文數字價格直接擋、「9k」會被讀成 9 元；只認底稿與 peers 裡出現過的名稱（沒登記的股票只有在前文也沒點名
// 底稿股票時才會被擋，否則改由數字比對抓）；倍數本身不比對；沒有數字的價格說法只要求綁到的那檔是 priced。
const SENTENCE_BREAK = /[。！？!?\n]/u
const CLAUSE_BREAK = /[，；;]|,(?!\d{3}(?!\d))/u
const NUMBER_TOKEN = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/gu
const MONEY_TAIL = /^\s*(萬|千)?\s*(?:元|塊)/u
const MONEY_LINK = /^\s*(?:萬|千)?\s*(?:元|塊)?\s*(?:到|至|~|～|〜|–|—|－|-|、|／|\/)\s*$/u
const PERCENT_TAIL = /^\s*[%％]/u
// 「目標價 9000」「合理價約 3,931」：訊號後面只隔連接字就接一個數字、後面又不是倍／年／季這類單位，也當價格。
const BARE_GAP = /^\s*(?:約為|大約|約|為|是|上看|看到|看|落在|達|來到|[:：])?\s*$/u
const BARE_UNIT = /^\s*(?:倍|年|季|月|日|號|天|億|張|檔|家|次|成|名|[-/.])/u
const BARE_SCALE = /^\s*(萬|千)(?!\s*張)/u
const HAN_MONEY = /(?<!\d\s*)[零〇一二兩三四五六七八九十百千萬]+(?=\s*(?:元|塊))/gu
const HAN_AFTER_SIGNAL = /[零〇一二兩三四五六七八九十百千萬]{2,}(?!\s*(?:億|張|人|家|檔|次|倍|年|季|天|個))/gu
const UPSIDE_SIGNAL = /上(?:檔|漲)空間|潛在漲幅/u
// 價格主張後面的子句如果是在講現價、獲利或營收，就不是主張的延續（「世芯情境價 4,667 元，創意現價 7,900 元」）。
const REFERENCE_WORD = /現價|收盤|股價|今天|目前|EPS|每股|營收|淨利|毛利|市值|成本/iu
const RETRO_WORD = /當時|那時|先前|之前|原本|曾經?|回顧|開獎|去年|上週|上個?月/u
const NOW_WORD = /現在|目前|今天|如今|最新|本週|這週/u
const DATE_IN_TEXT = /(?<!\d)(?:(\d{4})\s*[-/年]\s*)?(\d{1,2})\s*([-/月])\s*(\d{1,2})(?!\d)/gu
const RANGE_UNIT_AFTER = /^\s*[倍xX%％個成元塊點天週月季年檔家張股次萬億兆]/u

function normalizeDigits(text) {
  return text
    .replace(/[０-９]/gu, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .replace(/(\d)，(?=\d{3}(?!\d))/gu, '$1,')
    .replace(/．/gu, '.')
}

function splitWithOffsets(text, pattern, offset = 0) {
  const parts = []
  const re = new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`)
  let last = 0
  for (const match of text.matchAll(re)) {
    parts.push({ text: text.slice(last, match.index), start: offset + last })
    last = match.index + match[0].length
  }
  parts.push({ text: text.slice(last), start: offset + last })
  return parts
}

function earliestMatch(text, patterns) {
  let best = null
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (match && (!best || match.index < best.index)) {
      best = { index: match.index, end: match.index + match[0].length, text: match[0].trim() }
    }
  }
  return best
}

function aliasesOf(name, ticker) {
  const aliases = []
  const full = String(name ?? '').normalize('NFKC').trim()
  if (full.length >= 2) aliases.push({ text: full, ticker: false })
  const bare = full.replace(/\s*[-－]\s*(?:KY|DR)$/iu, '').replace(/[*＊]$/u, '').trim()
  if (bare !== full && bare.length >= 2) aliases.push({ text: bare, ticker: false })
  const code = String(ticker ?? '').trim()
  if (/^\d{4,6}[A-Z]?$/u.test(code)) aliases.push({ text: code, ticker: true })
  return aliases
}

// 底稿逐檔先登記、peers 後登記；同一個名稱兩邊都有時算底稿那檔。
function claimEntries(subjects) {
  const entries = []
  const byAlias = new Map()
  const add = (entry) => {
    entries.push(entry)
    for (const alias of aliasesOf(entry.name, entry.ticker)) {
      if (!byAlias.has(alias.text)) byAlias.set(alias.text, { entry, ticker: alias.ticker })
    }
  }
  for (const subject of Array.isArray(subjects) ? subjects : []) {
    if (!isObject(subject)) continue
    add({ kind: subject.status === 'priced' ? 'priced' : 'unpriced', name: subject.name, ticker: subject.ticker, subject })
  }
  for (const subject of Array.isArray(subjects) ? subjects : []) {
    for (const peer of Array.isArray(subject?.peers) ? subject.peers : []) {
      if (isObject(peer)) add({ kind: 'peer', name: peer.name, ticker: peer.ticker, subject: null })
    }
  }
  return { entries, byAlias }
}

function findMentions(sentence, byAlias, offset) {
  const found = []
  for (const [text, { entry, ticker }] of byAlias) {
    let from = 0
    for (;;) {
      const at = sentence.indexOf(text, from)
      if (at < 0) break
      from = at + 1
      if (ticker && (/\d/u.test(sentence[at - 1] ?? '') || /\d/u.test(sentence[at + text.length] ?? ''))) continue
      found.push({ start: offset + at, end: offset + at + text.length, entry })
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const kept = []
  for (const mention of found) {
    if (kept.length && mention.start < kept.at(-1).end) continue
    kept.push(mention)
  }
  return kept
}

function halfUnit(digits) {
  const [integer, decimals = ''] = digits.replace(/,/gu, '').split('.')
  if (decimals) return 0.5 * 10 ** -decimals.length
  const zeros = integer.match(/0*$/u)[0].length
  return 0.5 * 10 ** Math.min(zeros, Math.max(integer.length - 1, 0))
}

// 子句裡的數字：「N 元」（含「2,868 到 4,755 元」「2,868、3,931 元」這種一個「元」管好幾個數字）、「N%」，
// 以及訊號後面緊接的裸數字。signalEnd 是訊號在子句裡的結尾位置；續句（訊號在前一個子句）不傳。
function clauseNumbers(clause, signalEnd = null) {
  const tokens = [...clause.text.matchAll(NUMBER_TOKEN)].map((match) => ({
    digits: match[0],
    at: match.index,
    end: match.index + match[0].length,
  }))
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    const token = tokens[index]
    const rest = clause.text.slice(token.end)
    const money = rest.match(MONEY_TAIL)
    if (money) {
      token.kind = 'money'
      token.scale = money[1] === '萬' ? 10000 : money[1] === '千' ? 1000 : 1
    } else if (PERCENT_TAIL.test(rest)) {
      token.kind = 'percent'
      token.scale = 1
    } else {
      const next = tokens[index + 1]
      if (next?.kind === 'money' && MONEY_LINK.test(clause.text.slice(token.end, next.at))) {
        token.kind = 'money'
        token.scale = next.scale
      }
    }
  }
  if (signalEnd !== null) {
    const bare = tokens.find((token) => token.at >= signalEnd)
    if (bare && !bare.kind && BARE_GAP.test(clause.text.slice(signalEnd, bare.at))) {
      const rest = clause.text.slice(bare.end)
      const scale = rest.match(BARE_SCALE)
      if (scale || !BARE_UNIT.test(rest)) {
        bare.kind = 'money'
        bare.scale = scale?.[1] === '萬' ? 10000 : scale?.[1] === '千' ? 1000 : 1
      }
    }
  }
  for (const token of tokens) {
    if (token.kind) {
      token.value = Number(token.digits.replace(/,/gu, '')) * token.scale
      token.half = halfUnit(token.digits) * token.scale
    }
  }
  return tokens.filter((token) => token.kind)
}

function hanMoneyIn(text, signalEnd = null) {
  const runs = [...text.matchAll(HAN_MONEY)].map((match) => match[0]).filter((run) => run.length >= 2 || /[十百千萬]/u.test(run))
  if (signalEnd !== null) {
    for (const match of text.slice(signalEnd).matchAll(HAN_AFTER_SIGNAL)) {
      if (/[百千萬]/u.test(match[0])) runs.push(match[0])
    }
  }
  return [...new Set(runs)]
}

function referenceMsOf(valuation) {
  if (typeof valuation?.as_of !== 'string') return null
  return parseDate(valuation.as_of, 'as_of', [])
}

const NEXT_YEAR_LOOKAHEAD_MS = 60 * DAY_MS

function validUtcDateMs(year, month, day) {
  const ms = Date.UTC(year, month - 1, day)
  const date = new Date(ms)
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return ms
}

function resolveNearestDateMs(yearText, month, day, referenceMs) {
  if (yearText) return validUtcDateMs(Number(yearText), month, day)
  const referenceYear = new Date(referenceMs).getUTCFullYear()
  const sameYearMs = validUtcDateMs(referenceYear, month, day)
  const prevYearMs = validUtcDateMs(referenceYear - 1, month, day)
  const nextYearMs = validUtcDateMs(referenceYear + 1, month, day)
  if (sameYearMs === null) {
    if (prevYearMs === null) return nextYearMs
    if (nextYearMs === null) return prevYearMs
    return referenceMs - prevYearMs < nextYearMs - referenceMs ? prevYearMs : nextYearMs
  }
  if (sameYearMs >= referenceMs) {
    return prevYearMs !== null && referenceMs - prevYearMs < sameYearMs - referenceMs
      ? prevYearMs
      : sameYearMs
  }
  return nextYearMs !== null && nextYearMs - referenceMs <= NEXT_YEAR_LOOKAHEAD_MS
    ? nextYearMs
    : sameYearMs
}

function isRetrospective(sentence, referenceMs, paragraph = sentence, partStart = 0) {
  if (referenceMs === null || !RETRO_WORD.test(sentence) || NOW_WORD.test(sentence)) return false
  for (const match of sentence.matchAll(DATE_IN_TEXT)) {
    const after = paragraph.slice(partStart + match.index + match[0].length)
    if (!match[1] && match[3] !== '月' && RANGE_UNIT_AFTER.test(after)) continue
    const ms = resolveNearestDateMs(match[1], Number(match[2]), Number(match[4]), referenceMs)
    if (ms !== null && ms < referenceMs) return true
  }
  return false
}

// 回傳每一個價格主張子句（含綁到的那檔與數字），以及被當成舊價格回顧略過的句子。
function scanPriceClaims(texts, { subjects = null, referenceMs = null } = {}) {
  const { byAlias } = claimEntries(subjects)
  const claims = []
  const bases = []
  const retrospective = []
  for (const raw of texts) {
    if (typeof raw !== 'string' || !raw) continue
    const text = normalizeDigits(raw.replace(/\r\n?/gu, '\n').replace(/<!--[\s\S]*?-->/gu, ' '))
    for (const paragraph of text.split(/\n[ \t]*\n/u)) {
      const history = []
      for (const part of splitWithOffsets(paragraph, SENTENCE_BREAK)) {
        // 否定句換成等長空白，位置不動，點名與訊號的前後關係才算得準。
        const sentence = part.text.replace(NEGATED_PRICE, (match) => ' '.repeat(match.length))
        if (!sentence.trim()) continue
        const mentions = findMentions(sentence, byAlias, 0)
        const basis = earliestMatch(sentence, FORWARD_BASIS_SIGNALS)
        const allClauses = splitWithOffsets(sentence, CLAUSE_BREAK)
          .map((clause) => ({ ...clause, signal: earliestMatch(clause.text, FAIR_PRICE_SIGNALS) }))
        const clauses = allClauses.filter((clause) => clause.signal)
        const mentionsIn = (clause) => mentions.filter((mention) => mention.start >= clause.start && mention.end <= clause.start + clause.text.length)
        if ((basis || clauses.length) && isRetrospective(sentence, referenceMs, paragraph, part.start)) {
          retrospective.push(sentence.trim())
        } else {
          if (basis) bases.push(basis.text)
          for (const clause of clauses) {
            const end = clause.start + clause.text.length
            const signalAt = clause.start + clause.signal.index
            const inside = mentionsIn(clause)
            const before = inside.filter((mention) => mention.start < signalAt)
            let bound = before.at(-1)?.entry ?? inside[0]?.entry ?? null
            if (!bound) {
              const context = [
                ...mentions.filter((mention) => mention.end <= clause.start).reverse(),
                ...mentions.filter((mention) => mention.start >= end),
                ...history.flatMap((earlier) => [...earlier].reverse()),
              ].map((mention) => mention.entry)
              bound = context.find((entry) => entry.kind === 'priced') ?? context[0] ?? null
            }
            const upside = UPSIDE_SIGNAL.test(clause.text)
            const numbers = clauseNumbers(clause, clause.signal.end)
            const after = numbers.filter((number) => number.at >= clause.signal.index)
            let claimed = after.length ? after : numbers
            // 同一子句點了好幾檔（「合理價：世芯 3,931 元、創意 9,000 元」）：每個數字跟著它前面最近點名的那檔。
            for (const number of claimed) {
              number.entry = inside.filter((mention) => mention.start < clause.start + number.at).at(-1)?.entry ?? bound
            }
            let hanMoney = hanMoneyIn(clause.text, clause.signal.end)
            let quotedText = clause.text.trim()
            // 續句：「世芯合理價比創意低，約 9,000 元」「世芯合理價 4,667 元，創意 9,000 元」。
            // 後面的子句沒有自己的價格字眼、也不是在講現價／獲利／營收，又寫了「N 元」，就算同一個主張；
            // 數字跟著該子句裡前面最近點名的那檔，沒點名就跟主張那檔。碰到第一個沒有價格數字的子句就停。
            for (let index = allClauses.indexOf(clause) + 1; index < allClauses.length; index += 1) {
              const next = allClauses[index]
              if (next.signal || REFERENCE_WORD.test(next.text)) break
              const more = clauseNumbers(next).filter((number) => number.kind === 'money' || upside)
              const moreHan = hanMoneyIn(next.text)
              if (!more.length && !moreHan.length) break
              const nextMentions = mentionsIn(next)
              for (const number of more) {
                number.entry = nextMentions.filter((mention) => mention.start < next.start + number.at).at(-1)?.entry ?? bound
              }
              claimed = [...claimed, ...more]
              hanMoney = [...hanMoney, ...moreHan]
              quotedText = `${quotedText}，${next.text.trim()}`
            }
            claims.push({ clause: quotedText, signal: clause.signal.text, entry: bound, upside, numbers: claimed, hanMoney })
          }
        }
        if (mentions.length) history.unshift(mentions)
      }
    }
  }
  return { claims, bases, retrospective }
}

export function forwardPriceClaims(texts, { referenceDate = null } = {}) {
  const referenceMs = referenceDate ? parseDate(referenceDate, 'referenceDate', []) : null
  const { claims, bases } = scanPriceClaims(texts, { referenceMs })
  const hits = [...claims.map((claim) => claim.signal), ...bases]
  return { any: hits.length > 0, fairPrice: claims.length > 0, hits: [...new Set(hits)].slice(0, 3) }
}

function entryLabel(entry) {
  return entry.ticker ? `${entry.name}（${entry.ticker}）` : String(entry.name)
}

function formatPrice(value) {
  return Number(value.toFixed(2)).toLocaleString('en-US')
}

// 一個價格主張子句綁到底稿：股票要是 priced 的那一檔，數字要是那一檔算得出來的數。
function claimErrors(claim, label, pricedNames) {
  const quoted = `「${claim.clause.length > 48 ? `${claim.clause.slice(0, 48)}…` : claim.clause}」`
  const groups = new Map()
  for (const number of claim.numbers) {
    if (!groups.has(number.entry)) groups.set(number.entry, [])
    groups.get(number.entry).push(number)
  }
  if (!groups.has(claim.entry) && (!claim.numbers.length || claim.hanMoney.length)) groups.set(claim.entry, [])
  for (const [entry, numbers] of groups) {
    const error = entryClaimError({ claim, entry, numbers, hanMoney: entry === claim.entry ? claim.hanMoney : [], quoted, label, pricedNames })
    if (error) return error
  }
  return null
}

function entryClaimError({ claim, entry, numbers, hanMoney, quoted, label, pricedNames }) {
  if (!entry) {
    if (!numbers.length && !hanMoney.length) return null
    return `${label} ${quoted} 說了價格，但同一句與同段前文都沒點名底稿裡的股票（priced：${pricedNames || '無'}）；在句中寫出股票名稱或代號，或替它補一份底稿`
  }
  if (entry.kind === 'peer') {
    return `${label} ${quoted} 是在講 ${entryLabel(entry)} 的價格，但它只在 peers 裡當比較對象，method_by_subject 沒有它自己的 priced 底稿；另一檔的完整底稿不能替它放行`
  }
  if (entry.kind !== 'priced') {
    return `${label} ${quoted} 是在講 ${entryLabel(entry)} 的價格，但它的底稿是 status=${entry.subject?.status}；缺前瞻獲利或同期間同業時只講現價反推的條件敏感度，不出合理價／目標價／情境價`
  }
  if (hanMoney.length) {
    return `${label} ${quoted} 的價格寫成中文數字（${hanMoney.join('、')}），對不到底稿；請改阿拉伯數字`
  }
  const subject = entry.subject
  const scenarioPrices = (Array.isArray(subject.scenarios) ? subject.scenarios : [])
    .map((scenario) => scenario?.price)
    .filter(positive)
  const references = [subject.price?.close, subject.forward?.per_share, ...(Array.isArray(subject.scenarios) ? subject.scenarios : []).map((scenario) => scenario?.forward?.per_share)].filter(positive)
  const closePrice = positive(subject.price?.close) ? subject.price.close : null
  for (const number of numbers) {
    if (number.kind === 'money') {
      const matches = (target) => Math.abs(number.value - target) <= Math.max(0.5, Math.min(number.half, target * 0.01))
      if (!scenarioPrices.some(matches) && !references.some(matches)) {
        return `${label} ${quoted} 寫 ${entryLabel(entry)} ${number.digits}${number.scale === 10000 ? '萬' : number.scale === 1000 ? '千' : ''} 元，但底稿 scenarios 的情境價只有 ${scenarioPrices.map(formatPrice).join('／') || '無'} 元；公開數字要等於底稿算出來的情境價`
      }
    } else if (claim.upside && closePrice) {
      const moves = scenarioPrices.map((price) => Math.abs((price / closePrice - 1) * 100))
      const tolerance = Math.max(0.05, Math.min(number.half, 0.5))
      if (!moves.some((move) => Math.abs(number.value - move) <= tolerance)) {
        return `${label} ${quoted} 寫 ${entryLabel(entry)} ${number.digits}%，但底稿情境價相對現價 ${formatPrice(closePrice)} 元只有 ${moves.map((move) => `${move.toFixed(1)}%`).join('／') || '無'}`
      }
    }
  }
  return null
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function ready(value, min = 2) {
  return typeof value === 'string' && value.trim().length >= min && !PLACEHOLDER.test(value)
}

function positive(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

function keysExactly(value, wanted, label, errors) {
  if (!isObject(value)) {
    errors.push(`${label} 必須是 object`)
    return false
  }
  const actual = Object.keys(value).sort()
  const expected = [...wanted].sort()
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    errors.push(`${label} 欄位必須精確等於 ${expected.join('/')}；實為 ${actual.join('/') || '空'}`)
    return false
  }
  return true
}

function parseDate(value, label, errors) {
  if (typeof value !== 'string') {
    errors.push(`${label} 必須是 YYYY-MM-DD(Ddd) 日期`)
    return null
  }
  const match = value.trim().match(DATE)
  if (!match) {
    errors.push(`${label} 格式須為 YYYY-MM-DD 或 YYYY-MM-DD(Fri)／YYYY-MM-DD（星期五）：${value}`)
    return null
  }
  const [, y, m, d, en, zh] = match
  const ms = Date.UTC(Number(y), Number(m) - 1, Number(d))
  const date = new Date(ms)
  if (date.getUTCFullYear() !== Number(y) || date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(d)) {
    errors.push(`${label} 不是有效日期：${value}`)
    return null
  }
  const weekday = date.getUTCDay()
  if (en && WEEKDAY_EN[weekday] !== en) errors.push(`${label} 星期不符：${y}-${m}-${d} 是 ${WEEKDAY_EN[weekday]}`)
  if (zh && WEEKDAY_ZH[weekday] !== zh) errors.push(`${label} 星期不符：${y}-${m}-${d} 是星期${WEEKDAY_ZH[weekday]}`)
  return ms
}

export function normalizePeriod(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[–—~〜～至到]/gu, '-')
    .toUpperCase()
}

function close(actual, expected, { abs, rel }) {
  return Math.abs(actual - expected) <= Math.max(abs, Math.abs(expected) * rel)
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

// 自建前瞻：課程緯創算例同一條鏈。每一段各自算歸母淨利再相加，不把單季乘四、不拿營收年增率乘 EPS。
function inspectBuild(subject, label, errors) {
  const { ruler, forward } = subject
  const build = forward.build
  if (ruler === 'PE') {
    if (!keysExactly(build, ['shares', 'segments', 'revenue_note'], `${label}.forward.build`, errors)) return
    if (!positive(build.shares)) errors.push(`${label}.forward.build.shares 必須是正數（與營收同單位，例如億股配億元）`)
    if (!ready(build.revenue_note, 8)) errors.push(`${label}.forward.build.revenue_note 要寫哪幾個月是已公布實績、哪幾段是假設`)
    if (!Array.isArray(build.segments) || !build.segments.length) {
      errors.push(`${label}.forward.build.segments 至少一段`)
      return
    }
    let parentNet = 0
    let segmentsOk = true
    build.segments.forEach((segment, index) => {
      const at = `${label}.forward.build.segments[${index}]`
      if (!keysExactly(segment, ['label', 'revenue', 'gross_margin', 'opex_ratio', 'non_op_ratio', 'tax_rate', 'parent_share'], at, errors)) {
        segmentsOk = false
        return
      }
      const bad = []
      if (!ready(segment.label, 1)) bad.push('label')
      if (!positive(segment.revenue)) bad.push('revenue')
      if (!finite(segment.gross_margin) || segment.gross_margin <= -1 || segment.gross_margin >= 1) bad.push('gross_margin')
      if (!finite(segment.opex_ratio) || segment.opex_ratio < 0 || segment.opex_ratio >= 1) bad.push('opex_ratio')
      if (!finite(segment.non_op_ratio) || Math.abs(segment.non_op_ratio) >= 1) bad.push('non_op_ratio')
      if (!finite(segment.tax_rate) || segment.tax_rate < 0 || segment.tax_rate >= 1) bad.push('tax_rate')
      if (!finite(segment.parent_share) || segment.parent_share <= 0 || segment.parent_share > 1) bad.push('parent_share')
      if (bad.length) {
        errors.push(`${at} 數值無效：${bad.join('、')}（比率用小數，例如毛利率 5.5% 寫 0.055）`)
        segmentsOk = false
        return
      }
      const pretax = segment.revenue * (segment.gross_margin - segment.opex_ratio + segment.non_op_ratio)
      parentNet += pretax * (1 - segment.tax_rate) * segment.parent_share
    })
    if (!segmentsOk || !positive(build.shares) || !positive(forward.per_share)) return
    const eps = parentNet / build.shares
    if (!close(eps, forward.per_share, { abs: 0.01, rel: 0.005 })) {
      errors.push(`${label}.forward.per_share=${forward.per_share} 與 build 重算的 ${eps.toFixed(4)} 對不上；每股盈餘要由營收→毛利→費用→業外→稅→歸母→股數乘出來，不能另外填`)
    }
    return
  }
  if (ruler === 'PS') {
    if (!keysExactly(build, ['shares', 'revenue', 'revenue_note'], `${label}.forward.build`, errors)) return
    if (!positive(build.shares) || !positive(build.revenue)) {
      errors.push(`${label}.forward.build.shares／revenue 必須是正數`)
      return
    }
    if (!ready(build.revenue_note, 8)) errors.push(`${label}.forward.build.revenue_note 要寫哪幾個月是已公布實績、哪幾段是假設`)
    if (positive(forward.per_share) && !close(build.revenue / build.shares, forward.per_share, { abs: 0.01, rel: 0.005 })) {
      errors.push(`${label}.forward.per_share 與 revenue÷shares=${(build.revenue / build.shares).toFixed(4)} 對不上`)
    }
    return
  }
  if (!keysExactly(build, ['shares', 'parent_equity', 'equity_note'], `${label}.forward.build`, errors)) return
  if (!positive(build.shares) || !positive(build.parent_equity)) {
    errors.push(`${label}.forward.build.shares／parent_equity 必須是正數`)
    return
  }
  if (!ready(build.equity_note, 8)) errors.push(`${label}.forward.build.equity_note 要寫期末淨值怎麼推（期初淨值＋保留盈餘－股利）`)
  if (positive(forward.per_share) && !close(build.parent_equity / build.shares, forward.per_share, { abs: 0.01, rel: 0.005 })) {
    errors.push(`${label}.forward.per_share 與 parent_equity÷shares=${(build.parent_equity / build.shares).toFixed(4)} 對不上`)
  }
}

function inspectPrice(subject, label, errors) {
  if (!keysExactly(subject.price, ['close', 'date'], `${label}.price`, errors)) return null
  if (!positive(subject.price.close)) errors.push(`${label}.price.close 必須是正數`)
  return parseDate(subject.price.date, `${label}.price.date`, errors)
}

// 情境可有自己的完整前瞻來源；沿用相同來源／期間與自建獲利鏈驗證。
function inspectForwardData(subject, label, errors, priceMs) {
  const forward = subject.forward
  const forwardKeys = forward?.basis === 'own_model'
    ? ['period', 'per_share', 'basis', 'source', 'build']
    : ['period', 'per_share', 'basis', 'source', 'source_date', 'extra_growth_on_source']
  if (keysExactly(forward, forwardKeys, `${label}.forward`, errors)) {
    if (!ready(forward.period)) errors.push(`${label}.forward.period 未填`)
    else if (TTM_PERIOD.test(forward.period)) errors.push(`${label}.forward.period=${forward.period} 是已發生期間；談未來股價要用未來四季或明確的未來年度`)
    if (!positive(forward.per_share)) errors.push(`${label}.forward.per_share 必須是正數`)
    if (!ready(forward.source, 6)) errors.push(`${label}.forward.source 要指到研究包 anchor 或原始來源網址`)
    if (forward.basis === 'own_model') inspectBuild(subject, label, errors)
    else if (forward.basis === 'named_source') {
      const sourceMs = parseDate(forward.source_date, `${label}.forward.source_date`, errors)
      if (sourceMs !== null && priceMs !== null && sourceMs > priceMs) errors.push(`${label}.forward.source_date 晚於價格日，不能拿後來的預估回填`)
      if (forward.extra_growth_on_source !== false) {
        errors.push(`${label}.forward.extra_growth_on_source 必須是 false：具名預估已含成長，要再加放量就改用 own_model 自建整條鏈，不在共識上再疊一次`)
      }
    } else errors.push(`${label}.forward.basis 只允許 own_model／named_source`)
  }

  return forward
}

function inspectPriced(subject, label, errors) {
  if (!keysExactly(subject, ['ticker', 'name', 'status', 'ruler', 'price', 'forward', 'own_history', 'peers', 'premium_discount', 'scenarios', 'probability'], label, errors)) return
  const priceMs = inspectPrice(subject, label, errors)

  const forward = inspectForwardData(subject, label, errors, priceMs)

  const history = subject.own_history
  if (keysExactly(history, ['basis', 'start', 'end', 'low', 'median', 'high', 'source'], `${label}.own_history`, errors)) {
    if (!['TTM', 'forward'].includes(history.basis)) errors.push(`${label}.own_history.basis 只允許 TTM／forward（標清楚是已發生還是前瞻倍數）`)
    const startMs = parseDate(history.start, `${label}.own_history.start`, errors)
    const endMs = parseDate(history.end, `${label}.own_history.end`, errors)
    if (startMs !== null && endMs !== null && endMs - startMs < 300 * DAY_MS) errors.push(`${label}.own_history 區間不到近一年（至少 300 天）`)
    if (endMs !== null && priceMs !== null && (endMs > priceMs || priceMs - endMs > 31 * DAY_MS)) {
      errors.push(`${label}.own_history.end 必須在價格日前 31 天內，不能用舊區間或價格日之後的資料`)
    }
    if (![history.low, history.median, history.high].every(positive) || !(history.low <= history.median && history.median <= history.high)) {
      errors.push(`${label}.own_history 必須 0 < low ≤ median ≤ high`)
    }
    if (!ready(history.source, 6)) errors.push(`${label}.own_history.source 未填`)
  }

  const samePeriodPeers = []
  if (!Array.isArray(subject.peers) || !subject.peers.length) {
    errors.push(`${label}.peers 至少一家同業`)
  } else {
    subject.peers.forEach((peer, index) => {
      const at = `${label}.peers[${index}]`
      if (!keysExactly(peer, ['ticker', 'name', 'multiple', 'period', 'as_of', 'source'], at, errors)) return
      if (!ready(peer.ticker, 1) || !ready(peer.name, 1)) errors.push(`${at} ticker／name 未填`)
      if (String(peer.ticker) === String(subject.ticker)) errors.push(`${at} 不能拿自己當同業`)
      if (!positive(peer.multiple)) errors.push(`${at}.multiple 必須是正數`)
      if (!ready(peer.source, 6)) errors.push(`${at}.source 未填`)
      const asOfMs = parseDate(peer.as_of, `${at}.as_of`, errors)
      if (asOfMs !== null && priceMs !== null && (asOfMs > priceMs || priceMs - asOfMs > 31 * DAY_MS)) {
        errors.push(`${at}.as_of 必須在價格日前 31 天內`)
      }
      if (positive(peer.multiple) && normalizePeriod(peer.period) === normalizePeriod(forward?.period)) samePeriodPeers.push(peer)
    })
    if (!samePeriodPeers.length) {
      errors.push(`${label}.peers 沒有任何一家與 forward.period=${forward?.period} 同期間；同業 TTM 倍數只能當背景，缺同期間同業就改 status=sensitivity_only 並寫 gap`)
    }
  }

  const scenarios = Array.isArray(subject.scenarios) ? subject.scenarios : []
  if (!scenarios.length) errors.push(`${label}.scenarios 至少一個情境`)
  const labels = new Set()
  const multiples = []
  scenarios.forEach((scenario, index) => {
    const at = `${label}.scenarios[${index}]`
    const hasForward = Object.hasOwn(scenario ?? {}, 'forward')
    const scenarioKeys = ['label', 'multiple', 'multiple_basis', 'multiple_source', 'price']
    if (hasForward) scenarioKeys.push('forward')
    if (!keysExactly(scenario, scenarioKeys, at, errors)) return
    const scenarioForward = hasForward
      ? inspectForwardData({ ...subject, forward: scenario.forward }, at, errors, priceMs)
      : forward
    if (hasForward && normalizePeriod(scenarioForward?.period) !== normalizePeriod(forward?.period)) {
      errors.push(`${at}.forward.period 必須與本檔 forward.period=${forward?.period} 相同，不能在情境內換估值年度`)
    }
    if (!ready(scenario.label, 1)) errors.push(`${at}.label 未填`)
    else if (labels.has(scenario.label)) errors.push(`${at}.label 重複：${scenario.label}`)
    labels.add(scenario.label)
    if (scenario.multiple_basis === 'ttm') {
      errors.push(`${at}.multiple_basis=ttm：TTM 倍數不可直接乘前瞻每股基礎；改用同期間的前瞻倍數`)
    } else if (scenario.multiple_basis !== 'same_period_forward') {
      errors.push(`${at}.multiple_basis 只允許 same_period_forward`)
    }
    if (!ready(scenario.multiple_source, 6)) errors.push(`${at}.multiple_source 要寫這個倍數從哪來（同期間同業、外部同期間估值或自己的壓力假設）`)
    if (!positive(scenario.multiple) || !positive(scenario.price)) {
      errors.push(`${at}.multiple／price 必須是正數`)
      return
    }
    multiples.push(scenario.multiple)
    if (positive(scenarioForward?.per_share) && !close(scenarioForward.per_share * scenario.multiple, scenario.price, { abs: 0.5, rel: 0.005 })) {
      errors.push(`${at}.price=${scenario.price} 不等於 ${hasForward ? '情境 ' : ''}forward.per_share×multiple=${(scenarioForward.per_share * scenario.multiple).toFixed(2)}；價格須由該情境有來源的同期間每股基礎乘倍數`)
    }
  })

  const premium = subject.premium_discount
  if (keysExactly(premium, ['direction', 'reason'], `${label}.premium_discount`, errors)) {
    if (!['premium', 'discount', 'inline'].includes(premium.direction)) errors.push(`${label}.premium_discount.direction 只允許 premium／discount／inline`)
    if (!ready(premium.reason, 20)) errors.push(`${label}.premium_discount.reason 至少要講成長、產品、客戶或風險哪一項造成差距`)
    if (samePeriodPeers.length) {
      const names = samePeriodPeers.flatMap((peer) => [String(peer.ticker), String(peer.name)])
      if (typeof premium.reason === 'string' && !names.some((name) => name && premium.reason.includes(name))) {
        errors.push(`${label}.premium_discount.reason 要點名至少一家同期間同業（${samePeriodPeers.map((peer) => peer.name).join('、')}），說清楚跟誰比`)
      }
      if (multiples.length) {
        const peerMedian = median(samePeriodPeers.map((peer) => peer.multiple))
        const top = Math.max(...multiples)
        const expected = top > peerMedian * 1.05 ? 'premium' : top < peerMedian * 0.95 ? 'discount' : 'inline'
        if (premium.direction !== expected) {
          errors.push(`${label}.premium_discount.direction=${premium.direction}，但最高情境倍數 ${top} 對同期間同業中位 ${peerMedian.toFixed(2)} 是 ${expected}；方向要照實寫，再解釋為何值得`)
        }
      }
    }
  }

  if (subject.probability !== null) {
    if (!keysExactly(subject.probability, ['calibration_ref'], `${label}.probability`, errors) || !ready(subject.probability.calibration_ref, 6)) {
      errors.push(`${label}.probability 沒有校準紀錄就必須是 null（機率如實寫未知）`)
    }
  }
}

function inspectSensitivity(subject, label, errors) {
  if (!keysExactly(subject, ['ticker', 'name', 'status', 'ruler', 'price', 'gap', 'sensitivity'], label, errors)) return
  inspectPrice(subject, label, errors)
  if (!ready(subject.gap, 10)) errors.push(`${label}.gap 要寫缺的是前瞻獲利、同期間同業還是兩者，以及去哪裡補`)
  if (!Array.isArray(subject.sensitivity) || !subject.sensitivity.length) {
    errors.push(`${label}.sensitivity 至少一列（現價 ÷ 倍數 ＝ 需要的每股基礎）`)
    return
  }
  subject.sensitivity.forEach((row, index) => {
    const at = `${label}.sensitivity[${index}]`
    if (!keysExactly(row, ['multiple', 'period', 'required_per_share'], at, errors)) return
    if (!ready(row.period)) errors.push(`${at}.period 要標清楚倍數是哪一段期間的`)
    if (!positive(row.multiple) || !positive(row.required_per_share)) {
      errors.push(`${at}.multiple／required_per_share 必須是正數`)
      return
    }
    if (positive(subject.price?.close) && !close(subject.price.close / row.multiple, row.required_per_share, { abs: 0.01, rel: 0.005 })) {
      errors.push(`${at}.required_per_share 應為 price.close÷multiple=${(subject.price.close / row.multiple).toFixed(2)}`)
    }
  })
}

export function inspectForwardSubject(subject, label = 'method_by_subject[0]') {
  const errors = []
  if (!isObject(subject)) return [`${label} 必須是 object`]
  if (!ready(String(subject.ticker ?? ''), 1) || !ready(subject.name, 1)) errors.push(`${label} ticker／name 未填`)
  if (!RULERS.has(subject.ruler)) errors.push(`${label}.ruler 只允許 PE／PB／PS（一檔一把主尺，不混用）`)
  if (subject.status === 'priced') inspectPriced(subject, label, errors)
  else if (subject.status === 'sensitivity_only') inspectSensitivity(subject, label, errors)
  else errors.push(`${label}.status 只允許 priced／sensitivity_only`)
  return errors
}

// valuation：audience-brief 的 conditional_topics.valuation；texts：要掃的公開文字（brief 句子、draft、卡面）。
export function inspectForwardValuation({ valuation, texts = [], label = 'valuation' }) {
  const subjects = valuation?.method_by_subject
  const structured = Array.isArray(subjects)
  const { claims, bases } = scanPriceClaims(texts, {
    subjects: structured ? subjects : null,
    referenceMs: referenceMsOf(valuation),
  })
  const hits = [...new Set([...claims.map((claim) => claim.signal), ...bases])].slice(0, 3)
  if (!hits.length && !structured) return []
  const quoted = hits.map((hit) => `「${hit}」`).join('、')
  if (hits.length && valuation?.applies !== true) {
    return [`${label} 談到未來股價（${quoted}），conditional_topics.valuation.applies 必須是 true 並附逐檔底稿`]
  }
  if (!structured) {
    return [`${label} 談到未來股價（${quoted}），valuation.method_by_subject 必須是逐檔結構化底稿陣列；寫法見 editorial-method.md〈${FORWARD_VALUATION_METHOD_HEADING}〉`]
  }
  const errors = []
  if (!subjects.length) errors.push('valuation.method_by_subject 不得是空陣列')
  subjects.forEach((subject, index) => errors.push(...inspectForwardSubject(subject, `method_by_subject[${index}]`)))
  const pricedNames = subjects.filter((subject) => subject?.status === 'priced').map((subject) => subject.name).join('、')
  let unboundWithoutNumber = null
  for (const claim of claims) {
    if (!claim.entry && !claim.numbers.length && !claim.hanMoney.length) {
      unboundWithoutNumber ??= claim
      continue
    }
    const error = claimErrors(claim, label, pricedNames)
    if (error) errors.push(error)
  }
  // 沒點名也沒數字的價格說法（「合理價要看未來獲利」）綁不到股票，沿用第一輪：至少要有一檔 priced。
  if (unboundWithoutNumber && !pricedNames) {
    errors.push(`${label} 說了價格結論（「${unboundWithoutNumber.signal}」），但沒有任何一檔是 status=priced；缺前瞻獲利或同期間同業時只講現價反推的條件敏感度，不出合理價／目標價／情境價`)
  }
  return [...new Set(errors)]
}
