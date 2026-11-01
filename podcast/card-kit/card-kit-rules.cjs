// Shared by the Node renderer/checker and the portable browser guard.
;(function (root) {
  const rules = Object.freeze({
    disclaimer: '觀念分享 · 非投資建議',
    subtitlePattern: '^下週 [1-9][0-9]* 檔$',
    subtitle: count => `下週 ${count} 檔`,
  })
  if (typeof module === 'object' && module.exports) module.exports = rules
  else root.CardKitRules = rules
})(globalThis)
