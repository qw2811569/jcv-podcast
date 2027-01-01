/**
 * Assembly and writing of all 6-選股料-* files matching build-ambush-data.py byte-for-byte.
 */
import fs from 'node:fs'
import path from 'node:path'
import { sha256 } from '../market-fetch.mjs'
import { rule } from '../shared-rules.mjs'
import {
  dec,
  decAdd,
  decFromInt,
  decSub,
  fmtDec,
  fmtPlain,
  fmtPrice,
  fmtRatio,
  fmtYoy,
  NO,
  sharesToLots,
  weeklyChangeAndBucket,
} from './decimal.mjs'
import {
  addIsoDays,
  cleanWs,
  compareCodePoint,
  compareTuple,
  fmtDaySpan,
  mdDate,
  parseRocDate,
  prevCalendarMonth,
  pyJsonDumps,
  serializeCsv,
  sliceCodePoints,
  wdLabel,
  wdShort,
} from './format.mjs'
import { isRecord } from './parsers.mjs'

/**
 * @typedef {import('./decimal.mjs').Dec} Dec
 * @typedef {import('./parsers.mjs').QuoteEntry} QuoteEntry
 * @typedef {import('./parsers.mjs').FlowEntry} FlowEntry
 * @typedef {import('./parsers.mjs').IncEntry} IncEntry
 * @typedef {import('./parsers.mjs').DisposalRow} DisposalRow
 * @typedef {{ name: string, sha256: string, rows: number }} FileMeta
 * @typedef {Record<string, unknown>} SourceRecord
 * @typedef {Array<string | number>} CsvRow
 */

const AMBUSH_DATA_SCHEMA = rule('versions.ambush_data')
const STOCK_4_RE = /^[1-9]\d{3}$/u
const ZERO_DEC = decFromInt(0)

/** @type {Readonly<Record<number, string>>} */
export const Q_LABEL = { 1: '第一季', 2: '第二季', 3: '第三季', 4: '第四季' }
/** @type {Readonly<Record<number, string>>} */
const CUM_LABEL = { 2: '上半年', 3: '前三季', 4: '全年' }

/**
 * @param {string} filePath
 * @param {readonly string[]} header
 * @param {readonly CsvRow[]} rows
 * @returns {FileMeta}
 */
export function writeCsv(filePath, header, rows) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const raw = serializeCsv(header, rows)
  fs.writeFileSync(filePath, raw)
  return { name: path.basename(filePath), sha256: sha256(raw), rows: rows.length }
}

/**
 * @param {SourceRecord[]} sources
 * @param {string} field
 * @param {string} errMsg
 * @returns {void}
 */
export function markSourceFailed(sources, field, errMsg) {
  for (let i = sources.length - 1; i >= 0; i -= 1) {
    const item = sources[i]
    if (item && item['欄位'] === field) {
      item['狀態'] = 'failed'
      item['原因'] = errMsg
      break
    }
  }
}

/**
 * @param {readonly string[]} head
 * @param {readonly CsvRow[]} rows
 * @returns {Map<string, Record<string, string | number>>}
 */
function rowsByCode(head, rows) {
  /** @type {Map<string, Record<string, string | number>>} */
  const map = new Map()
  for (const r of rows) {
    /** @type {Record<string, string | number>} */
    const obj = {}
    for (let i = 0; i < head.length; i += 1) {
      const k = head[i]
      if (k !== undefined) obj[k] = r[i] ?? ''
    }
    map.set(String(r[0] ?? ''), obj)
  }
  return map
}

/**
 * @param {unknown} raw
 * @returns {string}
 */
function stripHtmlTags(raw) {
  return String(raw ?? '').replace(/<[^>]+>/gu, '')
}

/**
 * @typedef {{
 *   out: string,
 *   airDate: string,
 *   d0: string,
 *   d1: string,
 *   settleEndDate: string,
 *   weekDays: string[],
 *   windowDays: string[],
 *   windowSet: Set<string>,
 *   episode: string | null,
 *   feedNumber: number,
 *   fetchDay: string,
 *   tsNow: () => string,
 *   q0: Map<string, QuoteEntry>,
 *   q1: Map<string, QuoteEntry>,
 *   co: Map<string, [string, '上市' | '上櫃']>,
 *   rev: Map<string, Record<string, unknown>>,
 *   revYm: [number, number] | null,
 *   twseFl: Map<string, Map<string, FlowEntry>>,
 *   tpexFl: Map<string, Map<string, FlowEntry>>,
 *   twseOkDays: Set<string>,
 *   tpexOkDays: Set<string>,
 *   twseFlowComplete: boolean,
 *   tpexFlowComplete: boolean,
 *   institutionalComplete: boolean,
 *   exw: Map<string, string>,
 *   exwLFailed: boolean,
 *   exL: unknown,
 *   exO: unknown,
 *   ev: Set<string>,
 *   evTuples: Array<[string, string, string, string, string, string]>,
 *   mtgL: unknown,
 *   mtgO: unknown,
 *   newsL: unknown,
 *   newsO: unknown,
 *   inc: Map<string, IncEntry>,
 *   curY: number,
 *   curQ: number,
 *   disposalRows: DisposalRow[],
 *   disposalMissing: string[],
 *   twsePunishDate: string | null,
 *   twsePunishHasUpdate: boolean,
 *   tpexDispDate: string | null,
 *   punishL: unknown,
 *   sources: SourceRecord[],
 *   urls: {
 *     twseExNextSrc: string,
 *     tpexEx: string,
 *     twseMtg: string,
 *     tpexMtg: string,
 *     twseNews: string,
 *     tpexNews: string,
 *   },
 *   replay: {
 *     firstDir: string,
 *     firstMeta: { files: Record<string, FileMeta> },
 *     t86FetchedAt: string,
 *   } | null,
 * }} AssembleContext
 */

