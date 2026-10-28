import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import * as repetition from './script-repetition.mjs'

const fixture = name => fs.readFileSync(path.join(import.meta.dirname, '../fixtures/script-repetition', name), 'utf8')
const inspect = source => repetition.inspectScriptRepetition(source)

test('EP64 完整原件抓到組裝便宜的分散重播，回報原行號及論點', () => {
  const issues = inspect(fixture('ep64-recorded.md'))
  assert.ok(issues.some(issue => /SCRIPT_REPETITION.*鴻海.*39.*97/u.test(issue)), issues.join('\n'))
})

test('EP61–63 真實舊稿僅用來校準，不因正常跨段引用擋下', () => {
  for (const episode of [61, 62, 63]) assert.deepEqual(inspect(fixture(`ep${episode}-draft.md`)), [], `EP${episode}`)
})

test('同公司不同用途：市場漲跌、估值算式、獨立事件、持倉均可共存', () => {
  assert.deepEqual(inspect(`鴻海這週跌三趴，緯創跌兩趴，今天賣壓較小。

鴻海跟緯創的本益比偏低，價格要求低；比較現在獲利與未來一年需要賺多少，估值才有意義。

鴻海十月二十號有法說，檢查新增的機櫃出貨數字和毛利率，這是新的事件驗證。

緯創我這禮拜沒有買賣，持倉維持不變。`), [])
})

test('同一公司同論點換說法仍擋，不能用新數字或新 role 洗掉重播', () => {
  const issues = inspect(`鴻海的本益比偏低，市場要求的價格便宜，只需要少量成長就能支持現在估值，所以排在高價材料股前面。

## 另一單元

<!-- script-focus:topic=unrelated role=brand-new -->
鴻海只有低倍數，現價要求不高，換一個角度仍然比較便宜，所以我要再把它放到材料之前，這次數字改成十六倍。`)
  assert.match(issues.join('\n'), /SCRIPT_REPETITION.*鴻海/u)
})

test('公司組合重排或少一檔，便宜論點仍是同一組', () => {
  assert.ok(inspect(`鴻海、廣達、緯創是低倍數的組裝，價格要求低，生意沒有比較特別，市場只是願意付比較少的錢。

## 另一單元

緯創與鴻海本益比偏低，所以比較便宜，我把這筆新錢先排在它們後面等待，接著還要再說一次為什麼不貴。`).length)
})

test('一行回扣可留一次；超過一次仍是反覆講，不以篇幅短自動豁免全部', () => {
  const main = '鴻海跟緯創本益比偏低，現在價格要求低，所以排序比較前面，因為已經賺到的錢足以支持目前的股價。'
  assert.deepEqual(inspect(`${main}\n\n回到剛才的比較，鴻海較便宜，等法說。`), [])
  assert.ok(inspect(`${main}\n\n鴻海便宜。\n\n緯創本益比偏低。\n\n鴻海價格要求低。`).length)
})

test('逐段抄同一長論證不需要公司名；排除非口播註解、標題與 fenced code', () => {
  const argument = '市場現在願意付錢的條件，是資金成本已經回落，而且企業交得出成長，兩件事情缺一不可。'
  assert.ok(inspect(`${argument}\n\n${argument}`).length)
  assert.deepEqual(inspect(`${argument}\n\n<!-- ${argument} -->\n\n\`\`\`text\n${argument}\n\`\`\`\n\n## ${argument}`), [])
})

test('否定與不同公司：A便宜不代表同段B也便宜，不把不同論點混在一起', () => {
  assert.deepEqual(inspect(`鴻海本益比偏低，緯創沒有新交易。

緯創比較便宜，但鴻海有新的法說日期。`), [])
  assert.deepEqual(inspect(`鴻海不便宜，因為股價已經反映未來成長，我不認為它的價格要求低。

鴻海並不便宜，未來獲利跟不上股價。`), [])
})
