// voice-profile-奎叔.md §13A 的既有機械判準；所有公開成品 linter 共用。
export function hasForbiddenDash(text) {
  return String(text).includes('——')
}

// voice-profile §8.5：只攔本人點名的英文直譯，不把「貴」一概禁用。
export function findMoneyCostCalque(text) {
  return String(text).replace(/<[^>]*>/gu, '').match(/(?:錢|資金)(?:變得?|更|比較|越來越|愈來愈)貴/u)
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