/**
 * Assemble and write all 6-選股料-* files (writing 0-資料說明.json last).
 * @param {AssembleContext} ctx
 * @returns {Record<string, unknown>}
 */
export function assembleOutputs(ctx) {
  const {
    out,
    airDate,
    d0,
    d1,
    settleEndDate,
    weekDays,
    windowDays,
    windowSet,
    episode,
    feedNumber,
    fetchDay,
    tsNow,
    q0,
    q1,
    co,
    rev,
    revYm,
    twseFl,
    tpexFl,
    twseOkDays,
    tpexOkDays,
    twseFlowComplete,
    tpexFlowComplete,
    institutionalComplete,
    exw,
    exwLFailed,
    exL,
    exO,
    ev,
    evTuples,
    mtgL,
    mtgO,
    newsL,
    newsO,
    inc,
    curY,
    curQ,
    disposalRows,
    disposalMissing,
    twsePunishDate,
    twsePunishHasUpdate,
    tpexDispDate,
    punishL,
    sources,
    urls,
    replay,
  } = ctx

  const nextAirDate = addIsoDays(airDate, 7)

  // 4. 母體整理
  /** @type {Set<string>} */
  const rosterCodes = new Set()
  for (const c of co.keys()) {
    if (STOCK_4_RE.test(c)) rosterCodes.add(c)
  }
  /** @type {Set<string>} */
  const quoteCodes = new Set()
  for (const c of q0.keys()) {
    if (STOCK_4_RE.test(c)) quoteCodes.add(c)
  }
  for (const c of q1.keys()) {
    if (STOCK_4_RE.test(c)) quoteCodes.add(c)
  }
  const extra = Array.from(quoteCodes)
    .filter((c) => !rosterCodes.has(c) && !(q1.get(c) ?? q0.get(c))?.[0].endsWith('-DR'))
    .sort(compareCodePoint)
  const extraSet = new Set(extra)
  for (const c of extra) {
    const qe = q1.get(c) ?? q0.get(c)
    if (qe) co.set(c, [qe[0], qe[2]])
  }
  const univ = Array.from(new Set([...rosterCodes, ...extra])).sort(compareCodePoint)

  // 5. 組表：全市場
  if (Array.isArray(exO)) {
    try {
      /** @type {Array<[string, string]>} */
      const exwO = []
      for (const r of exO) {
        if (!isRecord(r)) throw new Error('上櫃除權息列非物件')
        const d = parseRocDate(r.ExRrightsExDividendDate)
        if (d && d > d0 && d <= d1) {
          exwO.push([String(r.SecuritiesCompanyCode ?? '').trim(), d])
        }
      }
      for (const [code, d] of exwO) {
        exw.set(code, d)
      }
    } catch (err) {
      markSourceFailed(sources, '上櫃除權息預告', `解析失敗：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  /** @type {CsvRow[]} */
  const marketRows = []
  /** @type {Map<string, [string, string, string, string]>} */
  const line = new Map()
  /** @type {string[]} */
  const missClose = []
  let aliasDiff = 0

  for (const c of univ) {
    const coEntry = co.get(c)
    if (!coEntry) continue
    let [nm, mk] = coEntry
    const a = q0.get(c)
    const b = q1.get(c)
    const p0 = a ? a[1] : null
    const p1 = b ? b[1] : null

    /** @type {string[]} */
    const notes = []
    if (b && b[2] !== mk) {
      mk = b[2]
      notes.push('市場照行情表')
    }
    const qn = b ? b[0] : (a ? a[0] : nm)
    if (qn !== nm) {
      notes.push(`公司名冊寫「${nm}」`)
      nm = qn
      aliasDiff += 1
    }
    if (extraSet.has(c) && rosterCodes.size > 0) {
      notes.push('公司名冊沒有這檔')
    }

    const { chgStr, bucket } = weeklyChangeAndBucket(p0, p1)
    if (chgStr === NO) {
      missClose.push(c)
      notes.push('有一天沒有成交或沒有掛牌')
    }
    const exwDate = exw.get(c)
    if (exwDate !== undefined) {
      notes.push(`${exwDate.slice(5)} 除權息，漲跌沒有還原`)
    }

    const flComplete = mk === '上市' ? twseFlowComplete : tpexFlowComplete
    const flOkDays = mk === '上市' ? twseOkDays : tpexOkDays
    const flSrc = mk === '上市' ? twseFl : tpexFl

    /**
     * @param {0 | 1} idx
     * @param {boolean} requireOk
     * @returns {string}
     */
    const dailyStr = (idx, requireOk) =>
      weekDays
        .map((d) => {
          if (requireOk && !flOkDays.has(d)) return NO
          const entry = flSrc.get(d)?.get(c)
          return entry ? String(sharesToLots(entry[idx])) : '0'
        })
        .join(' ')

    /** @type {CsvRow} */
    let flCols
    if (flComplete) {
      const present = weekDays
        .map((d) => flSrc.get(d)?.get(c))
        .filter((e) => e !== undefined)
      if (present.length > 0) {
        const totals = [0, 1, 2, 3].map((i) => {
          let sum = ZERO_DEC
          for (const v of present) {
            const cell = v[i]
            if (cell) sum = decAdd(sum, cell)
          }
          return sharesToLots(sum)
        })
        flCols = [...totals, dailyStr(0, false), dailyStr(1, false)]
      } else {
        const zeros = weekDays.map(() => '0').join(' ')
        flCols = [0, 0, 0, 0, zeros, zeros]
      }
    } else if (flOkDays.size > 0) {
      flCols = [NO, NO, NO, NO, dailyStr(0, true), dailyStr(1, true)]
    } else {
      flCols = [NO, NO, NO, NO, NO, NO]
    }

    const indRaw = rev.get(c)?.['產業別']
    line.set(c, [nm, mk, chgStr, bucket])
    marketRows.push([
      c,
      nm,
      mk,
      indRaw ? String(indRaw) : NO,
      fmtPrice(p0),
      fmtPrice(p1),
      chgStr,
      bucket,
      ...flCols,
      notes.join('；'),
    ])
  }

  /** @type {Record<string, FileMeta>} */
  const filesMeta = {}
  fs.mkdirSync(out, { recursive: true })
  const mkHead = [
    '代號',
    '名稱',
    '市場',
    '產業',
    `${d0}收盤`,
    `${d1}收盤`,
    '這週漲跌%',
    '屬於',
    '外資買賣超(張)',
    '投信買賣超(張)',
    '自營商買賣超(張)',
    '三大法人合計(張)',
    '外資每日(張)',
    '投信每日(張)',
    '備註',
  ]
  filesMeta.market = writeCsv(path.join(out, '6-選股料-1-全市場.csv'), mkHead, marketRows)

  // 6. 組表：下週事件
  /**
   * @param {[string, string, string, string, string, string]} tuple
   */
  const addEv = (tuple) => {
    const k = tuple.join('\0')
    if (!ev.has(k)) {
      ev.add(k)
      evTuples.push(tuple)
    }
  }

  if (isRecord(exL)) {
    try {
      if (exL.data !== undefined && exL.data !== null && !Array.isArray(exL.data)) {
        throw new Error('上市除權息預告 data 非陣列')
      }
      for (const r of Array.isArray(exL.data) ? exL.data : []) {
        if (!Array.isArray(r)) throw new Error('上市除權息預告列非陣列')
        const d = r.length > 7 ? parseRocDate(r[0]) : null
        const c = r.length > 1 ? String(r[1] ?? '').trim() : ''
        if (d && windowSet.has(d) && co.has(c)) {
          const cash = dec(stripHtmlTags(r[7]))
          const sr = dec(stripHtmlTags(r[4]))
          const cr = dec(stripHtmlTags(r[5]))
          const txt = `${String(r[3] ?? '')}；現金股利 ${cash !== null ? fmtPlain(cash) : '待公告'}；無償配股率 ${sr !== null ? fmtPlain(sr) : '0'}；現金增資配股率 ${cr !== null ? fmtPlain(cr) : '0'}`
          addEv([d, c, '除權息', '', txt, urls.twseExNextSrc])
        }
      }
    } catch (err) {
      markSourceFailed(sources, '上市除權息預告', `解析失敗：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  if (Array.isArray(exO)) {
    try {
      for (const r of exO) {
        if (!isRecord(r)) throw new Error('上櫃除權息列非物件')
        const d = parseRocDate(r.ExRrightsExDividendDate)
        const c = String(r.SecuritiesCompanyCode ?? '').trim()
        if (d && windowSet.has(d) && co.has(c)) {
          const cash = dec(r.CashDividend)
          const sr = dec(r.StockDividendRatio)
          const cr = dec(r.SubscriptionRatioToNewSharesIssued)
          const txt = `${String(r.ExRrightsExDividend ?? '')}；現金股利 ${cash !== null ? fmtPlain(cash) : '0'}；無償配股率 ${sr !== null ? fmtPlain(sr) : '0'}；現金增資配股率 ${cr !== null ? fmtPlain(cr) : '0'}`
          addEv([d, c, '除權息', '', txt, urls.tpexEx])
        }
      }
    } catch (err) {
      markSourceFailed(sources, '上櫃除權息預告', `解析失敗：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  /** @type {Array<[string, unknown, string]>} */
  const mtgSpecs = [
    ['上市股東會', mtgL, urls.twseMtg],
    ['上櫃股東會', mtgO, urls.tpexMtg],
  ]
  for (const [field, data, srcUrl] of mtgSpecs) {
    if (!Array.isArray(data)) continue
    try {
      for (const r of data) {
        if (!isRecord(r)) throw new Error('股東會列非物件')
        const d = parseRocDate(r['開會日期'])
        const c = String(r['公司代號'] ?? '').trim()
        if (d && windowSet.has(d) && co.has(c)) {
          const txt = `${String(r['股東常(臨時)會'] ?? '')}；改選董監：${String(r['是否改選董監'] ?? '')}`
          addEv([d, c, '股東會', '', txt, srcUrl])
        }
      }
    } catch (err) {
      markSourceFailed(sources, field, `解析失敗：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  /**
   * @param {string} code
   * @returns {[string, string, string, string]}
   */
  const info = (code) => {
    const found = line.get(code)
    if (found) return found
    const entry = co.get(code)
    return [entry?.[0] ?? '', entry?.[1] ?? '', NO, NO]
  }

  const evHead = ['日期', '代號', '名稱', '市場', '事件', '時間', '內容', '出處', '這週漲跌%', '屬於']
  /** @type {CsvRow[]} */
  const eventRows = [...evTuples]
    .sort(compareTuple)
    .filter((t) => co.has(t[1]))
    .map(([d, c, kind, tm, txt, url]) => {
      const [nm, mk, chgS, bkt] = info(c)
      return [d, c, nm, mk, kind, tm || NO, txt || NO, url, chgS, bkt]
    })
  filesMeta.events = writeCsv(path.join(out, '6-選股料-2-下週事件.csv'), evHead, eventRows)

  // 7. 組表：財報（欄名全部動態產生）
  const [ry, rm] = revYm !== null ? revYm : prevCalendarMonth(d1)
  const qName = Q_LABEL[curQ] ?? ''
  const f3 = (/** @type {string} */ p) => [`${p}營收(千元)`, `${p}毛利率%`, `${p}營益率%`]
  const finHead = [
    '代號',
    '名稱',
    '市場',
    `${ry}年${rm}月營收(千元)`,
    `${ry - 1}年${rm}月營收(千元)`,
    `${rm}月營收年增%`,
    `${ry}年1到${rm}月營收(千元)`,
    `1到${rm}月營收年增%`,
    ...f3(`${curY}${qName}`),
    ...f3(`${curY - 1}${qName}`),
    `${qName}營收年增%`,
  ]
  if (curQ > 1) {
    const cumName = CUM_LABEL[curQ] ?? ''
    finHead.push(
      ...f3(`${curY}${cumName}`),
      ...f3(`${curY - 1}${cumName}`),
      `${cumName}營收年增%`,
    )
  }
  finHead.push('備註')

  /**
   * @param {string} code
   * @param {number} y
   * @returns {[Dec | null, Dec | null, Dec | null]}
   */
  const singleQ = (code, y) => {
    if (curQ === 1) {
      const row = inc.get(`${code}|${y}|1`)
      return row ? [row[0], row[1], row[2]] : [null, null, null]
    }
    const a = inc.get(`${code}|${y}|${curQ}`)
    const b = inc.get(`${code}|${y}|${curQ - 1}`)
    if (!a || !b) return [null, null, null]
    return [
      a[0] && b[0] ? decSub(a[0], b[0]) : null,
      a[1] && b[1] ? decSub(a[1], b[1]) : null,
      a[2] && b[2] ? decSub(a[2], b[2]) : null,
    ]
  }

  /**
   * @param {readonly [Dec | null, Dec | null, Dec | null, ...unknown[]]} v
   * @returns {string[]}
   */
  const finTriplet = (v) => {
    if (v[0] === null) return [NO, NO, NO]
    if (v[0].sign < 0 || v[0].abs === 0n) return [fmtDec(v[0], 0), NO, NO]
    return [fmtDec(v[0], 0), fmtRatio(v[1], v[0]), fmtRatio(v[2], v[0])]
  }

  /** @type {IncEntry} */
  const emptyInc = [null, null, null, false]
  /** @type {CsvRow[]} */
  const finRows = []
  let negQ = 0

  for (const c of univ) {
    const r = rev.get(c)
    /** @type {string[]} */
    let revCols
    if (r) {
      const m0 = dec(r['營業收入-當月營收'])
      const m1 = dec(r['營業收入-去年當月營收'])
      const mc0 = dec(r['累計營業收入-當月累計營收'])
      const mc1 = dec(r['累計營業收入-去年累計營收'])
      revCols = [
        fmtDec(m0, 0),
        fmtDec(m1, 0),
        fmtYoy(m0, m1),
        fmtDec(mc0, 0),
        fmtYoy(mc0, mc1),
      ]
    } else {
      revCols = [NO, NO, NO, NO, NO]
    }

    const a = inc.get(`${c}|${curY}|${curQ}`) ?? emptyInc
    const b = inc.get(`${c}|${curY - 1}|${curQ}`) ?? emptyInc
    const s = singleQ(c, curY)
    const t = singleQ(c, curY - 1)
    /** @type {string[]} */
    const notes = []
    if (a[0] === null) {
      notes.push(`沒有${qName}損益`)
    } else if (!a[3]) {
      notes.push('金融業或特殊格式，沒有毛利')
    }
    if (r) {
      const rn = r['備註']
      const isPyFalsy =
        !rn
        || (Array.isArray(rn) && rn.length === 0)
        || (isRecord(rn) && Object.keys(rn).length === 0)
      const ns = (isPyFalsy ? '-' : String(rn)).trim()
      if (ns !== '-' && ns !== '') {
        notes.push(`${rm}月營收備註：${sliceCodePoints(cleanWs(rn), 80)}`)
      }
    }
    const sNeg = s[0] !== null && s[0].sign < 0 && s[0].abs > 0n
    const tNeg = t[0] !== null && t[0].sign < 0 && t[0].abs > 0n
    if (sNeg || tNeg) {
      negQ += 1
      notes.push('單季營收相減是負的（公司重編或沖銷），不能拿來比')
    }

    const [nm, mk] = info(c)
    /** @type {CsvRow} */
    const row = [c, nm, mk, ...revCols, ...finTriplet(s), ...finTriplet(t), fmtYoy(s[0], t[0])]
    if (curQ > 1) {
      row.push(...finTriplet(a), ...finTriplet(b), fmtYoy(a[0], b[0]))
    }
    row.push(notes.join('；'))
    finRows.push(row)
  }
  filesMeta.financials = writeCsv(path.join(out, '6-選股料-3-財報.csv'), finHead, finRows)

  // 8. 組表：重大公告（可缺）
  /** @type {string[][]} */
  const newsRows = []
  /** @type {Array<[string, unknown, string, string, string]>} */
  const newsSpecs = [
    ['上市重大公告', newsL, urls.twseNews, '公司代號', '主旨 '],
    ['上櫃重大公告', newsO, urls.tpexNews, 'SecuritiesCompanyCode', '主旨'],
  ]
  for (const [field, data, url, codeKey, subjKey] of newsSpecs) {
    if (!Array.isArray(data)) continue
    try {
      /** @type {string[][]} */
      const parsed = []
      for (const r of data) {
        if (!isRecord(r)) throw new Error('重大公告列非物件')
        const c = String(r[codeKey] ?? '').trim()
        if (!co.has(c)) continue
        const rawSubj = r[subjKey]
        const subj = rawSubj === null || rawSubj === undefined
          ? (r[subjKey.trim()] ?? '')
          : rawSubj
        const [nm, mk] = info(c)
        parsed.push([
          parseRocDate(r['發言日期']) || NO,
          c,
          nm,
          mk,
          cleanWs(subj),
          r['符合條款'] ? String(r['符合條款']) : NO,
          parseRocDate(r['事實發生日']) || NO,
          sliceCodePoints(cleanWs(r['說明']), 300),
          url,
        ])
      }
      newsRows.push(...parsed)
    } catch (err) {
      markSourceFailed(sources, field, `解析失敗：${err instanceof Error ? err.message : String(err)}`)
    }
  }
  const newsDates = Array.from(
    new Set(newsRows.map((r) => r[0] ?? '').filter((d) => d && d !== NO)),
  ).sort(compareCodePoint)
  if (newsRows.length > 0 || Array.isArray(newsL) || Array.isArray(newsO)) {
    filesMeta.news = writeCsv(
      path.join(out, '6-選股料-4-重大公告.csv'),
      ['發言日', '代號', '名稱', '市場', '主旨', '符合條款', '事實發生日', '說明（前 300 字）', '出處'],
      [...newsRows].sort(compareTuple),
    )
  }

  // 8b. 組表：備用輕量檔
  const mkMap = rowsByCode(mkHead, marketRows)
  const finMap = rowsByCode(finHead, finRows)
  const lightE = ['日期', '代號', '名稱', '市場', '事件', '時間', '內容', '出處']
  const lightM = [
    '產業',
    `${d0}收盤`,
    `${d1}收盤`,
    '這週漲跌%',
    '屬於',
    '外資買賣超(張)',
    '投信買賣超(張)',
    '外資每日(張)',
    '投信每日(張)',
    '備註',
  ]
  const lightF = [
    `${rm}月營收年增%`,
    ...f3(`${curY}${qName}`),
    ...f3(`${curY - 1}${qName}`),
    `${qName}營收年增%`,
  ]
  /**
   * @param {Record<string, string | number>} rec
   * @param {string} k
   * @returns {string | number}
   */
  const pickVal = (rec, k) => (Object.hasOwn(rec, k) ? (rec[k] ?? NO) : NO)
  const lightRows = eventRows.map((er) => {
    /** @type {Record<string, string | number>} */
    const ed = {}
    for (let i = 0; i < evHead.length; i += 1) {
      const k = evHead[i]
      if (k !== undefined) ed[k] = er[i] ?? ''
    }
    const code = String(ed['代號'] ?? '')
    const mdRow = mkMap.get(code) ?? {}
    const fdRow = finMap.get(code) ?? {}
    return [
      ...lightE.map((k) => pickVal(ed, k)),
      ...lightM.map((k) => pickVal(mdRow, k)),
      ...lightF.map((k) => pickVal(fdRow, k)),
      pickVal(fdRow, '備註'),
    ]
  })
  filesMeta.light = writeCsv(
    path.join(out, '6-選股料-5-備用輕量.csv'),
    [...lightE, ...lightM, ...lightF, '財報備註'],
    lightRows,
  )

  // 9. 產生先看說明.md
  const failedSources = sources.filter((s) => s['狀態'] === 'failed')
  const fallbackSources = sources.filter((s) => s['狀態'] === 'cached_fallback')
  const unverifiedEmpty = sources.filter((s) => s['狀態'] === 'ok_未核日期' && (s['筆數'] ?? 0) === 0)
  const hasNews = Object.hasOwn(filesMeta, 'news')
  const windowLabel = windowDays.length
    ? `${mdDate(windowDays[0] ?? '')} 到 ${mdDate(windowDays[windowDays.length - 1] ?? '')}`
    : `${NO} 到 ${NO}`

  const mdLines = [
    `# ${episode ? `${episode.toUpperCase()} ` : ''}選股料（播出日 ${airDate}，收盤日 ${d1}）：先看這張`,
    '',
    `資料到 ${wdLabel(d1)} 收盤。這包只有資料，照代號或日期排，**沒有排名、沒有推薦，也沒有替你選**。`,
    `開獎起訖日：${wdLabel(d1)} 收盤到 ${wdLabel(settleEndDate)} 收盤（從本週收盤日算到下一個播出日 ${wdLabel(nextAirDate)} 之前最後一個收盤日）。`,
    '',
    '| 檔名 | 裡面是什麼 | 筆數 |',
    '|---|---|---|',
    `| \`6-選股料-1-全市場.csv\` | 上市、上櫃每檔一列：${mdDate(d0)} 和 ${mdDate(d1)} 收盤、這週漲跌、反轉／安靜／動能、法人買賣超 | ${filesMeta.market.rows} |`,
    `| \`6-選股料-2-下週事件.csv\` | ${windowLabel} 的法說會、股東會、除權息，附出處 | ${filesMeta.events.rows} |`,
    `| \`6-選股料-3-財報.csv\` | ${rm} 月營收和年增、${curY} ${qName} 營收／毛利率／營益率，旁邊就是去年同季 | ${filesMeta.financials.rows} |`,
  ]
  if (hasNews && filesMeta.news) {
    mdLines.push(`| \`6-選股料-4-重大公告.csv\` | 重大公告 | ${filesMeta.news.rows} |`)
  }
  mdLines.push(
    `| \`6-選股料-5-備用輕量.csv\` | 下週事件＋該檔收盤／法人／財報合併輕量版 | ${filesMeta.light.rows} |`,
    '| `6-選股料-0-資料說明.json` | 每一欄的來源網址、資料日、抓取時間和檔案指紋。給工具看的 | |',
    '',
    '## 怎麼用',
    '- 找候選走兩條路：一條從「下週事件」開始，一條從同一條供應鏈開始。兩條都要有。',
    '- 「產業」是官方的大分類，不等於同一條供應鏈，供應鏈要你自己判斷。',
    '- **法人買賣超只能用來剔除，不能當選股理由。**',
    '- 漲跌是兩個收盤直接相除，沒有還原除權息；這週有除權息的，備註有寫。漲超過 3% 是動能，不能放進偷偷埋伏；跌超過 3% 是反轉；中間是安靜。',
    '- 寫「沒有」代表官方沒有這個數字，或是這次沒抓到（看下面「已經知道缺的」），不要當成 0。',
    '',
    '## 已經知道缺的',
  )

  if (!institutionalComplete) {
    /** @type {Array<[string, Set<string>, string]>} */
    const mkFlowSpecs = [
      ['上市', twseOkDays, '證交所官網'],
      ['上櫃', tpexOkDays, '櫃買官網'],
    ]
    for (const [mkName, okDays, site] of mkFlowSpecs) {
      const missDays = weekDays.filter((d) => !okDays.has(d))
      if (!missDays.length) continue
      const haveDays = weekDays.filter((d) => okDays.has(d))
      const haveNote = haveDays.length ? `每日欄已有 ${fmtDaySpan(haveDays)}。` : ''
      if (feedNumber === 2) {
        mdLines.push(
          `- ${mkName}三大法人到 18:40 仍缺 ${missDays.map(wdShort).join('、')}（今日無下一包），整週合計四欄寫「沒有」。${haveNote}`,
        )
      } else if (mkName === '上市' && missDays.length === 1 && missDays[0] === d1) {
        if (!replay && feedNumber === 1 && d1 === fetchDay && tpexFlowComplete) {
          mdLines.push(
            `- 上市三大法人缺 ${wdShort(d1)}，證交所大約 16:15 後才公布；16:17 到 16:50 之間會自動補一版到同一個位置；\`6-選股料-0-資料說明.json\` 的 \`generated_at\` 變新，就${hasNews ? '七' : '六'}個檔全部重新下載。${haveNote}`,
          )
        } else {
          mdLines.push(
            `- 上市三大法人缺 ${wdShort(d1)}，證交所大約 16:15 後才公布；要用就到證交所官網補那一天，或等 18:40 那包。${haveNote}`,
          )
        }
      } else {
        mdLines.push(
          `- ${mkName}三大法人缺 ${missDays.map(wdShort).join('、')}，整週合計四欄寫「沒有」；要用就到${site}補缺的日子，或等 18:40 那包。${haveNote}`,
        )
      }
    }
  }

  if (replay) {
    mdLines.push(
      `- 上市三大法人 ${wdShort(d1)}是 ${replay.t86FetchedAt.slice(11, 16)} 抓的版本，證交所晚上會修正；18:40 那包會用晚上版更新，請留意 \`6-選股料-0-資料說明.json\` 的抓取時間。`,
    )
  } else {
    mdLines.push(
      `- 最後交易日（${d1}）的投信／三大法人數字，證交所晚上仍可能修正，請留意 \`6-選股料-0-資料說明.json\` 的抓取時間。`,
    )
  }

  if (!hasNews) {
    mdLines.push('- 重大公告這次沒有抓到，略過 `6-選股料-4-重大公告.csv`。')
  } else if (newsDates.length) {
    mdLines.push(`- 重大公告官方一次只給一天，這份是 ${newsDates.join('、')} 的。`)
  } else {
    mdLines.push('- 重大公告官方一次只給一天，這份沒有列出任何公告。')
  }

  if (exwLFailed || exO === null) {
    mdLines.push('- 這週除權息沒抓到，漲跌可能沒有還原。')
  }
  if (missClose.length) {
    mdLines.push(`- 有 ${missClose.length} 檔缺其中一天的收盤（沒有成交或沒有掛牌），漲跌寫「沒有」。`)
  }
  if (negQ) {
    mdLines.push(`- 有 ${negQ} 家單季營收相減是負的（公司重編或沖銷），備註有寫，不要拿來比。`)
  }
  if (aliasDiff) {
    mdLines.push(`- 有 ${aliasDiff} 檔的名稱，行情表和公司名冊寫法不同。表裡用行情表的名稱，備註寫名冊的。稿子請照行情表的名稱。`)
  }
  for (const s of fallbackSources) {
    mdLines.push(
      `- ${String(s['欄位'] ?? '')} 本輪重抓失敗，改用 ${String(s['抓取時間'] ?? '未知')} 快取（${String(s['原因'] ?? '')}）。`,
    )
  }
  for (const s of failedSources) {
    mdLines.push(`- ${String(s['欄位'] ?? '')} 抓取失敗：${String(s['原因'] ?? '未知')}`)
  }
  for (const s of unverifiedEmpty) {
    mdLines.push(`- ${String(s['欄位'] ?? '')} 未核日期且 0 筆，請確認是否缺資料。`)
  }
  mdLines.push('- 法說會和股東會是公司已經公告的，之後還會增加或改期。')

  /** @type {string[]} */
  const dispParts = []
  if (twsePunishDate) {
    dispParts.push(
      twsePunishHasUpdate
        ? `證交所 ${mdDate(twsePunishDate)} 更新`
        : `證交所 ${mdDate(twsePunishDate)} 查詢，官網沒寫更新日`,
    )
  }
  if (tpexDispDate) {
    dispParts.push(`櫃買最新公布 ${mdDate(tpexDispDate)}`)
  }
  mdLines.push('', `## 處置股票（${dispParts.length ? dispParts.join('；') : '缺件'}）`, '')
  if (disposalMissing.length) {
    mdLines.push(`缺件：${disposalMissing.join('、')}。`, '')
  }
  if (windowDays.length) {
    const ws = mdDate(windowDays[0] ?? '')
    const we = mdDate(windowDays[windowDays.length - 1] ?? '')
    if (disposalMissing.length === 2) {
      mdLines.push('本次處置名單兩市場皆缺件，未列出。')
    } else if (disposalRows.length) {
      mdLines.push(
        `下週 ${windowDays.length} 個交易日（${ws} 到 ${we}）還在處置期的股票，照代號排，共 ${disposalRows.length} 檔。權證和可轉債沒有列。`,
        '',
        '| 代號 | 名稱 | 市場 | 處置期間 | 撮合 |',
        '|---|---|---|---|---|',
      )
      for (const dr of disposalRows) {
        mdLines.push(
          `| ${dr.code} | ${dr.name} | ${dr.market} | ${mdDate(dr.start)} 到 ${mdDate(dr.end)} | ${dr.interval} |`,
        )
      }
    } else {
      mdLines.push(
        `下週 ${windowDays.length} 個交易日（${ws} 到 ${we}）目前名單沒有碰到處置期的普通股。權證和可轉債沒有列。`,
      )
    }
  }

  let notListed
  if (twsePunishDate && !twsePunishHasUpdate) {
    const tpexSuffix = tpexDispDate ? `；上櫃 ${mdDate(tpexDispDate)} 以前沒有被公布` : ''
    notListed = `- 不在表上，只代表當時名單上沒有（證交所 ${mdDate(twsePunishDate)} 查詢，官網沒寫更新日${tpexSuffix}）；之後還可能有新的。`
  } else if (twsePunishDate || tpexDispDate) {
    const parts = [
      twsePunishDate ? `上市 ${mdDate(twsePunishDate)}` : '',
      tpexDispDate ? `上櫃 ${mdDate(tpexDispDate)}` : '',
    ].filter(Boolean)
    notListed = `- 不在表上，只代表 ${parts.join('、')} 以前沒有被公布；之後還可能有新的。`
  } else {
    notListed = '- 本次處置名單缺件，請自行查證交所與櫃買公告。'
  }
  mdLines.push(
    '',
    '- 處置就是交易所因為漲跌或成交異常，改成隔幾分鐘才撮合一次，買賣會比較不順。這張表只講事實，要不要避開由你判斷。',
    notListed,
    '- 工具不會查這張表，選定的股票請自己對一次。',
  )
  const punishData = isRecord(punishL) && Array.isArray(punishL.data) ? punishL.data : []
  if (twsePunishDate && !twsePunishHasUpdate && !punishData.length) {
    mdLines.push('- 上市處置表官網沒寫更新日且為 0 筆，請自行確認。')
  }
  fs.writeFileSync(path.join(out, '6-選股料-0-先看說明.md'), `${mdLines.join('\n')}\n`, 'utf8')

  if (replay) {
    let bad = hasNews !== Object.hasOwn(replay.firstMeta.files, 'news') ? 'news' : null
    if (!bad) {
      for (const k of ['events', 'financials', 'news']) {
        const meta = filesMeta[k]
        if (!meta) continue
        const curBytes = fs.readFileSync(path.join(out, meta.name))
        const oldBytes = fs.readFileSync(path.join(replay.firstDir, meta.name))
        if (!curBytes.equals(oldBytes)) {
          bad = meta.name
          break
        }
      }
    }
    if (bad !== null) {
      for (const entry of fs.readdirSync(out)) {
        if (entry.startsWith('6-選股料-')) {
          fs.rmSync(path.join(out, entry), { force: true })
        }
      }
      throw new Error(`REFETCH_INVARIANT_MISMATCH: ${bad}`)
    }
  }

  // 10. 最後才寫資料說明.json（中斷時不會看起來像完整包）
  /** @type {Record<string, unknown>} */
  const manifest = {
    schema: AMBUSH_DATA_SCHEMA,
    prev_close_date: d0,
    last_close_date: d1,
    settle_end_date: settleEndDate,
    week_days: weekDays,
    window_days: windowDays,
    generated_at: tsNow(),
    institutional_complete: institutionalComplete,
    files: filesMeta,
    sources,
  }
  fs.writeFileSync(path.join(out, '6-選股料-0-資料說明.json'), `${pyJsonDumps(manifest, 1)}\n`, 'utf8')
  return manifest
}
