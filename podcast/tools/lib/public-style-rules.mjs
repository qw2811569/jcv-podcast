// voice-profile-奎叔.md §13A 的既有機械判準；所有公開成品 linter 共用。
export function hasForbiddenDash(text) {
  return String(text).includes('——')
}

// R069／R072 是 2026-10-23 才寫進 voice §8.5 的；當集綁的快照沒有這兩條就不檢查，
// 免得已凍結的舊集重驗時被新規則回溯判紅。null＝沒有凍結，用現行版（兩條都查）。
export function calqueRulesFor(voiceProfileText = null) {
  if (voiceProfileText === null) return { moneyCost: true, newMoney: true }
  const text = String(voiceProfileText)
  return { moneyCost: text.includes('R069'), newMoney: text.includes('R072') }
}

// voice-profile §8.5：只攔本人點名的英文直譯，不把「貴」一概禁用。
export function findMoneyCostCalque(text) {
  return String(text).replace(/<[^>]*>/gu, '').match(/(?:錢|資金)(?:變得?|更|比較|越來越|愈來愈)貴/u)
}

// voice-profile §8.5／R072：只定位有明確投資語境的「新錢」英文直譯。
// 量詞或「買哪」本身不等於投資；候選詞須在同一個有界句段內伴隨配置語境。
// 排除錢包、錢幣、換鈔與明確日常用途，避免附近金融字樣把日常用錢誤報。
export function findNewMoneyCalque(text) {
  const shown = String(text).replace(/<[^>]*>/gu, '')
  const candidate = /(?:一筆\s*)?(?:新錢|新的錢)(?!包|幣)/gu
  for (const match of shown.matchAll(candidate)) {
    const start = Math.max(0, shown.slice(0, match.index).search(/[^。！？!?；;\n]*$/u))
    const tail = shown.slice(match.index + match[0].length)
    const endOffset = tail.search(/[。！？!?；;\n]/u)
    const end = endOffset < 0 ? shown.length : match.index + match[0].length + endOffset
    const sentence = shown.slice(start, end)
    const relative = match.index - start
    const before = sentence.slice(Math.max(0, relative - 12), relative)
    const around = sentence.slice(Math.max(0, relative - 8), relative + match[0].length + 32)
    if (/換(?:好|成|了)?\s*$/u.test(before) || /換鈔|紅包|禮盒|便當/u.test(around)) continue
    if (/進場|投入|投資|股票|現金|排序|配置|部位|資產/u.test(around)) return match
  }
  return null
}

export function publicStyleText(source, { htmlComments = true } = {}) {
  const blank = value => value.replace(/[^\r\n]/gu, ' ')
  // voice §14.5 的備查區與 HTML 註解不進公開稿檢查，遮罩後保留原行號。
  let text = String(source).replace(/<!--\s*lint-ignore-start\s*-->[\s\S]*?<!--\s*lint-ignore-end\s*-->/gu, blank)
  let malformed = /<!--\s*lint-ignore-(?:start|end)\s*-->/u.test(text)
  if (htmlComments) {
    text = text.replace(/<!--[\s\S]*?-->/gu, blank)
    malformed ||= text.includes('<!--')
  }
  return { text, malformed }
}
