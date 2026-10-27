import fs from 'node:fs'
import path from 'node:path'
import { extractSpokenUnits } from './script-focus.mjs'
import { parseDraftHeadings } from './recording-draft-parser.mjs'

// 只讀 repo 既有名稱表；不連行情、不依賴 mutable runtime pack 或作者自選 topic。
let stockNames = null
function namesForScan() {
  if (stockNames === null) {
    stockNames = [...new Set(Object.values(JSON.parse(fs.readFileSync(
      new URL('../../data/stock-names.json', import.meta.url), 'utf8',
    ))).map(stock => stock.name.replace(/\*/gu, '')).filter(name => name.length >= 2))]
      .sort((a, b) => b.length - a.length)
  }
  return stockNames
}

const LOW_PRICE = /低倍數|低本益比|本益比偏低|價格要求低|現價要求不高|比較便宜|較便宜|本來就標得便宜|上車站下面|(?<!不)便宜/gu
const GROUPS = ['組裝', '載板', '材料廠', '散熱', '金融', '記憶體']

function compact(text) {
  return text.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '')
}

function companies(text) {
  // 長名優先移除，避免台塑化同時計成台塑、材料-KY同時計成材料。
  let rest = text
  const result = []
  for (const name of namesForScan()) {
    if (rest.includes(name)) {
      result.push(name)
      rest = rest.replaceAll(name, '')
    }
  }
  return result
}

function grams(text) {
  const result = new Set()
  for (let i = 0; i < text.length - 2; i += 1) result.add(text.slice(i, i + 3))
  return result
}

function overlap(left, right) {
  let count = 0
  for (const gram of left) if (right.has(gram)) count += 1
  return count / Math.max(left.size, right.size, 1)
}

function priceClaims(text) {
  const subjects = new Set()
  const clauses = [...text.matchAll(/([^，。！？；]+)([，。！？；]|$)/gu)]
  const positiveClauses = []
  let context = []
  for (let i = 0; i < clauses.length; i += 1) {
    const [, clause, separator] = clauses[i]
    let ownNames = companies(clause)
    let ownGroups = GROUPS.filter(group => clause.includes(group))
    const comparison = clause.match(/^(.*?)(?<![本益對相占佔])比(?![較重例率方起])(.*)$/u)
    const comparesEntities = comparison && (companies(comparison[2]).length || GROUPS.some(group => comparison[2].includes(group)))
    if (comparesEntities) {
      ownNames = companies(comparison[1])
      ownGroups = GROUPS.filter(group => comparison[1].includes(group))
    }
    const own = [...ownNames, ...ownGroups]
    if (own.length) context = own
    const valuation = /本益比|倍數|估值|股價|價格要求|標價|現價|上車站/u.test(clause)
    const nonValuation = /報價|合約價|電價|油價|每\s*GB/iu.test(clause)
    const positive = [...clause.matchAll(LOW_PRICE)].some(match => {
      if (nonValuation && !valuation) return false
      if (match[0].includes('便宜') && !valuation && !(ownNames.length || (ownGroups.length && /股|族群|廠/u.test(clause)) || (comparesEntities && context.length))) return false
      const before = clause.slice(Math.max(0, match.index - 12), match.index)
        .replace(/不只|不但|不僅|不管/gu, '')
      return !/(?:不|沒|沒有|沒那麼|並不|並非|不是|不算|談不上|不認為|不能說|未必).{0,2}$/u.test(before)
    })
    if (!positive) continue
    positiveClauses.push(clause)
    for (const subject of context) subjects.add(subject)
    // 類別後的公司列舉僅限同句，不跨句挪用下一個主體。
    if (separator === '，' && ownGroups.length && !ownNames.length) {
      for (const name of companies(clauses[i + 1]?.[1] ?? '')) subjects.add(name)
    }
  }
  return { subjects: [...subjects], positiveClauses }
}

function referenceKind(text, positiveClauses) {
  const claimSentences = text.split(/[。！？]/u).filter(sentence => [...sentence.matchAll(LOW_PRICE)].length)
  const forwardReference = /(?:第[二三]段|後面|下一段)[^，。]{0,6}(?:講|說|談|開獎)/gu
  const reference = /剛剛|剛才|(?:前面|開場)(?:我|有)?(?:說|講|提)|回到(?:剛才|剛剛|前面|開場)|如前|稍後|等一下|待會|(?:第[二三]段|後面|下一段)[^，。]{0,6}(?:講|說|談|開獎)/u
  if (claimSentences.length === 1) {
    const sentence = claimSentences[0]
    const explains = /因為|理由/u.test(sentence) || /原因/u.test(sentence.replace(forwardReference, ''))
    if (!explains && compact(sentence).length <= 40 && reference.test(sentence)) return 'callback'
  }
  // 價格判斷只作短引、剩下有日期＋事件＋營運驗證才算新用途；不讓一個「法說」詞免檢。
  if (positiveClauses.length !== 1 || compact(positiveClauses[0]).length > 24 || /因為|所以|理由/u.test(positiveClauses[0])) return 'explanation'
  const rest = text.replace(positiveClauses[0], '')
  const date = rest.match(/(?:\d{1,2}|[一二三四五六七八九十]+)月(?:\d{1,2}|[一二三四五六七八九十]+)(?:日|號)/u)?.[0]
  if (date && /法說|投資人會議|財報/u.test(rest) && /機櫃|出貨|營收|毛利|產能|訂單|獲利/u.test(rest) && /有沒有|是否|若|如果|超過|低於|高於|守住/u.test(rest)) return `event:${date}`
  return 'explanation'
}

export function inspectScriptRepetition(source, { file = 'draft.md' } = {}) {
  try {
    namesForScan()
  } catch (error) {
    return [`SCRIPT_REPETITION 名稱表無法讀取：${error.message}`]
  }
  const headings = parseDraftHeadings(source).map(heading => source.slice(0, heading.offset).split('\n').length)
  const units = extractSpokenUnits(source).units.map((unit, index) => {
    const normalized = compact(unit.text)
    const claims = priceClaims(unit.text)
    return {
      ...unit,
      index,
      section: headings.filter(line => line < unit.startLine).length,
      subjects: [...companies(unit.text), ...GROUPS.filter(group => unit.text.includes(group))],
      compact: normalized,
      lowPriceSubjects: claims.subjects,
      kind: referenceKind(unit.text, claims.positiveClauses),
    }
  })
  const issues = []
  const lowPriceUses = new Map()
  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i]
    for (const subject of unit.lowPriceSubjects) {
      const uses = lowPriceUses.get(subject) ?? []
      uses.push(unit)
      lowPriceUses.set(subject, uses)
    }
    if (unit.compact.length < 36) continue
    for (let j = 0; j < i; j += 1) {
      const previous = units[j]
      if (previous.compact.length < 36) continue
      if (overlap(grams(previous.compact), grams(unit.compact)) >= 0.72) {
        issues.push(`SCRIPT_REPETITION ${file}：近似論證重播，第 ${previous.startLine}、${unit.startLine} 行；「${unit.text.slice(0, 64)}」。合併完整說明，依 editorial-method.md〈同集論點重複〉重審。`)
        break
      }
    }
  }
  for (const [subject, uses] of lowPriceUses) {
    const counts = new Map()
    let previousExplanation = null
    for (const unit of uses) {
      if (unit.kind === 'explanation') {
        const continues = previousExplanation !== null
          && previousExplanation.section === unit.section
          && units.slice(previousExplanation.index + 1, unit.index + 1).every(part => part.subjects.includes(subject))
        previousExplanation = unit
        if (continues) continue
      }
      counts.set(unit.kind, (counts.get(unit.kind) ?? 0) + 1)
    }
    if ([...counts.values()].some(count => count > 1)) {
      issues.push(`SCRIPT_REPETITION ${file}：「${subject}」價格要求低／便宜論點重播，第 ${uses.map(unit => unit.startLine).join('、')} 行。完整說明只留一處，依 editorial-method.md〈同集論點重複〉重審。`)
    }
  }
  return issues
}

export function inspectRecordingRepetition(episodeDir) {
  try {
    return inspectScriptRepetition(fs.readFileSync(path.join(episodeDir, 'draft.md'), 'utf8'))
  } catch (error) {
    return [`SCRIPT_REPETITION draft.md 無法檢查：${error.message}`]
  }
}
